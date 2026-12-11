import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { parseWritingPreferencesPatch } from "@/lib/db/writingPreferences";
import { canManagePublications } from "@/lib/publication/permissions";
import {
  assertScheduleIsFuture,
  isValidTimezone,
  normalizeScheduledAt,
  ScheduleTimeError,
  zonedWallClockToInstant,
} from "@/lib/publication/timezone";
import { enqueueAutonomousCycleJob } from "@/lib/automation/queue";
import { AIProviderRequiredError } from "@/lib/llm/errors";
import { resolveRequestUserLLMCredentials } from "@/lib/security/transientUserLlmCredentials";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
  platformErrorBody,
} from "@/lib/platformAvailability";
import type { SocialPlatform, WritingPreferences } from "@/lib/types";
import { emailService } from "@/lib/email";

export const dynamic = "force-dynamic";

function formatLocalDateInZone(instant: Date, timeZone: string): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(instant);
}

export async function POST(
  req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  try {
    const { id: topicId } = await segmentData.params;
    if (!topicId?.trim()) {
      return Response.json(
        { success: false, error: "Topic ID is required." },
        { status: 400 },
      );
    }

    const { user, workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Editor access is required to schedule topics.");
    }
    const workspaceId = workspace._id!;

    let body: {
      slotId?: string;
      localDate?: string;
      scheduledAt?: string;
      timezone?: string;
      authorizeGeneration?: unknown;
      authorizeAutoPublish?: unknown;
      replaceExisting?: unknown;
      platform?: SocialPlatform;
      writingPreferences?: unknown;
    };
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    if (typeof body?.authorizeGeneration !== "boolean") {
      return Response.json(
        { success: false, error: "authorizeGeneration must be an explicit boolean." },
        { status: 400 },
      );
    }
    if (typeof body?.authorizeAutoPublish !== "boolean") {
      return Response.json(
        { success: false, error: "authorizeAutoPublish must be an explicit boolean." },
        { status: 400 },
      );
    }
    if (body.authorizeAutoPublish && !body.authorizeGeneration) {
      return Response.json(
        {
          success: false,
          error: "authorizeAutoPublish cannot be true when authorizeGeneration is false.",
        },
        { status: 400 },
      );
    }

    const replaceExisting = body.replaceExisting === true;
    const platform: SocialPlatform = body.platform ?? "linkedin";
    try {
      enforcePlatformAvailable(platform, "schedule topic");
    } catch (platformErr) {
      if (platformErr instanceof PlatformAvailabilityError) {
        return Response.json(platformErrorBody(platformErr), {
          status: platformErr.httpStatus,
        });
      }
      throw platformErr;
    }

    let writingPreferencesOverride: Partial<WritingPreferences> | undefined;
    if (body.writingPreferences !== undefined) {
      const parsedPrefs = parseWritingPreferencesPatch(body.writingPreferences);
      if (!parsedPrefs.valid) {
        return Response.json(
          { success: false, error: parsedPrefs.error },
          { status: 400 },
        );
      }
      writingPreferencesOverride = parsedPrefs.patch;
    }

    const store = await ensureStore();
    await store.init();

    const agentState = await store.getAgentState(workspaceId);
    const now = new Date();
    let scheduledInstant: Date;
    let resolvedTimezone: string;
    let resolvedLocalDate: string;
    let resolvedSlotId: string | null = null;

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
          { success: false, error: "Schedule slot not found in active workspace.", code: "SLOT_NOT_FOUND" },
          { status: 404 },
        );
      }
      if (!slot.enabled) {
        return Response.json(
          { success: false, error: "Schedule slot is disabled.", code: "SLOT_DISABLED" },
          { status: 409 },
        );
      }
      resolvedTimezone = body.timezone || agentState.timezone || "Asia/Kolkata";
      if (!isValidTimezone(resolvedTimezone)) {
        return Response.json(
          { success: false, error: "Invalid IANA timezone.", code: "INVALID_TIMEZONE" },
          { status: 400 },
        );
      }
      const [y, m, d] = body.localDate.split("-").map(Number);
      const [hh, mm] = slot.localTime.split(":").map(Number);
      try {
        scheduledInstant = zonedWallClockToInstant(
          y,
          m,
          d,
          hh,
          mm,
          0,
          0,
          resolvedTimezone,
        ).instant;
        assertScheduleIsFuture(scheduledInstant, now);
      } catch (err) {
        const code = err instanceof ScheduleTimeError ? err.code : "INVALID_SCHEDULE_TIME";
        return Response.json(
          { success: false, error: (err as Error).message, code },
          { status: 400 },
        );
      }
      resolvedSlotId = slot._id;
      resolvedLocalDate = body.localDate;
    } else if (body.scheduledAt) {
      try {
        const resolved = normalizeScheduledAt(
          body.scheduledAt,
          body.timezone || agentState.timezone || "Asia/Kolkata",
        );
        assertScheduleIsFuture(resolved.instant, now);
        scheduledInstant = resolved.instant;
        resolvedTimezone = resolved.timezone;
        resolvedLocalDate = formatLocalDateInZone(scheduledInstant, resolvedTimezone);
      } catch (err) {
        const code = err instanceof ScheduleTimeError ? err.code : "INVALID_SCHEDULE_TIME";
        return Response.json(
          { success: false, error: (err as Error).message, code },
          { status: 400 },
        );
      }
    } else {
      return Response.json(
        { success: false, error: "Provide either (slotId + localDate) or (scheduledAt + timezone)." },
        { status: 400 },
      );
    }

    if (body.authorizeGeneration) {
      await resolveRequestUserLLMCredentials(req, user._id!, workspaceId);
    }

    const topic = await store.getTopicById(workspaceId, topicId);
    if (!topic) {
      return Response.json(
        { success: false, error: "Topic not found in active workspace.", code: "TOPIC_NOT_FOUND" },
        { status: 404 },
      );
    }
    if (["REJECTED", "DISMISSED", "PUBLISHED"].includes(topic.status)) {
      return Response.json(
        {
          success: false,
          error: `Topic in status '${topic.status}' cannot be scheduled.`,
          code: "TOPIC_NOT_SCHEDULABLE",
        },
        { status: 409 },
      );
    }

    let reservation;
    try {
      reservation = await store.reserveTopicForSchedule({
        workspaceId,
        topicId,
        slotId: resolvedSlotId,
        localDate: resolvedLocalDate,
        scheduledAt: scheduledInstant,
        timezone: resolvedTimezone,
        authorizeGeneration: body.authorizeGeneration,
        authorizeAutoPublish: body.authorizeAutoPublish,
        replaceExisting,
        platform,
        writingPreferencesOverride: writingPreferencesOverride ?? null,
      });
    } catch (err) {
      const msg = (err as Error)?.message || "Failed to reserve topic schedule.";
      if (msg.includes("TOPIC_NOT_FOUND")) {
        return Response.json({ success: false, error: "Topic not found.", code: "TOPIC_NOT_FOUND" }, { status: 404 });
      }
      if (msg.includes("SLOT_NOT_FOUND")) {
        return Response.json({ success: false, error: "Schedule slot not found.", code: "SLOT_NOT_FOUND" }, { status: 404 });
      }
      if (msg.includes("SLOT_DISABLED")) {
        return Response.json({ success: false, error: "Schedule slot is disabled.", code: "SLOT_DISABLED" }, { status: 409 });
      }
      throw err;
    }

    if (reservation.conflict) {
      let existingTitle: string | undefined;
      if (reservation.existing?.ideaId) {
        const existingTopic = await store.getTopicById(workspaceId, reservation.existing.ideaId);
        existingTitle = existingTopic?.title;
      }
      return Response.json(
        {
          success: false,
          code: reservation.conflictCode || "SLOT_OCCUPIED",
          error:
            reservation.conflictCode === "IDEA_ALREADY_RESERVED"
              ? "This idea is already reserved for another scheduled slot."
              : reservation.conflictCode === "PUBLISH_IN_PROGRESS"
                ? "The occupying slot is currently publishing or reconciling and cannot be replaced."
                : "The selected time slot is already occupied. Pass replaceExisting: true to replace it.",
          existing: {
            ...reservation.existing,
            topicTitle: existingTitle,
          },
        },
        { status: 409 },
      );
    }

    let preparationJobId: string | undefined;
    if (body.authorizeGeneration && reservation.occurrenceId) {
      const job = await enqueueAutonomousCycleJob(workspaceId, now, {
        force: true,
        customStore: store,
        payload: {
          triggeredBy: "manual_topic_schedule",
          triggeredByUserId: user._id,
          origin: "user_selected",
          occurrenceId: reservation.occurrenceId,
          topicId,
          scheduledAt: scheduledInstant.toISOString(),
          timezone: resolvedTimezone,
          authorizeGeneration: true,
          authorizeAutoPublish: body.authorizeAutoPublish,
          ...(writingPreferencesOverride ? { writingPreferencesOverride } : {}),
        },
      });
      preparationJobId = job._id;
    }

    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: now,
      event: "publication_scheduled",
      topicTitle: topic.title,
      topicUrl: topic.url,
      metadata: {
        origin: "user_selected",
        occurrenceId: reservation.occurrenceId,
        topicId,
        slotId: resolvedSlotId,
        localDate: resolvedLocalDate,
        scheduledAt: scheduledInstant.toISOString(),
        timezone: resolvedTimezone,
        authorizeGeneration: body.authorizeGeneration,
        authorizeAutoPublish: body.authorizeAutoPublish,
        replacedOccurrenceId: reservation.replacedOccurrenceId,
        preparationJobId,
      },
    });

    // Scheduling confirmation email (awaited; service never throws into the
    // caller). This path previously sent no email at all — only
    // POST /api/publications did. Keyed by occurrence+instant in the ledger.
    await emailService
      .sendNotification(
        "post_scheduled",
        {
          occurrenceId: reservation.occurrenceId,
          workspaceId,
          platform,
          scheduledAt: scheduledInstant.toISOString(),
          timezone: resolvedTimezone,
          contentPreview: topic.title,
          deliveryMode: body.authorizeAutoPublish ? "api" : "assisted",
          manageUrl: `${process.env.NEXT_PUBLIC_APP_URL || "https://www.sociq.live"}/dashboard`,
        },
        { store },
      )
      .catch((err) => console.warn("[email] Topic scheduled email error:", err));

    return Response.json(
      {
        success: true,
        occurrence: {
          id: reservation.occurrenceId,
          workspaceId,
          slotId: resolvedSlotId,
          localDate: resolvedLocalDate,
          scheduledAt: scheduledInstant.toISOString(),
          timezone: resolvedTimezone,
          platform,
          origin: "user_selected",
          status: reservation.status,
          ideaId: topicId,
          authorizeGeneration: body.authorizeGeneration,
          authorizeAutoPublish: body.authorizeAutoPublish,
        },
        preparationJobId,
        replacedOccurrenceId: reservation.replacedOccurrenceId,
        replacedPublicationId: reservation.replacedPublicationId,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof AIProviderRequiredError) {
      return Response.json(
        {
          success: false,
          code: "AI_PROVIDER_REQUIRED",
          errorCode: "AI_PROVIDER_REQUIRED",
          error: error.message,
        },
        { status: 422 },
      );
    }
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
