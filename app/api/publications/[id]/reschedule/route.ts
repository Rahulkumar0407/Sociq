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
import {
  assertValidTransition,
  DEFAULT_REMINDER_OFFSET_MINUTES,
} from "@/lib/publication/lifecycle";
import { canManagePublications } from "@/lib/publication/permissions";
import {
  assertScheduleIsFuture,
  normalizeScheduledAt,
  ScheduleTimeError,
} from "@/lib/publication/timezone";
import { enqueuePublishJob, enqueueReminderJob } from "@/lib/automation/queue";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
  platformErrorBody,
} from "@/lib/platformAvailability";
import { emailService } from "@/lib/email";

export const dynamic = "force-dynamic";

/** Statuses a schedule may still be moved from. A publication that has already
 *  started publishing, or reached a terminal state, cannot be rescheduled. */
const RESCHEDULABLE: string[] = ["scheduled", "approved", "missed", "ready_to_publish"];

export async function POST(
  req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await segmentData.params;
    if (!id) {
      return Response.json(
        { success: false, error: "Publication ID is required." },
        { status: 400 },
      );
    }

    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse(
        "Editor access is required to manage publications.",
      );
    }
    const workspaceId = workspace._id!;

    let body: { scheduledAt?: string; timezone?: string; reminderOffsetMinutes?: number };
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    if (!body?.scheduledAt) {
      return Response.json(
        { success: false, error: "scheduledAt is required for rescheduling." },
        { status: 400 },
      );
    }

    // §3: same timezone discipline as creation. A naive local value with no
    // zone is rejected rather than reinterpreted in the server's zone.
    const now = new Date();
    let instant: Date;
    let timezone: string;
    try {
      const resolved = normalizeScheduledAt(body.scheduledAt, body.timezone);
      assertScheduleIsFuture(resolved.instant, now);
      instant = resolved.instant;
      timezone = resolved.timezone;
    } catch (err) {
      const code = err instanceof ScheduleTimeError ? err.code : "INVALID_FORMAT";
      return Response.json(
        { success: false, error: (err as Error).message, code },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    const existing = await store.getPublicationById(workspaceId, id);
    if (!existing) {
      return Response.json(
        { success: false, error: "Publication not found in active workspace." },
        { status: 404 },
      );
    }

    // Never re-arm an inactive/unsupported platform. The publication record
    // stays untouched and the caller receives the shared controlled 422.
    try {
      enforcePlatformAvailable(existing.platform, "reschedule publication");
    } catch (platformError) {
      if (platformError instanceof PlatformAvailabilityError) {
        return Response.json(
          platformErrorBody(platformError),
          { status: platformError.httpStatus },
        );
      }
      throw platformError;
    }

    if (!RESCHEDULABLE.includes(existing.status)) {
      return Response.json(
        {
          success: false,
          error: `A publication in status '${existing.status}' cannot be rescheduled.`,
          code: "INVALID_TRANSITION",
        },
        { status: 409 },
      );
    }

    // P0 release safety: re-arming a blocked generation's execution record
    // would give the recovery sweep something to adopt. The execution guards
    // would still refuse at send time, but there is no reason to re-arm.
    try {
      const variant = existing.contentVariantId
        ? await store.getContentVariantById(workspaceId, existing.contentVariantId)
        : null;
      const parentContent = existing.contentId
        ? await store.getContentById(workspaceId, existing.contentId)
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
    } catch {
      // Lookup failure is not proof of a block; proceed to the state machine.
    }
    assertValidTransition(existing.status, "scheduled");

    const offsetMinutes = body.reminderOffsetMinutes ?? DEFAULT_REMINDER_OFFSET_MINUTES;
    const newReminderAt = new Date(instant.getTime() - Math.max(0, offsetMinutes) * 60_000);

    // Compare-and-set on the statuses we just validated, so a cancel or a
    // worker publish that lands mid-request is not silently overwritten. A
    // rejected CAS returns 409 rather than pretending the reschedule applied.
    const updated = await store.updatePublication(
      workspaceId,
      id,
      {
        status: "scheduled",
        scheduledAt: instant,
        timezone,
        reminderAt: newReminderAt,
        // Explicitly cleared. `undefined` is a NO-OP in updatePublication
        // (the field is only written when !== undefined), so the previous
        // ready_at survived a reschedule and left the publication looking
        // simultaneously rescheduled and ready.
        readyAt: null,
        // A reschedule invalidates any prior reconciliation: the operator is
        // saying "publish this at a different time", not "retry the ambiguous
        // one as-is".
        metadata: {
          ...((existing.metadata as Record<string, unknown>) || {}),
          needsReconciliation: false,
          lastErrorCode: null,
          lastErrorMessage: null,
        },
      },
      { expectedStatus: RESCHEDULABLE as never },
    );

    if (updated.occurrenceId) {
      const localDate = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(instant);
      await store.updateSlotOccurrence(workspaceId, updated.occurrenceId, {
        scheduledAt: instant,
        localDate,
        timezone,
        status: "scheduled",
        errorMessage: null,
      }).catch(() => {});
    }

    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: now,
      event: "publication_rescheduled",
      postId: updated._id,
      metadata: {
        publicationId: updated._id,
        platform: updated.platform,
        previousScheduledAt: existing.scheduledAt,
        scheduledAt: updated.scheduledAt,
        timezone,
        reminderAt: updated.reminderAt,
      },
    });

    // Move the EXISTING execution record rather than creating a second one, and
    // scope it to the job type that owns this publication's delivery.
    // Three defects fixed here:
    //   - unfiltered, this also dragged the REMINDER job to the new time,
    //     silently suppressing the reminder the user asked to keep;
    //   - for `assisted` publications the execution record IS the reminder
    //     job, so moving only `publish` re-armed nothing and the reminder
    //     still fired at the OLD time;
    //   - it only moved jobs that already existed. If the enqueue had failed
    //     (publication parked in `missed`) there was no job to move, and the
    //     update call succeeded vacuously (`moved` was always true unless the
    //     call threw), so the new time was never armed. The recovery sweep
    //     would eventually adopt it, but only at its OLD due time, so it could
    //     publish immediately.
    const ownedJobType = updated.deliveryMode === "assisted" ? "reminder" : "publish";
    const ownedRunAt = ownedJobType === "reminder" ? newReminderAt : instant;
    let moveError: unknown = null;
    try {
      await store.updateAutomationJobTiming(workspaceId, id, ownedRunAt, ownedJobType);
    } catch (err: unknown) {
      console.error(`[reschedule] failed to move ${ownedJobType} job for ${id}:`, err);
      moveError = err;
    }

    // Verify an execution record actually exists at the new time. A move over
    // zero rows succeeds silently, so the check — not the absence of an
    // exception — is what decides whether the schedule is armed.
    let armed = false;
    try {
      armed = await store.hasActiveJobForPublication(workspaceId, id, ownedJobType);
    } catch {
      armed = false;
    }

    if (!armed) {
      // No execution record survived: create exactly one at the new time
      // rather than leaving a schedule that may fire at the old one or never.
      try {
        if (ownedJobType === "publish") {
          await enqueuePublishJob(workspaceId, id, instant, store);
        } else {
          await enqueueReminderJob(workspaceId, id, newReminderAt, store);
        }
        armed = true;
      } catch (enqueueErr) {
        console.error(`[reschedule] failed to re-arm ${ownedJobType} job for ${id}:`, enqueueErr);
        moveError = moveError ?? enqueueErr;
      }
    }

    if (!armed) {
      // The publication and its job can now disagree. Park it as `missed` so
      // the recovery sweep re-arms it at the NEW time rather than leaving a
      // schedule that may fire at the old one.
      try {
        await store.updatePublication(
          workspaceId,
          id,
          {
            status: "missed",
            errorMessage:
              "[RESCHEDULE_JOB_SYNC_FAILED] The execution job was not re-timed; the scheduler will re-arm it.",
            metadata: {
              ...((updated.metadata as Record<string, unknown>) || {}),
              lastErrorCode: "RESCHEDULE_JOB_SYNC_FAILED",
            },
          },
          { expectedStatus: ["scheduled"] },
        );
      } catch (markErr) {
        console.error(`[reschedule] could not mark ${id} as missed:`, markErr);
      }
    }

    // Reschedule confirmation (awaited, best-effort). Only when the new time
    // is actually armed; a parked `missed` schedule must not claim success.
    if (armed) {
      await emailService
        .sendNotification(
          "post_scheduled",
          {
            publicationId: id,
            occurrenceId: updated.occurrenceId ?? undefined,
            workspaceId,
            platform: updated.platform || "LinkedIn",
            scheduledAt: instant.toISOString(),
            timezone,
            contentPreview: String((updated.metadata as any)?.customEditedText ?? ""),
            deliveryMode: updated.deliveryMode,
            manageUrl: `${process.env.NEXT_PUBLIC_APP_URL || "https://www.sociq.live"}/dashboard`,
          },
          { store },
        )
        .catch((err) => console.warn("[email] Reschedule email error:", err));
    }

    return Response.json({ success: true, publication: updated, jobRetimed: armed });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof PlatformAvailabilityError) {
      return Response.json(
        platformErrorBody(error),
        { status: error.httpStatus },
      );
    }
    // A compare-and-set rejection surfaces here as a plain Error.
    const message = (error as Error).message;
    const isCasConflict = message.includes("Refusing stale write") || message.includes("no row matched");
    return Response.json(
      { success: false, error: message, code: isCasConflict ? "CONFLICT" : "INVALID_REQUEST" },
      { status: isCasConflict ? 409 : 400 },
    );
  }
}
