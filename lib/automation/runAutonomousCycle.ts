import { ensureStore } from "@/lib/db/connect";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import { enqueueReminderJob } from "@/lib/automation/queue";
import type { CycleResult, IAgentState } from "@/lib/types";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
} from "@/lib/platformAvailability";

import type { UserLLMCredentials } from "@/lib/llm/scopedGeneration";

export interface AutonomousCycleResult {
  workspaceId: string;
  status: "completed" | "skipped" | "failed";
  reason?: string;
  cycleSummary?: CycleResult & { errorCode?: string };
  errorCode?: string;
  error?: string;
}

/**
 * Runs an autonomous discovery & content generation cycle for a single workspace
 * with strict server-authoritative AUTO vs MANUAL mode gating.
 */
export async function executeAutonomousCycleForWorkspace(
  workspaceId: string,
  now: Date = new Date(),
  customStore?: any,
  opts?: { force?: boolean; userId?: string; credentials?: UserLLMCredentials; discoveryOnly?: boolean },
): Promise<AutonomousCycleResult> {
  const store = customStore ?? (await ensureStore());
  await store.init();

  const agentState: IAgentState = await store.getAgentState(workspaceId);

  // 1. Server-authoritative AUTO vs MANUAL check
  if (agentState.automationMode === "manual" && !opts?.force) {
    return {
      workspaceId,
      status: "skipped",
      reason: "Workspace is in MANUAL mode — autonomous generation disabled.",
    };
  }

  // 2. Respect nextAutomationRunAt scheduling cadence if not forced
  if (!opts?.force && agentState.nextAutomationRunAt && agentState.nextAutomationRunAt.getTime() > now.getTime()) {
    return {
      workspaceId,
      status: "skipped",
      reason: `Workspace autonomous cycle not due until ${agentState.nextAutomationRunAt.toISOString()}.`,
    };
  }


  try {
    // 2. Run the unified persona-driven pipeline
    const cycleResult = await runAutonomousCycle(workspaceId, store, {
      userId: opts?.userId,
      credentials: opts?.credentials,
      discoveryOnly: opts?.discoveryOnly,
    });
    if (!cycleResult.success) {
      return {
        workspaceId,
        status: "failed",
        cycleSummary: cycleResult,
        ...(cycleResult.errorCode ? { errorCode: cycleResult.errorCode } : {}),
        error: cycleResult.message || "Autonomous cycle execution failed.",
      };
    }

    // 3. Recover reminder jobs for scheduled publications whose reminder time
    //    has passed. The comparison used to be `reminderAt > now`, which
    //    enqueued reminders for the FUTURE and skipped the ones actually due
    //    — the exact inverse of the intent, so a due reminder was silently
    //    dropped until some later cycle happened to notice.
    const duePubs = await store.listPublications(workspaceId, { status: "scheduled" });
    for (const pub of duePubs) {
      // Only active platforms may enter an autopilot publishing workflow.
      // Legacy x/instagram scheduled rows are left intact but never armed:
      // surface the controlled rejection in activity, then skip.
      try {
        enforcePlatformAvailable(pub.platform, "autonomous scheduling");
      } catch (err) {
        if (err instanceof PlatformAvailabilityError) {
          await store.saveActivity(workspaceId, {
            workspaceId,
            timestamp: now,
            event: "publication_publish_failed",
            postId: pub._id,
            metadata: {
              publicationId: pub._id,
              platform: pub.platform,
              errorCode: err.code,
              errorMessage: err.message,
              via: "autonomous_scheduling_guard",
            },
          });
          continue;
        }
        throw err;
      }
      if (pub._id && pub.reminderAt && pub.reminderAt.getTime() <= now.getTime()) {
        await enqueueReminderJob(workspaceId, pub._id, pub.reminderAt, store);
      }
    }

    // 4. Update next scheduled autonomous run (skip scheduling mutation in discovery-only mode)
    if (opts?.discoveryOnly) {
      await store.updateAgentState(workspaceId, { lastRunAt: now, isProcessing: false });
    } else {
      const intervalMinutes = agentState.automationIntervalMinutes || 30;
      const nextRunAt = new Date(now.getTime() + intervalMinutes * 60 * 1000);
      await store.updateAgentState(workspaceId, {
        lastRunAt: now,
        nextAutomationRunAt: nextRunAt,
        isProcessing: false,
      });
    }

    return {
      workspaceId,
      status: "completed",
      cycleSummary: cycleResult as any,
    };
  } catch (err) {
    await store.updateAgentState(workspaceId, {
      isProcessing: false,
    });
    return {
      workspaceId,
      status: "failed",
      error: (err as Error).message,
    };
  }
}

/**
 * Sweeps all workspaces and enqueues / executes autonomous cycle for eligible workspaces
 */
export async function executeAutonomousCyclesForAllWorkspaces(
  now: Date = new Date(),
  customStore?: any,
): Promise<AutonomousCycleResult[]> {
  const store = customStore ?? (await ensureStore());
  await store.init();

  const workspaces = await store.listWorkspaces();
  const results: AutonomousCycleResult[] = [];

  for (const ws of workspaces) {
    if (!ws._id) continue;
    const res = await executeAutonomousCycleForWorkspace(ws._id, now, store);
    results.push(res);
  }

  return results;
}
