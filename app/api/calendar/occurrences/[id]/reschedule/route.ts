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
import { canManagePublications } from "@/lib/publication/permissions";
import {
  assertScheduleIsFuture,
  isValidTimezone,
  normalizeScheduledAt,
  ScheduleTimeError,
  zonedWallClockToInstant,
} from "@/lib/publication/timezone";
import {
  assertValidTransition,
  DEFAULT_REMINDER_OFFSET_MINUTES,
} from "@/lib/publication/lifecycle";
import { enqueuePublishJob, enqueueReminderJob } from "@/lib/automation/queue";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
  platformErrorBody,
} from "@/lib/platformAvailability";
import { emailService } from "@/lib/email";

export const dynamic = "force-dynamic";

const NON_RESCHEDULABLE_OCCURRENCE = new Set([
  "publishing",
  "needs_reconciliation",
  "needs_attention",
  "published",
  "cancelled",
]);

function formatLocalDateInZone(instant: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(instant);
  } catch {
    return instant.toISOString().slice(0, 10);
  }
}

export async function POST(
  req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  try {
    const { id: occurrenceId } = await segmentData.params;
    if (!occurrenceId?.trim()) {
      return Response.json(
        { success: false, error: "Occurrence ID is required." },
        { status: 400 },
      );
    }

    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Editor access is required to reschedule items.");
    }
    const workspaceId = workspace._id!;

    let body: {
      scheduledAt?: string;
      timezone?: string;
      slotId?: string;
      localDate?: string;
      reminderOffsetMinutes?: number;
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

    const occ = await store.getSlotOccurrenceById(workspaceId, occurrenceId);
    if (!occ) {
      return Response.json(
        { success: false, error: "Scheduled occurrence not found in active workspace." },
        { status: 404 },
      );
    }

    if (NON_RESCHEDULABLE_OCCURRENCE.has(occ.status)) {
      return Response.json(
        {
          success: false,
          error: `An occurrence in status '${occ.status}' cannot be rescheduled.`,
          code:
            occ.status === "publishing"
              ? "PUBLISH_IN_PROGRESS"
              : occ.status === "needs_reconciliation" || occ.status === "needs_attention"
                ? "NEEDS_RECONCILIATION"
                : "INVALID_TRANSITION",
        },
        { status: 409 },
      );
    }

    try {
      enforcePlatformAvailable(occ.platform, "reschedule occurrence");
    } catch (platformErr) {
      if (platformErr instanceof PlatformAvailabilityError) {
        return Response.json(platformErrorBody(platformErr), {
          status: platformErr.httpStatus,
        });
      }
      throw platformErr;
    }

    const agentState = await store.getAgentState(workspaceId);
    const now = new Date();
    let instant: Date;
    let timezone: string;
    let localDate: string;
    let newSlotId: string | null = occ.slotId ?? null;
    let leadMinutes = 30;

    if (body.slotId) {
      if (!body.localDate || !/^\d{4}-\d{2}-\d{2}$/.test(body.localDate)) {
        return Response.json(
          { success: false, error: "localDate (YYYY-MM-DD) is required when slotId is provided." },
          { status: 400 },
        );
      }
      const slots = await store.listScheduleSlots(workspaceId);
      const slot = slots.find((s) => s._id === body.slotId);
      if (!slot) {
        return Response.json(
          { success: false, error: "Schedule slot not found.", code: "SLOT_NOT_FOUND" },
          { status: 404 },
        );
      }
      if (!slot.enabled) {
        return Response.json(
          { success: false, error: "Schedule slot is disabled.", code: "SLOT_DISABLED" },
          { status: 409 },
        );
      }
      timezone = body.timezone || occ.timezone || agentState.timezone || "Asia/Kolkata";
      if (!isValidTimezone(timezone)) {
        return Response.json(
          { success: false, error: "Invalid IANA timezone.", code: "INVALID_TIMEZONE" },
          { status: 400 },
        );
      }
      const [y, m, d] = body.localDate.split("-").map(Number);
      const [hh, mm] = slot.localTime.split(":").map(Number);
      try {
        instant = zonedWallClockToInstant(y, m, d, hh, mm, 0, 0, timezone).instant;
        assertScheduleIsFuture(instant, now);
      } catch (err) {
        const code = err instanceof ScheduleTimeError ? err.code : "INVALID_FORMAT";
        return Response.json(
          { success: false, error: (err as Error).message, code },
          { status: 400 },
        );
      }
      newSlotId = slot._id;
      localDate = body.localDate;
      leadMinutes = slot.preparationLeadMinutes ?? 30;
    } else if (body.scheduledAt) {
      try {
        const resolved = normalizeScheduledAt(
          body.scheduledAt,
          body.timezone || occ.timezone || agentState.timezone || "Asia/Kolkata",
        );
        assertScheduleIsFuture(resolved.instant, now);
        instant = resolved.instant;
        timezone = resolved.timezone;
        localDate = formatLocalDateInZone(instant, timezone);
        newSlotId = null;
      } catch (err) {
        const code = err instanceof ScheduleTimeError ? err.code : "INVALID_FORMAT";
        return Response.json(
          { success: false, error: (err as Error).message, code },
          { status: 400 },
        );
      }
    } else {
      return Response.json(
        { success: false, error: "Provide scheduledAt or (slotId + localDate) for rescheduling." },
        { status: 400 },
      );
    }

    const linkedPub = occ.publicationId
      ? await store.getPublicationById(workspaceId, occ.publicationId)
      : null;

    if (linkedPub) {
      if (linkedPub.status === "publishing" || linkedPub.status === "reconciling") {
        return Response.json(
          {
            success: false,
            error: "Linked publication is currently dispatching or reconciling and cannot be rescheduled.",
            code:
              linkedPub.status === "publishing"
                ? "PUBLISH_IN_PROGRESS"
                : "NEEDS_RECONCILIATION",
          },
          { status: 409 },
        );
      }
      if (!["scheduled", "approved", "missed", "ready_to_publish", "draft"].includes(linkedPub.status)) {
        return Response.json(
          {
            success: false,
            error: `Linked publication in status '${linkedPub.status}' cannot be rescheduled.`,
            code: "INVALID_TRANSITION",
          },
          { status: 409 },
        );
      }

      const variant = linkedPub.contentVariantId
        ? await store.getContentVariantById(workspaceId, linkedPub.contentVariantId)
        : null;
      const parentContent = linkedPub.contentId
        ? await store.getContentById(workspaceId, linkedPub.contentId)
        : variant?.contentId
          ? await store.getContentById(workspaceId, variant.contentId)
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

      const targetPubStatus = linkedPub.status === "draft" ? "draft" : "scheduled";
      if (linkedPub.status !== targetPubStatus) {
        assertValidTransition(linkedPub.status, targetPubStatus);
      }

      const reminderOffset = body.reminderOffsetMinutes ?? DEFAULT_REMINDER_OFFSET_MINUTES;
      const reminderAt =
        linkedPub.deliveryMode === "assisted"
          ? new Date(instant.getTime() - reminderOffset * 60_000)
          : undefined;

      await store.updatePublication(
        workspaceId,
        linkedPub._id!,
        {
          scheduledAt: instant,
          timezone,
          status: targetPubStatus,
          ...(reminderAt ? { reminderAt } : {}),
          readyAt: null,
          errorMessage: null,
        },
        { expectedStatus: [linkedPub.status] },
      );

      if (targetPubStatus === "scheduled") {
        if (linkedPub.deliveryMode === "api") {
          const hasPublish = await store.hasActiveJobForPublication(workspaceId, linkedPub._id!, "publish");
          if (hasPublish) {
            await store.updateAutomationJobTiming(workspaceId, linkedPub._id!, instant, "publish");
          } else {
            await enqueuePublishJob(workspaceId, linkedPub._id!, instant, store);
          }
        } else if (reminderAt) {
          const hasReminder = await store.hasActiveJobForPublication(workspaceId, linkedPub._id!, "reminder");
          if (hasReminder) {
            await store.updateAutomationJobTiming(workspaceId, linkedPub._id!, reminderAt, "reminder");
          } else {
            await enqueueReminderJob(workspaceId, linkedPub._id!, reminderAt, store);
          }
        }
      }
    }

    const preparationAt = new Date(instant.getTime() - leadMinutes * 60_000);
    const updatedOcc = await store.updateSlotOccurrence(workspaceId, occurrenceId, {
      slotId: newSlotId,
      localDate,
      scheduledAt: instant,
      preparationAt,
      timezone,
      status: occ.status === "missed" ? "planned" : occ.status,
      errorMessage: null,
    });

    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: now,
      event: "publication_rescheduled",
      postId: linkedPub?._id,
      metadata: {
        occurrenceId,
        publicationId: linkedPub?._id,
        previousScheduledAt: occ.scheduledAt,
        newScheduledAt: instant.toISOString(),
        timezone,
      },
    });

    // Reschedule confirmation (awaited, best-effort; service never throws).
    await emailService
      .sendNotification(
        "post_scheduled",
        {
          publicationId: linkedPub?._id,
          occurrenceId,
          workspaceId,
          platform: linkedPub?.platform || "LinkedIn",
          scheduledAt: instant.toISOString(),
          timezone,
          contentPreview: String((linkedPub?.metadata as any)?.customEditedText ?? ""),
          deliveryMode: linkedPub?.deliveryMode,
          manageUrl: `${process.env.NEXT_PUBLIC_APP_URL || "https://www.sociq.live"}/dashboard`,
        },
        { store },
      )
      .catch((err) => console.warn("[email] Calendar reschedule email error:", err));

    return Response.json({
      success: true,
      occurrence: updatedOcc,
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
