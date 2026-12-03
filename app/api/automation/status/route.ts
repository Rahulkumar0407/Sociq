import { NextRequest } from "next/server";
import { computeNextPostingSlot } from "@/lib/agent/pipeline";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { canManagePublications } from "@/lib/publication/permissions";
import { AIProviderRequiredError } from "@/lib/llm/errors";
import { requireUsableUserLLMCredentials } from "@/lib/security/userLlmCredentials";
import type { AutomationMode, PostingFrequency } from "@/lib/types";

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
      writingPreferences?: { englishComplexity?: "simple" | "advanced"; useEmojis?: boolean; highlightImportant?: boolean; includeHashtags?: boolean };
      timezone?: string;
      postingFrequency?: PostingFrequency;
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
      body.postingTimes = [...body.postingTimes].sort();
      if (!Array.isArray(body.postingTimes) || body.postingTimes.length === 0 || body.postingTimes.length > 5) {
        return Response.json({ success: false, error: "postingTimes must be an array of 1-5 HH:mm times." }, { status: 400 });
      }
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

    // BYOK gate: enabling AI-powered auto-discovery or autonomous auto-drafts
    // requires usable user AI credentials; non-AI scheduling/consent remains intact.
    if (body.mode === "autonomous" || body.dailyDiscoveryEnabled === true) {
      await requireUsableUserLLMCredentials(user._id!, workspaceId);
    }

    const store = await ensureStore();
    await store.init();

    const previousState = await store.getAgentState(workspaceId);
    const updatedState = await store.setWorkspaceAutomationPreferences(workspaceId, {
      mode: body.mode,
      intervalMinutes: body.intervalMinutes,
      dailyDiscoveryEnabled: body.dailyDiscoveryEnabled,
      dailyDiscoveryTime: body.dailyDiscoveryTime,
      autoPublishEnabled: body.autoPublishEnabled,
      publishingConsent: body.publishingConsent,
      allowRejectedIdeas: body.allowRejectedIdeas,
      postingTime: body.postingTime,
      postingTimes: body.postingTimes,
      writingPreferences: body.writingPreferences,
      timezone: body.timezone,
      postingFrequency: body.postingFrequency,
    });

    const scheduleChanged =
      (body.postingTime !== undefined && body.postingTime !== previousState.postingTime) ||
      (body.postingTimes !== undefined && JSON.stringify(body.postingTimes) !== JSON.stringify(previousState.postingTimes)) ||
      (body.timezone !== undefined && body.timezone !== previousState.timezone) ||
      (body.postingFrequency !== undefined &&
        body.postingFrequency !== previousState.postingFrequency);

    let rescheduledPublications = 0;
    if (scheduleChanged) {
      const now = new Date();
      const targetTime = updatedState.postingTime || "09:00";
      const targetTz = updatedState.timezone || "Asia/Kolkata";
      const targetFreq = updatedState.postingFrequency || "daily";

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
        const nextSlot = computeNextPostingSlot(
          cursor,
          targetTime,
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
        // Process any enqueued preparation jobs promptly, strictly scoped to
        // this authenticated workspace. Never runs for other workspaces.
        const { processAutomationBatch } = await import("@/lib/automation/dispatcher");
        await processAutomationBatch({ workspaceId, customStore: store, batchSize: 25 });
      } catch (err) {
        console.warn("[settings] preparation sweep failed:", (err as Error)?.message);
      }
    }

    return Response.json({
      success: true,
      automationMode: updatedState.automationMode,
      automationIntervalMinutes: updatedState.automationIntervalMinutes,
      dailyDiscoveryEnabled: updatedState.dailyDiscoveryEnabled ?? true,
      dailyDiscoveryTime: updatedState.dailyDiscoveryTime ?? "00:00",
      autoPublishEnabled: updatedState.autoPublishEnabled ?? false,
      publishingConsent: updatedState.publishingConsent ?? false,
      postingTime: updatedState.postingTime ?? "09:00",
      timezone: updatedState.timezone ?? "Asia/Kolkata",
      postingFrequency: updatedState.postingFrequency ?? "daily",
      rescheduledPublications,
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
