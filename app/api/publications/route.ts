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
import {
  canManagePublications,
  sanitizePublicationMetadata,
} from "@/lib/publication/permissions";
import { resolveSchedule, ScheduleTimeError } from "@/lib/publication/timezone";
import { enqueuePublishJob, enqueueReminderJob } from "@/lib/automation/queue";
import type {
  IContent,
  IPublication,
  ITopic,
  PublicationStatus,
  SocialPlatform,
} from "@/lib/types";
import { emailService } from "@/lib/email";
import { assessPublishEligibility } from "@/lib/publication/eligibility";
import { safeParsePublicationPayload } from "@/lib/content/schemas";
import { buildGenerationProvenance, readGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import { getPublisher } from "@/lib/publishing/registry";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
  platformErrorBody,
} from "@/lib/platformAvailability";

export const dynamic = "force-dynamic";

/**
 * Single server-side platform gate for publication writes. Returns a ready
 * controlled 422 response for inactive/unsupported platforms, or null when
 * the platform is active. Never throws a raw 500 for a coming-soon platform.
 */
function platformRejection(platform: string | null | undefined): Response | null {
  try {
    enforcePlatformAvailable(platform, "schedule or publish content");
    return null;
  } catch (err) {
    if (err instanceof PlatformAvailabilityError) {
      return Response.json(platformErrorBody(err), { status: err.httpStatus });
    }
    throw err;
  }
}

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
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse(
        "Editor access is required to manage publications.",
      );
    }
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
      title?: string;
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

    const payloadCheck = safeParsePublicationPayload(body);
    if (!payloadCheck.success) {
      return Response.json(
        { success: false, error: "Invalid publication payload." },
        { status: 400 },
      );
    }
    body = payloadCheck.data as typeof body;

    // Guard the explicit body platform BEFORE any content/variant row exists.
    // A direct text-driven creation builds those rows below, so checking only
    // the final resolved platform would be too late.
    const earlyRejection = platformRejection(body.platform);
    if (earlyRejection) return earlyRejection;

    const store = await ensureStore();
    await store.init();

    const exactText = (body.customText ?? body.text ?? "").trim();
    let variantId = body.contentVariantId;
    let contentId = body.contentId;
    let variant: any = null;
    let parentContent: IContent | null = null;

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
        const resolvedParent = variant.contentId
          ? await store.getContentById(workspaceId, variant.contentId)
          : contentId
            ? await store.getContentById(workspaceId, contentId)
            : null;
        parentContent = resolvedParent ?? null;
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
      // If user provided modified/exact text, persist it directly to the
      // variant AND record that a human wrote the change. Without the
      // provenance stamp the old model validation would either be trusted
      // against text it never saw, or an edited template would masquerade as
      // model output.
      if (exactText && exactText !== variant.text) {
        const existingProvenance = readGenerationProvenance(parentContent, variant);
        const wasDeterministic =
          existingProvenance?.origin === "deterministic" ||
          existingProvenance?.fallbackOrigin === "deterministic" ||
          (parentContent?.metadata?.generation as any)?.origin === "deterministic";

        const editedGeneration = buildGenerationProvenance({
          origin: wasDeterministic ? "deterministic" : "user-edit",
          fallbackOrigin: wasDeterministic ? "deterministic" : undefined,
          validated: false,
          validator: wasDeterministic ? "deterministic-template-edit" : "human-edit",
          textSha256: sha256Text(exactText),
        });
        variant = await store.updateContentVariant(workspaceId, variant._id!, {
          text: exactText,
          characterCount: exactText.length,
          metadata: {
            ...(variant.metadata ?? {}),
            generation: editedGeneration,
          },
        });
      }
    } else if (exactText && body.platform) {
      // Direct creation with exact text without re-calling any LLM.
      // This is human-authored text: record that explicitly rather than
      // letting it inherit an absent/unknown provenance.
      const userGeneration = buildGenerationProvenance({
        origin: "user",
        validated: false,
        validator: "user-authored",
        textSha256: sha256Text(exactText),
      });
      const cleanTitle = (body.title || (body.idea ? body.idea.split("\n")[0] : exactText.slice(0, 80))).trim();
      const content = await store.createContent(workspaceId, {
        workspaceId,
        title: cleanTitle,
        canonicalText: exactText,
        status: "ready",
        metadata: { generation: userGeneration },
      });
      contentId = content._id!;
      parentContent = content;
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
        metadata: { toneScore: 10, generation: userGeneration },
      });
      variantId = variant._id!;
    } else {
      return Response.json(
        { success: false, error: "contentVariantId or post text is required." },
        { status: 400 },
      );
    }

    const platform = body.platform || variant.platform;
    // Guard the variant-derived platform as well: a legacy/stale X or
    // Instagram variant id must not become an active publication.
    const resolvedRejection = platformRejection(platform);
    if (resolvedRejection) return resolvedRejection;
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

    // Generation/evidence eligibility is checked BEFORE the publication row
    // and its automation job exist. The dispatcher re-checks immediately
    // before a publisher is called, so a stale or forged client cannot arm an
    // ineligible send.
    if (deliveryMode === "api") {
      let idea = null;
      try {
        idea = parentContent?.ideaId
          ? await store.getContentIdeaById(workspaceId, parentContent.ideaId)
          : null;
      } catch {
        idea = null;
      }
      let linkedTopic: ITopic | null = null;
      if (idea?.sourceTopicId) {
        try {
          const topics = await store.getTopics(workspaceId);
          linkedTopic =
            topics.find((t) => t._id === idea!.sourceTopicId) ?? null;
        } catch {
          linkedTopic = null;
        }
      }
      const eligibility = assessPublishEligibility({
        publication: {
          platform,
          deliveryMode,
          contentId,
          contentVariantId: variantId ?? variant?._id ?? "",
        },
        content: parentContent,
        variant,
        idea,
        linkedTopic,
        text: exactText || variant?.text || "",
        platformMethodSupported:
          getPublisher(platform, "api").deliveryMode === "api",
      });
      if (!eligibility.eligible) {
        return Response.json(
          {
            success: false,
            error: eligibility.message,
            code: eligibility.code,
            stage: eligibility.stage,
            generation: eligibility.generation,
            trend: eligibility.trend,
          },
          { status: 422 },
        );
      }
    }

    // §6 EXACTLY ONE EXECUTION RECORD & ACCOUNT-LEVEL DEDUPLICATION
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

      // Check cross-workspace duplicate for the same connected account
      if (typeof store.findActiveDuplicateForAccount === "function") {
        let targetAccount = null;
        if (socialAccountId) {
          targetAccount = await store.getSocialAccount(workspaceId, socialAccountId).catch(() => null);
        } else {
          const accs = await store.listSocialAccounts(workspaceId).catch(() => []);
          targetAccount = accs.find((a: any) => a.platform === platform && a.isActive) || accs.find((a: any) => a.platform === platform);
        }

        if (targetAccount && (targetAccount.accountId || targetAccount.accountHandle)) {
          const textHash = sha256Text(exactText);
          const accountDuplicate = await store.findActiveDuplicateForAccount({
            platform,
            accountId: targetAccount.accountId,
            accountHandle: targetAccount.accountHandle,
            exactText,
            textSha256: textHash,
          });
          if (accountDuplicate) {
            return Response.json(
              {
                success: false,
                error: "This connected social account already has an identical active or recently published post across your workspaces.",
                code: "ACCOUNT_DUPLICATE_PUBLICATION",
                publicationId: accountDuplicate._id,
              },
              { status: 409 },
            );
          }
        }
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
        // Client metadata is sanitized first: provider proof (permalink,
        // externalPostUrn, verified), reconciliation flags and worker error
        // codes are server-owned and must never arrive from the request. The
        // server fields below are applied after and always win.
        ...sanitizePublicationMetadata(body.metadata),
        title: body.title || parentContent?.title,
        customEditedText: exactText || undefined,
        textSha256: exactText ? sha256Text(exactText) : undefined,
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
        // `deliveryMode` is a template-level hint consumed by
        // `PostScheduledEmailPayload` so the copy can distinguish "we will post
        // this" (api) from "we will remind you" (assisted). It is passed as a
        // runtime field on an unannotated payload: the shared notification
        // contract stays unchanged and the call below still checks the payload
        // against `PostScheduledPayload`.
        const scheduledEmailPayload = {
          publicationId: pub._id,
          workspaceId,
          platform: pub.platform || "LinkedIn",
          scheduledAt: pub.scheduledAt ? pub.scheduledAt.toISOString() : new Date().toISOString(),
          timezone: pub.timezone,
          contentPreview: preview,
          deliveryMode: pub.deliveryMode,
          manageUrl: `${process.env.NEXT_PUBLIC_APP_URL || "https://www.sociq.live"}/dashboard`,
        };
        // Awaited (not fire-and-forget): on serverless the function may freeze
        // as soon as the response is sent, dropping an in-flight email. The
        // service never throws into the caller, and the catch keeps the
        // scheduling outcome independent of email health either way.
        await emailService
          .sendNotification("post_scheduled", scheduledEmailPayload, { store })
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
    if (error instanceof PlatformAvailabilityError) {
      return Response.json(
        platformErrorBody(error),
        { status: error.httpStatus },
      );
    }
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
