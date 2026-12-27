import { ensureStore } from "@/lib/db/connect";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import { computeNextPostingSlot } from "@/lib/agent/pipeline";
import { enqueueReminderJob } from "@/lib/automation/queue";
import { formatLocalDateInZone } from "@/lib/publication/scheduleSlots";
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
  opts?: { force?: boolean; userId?: string; credentials?: UserLLMCredentials; discoveryOnly?: boolean; jobId?: string; deadlineMs?: number; scheduledAt?: Date; occurrenceBound?: boolean; occurrenceId?: string; dependencies?: any },
): Promise<AutonomousCycleResult> {
  const store = customStore ?? (await ensureStore());
  await store.init();

  // Late-worker guard: if this job is no longer active/owned, skip to avoid
  // stale commits after a timeout or reclaim.
  if (opts?.jobId && typeof store.getAutomationJob === "function") {
    try {
      const job = await store.getAutomationJob(workspaceId, opts.jobId);
      if (job && (job.status === "completed" || job.status === "failed" || job.status === "dead_letter")) {
        return { workspaceId, status: "skipped", reason: "Job no longer active; skipping stale execution." };
      }
    } catch {
      // Best-effort; proceed.
    }
  }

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
      deadlineMs: opts?.deadlineMs ?? 120_000,
      scheduledAt: opts?.scheduledAt,
      occurrenceBound: opts?.occurrenceBound,
      occurrenceId: opts?.occurrenceId,
      dependencies: (opts as any)?.dependencies,
    });
    if (!cycleResult.success) {
      if (cycleResult.errorCode === "AI_PROVIDER_REQUIRED") {
        try {
          await store.updateAgentState(workspaceId, {
            aiProviderBlocked: true,
            aiProviderBlockReason: "AI_PROVIDER_REQUIRED",
          });
        } catch {
          // Best-effort (mirrors the catch path below): preserve the
          // returned-failure shape even if the flag update fails.
        }
      }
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

    // 4. Update next scheduled autonomous run (skip scheduling mutation in discovery-only or occurrence-bound mode)
    if (opts?.discoveryOnly || opts?.occurrenceBound) {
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
    const msg = (err as Error)?.message || "";
    const blocked = msg.includes("AI_PROVIDER_REQUIRED") || msg.includes("Add a Groq or Gemini");
    await store.updateAgentState(workspaceId, {
      isProcessing: false,
      ...(blocked ? { aiProviderBlocked: true, aiProviderBlockReason: "AI_PROVIDER_REQUIRED" } : {}),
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

/**
 * Minute-level publication preparation sweep.
 *
 * Ensures an eligible automatic LinkedIn publication is prepared sufficiently
 * before the user's configured posting slot. Does NOT execute generation
 * inline; it enqueues an `autonomous_cycle` job (deduped by the store) so the
 * normal dispatcher runs preparation with the usual BYOK/grounding guards.
 *
 * Preparation window: slot - 30 minutes. If the posting time is nearer, prepare
 * promptly when safe. Missed slots are recorded (once) and never auto-published.
 */
export async function runPublicationPreparationSweep(
  store: any,
  now: Date = new Date(),
  opts?: { workspaceId?: string; credentialCheck?: (userId: string, workspaceId: string) => Promise<void> },
): Promise<{ prepared: number; skipped: number; missed: number }> {
  await store.init();
  let workspaces: any[];
  if (opts?.workspaceId) {
    const ws = await store.getWorkspaceById(opts.workspaceId);
    workspaces = ws ? [ws] : [];
  } else {
    // Phase 2.2: DB-side bounded selection of due/dirty workspaces.
    const dueIds = await store.listDuePreparationWorkspaces(now, 50);
    const fetched = await Promise.all(dueIds.map((id: string) => store.getWorkspaceById(id)));
    workspaces = fetched.filter(Boolean);
  }

  let prepared = 0;
  let skipped = 0;
  let missed = 0;
  const PREP_BUFFER_MS = 30 * 60 * 1000;
  // Mirrors the pipeline agent-state lock staleness window (STALE_LOCK_MS in
  // lib/agent/pipeline.ts, not exported); PIPELINE lock freshness is
  // `isProcessing && now - updatedAt < STALE_LOCK_MS`.
  const PREP_STALE_LOCK_MS = 15 * 60 * 1000;

  for (const ws of workspaces) {
    if (!ws?._id) continue;
    const workspaceId = ws._id;
    try {
      const agentState = await store.getAgentState(workspaceId);

      // Phase 2/4 reconciliation: recompute next_preparation_at when the
      // timestamp is missing/uncomputed, revision-dirty, older than the 2h
      // stale window, or an uncomputed >25h safety-threshold value. This must
      // match the SQL due predicate in sociq_due_work (0045).
      const nowMs = now.getTime();
      const prepRevision = agentState.preparationRevision ?? 0;
      const nextPrepRevision = agentState.nextPreparationRevision;
      const revisionMismatch =
        nextPrepRevision === undefined || nextPrepRevision === null || nextPrepRevision !== prepRevision;
      const nextPrepMs = agentState.nextPreparationAt
        ? new Date(agentState.nextPreparationAt).getTime()
        : null;
      const computed = agentState.nextPreparationComputedAt;
      const stale =
        revisionMismatch ||
        (nextPrepMs === null && !computed) ||
        (nextPrepMs !== null && nextPrepMs < nowMs - 2 * 60 * 60 * 1000) ||
        (nextPrepMs !== null && nextPrepMs > nowMs + 25 * 60 * 60 * 1000 && !computed);
      if (stale) {
        const { refreshNextPreparationAt } = await import("./preparationSchedule");
        await refreshNextPreparationAt(workspaceId, now, store);
      }
      // Re-read after reconciliation.
      const freshState = await store.getAgentState(workspaceId);

      // Skip if next preparation is in the future (not due yet).
      if (freshState.nextPreparationAt && new Date(freshState.nextPreparationAt).getTime() > nowMs + 60 * 1000) {
        skipped++;
        continue;
      }

      if (freshState.automationMode !== "autonomous") { skipped++; continue; }
      if (agentState.autoPublishEnabled !== true || agentState.publishingConsent !== true) {
        skipped++;
        continue;
      }
      const tz = agentState.timezone || "Asia/Kolkata";
      const slots = await store.ensureScheduleSlots(workspaceId, (agentState.postingTimes && agentState.postingTimes.length ? agentState.postingTimes : [agentState.postingTime || "09:00"]));
      const freq = agentState.postingFrequency || "daily";

      for (const slotRow of slots) {
        if (!slotRow.enabled) { skipped++; continue; }

        const postingTime = slotRow.localTime;
        const slot = computeNextPostingSlot(now, postingTime, tz, freq);

        const pubs = await store.listPublications(workspaceId, { platform: "linkedin" });
        const eligible = pubs.some((p: any) => {
          if (!["scheduled", "queued", "ready_to_publish"].includes(p.status)) return false;
          if (!p.scheduledAt) return false;
          return Math.abs(new Date(p.scheduledAt).getTime() - slot.getTime()) <= 5 * 60 * 1000;
        });

        if (eligible) { skipped++; continue; }

        const latePubs = pubs.filter((p: any) =>
          ["scheduled", "queued", "ready_to_publish"].includes(p.status) &&
          p.scheduledAt &&
          now.getTime() - new Date(p.scheduledAt).getTime() > 15 * 60 * 1000,
        );
        for (const lp of latePubs) {
          try {
            await store.updatePublication(workspaceId, lp._id, {
              status: "missed",
              errorMessage: "[MISSED_DEADLINE] Publication slot expired before dispatch.",
              metadata: { ...((lp.metadata as any) || {}), lastErrorCode: "MISSED_DEADLINE" },
            }, { expectedStatus: ["scheduled", "queued", "ready_to_publish"] });
          } catch { /* best-effort */ }
          // Best-effort: sync the linked occurrence to `missed` with the
          // publication. A cheap getSlotOccurrenceById read supplies
          // expectedScheduledAt (and the workspace/foreign-link guards);
          // if that read is unavailable the terminalize still runs without
          // the scheduled_at predicate. Never throws into the sweep.
          try {
            const occurrenceId = (lp as any).occurrenceId;
            if (occurrenceId && lp._id && typeof store.terminalizeLinkedSlotOccurrence === "function") {
              let expectedScheduledAt: Date | undefined;
              let skip = false;
              if (typeof store.getSlotOccurrenceById === "function") {
                const occ = await store.getSlotOccurrenceById(workspaceId, occurrenceId);
                if (!occ || occ.workspaceId !== workspaceId) {
                  skip = true;
                } else if (occ.publicationId && occ.publicationId !== lp._id) {
                  skip = true;
                } else {
                  expectedScheduledAt = occ.scheduledAt ? new Date(occ.scheduledAt) : undefined;
                }
              }
              if (!skip) {
                await store.terminalizeLinkedSlotOccurrence(workspaceId, occurrenceId, {
                  status: "missed",
                  errorMessage: "[MISSED_DEADLINE] Publication slot expired before dispatch.",
                  publicationId: lp._id,
                  expectedScheduledAt,
                });
              }
            }
          } catch { /* best-effort */ }
          await store.saveActivity(workspaceId, {
            workspaceId, timestamp: now, event: "publication_missed",
            postId: lp._id, metadata: { publicationId: lp._id, via: "preparation_sweep" },
          });
          missed++;
        }
        if (latePubs.length > 0) continue;

        if (now.getTime() > slot.getTime()) {
          await store.saveActivity(workspaceId, {
            workspaceId,
            timestamp: now,
            event: "publication_missed",
            reason: "Preparation did not complete before the configured posting slot.",
            metadata: { slot: slot.toISOString(), via: "preparation_sweep" },
          });
          missed++;
          continue;
        }

        const prepStart = new Date(slot.getTime() - PREP_BUFFER_MS);
        if (now.getTime() < prepStart.getTime()) { skipped++; continue; }

        const freshState = await store.getAgentState(workspaceId);
        if (freshState.automationMode !== "autonomous" || freshState.autoPublishEnabled !== true || freshState.publishingConsent !== true) {
          skipped++;
          continue;
        }

        if (freshState.aiProviderBlocked) {
          if (freshState.aiProviderBlockUntil && now.getTime() < new Date(freshState.aiProviderBlockUntil).getTime()) {
            skipped++;
            continue;
          }
        }

        const check = opts?.credentialCheck ?? (async (userId: string, workspaceId: string) => {
          const { requireUsableUserLLMCredentials } = await import("@/lib/security/userLlmCredentials");
          await requireUsableUserLLMCredentials(userId, workspaceId);
        });
        try {
          await check(ws.ownerId, workspaceId);
        } catch (err) {
          const msg = (err as Error)?.message || "";
          let code = "AI_PROVIDER_REQUIRED";
          if (msg.includes("invalid") || msg.includes("INVALID")) code = "AI_PROVIDER_INVALID";
          if (msg.includes("rate") || msg.includes("429")) code = "AI_PROVIDER_RATE_LIMITED";
          if (msg.includes("unavailable") || msg.includes("timeout")) code = "AI_PROVIDER_UNAVAILABLE";
          if (msg.includes("writing access") || msg.includes("membership") || msg.includes("database")) {
            skipped++;
            continue;
          }
          await store.updateAgentState(workspaceId, {
            aiProviderBlocked: true,
            aiProviderBlockReason: code,
          });
          skipped++;
          continue;
        }

        // Defer this slot while a FRESH discovery cycle is processing this
        // workspace (same isProcessing + updatedAt staleness window the
        // pipeline lock uses). Enqueueing now would race that cycle: the
        // prep job's pipeline call hits the lockFresh skip
        // ("Cycle already in progress"), which the wrapper/dispatcher treat
        // as a retryable failure and burn bounded job attempts on pure lock
        // contention. Deferring BEFORE reserveSlotOccurrence creates no
        // occurrence and no job, so nothing is stranded; the next tick
        // proceeds normally once the cycle clears. This sweep never holds
        // the lock itself (it only enqueues; pipeline sets/clears
        // isProcessing), so a fresh lock here is always another cycle.
        const lockState = await store.getAgentState(workspaceId);
        if (lockState.isProcessing) {
          const lastUpdateMs = lockState.updatedAt ? new Date(lockState.updatedAt).getTime() : 0;
          if (now.getTime() - lastUpdateMs < PREP_STALE_LOCK_MS) { skipped++; continue; }
        }

      // Reserve the slot occurrence atomically before enqueueing.
      let occurrenceId: string | undefined;
      try {
        const r = await store.reserveSlotOccurrence({
          workspaceId,
          slotId: slotRow._id,
          // workspace-LOCAL calendar date (matches /api/automation/status and reschedule); the UTC
          // date collides across a DST change when the slot is within an hour of 00:00Z.
          localDate: formatLocalDateInZone(slot, tz),
          scheduledAt: slot,
          expectedRevision: slotRow.revision,
          origin: "autonomous",
        });
        occurrenceId = r.occurrenceId;
        const topics = await store.getTopics(workspaceId, { limit: 500 });
        // Autonomous topic exclusivity: exclude topics that already have a
        // LIVE publication (publications.content_id -> contents.idea_id ->
        // content_ideas.source_topic_id, workspace-scoped via these loaders)
        // so no doomed job enqueues for a topic already published via the
        // discovery (non-occurrence) cycle. Draft/failed/cancelled/missed
        // publications do not block a legitimate retry.
        const dupIdeas = await store.listContentIdeas(workspaceId);
        const dupContents = await store.listContents(workspaceId);
        const dupPubs = await store.listPublications(workspaceId);
        const livePublicationStatuses = [
          "scheduled",
          "queued",
          "ready_to_publish",
          "publishing",
          "reconciling",
          "api_published",
          "published",
          "approved",
          "user_published",
        ];
        const topicIdByIdeaId = new Map<string, string>();
        for (const idea of dupIdeas) {
          if (idea?._id && idea?.sourceTopicId) topicIdByIdeaId.set(idea._id, idea.sourceTopicId);
        }
        const topicIdByContentId = new Map<string, string>();
        for (const content of dupContents) {
          if (!content?._id || !content?.ideaId) continue;
          const topicId = topicIdByIdeaId.get(content.ideaId);
          if (topicId) topicIdByContentId.set(content._id, topicId);
        }
        const blockedTopicIds = new Set<string>();
        for (const pub of dupPubs) {
          if (!pub?.contentId || !livePublicationStatuses.includes(pub.status)) continue;
          const topicId = topicIdByContentId.get(pub.contentId);
          if (topicId) blockedTopicIds.add(topicId);
        }
        const eligibleTopics = topics.filter((t: any) => {
          if (!["EVALUATED", "QUEUED", "ACCEPTED"].includes(t.status)) {
            return false;
          }
          if (t._id && blockedTopicIds.has(t._id)) {
            return false;
          }
          return true;
        });
        // Active jobs only: completed/dead jobs must not permanently block legitimate recovery.
        const existingJob = (await store.listAutomationJobs(workspaceId, { status: ["queued", "processing"] })).some((j: any) => j.payload?.occurrenceId === occurrenceId);
        if (r.conflict && existingJob) { skipped++; continue; }
      } catch {
        skipped++;
        continue;
      }

      try {
        await store.createAutomationJob({
          workspaceId,
          jobType: "autonomous_cycle",
          status: "queued",
          runAt: now,
          payload: {
            triggeredBy: "preparation_sweep",
            preparationSlot: slot.toISOString(),
            occurrenceId,
            scheduledAt: slot.toISOString(),
          },
        });
        prepared++;
      } catch {
        // Dedup: an active job already exists; not an error.
        skipped++;
      }
      } // end for slots

      // Phase 2: persist recomputed next_preparation_at (best-effort reconciliation).
      try {
        const { refreshNextPreparationAt } = await import("./preparationSchedule");
        await refreshNextPreparationAt(workspaceId, now, store);
      } catch {
        // Best-effort.
      }
    } catch {
      skipped++;
    }
  }

  return { prepared, skipped, missed };
}
