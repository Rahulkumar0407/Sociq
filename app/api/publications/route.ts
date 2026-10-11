import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { BLOCKED_CONTENT_CODE, blockedContentMessage, isContentBlocked } from "@/lib/content/blocked";
import { DEFAULT_REMINDER_OFFSET_MINUTES } from "@/lib/publication/lifecycle";
import { resolveSchedule, ScheduleTimeError } from "@/lib/publication/timezone";
import { enqueuePublishJob, enqueueReminderJob } from "@/lib/automation/queue";
import type { IPublication, PublicationStatus, SocialPlatform } from "@/lib/types";
import { emailService } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const { searchParams } = new URL(req.url);
    const statusParam = searchParams.get("status");
    const platformParam = searchParams.get("platform");
    const limitParam = searchParams.get("limit");

    const store = await ensureStore();
    await store.init();

    let statusFilter: PublicationStatus | PublicationStatus[] | undefined;
    if (statusParam) {
      if (statusParam.includes(",")) {
        statusFilter = statusParam.split(",") as PublicationStatus[];
      } else {
        statusFilter = statusParam as PublicationStatus;
      }
    }

    const publications = await store.listPublications(workspaceId, {
      status: statusFilter,
      platform: platformParam ? (platformParam as SocialPlatform) : undefined,
      limit: limitParam ? parseInt(limitParam, 10) : undefined,
    });

    return Response.json({ success: true, publications });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    let body: {
      contentVariantId?: string;
      contentId?: string;
      platform?: SocialPlatform;
      scheduledAt?: string;
      /**
       * IANA zone the `scheduledAt` wall-clock is expressed in. Required only
       * when `scheduledAt` carries no UTC offset. See lib/publication/timezone.
       */
      timezone?: string;
      publishNow?: boolean;
      socialAccountId?: string;
      reminderOffsetMinutes?: number;
      deliveryMode?: "assisted" | "api";
      text?: string;
      customText?: string;
      idea?: string;
      metadata?: Record<string, unknown>;
    };

    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    const exactText = (body.customText ?? body.text ?? "").trim();
    let variantId = body.contentVariantId;
    let contentId = body.contentId;
    let variant: any = null;

    if (variantId) {
      variant = await store.getContentVariantById(workspaceId, variantId);
      if (!variant) {
        return Response.json(
          { success: false, error: "Content variant not found in active workspace." },
          { status: 404 },
        );
      }
      // P0 release safety: a blocked generation creates no variants, but a
      // stale or hand-crafted variant id must still never become an executable
      // publication. The parent content row is the source of truth for the
      // final-validation verdict — check it before any write, and before
      // applying a custom-text edit (so blocked text cannot be laundered
      // through the edit path either).
      try {
        const parentContent = variant.contentId
          ? await store.getContentById(workspaceId, variant.contentId)
          : contentId
            ? await store.getContentById(workspaceId, contentId)
            : null;
        if (isContentBlocked(parentContent)) {
          return Response.json(
            {
              success: false,
              error: blockedContentMessage(parentContent),
              code: BLOCKED_CONTENT_CODE,
            },
            { status: 422 },
          );
        }
      } catch {
        // A lookup failure is not proof of a block; the dispatcher re-checks
        // before any send, so fail open here rather than breaking scheduling.
      }
      // If user provided modified/exact text, persist it directly to the variant
      if (exactText && exactText !== variant.text) {
        variant = await store.updateContentVariant(workspaceId, variant._id!, {
          text: exactText,
          characterCount: exactText.length,
        });
      }
    } else if (exactText && body.platform) {
      // Direct creation with exact text without re-calling any LLM
      const content = await store.createContent(workspaceId, {
        workspaceId,
        title: body.idea || exactText.slice(0, 80),
        canonicalText: exactText,
        status: "ready",
      });
      contentId = content._id!;
      const format =
        body.platform === "linkedin"
          ? "linkedin_post"
          : body.platform === "instagram"
          ? "instagram_caption"
          : "x_post";
      variant = await store.createContentVariant(workspaceId, {
        workspaceId,
        contentId: content._id!,
        platform: body.platform,
        format,
        text: exactText,
        characterCount: exactText.length,
        metadata: { toneScore: 10 },
      });
      variantId = variant._id!;
    } else {
      return Response.json(
        { success: false, error: "contentVariantId or post text is required." },
        { status: 400 },
      );
    }

    const platform = body.platform || variant.platform;
    const deliveryMode = body.deliveryMode || "assisted";
    let scheduledAt: Date | undefined;
    let reminderAt: Date | undefined;
    let initialStatus: PublicationStatus = "draft";

    // Ownership-verified social account binding (server checks existence below).
    let socialAccountId: string | undefined;
    if (body.socialAccountId) {
      const owned = await store.getSocialAccount(workspaceId, body.socialAccountId).catch(() => null);
      if (!owned || owned.platform !== platform) {
        return Response.json(
          { success: false, error: "Selected social account was not found for this platform." },
          { status: 400 },
        );
      }
      socialAccountId = owned._id;
    }

    const publishNow = body.publishNow === true && deliveryMode === "api" && !body.scheduledAt;

    // §3 TIMEZONE: resolve to an unambiguous absolute instant BEFORE anything
    // is persisted. A naive local datetime is rejected unless the caller names
    // the IANA zone it is in, instead of being silently reinterpreted in the
    // server's zone.
    let scheduleTimezone = "UTC";

    if (body.scheduledAt) {
      let resolved;
      try {
        resolved = resolveSchedule(
          body.scheduledAt,
          body.timezone,
          new Date(),
          body.reminderOffsetMinutes ?? DEFAULT_REMINDER_OFFSET_MINUTES,
        );
      } catch (err) {
        const code = err instanceof ScheduleTimeError ? err.code : "INVALID_FORMAT";
        return Response.json(
          { success: false, error: (err as Error).message, code },
          { status: code === "MISSING_TIMEZONE" || code === "INVALID_TIMEZONE" ? 400 : 400 },
        );
      }
      scheduledAt = resolved.instant;
      reminderAt = resolved.reminderAt;
      scheduleTimezone = resolved.timezone;
      initialStatus = "scheduled";
    } else if (publishNow) {
      // NOW: publish-now and scheduled are genuinely the same queue path with
      // different run times. "Now" is simply a schedule whose instant has
      // arrived, so the database stays the source of truth and there is no
      // client timer. It deliberately BYPASSES the future check — the whole
      // point of publishNow is that the time is now.
      scheduledAt = new Date();
      initialStatus = "scheduled";
    }

    // §6 EXACTLY ONE EXECUTION RECORD. A duplicate submission (double-click,
    // retried request, two tabs) must not create a second scheduled
    // publication for the same variant + account, because each would get its
    // own job and the post could go out twice.
    if (initialStatus === "scheduled") {
      const existing = await store.listPublicationsByVariant(workspaceId, variantId!);
      const activeDuplicate = existing.find(
        (p) =>
          (p.status === "scheduled" ||
            p.status === "publishing" ||
            p.status === "reconciling" ||
            p.status === "ready_to_publish") &&
          (p.socialAccountId || undefined) === (socialAccountId || undefined),
      );
      if (activeDuplicate) {
        return Response.json(
          {
            success: false,
            error: "An active publication already exists for this post and account.",
            code: "DUPLICATE_PUBLICATION",
            publicationId: activeDuplicate._id,
          },
          { status: 409 },
        );
      }
    }

    const operationId = `pub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const pub = await store.createPublication(workspaceId, {
      workspaceId,
      contentId: body.contentId || variant.contentId,
      contentVariantId: variant._id!,
      platform,
      deliveryMode,
      status: initialStatus,
      scheduledAt,
      // MUST be persisted. `reminderAt` is the execution time for assisted
      // publications, and both the assisted enqueue below and the worker's
      // due-publication query read it back off the row. It used to be computed
      // and then dropped: `reminderAt` was absent from this payload, so the
      // column stayed NULL, the assisted enqueue branch never matched, and the
      // post sat `scheduled` forever with no execution record at all.
      reminderAt,
      timezone: initialStatus === "scheduled" ? scheduleTimezone : undefined,
      socialAccountId,
      metadata: {
        ...body.metadata,
        customEditedText: exactText || undefined,
        operationId,
      },
    });

    // Log publication activity
    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: new Date(),
      event: initialStatus === "scheduled" ? "publication_scheduled" : "publication_created",
      postId: pub._id,
      metadata: {
        publicationId: pub._id,
        platform: pub.platform,
        scheduledAt: pub.scheduledAt,
        reminderAt: pub.reminderAt,
        deliveryMode: pub.deliveryMode,
      },
    });

    // Enqueue corresponding automation job.
    //
    // The two writes are not transactional, so a failure here used to leave a
    // `scheduled` publication with NO execution record, swallowed by a
    // console.warn. Nothing re-scanned for it, so the post silently never
    // published. The publication is now marked `missed` — an explicit,
    // non-terminal state the recovery sweep adopts on the next worker tick —
    // rather than looking healthy while being unreachable.
    if (initialStatus === "scheduled" && pub._id) {
      // `armed` is asserted, not assumed. A `try` block whose condition simply
      // does not match completes without throwing, so "no exception" used to
      // look like success while nothing had been scheduled — which is exactly
      // how an assisted post ended up `scheduled` with zero execution records.
      let armed = false;
      let armFailure: unknown = null;
      try {
        if (pub.deliveryMode === "api" && pub.scheduledAt) {
          await enqueuePublishJob(workspaceId, pub._id, pub.scheduledAt, store);
          armed = true;
        } else if (pub.deliveryMode === "assisted" && pub.reminderAt) {
          await enqueueReminderJob(workspaceId, pub._id, pub.reminderAt, store);
          armed = true;
        }
      } catch (queueErr) {
        armFailure = queueErr;
        console.error(
          `[publications] enqueue failed for publication ${pub._id}; ` +
            `marking missed so the recovery sweep can adopt it.`,
          queueErr,
        );
      }

      if (armed && pub._id) {
        const preview = exactText || (variant?.text ? variant.text.slice(0, 160) : "Scheduled publication draft");
        emailService
          .sendNotification(
            "post_scheduled",
            {
              publicationId: pub._id,
              workspaceId,
              platform: pub.platform || "LinkedIn",
              scheduledAt: pub.scheduledAt ? pub.scheduledAt.toISOString() : new Date().toISOString(),
              timezone: pub.timezone,
              contentPreview: preview,
              manageUrl: `${process.env.NEXT_PUBLIC_APP_URL || "https://www.sociq.live"}/dashboard`,
            },
            { store },
          )
          .catch((err) => console.warn("[email] Post scheduled email error:", err));
      }

      if (!armed) {
        // Either the enqueue threw, or no branch matched because the row is
        // missing the timestamp that branch keys on. Both mean the same thing:
        // nothing will ever run this publication. Park it in `missed`, the
        // non-terminal state the recovery sweep adopts, instead of leaving it
        // looking healthy while being unreachable.
        const detail =
          armFailure !== null
            ? (armFailure as Error)?.message?.slice(0, 300) || "enqueue failed"
            : `no execution record could be created (deliveryMode=${pub.deliveryMode}, ` +
              `scheduledAt=${pub.scheduledAt ? "set" : "null"}, reminderAt=${pub.reminderAt ? "set" : "null"})`;
        try {
          await store.updatePublication(
            workspaceId,
            pub._id,
            {
              status: "missed",
              errorMessage:
                "[ENQUEUE_FAILED] Could not create the execution job. It will be retried by the scheduler.",
              metadata: {
                ...((pub.metadata as Record<string, unknown>) || {}),
                lastErrorCode: "ENQUEUE_FAILED",
                lastErrorMessage: detail,
              },
            },
            { expectedStatus: ["scheduled"] },
          );
          await store.saveActivity(workspaceId, {
            workspaceId,
            timestamp: new Date(),
            event: "publication_missed",
            postId: pub._id,
            metadata: { publicationId: pub._id, reason: "ENQUEUE_FAILED", detail },
          });
        } catch (markErr) {
          console.error(
            `[publications] could not mark publication ${pub._id} as missed:`,
            markErr,
          );
        }
      }
    }

    return Response.json({ success: true, publication: pub }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
