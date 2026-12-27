import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import {
  normalizeWritingPreferences,
  parseWritingPreferencesPatch,
} from "@/lib/db/writingPreferences";
import { canManagePublications } from "@/lib/publication/permissions";
import {
  computeEarliestNextMultiSlot,
  computeNextScheduledOccurrences,
} from "@/lib/publication/scheduleSlots";
import { AIProviderRequiredError } from "@/lib/llm/errors";
import { resolveRequestUserLLMCredentials } from "@/lib/security/transientUserLlmCredentials";
import type { AutomationMode, PostingFrequency, WritingPreferences } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    const stats = await store.getAutomationStats(workspaceId);
    return Response.json({ success: true, stats });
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
    const { user, workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership?.role)) {
      return forbiddenResponse();
    }
    const workspaceId = workspace._id!;

    let body: {
      mode?: AutomationMode;
      intervalMinutes?: number;
      dailyDiscoveryEnabled?: boolean;
      dailyDiscoveryTime?: string;
      autoPublishEnabled?: boolean;
      publishingConsent?: boolean;
      allowRejectedIdeas?: boolean;
      postingTime?: string;
      postingTimes?: string[];
      writingPreferences?: unknown;
      timezone?: string;
      postingFrequency?: PostingFrequency;
      enabled?: boolean;
    };
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    if (body?.mode !== undefined && !["autonomous", "manual"].includes(body.mode)) {
      return Response.json(
        { success: false, error: "Mode must be 'autonomous' or 'manual'." },
        { status: 400 },
      );
    }
    if (
      body?.dailyDiscoveryTime !== undefined &&
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.dailyDiscoveryTime)
    ) {
      return Response.json(
        { success: false, error: "dailyDiscoveryTime must be HH:mm in 24-hour format." },
        { status: 400 },
      );
    }
    if (body?.postingTime !== undefined && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.postingTime)) {
      return Response.json(
        { success: false, error: "postingTime must be HH:mm in 24-hour format." },
        { status: 400 },
      );
    }
    if (body?.postingTimes !== undefined) {
      if (!Array.isArray(body.postingTimes) || body.postingTimes.length === 0 || body.postingTimes.length > 5) {
        return Response.json({ success: false, error: "postingTimes must be an array of 1-5 HH:mm times." }, { status: 400 });
      }
      body.postingTimes = [...body.postingTimes].sort();
      const uniq = new Set(body.postingTimes);
      if (uniq.size !== body.postingTimes.length) {
        return Response.json({ success: false, error: "Duplicate posting times are not allowed." }, { status: 400 });
      }
      for (const t of body.postingTimes) {
        if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)) {
          return Response.json({ success: false, error: "postingTimes must be HH:mm in 24-hour format." }, { status: 400 });
        }
      }
    }
    if (
      body?.postingFrequency !== undefined &&
      !["daily", "weekdays", "three_per_week"].includes(body.postingFrequency)
    ) {
      return Response.json(
        { success: false, error: "postingFrequency must be daily, weekdays, or three_per_week." },
        { status: 400 },
      );
    }
    if (body?.timezone !== undefined) {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: body.timezone }).format(new Date());
      } catch {
        return Response.json(
          { success: false, error: "Invalid IANA timezone." },
          { status: 400 },
        );
      }
    }

    let writingPrefsPatch: Partial<WritingPreferences> | undefined;
    if (body?.writingPreferences !== undefined) {
      const parsedPrefs = parseWritingPreferencesPatch(body.writingPreferences);
      if (!parsedPrefs.valid) {
        return Response.json(
          { success: false, error: parsedPrefs.error },
          { status: 400 },
        );
      }
      writingPrefsPatch = parsedPrefs.patch;
    }

    // BYOK gate: enabling AI-powered auto-discovery or autonomous auto-drafts
    // requires usable user AI credentials; non-AI scheduling/consent remains intact.
    if (body.mode === "autonomous" || body.dailyDiscoveryEnabled === true) {
      await resolveRequestUserLLMCredentials(req, user._id!, workspaceId);
    }

    const store = await ensureStore();
    await store.init();

    const previousState = await store.getAgentState(workspaceId);
    const mergedWritingPreferences = writingPrefsPatch
      ? normalizeWritingPreferences(writingPrefsPatch, previousState.writingPreferences)
      : undefined;

    const updatedState = await store.setWorkspaceAutomationPreferences(workspaceId, {
      mode: body.mode,
      intervalMinutes: body.intervalMinutes,
      dailyDiscoveryEnabled: body.dailyDiscoveryEnabled,
      dailyDiscoveryTime: body.dailyDiscoveryTime,
      autoPublishEnabled: body.autoPublishEnabled,
      publishingConsent: body.publishingConsent,
      allowRejectedIdeas: body.allowRejectedIdeas,
      postingTime: body.postingTime ?? body.postingTimes?.[0],
      postingTimes: body.postingTimes,
      writingPreferences: mergedWritingPreferences,
      timezone: body.timezone,
      postingFrequency: body.postingFrequency,
    });

    const scheduleChanged =
      (body.postingTime !== undefined && body.postingTime !== previousState.postingTime) ||
      (body.postingTimes !== undefined && JSON.stringify(body.postingTimes) !== JSON.stringify(previousState.postingTimes)) ||
      (body.timezone !== undefined && body.timezone !== previousState.timezone) ||
      (body.postingFrequency !== undefined &&
        body.postingFrequency !== previousState.postingFrequency) ||
      (body.mode !== undefined && body.mode !== previousState.automationMode) ||
      (body.autoPublishEnabled !== undefined && body.autoPublishEnabled !== previousState.autoPublishEnabled) ||
      body.enabled !== undefined;

    const targetTimes =
      updatedState.postingTimes && updatedState.postingTimes.length > 0
        ? updatedState.postingTimes
        : [updatedState.postingTime || "09:00"];
    const targetTz = updatedState.timezone || "Asia/Kolkata";
    const targetFreq = updatedState.postingFrequency || "daily";
    const slotsEnabled =
      body.enabled !== undefined
        ? Boolean(body.enabled)
        : updatedState.automationMode === "autonomous" && updatedState.autoPublishEnabled === true;

    const scheduleSlots = scheduleChanged
      ? await store.syncScheduleSlots(workspaceId, {
          times: targetTimes,
          frequency: targetFreq,
          enabled: slotsEnabled,
        })
      : await store.listScheduleSlots(workspaceId);

    // Phase 2.4: atomic mutation + invalidation (single transaction).
    if (scheduleChanged) {
      try {
        await store.updateAgentStateScheduling(workspaceId, {
          postingTimes: updatedState.postingTimes,
          postingTime: updatedState.postingTime,
          postingFrequency: updatedState.postingFrequency,
          timezone: updatedState.timezone,
          automationMode: updatedState.automationMode,
          autoPublishEnabled: updatedState.autoPublishEnabled,
          publishingConsent: updatedState.publishingConsent,
        });
      } catch {
        // Best-effort; RPC treats NULL as due, so reconciliation still runs.
      }
    }

    let rescheduledPublications = 0;
    if (scheduleChanged) {
      const now = new Date();

      const scheduledPubs = await store.listPublications(workspaceId, {
        status: "scheduled",
      });
      const futureAutopilotPubs = scheduledPubs
        .filter((pub) => {
          const meta = pub.metadata as Record<string, unknown> | undefined;
          return (
            meta?.source === "autopilot" &&
            pub._id &&
            pub.scheduledAt &&
            new Date(pub.scheduledAt).getTime() > now.getTime()
          );
        })
        .sort(
          (a, b) =>
            new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime(),
        );

      let cursor = now;
      for (const pub of futureAutopilotPubs) {
        const { scheduledAt: nextSlot } = computeEarliestNextMultiSlot(
          cursor,
          targetTimes,
          targetTz,
          targetFreq,
        );
        cursor = new Date(nextSlot.getTime() + 60_000);
        try {
          await store.updatePublication(
            workspaceId,
            pub._id!,
            { scheduledAt: nextSlot, timezone: targetTz },
            { expectedStatus: "scheduled" },
          );
          if (pub.occurrenceId) {
            const localDate = new Intl.DateTimeFormat("en-CA", {
              timeZone: targetTz,
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).format(nextSlot);
            await store.updateSlotOccurrence(workspaceId, pub.occurrenceId, {
              scheduledAt: nextSlot,
              localDate,
              timezone: targetTz,
            }).catch(() => {});
          }
          if (pub.deliveryMode === "api") {
            await store.updateAutomationJobTiming(
              workspaceId,
              pub._id!,
              nextSlot,
              "publish",
            );
          }
          rescheduledPublications++;
        } catch {
          // Skip publications that transitioned out of scheduled concurrently.
        }
      }
    }

    // Near-term posting-time change: trigger preparation promptly when the new
    // slot is approaching and no eligible publication exists. Runs the same
    // sweep the Cloudflare Worker invokes, so manual settings changes do not
    // wait for the next scheduler tick.
    let preparationTriggered = 0;
    if (scheduleChanged && updatedState.automationMode === "autonomous" &&
        updatedState.autoPublishEnabled === true && updatedState.publishingConsent === true) {
      try {
        const { runPublicationPreparationSweep } = await import("@/lib/automation/runAutonomousCycle");
        const sweepResult = await runPublicationPreparationSweep(store, new Date(), { workspaceId });
        preparationTriggered = sweepResult.prepared;
        // Settings persistence must not trigger unrelated queued content execution.
        // Preparation jobs are left for the scheduler/worker to process.
      } catch (err) {
        console.warn("[settings] preparation sweep failed:", (err as Error)?.message);
      }
    }

    const nextScheduledOccurrences = computeNextScheduledOccurrences({
      slots: scheduleSlots,
      timezone: targetTz,
      frequency: targetFreq,
    });

    return Response.json({
      success: true,
      automationMode: updatedState.automationMode,
      automationIntervalMinutes: updatedState.automationIntervalMinutes,
      dailyDiscoveryEnabled: updatedState.dailyDiscoveryEnabled ?? true,
      dailyDiscoveryTime: updatedState.dailyDiscoveryTime ?? "00:00",
      autoPublishEnabled: updatedState.autoPublishEnabled ?? false,
      publishingConsent: updatedState.publishingConsent ?? false,
      postingTime: targetTimes[0] ?? "09:00",
      postingTimes: targetTimes,
      writingPreferences: normalizeWritingPreferences(updatedState.writingPreferences),
      timezone: targetTz,
      postingFrequency: targetFreq,
      scheduleSlots,
      nextScheduledOccurrences,
      rescheduledPublications,
      preparationTriggered,
    });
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
