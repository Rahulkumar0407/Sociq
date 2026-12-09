import { randomUUID } from "crypto";
import { ensureStore } from "@/lib/db/connect";
import { calculateNextRetry } from "@/lib/automation/queue";
import { executeAutonomousCycleForWorkspace } from "@/lib/automation/runAutonomousCycle";
import { getPublisher } from "@/lib/publishing/registry";
import { LinkedInPublisher } from "@/lib/publishing/linkedin";
import {
  ensureOperationId,
  getOperationId,
  isAlreadyConfirmed,
  needsReconciliation,
  reconcileAmbiguousPublication,
} from "@/lib/publication/idempotency";
import type {
  IAutomationJob,
  IContent,
  IContentIdea,
  IContentVariant,
  IPublication,
  ITopic,
  JobType,
} from "@/lib/types";
import type { StorageBackend } from "@/lib/db/backend";
import { isContentBlocked } from "@/lib/content/blocked";
import { assessPublishEligibility } from "@/lib/publication/eligibility";
import { emailService, sanitizeEmailError, sendAutonomousPublicationEmail } from "@/lib/email";
import { sha256Text } from "@/lib/generation/provenance";
import {
  enforcePlatformAvailable,
  isPlatformActive,
  PlatformAvailabilityError,
  PlatformUnavailableError,
} from "@/lib/platformAvailability";

import type { UserLLMCredentials } from "@/lib/security/userLlmCredentials";
import type { performDeepResearch } from "@/lib/agent/research";
import type { generatePost } from "@/lib/agent/writer";

export interface DispatcherOptions {
  workerId?: string;
  batchSize?: number;
  workspaceId?: string;
  publicationId?: string;
  immediate?: boolean;
  customStore?: any;
  jobTypes?: JobType[];
  now?: Date;
  credentials?: UserLLMCredentials;
  dependencies?: {
    research?: typeof performDeepResearch;
    generate?: typeof generatePost;
  };
}

class LeaseLostError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeaseLostError";
  }
}

async function assertJobLeaseHeld(
  store: StorageBackend,
  job: IAutomationJob,
): Promise<void> {
  if (!job._id || !job.claimToken) return;
  const freshJob = await store.getAutomationJob(job.workspaceId, job._id);
  if (
    !freshJob ||
    freshJob.status !== "processing" ||
    freshJob.lockedBy !== job.lockedBy ||
    freshJob.claimToken !== job.claimToken
  ) {
    throw new LeaseLostError(
      `[LEASE_LOST] Job ${job._id} lease is no longer held by ${job.lockedBy ?? "worker"} (expected claimToken ${job.claimToken}).`,
    );
  }
}

export class TerminalJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TerminalJobError";
  }
}

export class RetryableJobError extends Error {
  readonly retryAfterSec?: number;
  constructor(message: string, retryAfterSec?: number) {
    super(message);
    this.name = "RetryableJobError";
    this.retryAfterSec = retryAfterSec;
  }
}

export interface DispatcherResult {
  workerId: string;
  claimedCount: number;
  completedCount: number;
  failedCount: number;
  deadLetterCount: number;
  /** Publications re-adopted by the recovery sweep (missed schedule / no job). */
  recoveredCount: number;
  durationMs: number;
  jobResults: Array<{
    jobId: string;
    jobType: string;
    workspaceId: string;
    status: "completed" | "failed" | "dead_letter";
    durationMs: number;
    error?: string;
  }>;
}

/**
 * ONE rule for every dispatch path: an existing queued job for an inactive
 * platform is never sent to a publisher and never advanced to a publishable
 * state. Uses the frozen availability contract so the code is exactly the
 * same one the API boundaries return (PLATFORM_COMING_SOON for x/instagram).
 * Returns null for active platforms. Never throws out of this helper.
 */
function inactivePlatformError(
  platform: string | null | undefined,
  action: string,
): PlatformAvailabilityError | null {
  if (isPlatformActive(platform)) return null;
  try {
    enforcePlatformAvailable(platform, action);
    return null;
  } catch (err) {
    if (err instanceof PlatformAvailabilityError) return err;
    return new PlatformUnavailableError(platform, action);
  }
}

/**
 * Minimal inline sanitizer for occurrence dead-letter errors. The
 * `sanitizeFailureReason` helper in failureClassifier.ts is not exported, so
 * this mirrors its redactions (Bearer tokens, credential `key=value` pairs)
 * and additionally strips control characters. Capped at 500 chars by tail
 * truncation only, so the underlying error substring at the head is preserved.
 */
function sanitizeOccurrenceDeadLetterError(raw: string | null | undefined): string {
  const cleaned = (raw ?? "")
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/(token|secret|password|api_key)=[^&\s]+/gi, "$1=[REDACTED]")
    .trim()
    .slice(0, 500);
  return cleaned || "Autonomous cycle preparation dead-lettered.";
}

/**
 * Whether an ACTIVE (`queued`/`processing`) `autonomous_cycle` preparation
 * job is bound to this occurrence — i.e. a replacement preparation job an
 * operator recovery enqueued after the original job dead-lettered. Such an
 * occurrence must never be terminalized by a later sweep/funnel run of the
 * OLD dead-lettered job. `excludeJobId` ignores the caller's own job (the
 * job that just dead-lettered). Stores without `listAutomationJobs` cannot
 * prove an active replacement exists, so they report false.
 */
async function hasActivePreparationJob(
  store: StorageBackend,
  workspaceId: string,
  occurrenceId: string,
  excludeJobId?: string,
): Promise<boolean> {
  if (typeof store.listAutomationJobs !== "function") return false;
  const activeJobs =
    (await store.listAutomationJobs(workspaceId, {
      status: ["queued", "processing"],
      limit: 200,
    })) ?? [];
  return activeJobs.some((job) => {
    if (job.jobType !== "autonomous_cycle") return false;
    // The query above already filters to queued/processing; re-checking here
    // keeps the guard correct for stores that return a superset list.
    if (job.status !== "queued" && job.status !== "processing") return false;
    if (job.payload?.occurrenceId !== occurrenceId) return false;
    const jobId = job._id ?? (job as unknown as { id?: string }).id;
    return !excludeJobId || jobId !== excludeJobId;
  });
}

/**
 * Terminalize the slot occurrence bound to a dead-lettered `autonomous_cycle`
 * preparation job. Single funnel for every terminal-failure path (retry
 * exhaustion via `calculateNextRetry(...).isDeadLetter`, immediate-terminal
 * `TerminalJobError`, and the dead-letter sweep for claim-RPC-recovered jobs).
 *
 * Atomic conditional guard: the move to `missed` (scheduled time passed) or
 * `failed` is performed by `terminalizeSlotOccurrenceIfActive` — ONE atomic
 * conditional update gated, in the same operation, on workspace match,
 * status `planned`/`preparing`, NO linked publication, and `scheduled_at`
 * equality with the value read here (`expectedScheduledAt`). That last
 * predicate protects against a concurrent reschedule: if the occurrence was
 * moved to a new time since the read, the update matches zero rows and the
 * occurrence is left untouched. There is no read-guard-then-write window
 * for status/workspace/publication. Cancelled/published/scheduled/
 * awaiting_approval/skipped/failed/missed occurrences are therefore never
 * overwritten, no publication is ever invented, and the reserved `ideaId`
 * is left untouched (the reschedule path reuses it). Non-final attempts
 * never reach this helper.
 *
 * Active replacement guard: an occurrence with an active replacement
 * preparation job (queued/processing `autonomous_cycle` bound to it, other
 * than `excludeJobId` itself) is NEVER terminalized here — a recovery
 * replacement enqueued after the old job dead-lettered must survive later
 * sweeps/funnel runs of that old job. Callers may pass a precomputed set of
 * active occurrence ids (`precomputedActiveOccurrenceIds`, computed once
 * per sweep) instead of re-listing jobs per occurrence.
 *
 * The read below exists ONLY to decide failed-vs-missed (and to early-out
 * on a missing row or workspace mismatch); the guard itself lives in the
 * atomic conditional update, whose `false` result (already terminal /
 * cancelled / linked / rescheduled) is a silent no-op.
 *
 * Best-effort: never throws. Callers' dead-letter accounting
 * (`failAutomationJob`) has already landed (or the sweep is inherently
 * retryable next tick), so a failure here is logged and swallowed rather
 * than masking the job outcome or failing the batch.
 */
async function terminalizeOccurrenceOnDeadLetter(
  store: StorageBackend,
  workspaceId: string,
  occurrenceId: string | null | undefined,
  rawError: string | null | undefined,
  now: Date,
  excludeJobId?: string,
  precomputedActiveOccurrenceIds?: Set<string>,
): Promise<void> {
  try {
    if (!occurrenceId) return;
    if (
      typeof store.getSlotOccurrenceById !== "function" ||
      typeof store.terminalizeSlotOccurrenceIfActive !== "function"
    ) {
      return;
    }
    // Active replacement guard, before any read/update of the occurrence.
    if (precomputedActiveOccurrenceIds) {
      if (precomputedActiveOccurrenceIds.has(occurrenceId)) return;
    } else if (
      await hasActivePreparationJob(store, workspaceId, occurrenceId, excludeJobId)
    ) {
      return;
    }
    const occ = await store.getSlotOccurrenceById(workspaceId, occurrenceId);
    if (!occ?._id) return;
    // Workspace isolation: the store lookup is already workspace-scoped;
    // refuse any row that claims a different workspace (defense-in-depth,
    // mirroring syncPublishedOccurrence). The atomic update re-checks the
    // workspace in its own predicates regardless.
    if (occ.workspaceId !== workspaceId) return;
    const scheduledMs = occ.scheduledAt ? new Date(occ.scheduledAt).getTime() : Number.NaN;
    const isMissed = Number.isFinite(scheduledMs) && scheduledMs <= now.getTime();
    const status = isMissed ? "missed" : "failed";
    const sanitized = sanitizeOccurrenceDeadLetterError(rawError);
    const errorMessage = isMissed ? `[MISSED_DEADLINE] ${sanitized}`.slice(0, 500) : sanitized;
    // false = already terminal/cancelled/linked/rescheduled since the read:
    // a silent no-op; only thrown errors are warned about (outer catch).
    await store.terminalizeSlotOccurrenceIfActive(workspaceId, occurrenceId, {
      status,
      errorMessage,
      expectedScheduledAt: Number.isFinite(scheduledMs) ? new Date(scheduledMs) : undefined,
    });
  } catch (err) {
    console.warn(
      `[dispatcher] occurrence terminalization failed for occurrence ${occurrenceId ?? "(none)"} in workspace ${workspaceId}:`,
      (err as Error)?.message ?? err,
    );
  }
}

/**
 * Synchronize a terminally `failed`/`missed` publication to its linked slot
 * occurrence, atomically and best-effort. The publication row is the source
 * of truth; the occurrence is resolved from `pub.occurrenceId` inside the
 * publication's workspace scope. A foreign-linked occurrence (already bound
 * to a DIFFERENT publication) is never stolen. The atomic conditional
 * update in `terminalizeLinkedSlotOccurrence` re-checks workspace, active
 * status, publication link, and (when read) `scheduled_at` in the same
 * operation as the write. Fully try/caught: a sync failure is warned about
 * and swallowed — it must never throw into the publish/reminder handler,
 * mask the publication's terminal outcome, or fail the batch. Stores
 * (e.g. test mocks) lacking either method are a no-op.
 */
async function syncTerminalPublicationOccurrence(
  store: StorageBackend,
  pub: { _id?: string; workspaceId: string; occurrenceId?: string; scheduledAt?: Date | string | null },
  status: "failed" | "missed",
  errorMessage: string,
): Promise<void> {
  try {
    if (!pub._id || !pub.occurrenceId) return;
    if (
      typeof store.terminalizeLinkedSlotOccurrence !== "function" ||
      typeof store.getSlotOccurrenceById !== "function"
    ) {
      return;
    }
    const occ = await store.getSlotOccurrenceById(pub.workspaceId, pub.occurrenceId);
    if (!occ) return;
    if (occ.workspaceId !== pub.workspaceId) return;
    if (occ.publicationId && occ.publicationId !== pub._id) return;
    await store.terminalizeLinkedSlotOccurrence(pub.workspaceId, pub.occurrenceId, {
      status,
      errorMessage,
      publicationId: pub._id,
      expectedScheduledAt: occ.scheduledAt ? new Date(occ.scheduledAt) : undefined,
    });
  } catch (err) {
    console.warn(
      `[dispatcher] failed to sync terminal publication occurrence for publication ${pub?._id ?? "(none)"} in workspace ${pub?.workspaceId ?? "(none)"}:`,
      (err as Error)?.message ?? err,
    );
  }
}

/**
 * Central automation dispatcher.
 * Atomically claims pending jobs from the queue, executes handlers with idempotency guards,
 * manages exponential retries & dead-lettering, and logs structured observability metrics.
 */
export async function processAutomationBatch(
  opts?: DispatcherOptions,
): Promise<DispatcherResult> {
  const startTime = Date.now();
  const now = opts?.now ?? new Date();
  const workerId = opts?.workerId || `worker_${randomUUID().slice(0, 8)}`;
  const batchSize = opts?.batchSize || 10;
  const store = opts?.customStore ?? (await ensureStore());
  await store.init();

  // 1. Atomically claim queued jobs
  const claimedJobs: IAutomationJob[] = await store.claimAutomationJobs(
    workerId,
    batchSize,
    opts?.workspaceId,
    opts?.jobTypes,
    now,
    opts?.publicationId,
    opts?.immediate,
  );

  const jobResults: DispatcherResult["jobResults"] = [];
  let completedCount = 0;
  let failedCount = 0;
  let deadLetterCount = 0;

  for (const job of claimedJobs) {
    if (!job._id) continue;
    const jobStartTime = Date.now();

    try {
      // 2. Route by job type with idempotency protection
      switch (job.jobType) {
        case "reminder": {
          await handleReminderJob(job, store);
          break;
        }
        case "autonomous_cycle": {
          const payload = job.payload as Record<string, unknown> | undefined;
          const force = Boolean(payload?.force ?? true);
          const userId =
            typeof payload?.triggeredByUserId === "string" && payload.triggeredByUserId.trim()
              ? payload.triggeredByUserId.trim()
              : undefined;
          const discoveryOnly = Boolean(payload?.discoveryOnly);
          const enqueuedAt = job.createdAt ? new Date(job.createdAt).getTime() : now.getTime();
          const remainingMs = Math.max(1, enqueuedAt + 120_000 - now.getTime());
          const res = await executeAutonomousCycleForWorkspace(
            job.workspaceId,
            now,
            store,
            {
              force,
              userId,
              credentials: opts?.credentials,
              discoveryOnly,
              jobId: job._id,
              deadlineMs: remainingMs,
              scheduledAt: typeof payload?.scheduledAt === "string" ? new Date(payload.scheduledAt) : undefined,
              occurrenceBound: typeof payload?.occurrenceId === "string",
              occurrenceId: typeof payload?.occurrenceId === "string" ? payload.occurrenceId : undefined,
              dependencies: opts?.dependencies,
            },
          );
          if (res.status === "failed") {
            if (
              res.errorCode === "AI_PROVIDER_REQUIRED" ||
              res.cycleSummary?.errorCode === "AI_PROVIDER_REQUIRED"
            ) {
              throw new TerminalJobError(
                res.error || "Add a Groq or Gemini API key in Settings to run AI discovery.",
              );
            }
            throw new Error(res.error || "Autonomous cycle execution failed.");
          }
          break;
        }
        case "notification": {
          await handleNotificationJob(job, store);
          break;
        }
        case "publish": {
          await handlePublishJob(job, store, now);
          break;
        }
        default: {
          // Unknown or reserved future job type
          break;
        }
      }

      // 3. Mark job completed (fenced by workerId + claimToken)
      await store.completeAutomationJob(job._id, workerId, job.claimToken, now);
      completedCount++;

      jobResults.push({
        jobId: job._id,
        jobType: job.jobType,
        workspaceId: job.workspaceId,
        status: "completed",
        durationMs: Date.now() - jobStartTime,
      });
    } catch (err) {
      const errorMsg = (err as Error).message || "Unknown error";
      if (err instanceof LeaseLostError) {
        failedCount++;
        jobResults.push({
          jobId: job._id,
          jobType: job.jobType,
          workspaceId: job.workspaceId,
          status: "failed",
          durationMs: Date.now() - jobStartTime,
          error: errorMsg,
        });
        continue;
      }

      const isTerminal = err instanceof TerminalJobError;
      const retryAfterSec = err instanceof RetryableJobError ? err.retryAfterSec : undefined;
      const retry = calculateNextRetry(job.attempts, job.maxAttempts, now);
      const nextRunAt =
        !isTerminal && typeof retryAfterSec === "number" && retryAfterSec > 0
          ? new Date(now.getTime() + retryAfterSec * 1000)
          : retry.nextRunAt;

      if (isTerminal || retry.isDeadLetter) {
        try {
          await store.failAutomationJob(job._id, errorMsg, undefined, true, workerId, job.claimToken, now);
          deadLetterCount++;
          jobResults.push({
            jobId: job._id,
            jobType: job.jobType,
            workspaceId: job.workspaceId,
            status: "dead_letter",
            durationMs: Date.now() - jobStartTime,
            error: errorMsg,
          });
        } catch (fenceErr) {
          failedCount++;
          jobResults.push({
            jobId: job._id,
            jobType: job.jobType,
            workspaceId: job.workspaceId,
            status: "failed",
            durationMs: Date.now() - jobStartTime,
            error: (fenceErr as Error).message || errorMsg,
          });
          continue;
        }

        // Terminal failure (retry exhaustion OR TerminalJobError): terminalize
        // the bound occurrence through the single funnel. This runs only after
        // `failAutomationJob` dead-letter accounting landed (the fence-loss
        // path above `continue`s first) and after the jobResults push, and
        // the funnel never throws — so it can neither mask the dead-letter nor
        // fail the batch. Non-final attempts take the `else` retry branch and
        // never reach here.
        if (job.jobType === "autonomous_cycle") {
          const occId = job.payload?.occurrenceId;
          await terminalizeOccurrenceOnDeadLetter(
            store,
            job.workspaceId,
            typeof occId === "string" ? occId : undefined,
            errorMsg,
            now,
            job._id,
          );
        }

        if (job.jobType === "publish" && job.publicationId) {
          // Awaited: if this is the batch's last job, an unawaited send can be
          // dropped when the worker function returns. Service never throws.
          await emailService
            .sendNotification(
              "post_failed",
              {
                publicationId: job.publicationId,
                workspaceId: job.workspaceId,
                platform: "LinkedIn",
                reason: errorMsg,
                nextStep: "Inspect your connected accounts in SOCIQ Settings or reschedule the post.",
              },
              { store },
            )
            .catch((emailErr) => console.warn("[email] Terminal failure notification error:", emailErr));
        }
      } else {
        try {
          await store.failAutomationJob(job._id, errorMsg, nextRunAt, false, workerId, job.claimToken, now);
        } catch (fenceErr) {
          failedCount++;
          jobResults.push({
            jobId: job._id,
            jobType: job.jobType,
            workspaceId: job.workspaceId,
            status: "failed",
            durationMs: Date.now() - jobStartTime,
            error: (fenceErr as Error).message || errorMsg,
          });
          continue;
        }
        failedCount++;
        jobResults.push({
          jobId: job._id,
          jobType: job.jobType,
          workspaceId: job.workspaceId,
          status: "failed",
          durationMs: Date.now() - jobStartTime,
          error: errorMsg,
        });
      }
    }
  }

  // 4a. RECOVERY SWEEP — runs on EVERY tick, never gated on an empty batch.
  //
  // The old fallback sweep only ran when `claimedJobs.length === 0`, so a busy
  // queue starved it completely. It also keyed off `reminder_at` rather than
  // `scheduled_at`, and only re-created jobs, never recovered a publication
  // whose enqueue had failed outright.
  //
  // Two concrete failures this fixes:
  //   - publication created, enqueue threw (route.ts swallowed the error):
  //     a `scheduled` publication with NO execution record, forever;
  //   - missed schedule: worker down at 10:00, back at 10:07. Policy is to
  //     publish as soon as the worker returns and record the lateness, NOT to
  //     discard the post or silently skip it.
  const recovered = await recoverDuePublications(store, workerId, opts?.workspaceId, now);

  // 4b. Sweep direct due publication reminders as a fallback guarantee.
  //
  // Runs UNCONDITIONALLY. It used to be gated on `claimedJobs.length === 0`,
  // so any queue activity — including the autonomous cycle that runs every
  // 30 minutes — starved it completely. That is the same class of defect as
  // the assisted blind spot above: a due publication with nothing to advance
  // it. Every write here is idempotent, so running it on a busy tick is safe.
  try {
    const duePubs = await store.getPublicationsReadyForReminder(now, opts?.workspaceId);
    for (const pub of duePubs) {
      if (!pub._id) continue;
      // Only adoptable states; never resurrect something terminal.
      if (pub.status !== "scheduled" && pub.status !== "missed") continue;
      // Platform policy: never create a new publish/reminder job for an
      // inactive platform, including legacy queued rows. Their records stay.
      if (!isPlatformActive(pub.platform)) continue;
      // P0: a blocked generation must never advance toward publishable, via
      // any path — including this sweep. Skip silently; the creation guard
      // prevents such rows from existing, so reaching here is already stale.
      if ((await isPublicationContentBlocked(store, pub)).blocked) continue;
      // Terminal/missed-deadline publications are never re-adopted here:
      // the helper bounds `publish` lateness to the handler grace (strict
      // >15min) while assisted reminders keep unbounded lateness. A
      // job-less expired `scheduled` publish row is terminalized in place
      // (it can never reach the handler guard); already-missed and
      // assisted rows are left untouched by that helper.
      const ownedType = ownedJobTypeFor(pub);
      if (!isPublicationRecoveryEligible(pub, ownedType, now)) {
        await terminalizeExpiredScheduledPublication(store, pub, now, "reminder_sweep_expired");
        continue;
      }

      if (pub.deliveryMode === "api") {
        // If delivery mode is API, enqueue a publish job if none is queued
        try {
          await store.createAutomationJob({
            workspaceId: pub.workspaceId,
            jobType: "publish",
            status: "queued",
            publicationId: pub._id,
            runAt: pub.scheduledAt || now,
          });
        } catch {
          // Already queued
        }
        continue;
      }

      // Assisted: the reminder IS the delivery mechanism, so run the same
      // transition the reminder handler performs rather than enqueueing a
      // second copy of the job the sweep may already have created.
      await store.updatePublication(
        pub.workspaceId,
        pub._id,
        {
          status: "ready_to_publish",
          readyAt: now,
          errorMessage: null,
        },
        { expectedStatus: ["scheduled", "missed"] },
      );
      await store.saveActivity(pub.workspaceId, {
        workspaceId: pub.workspaceId,
        timestamp: now,
        event: "publication_ready",
        postId: pub._id,
        metadata: {
          publicationId: pub._id,
          platform: pub.platform,
          scheduledAt: pub.scheduledAt,
          deliveryMode: pub.deliveryMode,
          via: "reminder_sweep",
        },
      });
    }
  } catch {
    // Non-blocking fallback
  }

  // 4c. DEAD-LETTER OCCURRENCE SWEEP — the claim RPC also dead-letters stale
  // exhausted `processing` jobs (migration 0034) with no dispatcher failure
  // path involved, so those occurrences would otherwise stay `preparing`
  // forever. When the batch is workspace-scoped, apply the same terminalization
  // funnel to still-active occurrences bound to recent `dead_letter`
  // autonomous_cycle jobs. Bounded (limit 50) and idempotent: the funnel's
  // atomic guard makes already-terminal occurrences no-ops, and jobs dead-lettered
  // by step 3 above are simply re-checked. An occurrence with an ACTIVE
  // replacement preparation job (operator recovery after the old job
  // dead-lettered) is never terminalized by this historical sweep — the set
  // of active occurrence ids is precomputed ONCE below and passed to the
  // funnel per job. Best-effort — failures are logged and never fail the
  // batch. Gated on an explicit workspaceId because `listAutomationJobs` is
  // workspace-scoped (no cross-workspace list method).
  try {
    if (opts?.workspaceId && typeof store.listAutomationJobs === "function") {
      const deadLetterJobs =
        (await store.listAutomationJobs(opts.workspaceId, { status: "dead_letter", limit: 50 })) ?? [];
      const activeJobs =
        (await store.listAutomationJobs(opts.workspaceId, {
          status: ["queued", "processing"],
          limit: 200,
        })) ?? [];
      const activeOccurrenceIds = new Set<string>();
      for (const activeJob of activeJobs) {
        if (activeJob.jobType !== "autonomous_cycle") continue;
        if (activeJob.status !== "queued" && activeJob.status !== "processing") continue;
        const activeOccId = activeJob.payload?.occurrenceId;
        if (typeof activeOccId === "string" && activeOccId) {
          activeOccurrenceIds.add(activeOccId);
        }
      }
      const seenOccurrences = new Set<string>();
      for (const deadJob of deadLetterJobs) {
        if (deadJob.jobType !== "autonomous_cycle") continue;
        const sweepOccId = deadJob.payload?.occurrenceId;
        if (typeof sweepOccId !== "string" || !sweepOccId || seenOccurrences.has(sweepOccId)) {
          continue;
        }
        seenOccurrences.add(sweepOccId);
        await terminalizeOccurrenceOnDeadLetter(
          store,
          opts.workspaceId,
          sweepOccId,
          deadJob.lastError ?? "",
          now,
          deadJob._id,
          activeOccurrenceIds,
        );
      }
    }
  } catch (sweepErr) {
    console.warn(
      "[dispatcher] dead-letter occurrence sweep failed:",
      (sweepErr as Error)?.message ?? sweepErr,
    );
  }

  return {
    workerId,
    claimedCount: claimedJobs.length,
    completedCount,
    failedCount,
    deadLetterCount,
    recoveredCount: recovered.enqueued,
    durationMs: Date.now() - startTime,
    jobResults,
  };
}

/**
 * The execution record a publication is armed with depends on its delivery
 * mode, and getting this wrong is what made assisted posts invisible:
 * `assisted` is driven by a REMINDER job (it transitions to
 * `ready_to_publish`), `api` by a PUBLISH job.
 */
function ownedJobTypeFor(pub: Pick<IPublication, "deliveryMode">): "reminder" | "publish" {
  return pub.deliveryMode === "assisted" ? "reminder" : "publish";
}

/**
 * Whether a due publication may be (re-)adopted by a recovery sweep.
 * A publication parked `missed` with `[MISSED_DEADLINE]` is terminal: the
 * publish handler's >15min lateness guard already expired its slot, so
 * re-enqueueing it would loop job -> missed -> re-enqueue forever. The
 * publish lateness bound mirrors that guard exactly (strict `>`); assisted
 * (`reminder`) publications keep unbounded lateness — only the explicit
 * MISSED_DEADLINE markers exclude them. A legitimate ENQUEUE_FAILED missed
 * publication inside the grace window is unaffected and still recovers.
 */
function isPublicationRecoveryEligible(
  pub: Pick<IPublication, "metadata" | "errorMessage" | "scheduledAt">,
  jobType: "publish" | "reminder",
  now: Date,
): boolean {
  const meta = (pub.metadata ?? {}) as Record<string, unknown>;
  if (meta.lastErrorCode === "MISSED_DEADLINE") return false;
  if (typeof pub.errorMessage === "string" && pub.errorMessage.startsWith("[MISSED_DEADLINE]")) return false;
  if (jobType === "publish" && pub.scheduledAt && now.getTime() - new Date(pub.scheduledAt).getTime() > 15 * 60 * 1000) return false; // strict >, mirrors handler grace
  return true;
}

/**
 * Terminalize a job-less `scheduled` PUBLISH publication whose slot has
 * expired, in place, from a recovery sweep. The eligibility predicate keeps
 * such rows from being adopted (no job is ever created for them), so without
 * this they would never reach the publish handler's missed-deadline guard
 * and would sit `scheduled` forever — publication and linked occurrence
 * alike. This mirrors that guard's write, but CAS-gated on `scheduled`-only
 * so double-invocation across the two sweeps / concurrent ticks is a safe
 * no-op: on CAS success the occurrence is synced to `missed` and a
 * `publication_missed` activity is recorded; on CAS throw (another
 * tick/sweep already terminalized it) this returns false WITHOUT syncing —
 * single-writer semantics, the winner syncs. (The handler guard syncs
 * unconditionally because its job is the executing owner; a sweep is not.)
 *
 * Preconditions (anything else returns false with no writes): status
 * `scheduled`, owned job type `publish` (assisted/reminder rows keep
 * unbounded lateness), and expired-by-time (strict >15min lateness, the
 * handler grace) OR an explicit MISSED_DEADLINE marker. Already-`missed`
 * rows are untouched, so the anti-loop exclusion for them is unchanged.
 * Fully best-effort: never throws.
 */
async function terminalizeExpiredScheduledPublication(
  store: StorageBackend,
  pub: IPublication,
  now: Date,
  via: string,
): Promise<boolean> {
  try {
    if (!pub._id) return false;
    if (pub.status !== "scheduled") return false;
    if (ownedJobTypeFor(pub) !== "publish") return false;
    const meta = (pub.metadata ?? {}) as Record<string, unknown>;
    const latenessMs = pub.scheduledAt ? now.getTime() - new Date(pub.scheduledAt).getTime() : null;
    const expiredByTime = latenessMs !== null && latenessMs > 15 * 60 * 1000;
    const markedMissed =
      meta.lastErrorCode === "MISSED_DEADLINE" ||
      (typeof pub.errorMessage === "string" && pub.errorMessage.startsWith("[MISSED_DEADLINE]"));
    if (!expiredByTime && !markedMissed) return false;

    try {
      await store.updatePublication(
        pub.workspaceId,
        pub._id,
        {
          status: "missed",
          errorMessage: "[MISSED_DEADLINE] Publication slot expired before dispatch.",
          metadata: {
            ...((pub.metadata as Record<string, unknown>) || {}),
            lastErrorCode: "MISSED_DEADLINE",
            lastErrorMessage: "Publication slot expired before dispatch.",
          },
        },
        { expectedStatus: ["scheduled"] },
      );
    } catch {
      // Lost the CAS race — another tick/sweep already terminalized this
      // publication and the winner owns the occurrence sync + activity.
      return false;
    }
    await syncTerminalPublicationOccurrence(
      store,
      pub,
      "missed",
      "[MISSED_DEADLINE] Publication slot expired before dispatch.",
    );
    await store.saveActivity(pub.workspaceId, {
      workspaceId: pub.workspaceId,
      timestamp: now,
      event: "publication_missed",
      postId: pub._id,
      metadata: { publicationId: pub._id, scheduledAt: pub.scheduledAt, latenessMs, via },
    });
    return true;
  } catch (err) {
    console.warn(
      `[dispatcher] expired scheduled publication terminalization failed for publication ${pub?._id ?? "(none)"} in workspace ${pub?.workspaceId ?? "(none)"}:`,
      (err as Error)?.message ?? err,
    );
    return false;
  }
}

/**
 * P0 release safety: resolve the parent content for a publication and report
 * whether it is a blocked generation. Best-effort lookups only — a lookup
 * failure returns "not proven blocked" and the caller proceeds; the
 * execution-time guards below are the enforcement point, not the recovery
 * sweep. Never throws.
 */
async function isPublicationContentBlocked(
  store: StorageBackend,
  pub: Pick<IPublication, "workspaceId" | "contentId" | "contentVariantId">,
): Promise<{ blocked: boolean; codes: string }> {
  try {
    let contentId = pub.contentId;
    if (!contentId && pub.contentVariantId && typeof store.getContentVariantById === "function") {
      const variant = await store.getContentVariantById(pub.workspaceId, pub.contentVariantId);
      contentId = variant?.contentId;
    }
    if (!contentId || typeof store.getContentById !== "function") return { blocked: false, codes: "" };
    const content = await store.getContentById(pub.workspaceId, contentId);
    if (!isContentBlocked(content)) return { blocked: false, codes: "" };
    const meta = (content?.metadata || {}) as Record<string, unknown>;
    const fv = meta.finalValidation as { blockingCodes?: unknown } | undefined;
    const codes = Array.isArray(fv?.blockingCodes)
      ? (fv.blockingCodes as unknown[]).filter((c): c is string => typeof c === "string").join(", ")
      : typeof meta.blockedReason === "string"
        ? (meta.blockedReason as string).slice(0, 160)
        : "needs-review";
    return { blocked: true, codes };
  } catch {
    return { blocked: false, codes: "" };
  }
}

/**
 * Adopt due publications whose scheduled time has passed but which have no
 * active execution record, and give each exactly one.
 *
 * Idempotent by construction: it only enqueues for publications with no live
 * job, and the create is additionally guarded by a uniqueness check, so
 * running it every tick cannot multiply jobs.
 */
export async function recoverDuePublications(
  store: StorageBackend,
  workerId: string,
  workspaceId?: string,
  now: Date = new Date(),
): Promise<{ enqueued: number; considered: number; ids: string[] }> {
  let due: IPublication[] = [];
  try {
    if (typeof store.listPublicationsDueForPublish !== "function") {
      return { enqueued: 0, considered: 0, ids: [] };
    }
    due = await store.listPublicationsDueForPublish(now, workspaceId);
  } catch (err) {
    console.warn("[dispatcher] recovery sweep could not list due publications:", (err as Error)?.message);
    return { enqueued: 0, considered: 0, ids: [] };
  }

  const ids: string[] = [];
  for (const pub of due) {
    if (!pub._id) continue;
    // Platform policy: skip inactive/unsupported platforms entirely so no
    // new execution record is created for them. Existing records are preserved.
    if (!isPlatformActive(pub.platform)) continue;
    // P0: never arm execution for a blocked generation. A blocked generation
    // creates no variants so this should be unreachable; the check is
    // defense-in-depth for rows created before the creation guard existed.
    // Lookup failures fail open here — the job handler re-checks and refuses.
    if ((await isPublicationContentBlocked(store, pub)).blocked) continue;
    const jobType = ownedJobTypeFor(pub);
    // Terminal missed-deadline / expired publications are never re-adopted:
    // enqueueing them would loop job -> MISSED_DEADLINE -> re-enqueue. This
    // runs BEFORE the hasActiveJob check/enqueue below. A job-less expired
    // `scheduled` publish row is terminalized in place instead (pub +
    // linked occurrence -> missed); already-missed rows are untouched.
    if (!isPublicationRecoveryEligible(pub, jobType, now)) {
      await terminalizeExpiredScheduledPublication(store, pub, now, "recovery_sweep_expired");
      continue;
    }
    // Second guard, immediately before the write: a concurrent tick may have
    // adopted this one already.
    try {
      if (typeof store.hasActiveJobForPublication === "function") {
        const active = await store.hasActiveJobForPublication(pub.workspaceId, pub._id, jobType);
        if (active) continue;
      }
    } catch {
      // If the check is unavailable, rely on the list-time filter.
    }

    const scheduledMs = pub.scheduledAt ? new Date(pub.scheduledAt).getTime() : now.getTime();
    const lateByMs = now.getTime() - scheduledMs;

    try {
      await store.createAutomationJob({
        workspaceId: pub.workspaceId,
        jobType,
        status: "queued",
        publicationId: pub._id,
        // Due immediately: a missed schedule runs now, it does not wait for
        // another full interval and it is never dropped.
        runAt: now,
        payload: {
          recovered: true,
          recoveredJobType: jobType,
          originalScheduledAt: pub.scheduledAt ? new Date(pub.scheduledAt).toISOString() : null,
          lateByMs,
        },
      });
      ids.push(pub._id);
      await store.saveActivity(pub.workspaceId, {
        workspaceId: pub.workspaceId,
        timestamp: now,
        event: "publication_recovered",
        postId: pub._id,
        metadata: {
          publicationId: pub._id,
          platform: pub.platform,
          deliveryMode: pub.deliveryMode,
          recoveredJobType: jobType,
          scheduledAt: pub.scheduledAt,
          recoveredBy: workerId,
          lateByMs,
          reason: "due with no active job (missed schedule or failed enqueue)",
        },
      });
    } catch (err) {
      // A uniqueness violation means another worker adopted it first. Benign.
      console.warn(
        `[dispatcher] recovery enqueue skipped for ${pub._id}:`,
        (err as Error)?.message,
      );
    }
  }
  return { enqueued: ids.length, considered: due.length, ids };
}

/**
 * Handles publication reminder job idempotently.
 * Transitions scheduled publication -> ready_to_publish, logs activity,
 * and enqueues a decoupled notification job so notification failure never affects publication state.
 *
 * `missed` is accepted alongside `scheduled`. The recovery sweep adopts due
 * publications into a `reminder` job, and it adopts rows parked in `missed`
 * (failed enqueue). Rejecting `missed` here meant such a job completed without
 * doing anything and the publication waited for a sweep that had already run.
 */
async function handleReminderJob(job: IAutomationJob, store: any): Promise<void> {
  if (!job.publicationId) return;

  const pub = await store.getPublicationById(job.workspaceId, job.publicationId);
  if (!pub) return;

  // Idempotency check: if it is neither waiting nor adoptable, it was already
  // handled, or cancelled/published.
  if (pub.status !== "scheduled" && pub.status !== "missed") {
    return;
  }

  // Platform policy: park an inactive/unsupported publication terminally
  // instead of advancing it to `ready_to_publish`. No throw, no retry — a
  // retry cannot re-enable a disabled platform. The record is preserved.
  const reminderPlatformError = inactivePlatformError(
    pub.platform,
    "remind about this publication",
  );
  if (reminderPlatformError) {
    const now = new Date();
    const code = reminderPlatformError.code;
    const message = reminderPlatformError.message;
    try {
      await store.updatePublication(
        job.workspaceId,
        job.publicationId,
        {
          status: "failed",
          errorMessage: `[${code}] ${message}`,
          metadata: {
            ...((pub.metadata as Record<string, unknown>) || {}),
            lastErrorCode: code,
            lastErrorMessage: message,
          },
        },
        { expectedStatus: ["scheduled", "missed"] },
      );
      await syncTerminalPublicationOccurrence(store, pub, "failed", `[${code}] ${message}`);
    } catch {
      // Lost a concurrent race — the CAS refusal is itself the safe outcome.
    }
    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: now,
      event: "publication_publish_failed",
      postId: pub._id,
      metadata: {
        publicationId: pub._id,
        platform: pub.platform,
        errorCode: code,
        errorMessage: message,
        automationJobId: job._id,
      },
    });
    return;
  }

  // P0 release safety: a blocked generation must never advance to
  // `ready_to_publish` — not via this job, not via the sweep, not via a
  // stale-lock reclaim. Park it as terminally failed with the blocking
  // reason instead, and complete the job (no retry: there is nothing a
  // retry could heal; the draft needs human correction and regeneration).
  // No state here becomes publishable through a retry.
  const blockedCheck = await isPublicationContentBlocked(store, pub);
  if (blockedCheck.blocked) {
    const now = new Date();
    try {
      await store.updatePublication(
        job.workspaceId,
        job.publicationId,
        {
          status: "failed",
          errorMessage: `[BLOCKED_CONTENT] Blocked generation cannot advance to publish (${blockedCheck.codes}).`,
          metadata: {
            ...((pub.metadata as Record<string, unknown>) || {}),
            lastErrorCode: "BLOCKED_CONTENT",
            lastErrorMessage: `Blocked generation cannot advance to publish (${blockedCheck.codes}).`,
          },
        },
        { expectedStatus: ["scheduled", "missed"] },
      );
      await syncTerminalPublicationOccurrence(
        store,
        pub,
        "failed",
        `[BLOCKED_CONTENT] Blocked generation cannot advance to publish (${blockedCheck.codes}).`,
      );
    } catch {
      // Lost a concurrent race (e.g. user cancelled first) — the CAS refusal
      // is itself the safe outcome; do not override it.
    }
    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: now,
      event: "publication_publish_failed",
      postId: pub._id,
      metadata: {
        publicationId: pub._id,
        platform: pub.platform,
        errorCode: "BLOCKED_CONTENT",
        errorMessage: `Blocked generation cannot advance to publish (${blockedCheck.codes}).`,
        automationJobId: job._id,
      },
    });
    return;
  }

  const now = new Date();
  await store.updatePublication(
    job.workspaceId,
    job.publicationId,
    {
      status: "ready_to_publish",
      readyAt: now,
      // Clear the parked-for-recovery marker; the schedule is now satisfied.
      errorMessage: null,
      metadata: {
        ...((pub.metadata as Record<string, unknown>) || {}),
        lastErrorCode: null,
        lastErrorMessage: null,
      },
    },
    { expectedStatus: ["scheduled", "missed"] },
  );

  await store.saveActivity(job.workspaceId, {
    workspaceId: job.workspaceId,
    timestamp: now,
    event: "publication_ready",
    postId: pub._id,
    metadata: {
      publicationId: pub._id,
      platform: pub.platform,
      scheduledAt: pub.scheduledAt,
      deliveryMode: pub.deliveryMode,
      automationJobId: job._id,
    },
  });

  // Enqueue decoupled notification job
  try {
    await store.createAutomationJob({
      workspaceId: job.workspaceId,
      jobType: "notification",
      status: "queued",
      publicationId: pub._id,
      runAt: now,
      payload: {
        event: "publication_ready_notification",
        platform: pub.platform,
        scheduledAt: pub.scheduledAt,
        title: "Post Ready to Publish",
        message: `Your scheduled ${pub.platform} post is now ready to publish.`,
      },
    });
  } catch {
    // Unique constraint or active job already exists — graceful idempotency
  }
}

/**
 * Handles notification job.
 * Executes decoupled from the publication lifecycle, retryable on transient notification issues.
 */
async function handleNotificationJob(job: IAutomationJob, store: any): Promise<void> {
  const now = new Date();
  const payload = job.payload as Record<string, any> | undefined;

  if (payload?.event && typeof payload.event === "string") {
    try {
      await emailService.sendNotification(
        payload.event as any,
        {
          publicationId: job.publicationId || payload.publicationId,
          workspaceId: job.workspaceId,
          platform: payload.platform || "LinkedIn",
          ...payload,
        } as any,
        { store },
      );
    } catch (err) {
      console.warn(`[dispatcher] Failed to process email notification job ${job._id}:`, err);
    }
  }

  await store.saveActivity(job.workspaceId, {
    workspaceId: job.workspaceId,
    timestamp: now,
    event: "notification_sent",
    postId: job.publicationId,
    metadata: {
      jobId: job._id,
      ...job.payload,
    },
  });
}

/**
 * Best-effort preview text for a lifecycle email. Resolves the same way the
 * publish path does (variant text, then the parent content) but never fails
 * the caller: a lookup error only makes the email shorter.
 */
async function loadPreviewText(
  store: StorageBackend,
  workspaceId: string,
  pub: IPublication,
): Promise<string> {
  try {
    if (pub.contentVariantId) {
      const variant = await store.getContentVariantById(workspaceId, pub.contentVariantId);
      if (variant?.text) return variant.text;
    }
    if (pub.contentId) {
      const content = await store.getContentById(workspaceId, pub.contentId);
      if (content?.canonicalText) return content.canonicalText;
    }
  } catch {
    // Best-effort: the confirmation email is still correct without an excerpt.
  }
  return "";
}

/**
 * Handles automated API social publication job.
 * Enforces strict idempotency, transitions publication states (scheduled -> publishing -> api_published),
 * resolves official platform publishers, and records structured activity metrics.
 */
/**
 * Keep a slot occurrence in lockstep with a terminally published publication.
 *
 * The publication row is the source of truth for provider proof; the
 * occurrence is resolved from BOTH link directions
 * (publication.occurrenceId first, then occurrence.publication_id) strictly
 * inside the caller's workspace scope (every store method below is
 * workspace-scoped). Idempotent by construction: already-`published`
 * occurrences are a no-op, terminal/cancelled/skipped/missed occurrences are
 * never resurrected, and an occurrence already bound to a DIFFERENT
 * publication is never stolen. Safe to call on every already-confirmed pass,
 * so a crashed/legacy publish that left the occurrence `scheduled` heals on
 * the next job without any provider call.
 */
async function syncPublishedOccurrence(
  store: StorageBackend,
  workspaceId: string,
  pub: IPublication,
): Promise<void> {
  const publicationId = pub._id;
  if (!publicationId) return;
  const syncable: readonly string[] = [
    "planned",
    "preparing",
    "awaiting_approval",
    "scheduled",
    "publishing",
    "needs_reconciliation",
    "needs_attention",
  ];
  type Occurrence = NonNullable<Awaited<ReturnType<StorageBackend["getSlotOccurrenceById"]>>>;
  const consider = async (occ: Occurrence | null | undefined): Promise<boolean> => {
    if (!occ?._id) return false;
    if (occ.workspaceId !== workspaceId) return false;
    if (occ.publicationId && occ.publicationId !== publicationId) return false;
    if (!syncable.includes(occ.status)) return true;
    await store.updateSlotOccurrence(workspaceId, occ._id, {
      publicationId,
      status: "published",
    });
    return true;
  };
  if (pub.occurrenceId) {
    const forward = await store
      .getSlotOccurrenceById(workspaceId, pub.occurrenceId)
      .catch(() => null);
    if (forward && (await consider(forward))) return;
    if (forward) return;
  }
  const occurrences = await store
    .listSlotOccurrences(workspaceId, { limit: 500 })
    .catch(() => [] as Occurrence[]);
  const reverse = occurrences.find((o) => o.publicationId === publicationId);
  await consider(reverse);
}

/**
 * Finalise a publication whose ambiguous attempt turned out to have succeeded.
 * Called only with positive provider proof — never as a guess.
 */
async function finalizeReconciledPublication(
  job: IAutomationJob,
  store: StorageBackend,
  pub: IPublication,
  outcome: { externalPostId?: string; externalUrl?: string; publishedAt?: Date; reason: string },
): Promise<void> {
  const now = new Date();
  if (!pub._id) return;
  const finalized = await store.updatePublication(
    job.workspaceId,
    pub._id,
    {
      status: "api_published",
      publishedAt: outcome.publishedAt || now,
      externalPostId: outcome.externalPostId,
      externalUrl: outcome.externalUrl,
      // Explicit nulls, not undefined: every storage backend treats
      // `undefined` as "leave this field alone", so undefined here would have
      // left the stale error and the needsReconciliation flag in place while
      // the publication claimed to be published.
      errorMessage: null,
      metadata: {
        ...((pub.metadata as Record<string, unknown>) || {}),
        needsReconciliation: false,
        reconciledAt: now.toISOString(),
        lastErrorCode: null,
        lastErrorMessage: null,
      },
    },
    // Reconciliation resolves to a terminal state, so no CAS guard: the
    // publication is already `reconciling` and the user cannot change that
    // from the UI.
  );
  await store.saveActivity(job.workspaceId, {
    workspaceId: job.workspaceId,
    timestamp: now,
    event: "publication_api_published",
    postId: pub._id,
    metadata: {
      publicationId: pub._id,
      platform: pub.platform,
      externalPostId: outcome.externalPostId,
      externalUrl: outcome.externalUrl,
      automationJobId: job._id,
      reconciled: true,
      reconciliationReason: outcome.reason,
    },
  });

  // Post-reconciliation confirmation email. Strictly after the durable
  // `api_published` write and its activity log, and awaited so the job cannot
  // finish while an email is still in flight — but wrapped so an email failure
  // never changes the outcome the job already recorded. Nothing is sent when
  // the update returned no record: then no publication exists to confirm.
  if (!finalized) return;
  await syncPublishedOccurrence(store, job.workspaceId, finalized);
  try {
    await sendAutonomousPublicationEmail({
      publication: finalized,
      contentPreview: await loadPreviewText(store, job.workspaceId, finalized),
      store,
    });
  } catch (emailErr) {
    console.warn(
      `[dispatcher] Reconciliation confirmation email failed for publication ${pub._id}:`,
      sanitizeEmailError(emailErr),
    );
  }
}

async function handlePublishJob(
  job: IAutomationJob,
  store: StorageBackend,
  now: Date = new Date(),
): Promise<void> {
  if (!job.publicationId) return;

  const pub = await store.getPublicationById(job.workspaceId, job.publicationId);
  if (!pub) return;
  // Bound once so the narrowing survives into the closures below.
  const publicationId = pub._id;
  if (!publicationId) return;

  // Already-confirmed recovery: provider proof exists, so never re-send (and
  // never let the missed-deadline guard below rewrite history). Heal the
  // occurrence link/status idempotently, then stop. This is also what makes
  // a legacy publish whose occurrence was left `scheduled` recoverable by
  // simply enqueueing/invoking this job again.
  if (isAlreadyConfirmed(pub)) {
    await syncPublishedOccurrence(store, job.workspaceId, pub);
    return;
  }

  // Missed-deadline guard: never auto-publish content that is materially late.
  // A slot that expired beyond the tolerance is marked `missed` and the job
  // completes without a provider call. Late content is not silently published.
  if (pub.scheduledAt) {
    const latenessMs = now.getTime() - new Date(pub.scheduledAt).getTime();
    if (latenessMs > 15 * 60 * 1000) {
      try {
        await store.updatePublication(
          job.workspaceId,
          publicationId,
          {
            status: "missed",
            errorMessage: "[MISSED_DEADLINE] Publication slot expired before dispatch.",
            metadata: {
              ...((pub.metadata as Record<string, unknown>) || {}),
              lastErrorCode: "MISSED_DEADLINE",
              lastErrorMessage: "Publication slot expired before dispatch.",
            },
          },
          { expectedStatus: ["scheduled", "publishing", "missed", "ready_to_publish"] },
        );
      } catch {
        // Best-effort; the refusal to send holds regardless.
      }
      // Even if the CAS above threw, the sync is idempotent and each tick's
      // guard re-parks the publication missed — sync unconditionally here so
      // the linked occurrence terminalizes with its publication.
      await syncTerminalPublicationOccurrence(
        store,
        pub,
        "missed",
        "[MISSED_DEADLINE] Publication slot expired before dispatch.",
      );
      await store.saveActivity(job.workspaceId, {
        workspaceId: job.workspaceId,
        timestamp: now,
        event: "publication_missed",
        postId: publicationId,
        metadata: { publicationId, scheduledAt: pub.scheduledAt, latenessMs, via: "publish_job_guard" },
      });
      return;
    }
  }

  // 1. Idempotency guard — never re-send a confirmed publication:
  // covers worker retry, double-click, restart, and crash-after-accept.
  if (isAlreadyConfirmed(pub)) {
    return;
  }

  // Publish Now writes a server-side claim token and includes it only on the
  // job created by the winning request. A stale scheduled job must not race
  // that claim and dispatch a second copy.
  const pubMetadata = (pub.metadata as Record<string, unknown> | undefined) ?? {};
  const publishNowClaimToken = pubMetadata.publishNowClaimToken;
  const jobClaimToken = job.payload?.publishNowClaimToken;
  if (
    (typeof publishNowClaimToken === "string" &&
      jobClaimToken !== publishNowClaimToken) ||
    (jobClaimToken !== undefined && jobClaimToken !== publishNowClaimToken)
  ) {
    return;
  }

  // If publication was cancelled, abort gracefully
  if (pub.status === "cancelled") {
    return;
  }

  // Platform policy: an existing queued job for x/instagram (or any
  // inactive/unsupported platform) must never reach a publisher. Fail the
  // publication terminally with the controlled code, log it, and complete the
  // job without throwing — retries cannot re-enable a disabled platform, and
  // no state transition or provider call happens after this guard.
  const publishPlatformError = inactivePlatformError(pub.platform, "publish this content");
  if (publishPlatformError) {
    const code = publishPlatformError.code;
    const message = publishPlatformError.message;
    try {
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "failed",
          errorMessage: `[${code}] ${message}`,
          metadata: {
            ...((pub.metadata as Record<string, unknown>) || {}),
            lastErrorCode: code,
            lastErrorMessage: message,
          },
        },
      );
      await syncTerminalPublicationOccurrence(store, pub, "failed", `[${code}] ${message}`);
    } catch {
      // Best-effort terminal marking; the refusal to send still holds.
    }
    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: now,
      event: "publication_publish_failed",
      postId: publicationId,
      metadata: {
        publicationId,
        platform: pub.platform,
        errorCode: code,
        errorMessage: message,
        automationJobId: job._id,
      },
    });
    return;
  }

  // P0 release safety: a blocked generation must never be sent to any
  // publisher — not on first attempt, not on retry, not via stale-lock
  // reclaim, not via the recovery sweep. Fail terminally with the blocking
  // reason and complete the job (no throw: a retry could never heal this;
  // the draft needs human correction and regeneration). This gate sits
  // before the reconciliation check and before any provider call, so no
  // retry path can carry blocked text to a publishable state.
  // An editorial override only bypasses this gate if its contentHash matches
  // the exact current publication text (customEditedText or variant text).
  let hasManualOverride = false;
  const overrideObj = (pub.metadata as Record<string, unknown> | undefined)?.manualOverride as
    | { contentHash?: unknown; userId?: unknown; timestamp?: unknown; acknowledgement?: unknown }
    | undefined;
  if (
    overrideObj &&
    typeof overrideObj === "object" &&
    typeof overrideObj.contentHash === "string" &&
    typeof overrideObj.userId === "string" &&
    typeof overrideObj.timestamp === "string" &&
    typeof overrideObj.acknowledgement === "string"
  ) {
    let currentText = "";
    const customEditedText = (pub.metadata as Record<string, unknown> | undefined)?.customEditedText;
    if (typeof customEditedText === "string") {
      currentText = customEditedText;
    } else if (pub.contentVariantId && typeof store.getContentVariantById === "function") {
      const v = await store.getContentVariantById(job.workspaceId, pub.contentVariantId);
      if (v?.text) currentText = v.text;
    }
    hasManualOverride = overrideObj.contentHash === sha256Text(currentText);
  }
  const blockedCheck = await isPublicationContentBlocked(store, pub);
  if (blockedCheck.blocked && !hasManualOverride) {
    try {
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "failed",
          errorMessage: `[BLOCKED_CONTENT] Blocked generation cannot be published (${blockedCheck.codes}).`,
          metadata: {
            ...((pub.metadata as Record<string, unknown>) || {}),
            lastErrorCode: "BLOCKED_CONTENT",
            lastErrorMessage: `Blocked generation cannot be published (${blockedCheck.codes}).`,
          },
        },
      );
      await syncTerminalPublicationOccurrence(
        store,
        pub,
        "failed",
        `[BLOCKED_CONTENT] Blocked generation cannot be published (${blockedCheck.codes}).`,
      );
    } catch {
      // Best-effort terminal marking; the refusal to send below holds
      // regardless of whether this write landed.
    }
    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: now,
      event: "publication_publish_failed",
      postId: publicationId,
      metadata: {
        publicationId: publicationId,
        platform: pub.platform,
        errorCode: "BLOCKED_CONTENT",
        errorMessage: `Blocked generation cannot be published (${blockedCheck.codes}).`,
        automationJobId: job._id,
      },
    });
    return;
  }

  // 1b. RECONCILIATION GATE (P0 §16).
  //
  // A previous attempt died in transport after the request was fully sent, so
  // LinkedIn may already hold the post. The dispatcher has always parked this
  // as `reconciling` with a comment saying the next pass would re-check — it
  // never did, so the retry re-sent immediately and produced the exact
  // duplicate the state exists to prevent.
  //
  // Reconciliation runs BEFORE any send and is deliberately conservative: it
  // finalises only on positive provider proof, and otherwise refuses to send.
  if (needsReconciliation(pub)) {
    const outcome = reconcileAmbiguousPublication(pub, now);
    if (outcome.verdict === "resolved_published") {
      await finalizeReconciledPublication(job, store, pub, outcome);
      return;
    }
    if (outcome.verdict === "resolved_terminal") {
      return;
    }
    // needs_human / expired: record why we are NOT sending, then stop. The
    // job completes (nothing to retry); the publication stays reconciling for
    // a human, or is failed once the reconciliation deadline passes.
    if (outcome.verdict === "expired") {
      await store.updatePublication(job.workspaceId, publicationId, {
        status: "failed",
        errorMessage: `[RECONCILIATION_EXPIRED] ${outcome.reason}`,
        metadata: {
          ...((pub.metadata as Record<string, unknown>) || {}),
          lastErrorCode: "RECONCILIATION_EXPIRED",
          lastErrorMessage: outcome.reason,
        },
      });
      await syncTerminalPublicationOccurrence(
        store,
        pub,
        "failed",
        `[RECONCILIATION_EXPIRED] ${outcome.reason}`,
      );
      return;
    }
    await store.updatePublication(job.workspaceId, publicationId, {
      status: "reconciling",
      metadata: {
        ...((pub.metadata as Record<string, unknown>) || {}),
        lastErrorCode: "AWAITING_RECONCILIATION",
        lastErrorMessage: outcome.reason,
        reconciliationCheckedAt: now.toISOString(),
      },
    });
    return;
  }

  // 2. Ensure a stable operation id persisted before any provider call.
  const operationId = getOperationId(pub);
  if (!(pub.metadata as Record<string, unknown> | undefined)?.operationId) {
    ensureOperationId(pub);
    try {
      await store.updatePublication(job.workspaceId, publicationId, {
        metadata: { ...(pub.metadata || {}), operationId },
      });
    } catch {
      // Best-effort; the in-memory id still guards this attempt.
    }
  }

  // 2b. A previous ambiguous attempt is reconciling — re-check confirmation
  // before sending again (crash-after-accept safety).
  const fresh = await store.getPublicationById(job.workspaceId, publicationId);
  if (fresh && isAlreadyConfirmed(fresh)) {
    await syncPublishedOccurrence(store, job.workspaceId, fresh);
    return;
  }
  if (fresh?.status === "cancelled") return;

  // 2c. Transition status to "publishing" with attempt accounting.
  //
  // Compare-and-set on the statuses we are allowed to move from. Without the
  // predicate this write is a blind overwrite: a cancel that landed between
  // the read above and this write would be erased, and the post would publish
  // after the user cancelled it. A rejected CAS means we lost the race and must
  // abort — the cancel wins.
  const attemptCount = (fresh?.attemptCount || pub.attemptCount || 0) + 1;
  const scheduleDelayMs = pub.scheduledAt
    ? now.getTime() - new Date(pub.scheduledAt).getTime()
    : undefined;
  try {
    await store.updatePublication(
      job.workspaceId,
      publicationId,
      {
        status: "publishing",
        attemptCount,
        metadata: {
          ...((fresh?.metadata as Record<string, unknown>) || (pub.metadata as Record<string, unknown>) || {}),
          operationId,
          publishingJobId: job._id,
          publishingClaimToken: job.claimToken,
          publishStartedAt: now.toISOString(),
          actualStartedAt: now.toISOString(),
          scheduledAtCanonical: pub.scheduledAt ? new Date(pub.scheduledAt).toISOString() : undefined,
          scheduleTimezone: pub.timezone || "UTC",
          ...(scheduleDelayMs !== undefined ? { scheduleDelayMs } : {}),
        },
      },
      { expectedStatus: ["scheduled", "publishing", "missed", "approved", "ready_to_publish"] },
    );
  } catch (casErr) {
    // Lost the race against a cancel (or another worker). Do not publish.
    console.warn(
      JSON.stringify({
        level: "warn",
        type: "publish_aborted_lost_race",
        publicationId: publicationId,
        jobId: job._id,
        reason: (casErr as Error)?.message,
      }),
    );
    return;
  }

  await store.saveActivity(job.workspaceId, {
    workspaceId: job.workspaceId,
    timestamp: now,
    event: "publication_publish_started",
    postId: publicationId,
    metadata: {
      publicationId: publicationId,
      platform: pub.platform,
      deliveryMode: pub.deliveryMode,
      automationJobId: job._id,
      operationId,
      attempt: attemptCount,
    },
  });

  // 3. Resolve the workspace-owned social account for this platform.
  // Honors publication.socialAccountId when set (ownership-verified);
  // otherwise falls back to the active account. Never trusts client input blindly.
  const accounts = await store.listSocialAccounts(job.workspaceId);
  let account = null;
  if (pub.socialAccountId) {
    account =
      accounts.find((a: any) => a._id === pub.socialAccountId && a.platform === pub.platform) ||
      null;
  }
  if (!account) {
    account = accounts.find(
      (a: any) => a.platform === pub.platform && (a.isActive || accounts.length === 1),
    );
  }

  if (!account) {
    const errorMsg = `No active ${pub.platform} social account found. Please connect your account in Settings.`;
    await store.updatePublication(job.workspaceId, publicationId, {
      status: "failed",
      errorMessage: "[NO_ACCOUNT] No active social account found. Please connect your account in Settings.",
    });
    await syncTerminalPublicationOccurrence(
      store,
      pub,
      "failed",
      "[NO_ACCOUNT] No active social account found. Please connect your account in Settings.",
    );
    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: new Date(),
      event: "publication_publish_failed",
      postId: publicationId,
      metadata: {
        publicationId: publicationId,
        platform: pub.platform,
        error: errorMsg,
      },
    });
    throw new Error(errorMsg);
  }

  // Enforce required LinkedIn publishing scope when scopes are recorded on the account.
  if (
    pub.platform === "linkedin" &&
    Array.isArray(account.scopes) &&
    account.scopes.length > 0 &&
    !account.scopes.includes("w_member_social")
  ) {
    const scopeMsg =
      "LinkedIn account is missing the required w_member_social permission. Please reconnect your account.";
    await store.updateSocialAccount(job.workspaceId, account._id!, {
      status: "attention_required",
      metadata: {
        ...(account.metadata ?? {}),
        lastErrorCode: "PERMISSION_DENIED",
        lastErrorMessage: scopeMsg,
      },
    }).catch(() => { });
    await store.updatePublication(
      job.workspaceId,
      publicationId,
      {
        status: "failed",
        errorMessage: `[PERMISSION_DENIED] ${scopeMsg}`,
      },
      { expectedStatus: ["publishing"] },
    );
    await syncTerminalPublicationOccurrence(store, pub, "failed", `[PERMISSION_DENIED] ${scopeMsg}`);
    throw new TerminalJobError(`[PERMISSION_DENIED] ${scopeMsg}`);
  }

  // Re-check workspace autopilot & publishing consent immediately before external dispatch
  // for autopilot-created publications (manual schedules remain unaffected).
  const pubSource = (pub.metadata as Record<string, unknown> | undefined)?.source;
  if (pubSource === "autopilot") {
    const currentAgentState = await store.getAgentState(job.workspaceId);
    const stillAuthorized =
      currentAgentState.automationMode === "autonomous" &&
      currentAgentState.autoPublishEnabled === true &&
      currentAgentState.publishingConsent === true;
    if (!stillAuthorized) {
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "cancelled",
          errorMessage: "Automatic publishing was disabled before dispatch.",
        },
        { expectedStatus: ["publishing"] },
      );
      await store.saveActivity(job.workspaceId, {
        workspaceId: job.workspaceId,
        timestamp: new Date(),
        event: "publication_cancelled",
        postId: publicationId,
        metadata: {
          reason: "consent_revoked_before_dispatch",
          publicationId,
          platform: pub.platform,
          automationMode: currentAgentState.automationMode,
          autoPublishEnabled: currentAgentState.autoPublishEnabled ?? false,
          publishingConsent: currentAgentState.publishingConsent ?? false,
        },
      });
      return;
    }
  }

  // 4. Resolve content text from metadata customEditedText, variant, or metadata content
  let contentText = "";
  let variantRecord: IContentVariant | null = null;
  let contentRecord: IContent | null = null;

  const customEdited = (pub.metadata as Record<string, unknown> | undefined)?.customEditedText;
  if (typeof customEdited === "string" && customEdited.trim()) {
    contentText = customEdited;
  }

  if (pub.contentVariantId) {
    const variant = await store.getContentVariantById(job.workspaceId, pub.contentVariantId);
    variantRecord = variant;
    if (!contentText && variant && variant.text?.trim()) {
      contentText = variant.text;
    }
  }

  // NOTE: We do NOT fall back to content.canonicalText. Internal canonical
  // thoughts, research notes, and thesis structures must never leak into
  // public post bodies. If variant and customEditedText are missing, the
  // publisher fails loudly with [NO_CONTENT] below.
  const parentContentId = pub.contentId ?? variantRecord?.contentId;
  if (parentContentId) {
    const content = await store.getContentById(job.workspaceId, parentContentId);
    contentRecord = content;
  }

  const metaContent = (pub.metadata as Record<string, unknown> | undefined)?.content;
  if (!contentText && typeof metaContent === "string" && metaContent.trim()) {
    contentText = metaContent;
  }

  if (!contentText.trim()) {
    const msg = `Publication ${publicationId} has no publishable text (variant, content and metadata are all empty).`;
    await store.updatePublication(
      job.workspaceId,
      publicationId,
      {
        status: "failed",
        errorMessage: `[NO_CONTENT] ${msg}`,
        metadata: {
          ...((fresh?.metadata as Record<string, unknown>) || {}),
          lastErrorCode: "NO_CONTENT",
          lastErrorMessage: msg,
        },
      },
      { expectedStatus: ["publishing"] },
    );
    await syncTerminalPublicationOccurrence(store, pub, "failed", `[NO_CONTENT] ${msg}`);
    throw new Error(msg);
  }

  const claimedBodyHash = pubMetadata.publishNowBodySha256;
  if (
    typeof publishNowClaimToken === "string" &&
    (typeof claimedBodyHash !== "string" || sha256Text(contentText) !== claimedBodyHash)
  ) {
    const message = "The persisted Publish Now body changed before dispatch; refusing to send.";
    await store.updatePublication(
      job.workspaceId,
      publicationId,
      {
        status: "failed",
        errorMessage: "[PUBLISH_NOW_BODY_CHANGED] The publishable body changed after it was claimed.",
        metadata: {
          ...pubMetadata,
          lastErrorCode: "PUBLISH_NOW_BODY_CHANGED",
          lastErrorMessage: message,
        },
      },
      { expectedStatus: ["publishing"] },
    );
    await syncTerminalPublicationOccurrence(
      store,
      pub,
      "failed",
      "[PUBLISH_NOW_BODY_CHANGED] The publishable body changed after it was claimed.",
    );
    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: new Date(),
      event: "publication_publish_failed",
      postId: publicationId,
      reason: message,
      metadata: {
        publicationId,
        platform: pub.platform,
        errorCode: "PUBLISH_NOW_BODY_CHANGED",
      },
    });
    return;
  }

  // 4b. Evidence + generation eligibility (defense in depth).
  //
  // The scheduling route runs the same check before a job is armed; this run
  // is the authoritative one, because a publication may have been created
  // before this gate existed or edited after scheduling. Terminal failure, no
  // retry: retrying cannot produce provenance that was never recorded.
  if (pub.deliveryMode !== "assisted") {
    let idea: IContentIdea | null = null;
    if (contentRecord?.ideaId) {
      try {
        idea = await store.getContentIdeaById(
          job.workspaceId,
          contentRecord.ideaId,
        );
      } catch {
        idea = null;
      }
    }
    let linkedTopic: ITopic | null = null;
    if (idea?.sourceTopicId) {
      try {
        const topics = await store.getTopics(job.workspaceId);
        linkedTopic = topics.find((t) => t._id === idea!.sourceTopicId) ?? null;
      } catch {
        linkedTopic = null;
      }
    }

    const eligibility = assessPublishEligibility({
      publication: pub,
      content: contentRecord,
      variant: variantRecord,
      idea,
      linkedTopic,
      text: contentText,
      platformMethodSupported: pub.platform
        ? getPublisher(pub.platform, pub.deliveryMode).deliveryMode === "api"
        : false,
    });

    if (!eligibility.eligible) {
      const code = eligibility.code ?? "PUBLICATION_INELIGIBLE";
      const message =
        eligibility.message ?? "Publication eligibility checks failed.";
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "failed",
          errorMessage: `[${code}] ${message}`,
          metadata: {
            ...((fresh?.metadata as Record<string, unknown>) ||
              (pub.metadata as Record<string, unknown>) ||
              {}),
            lastErrorCode: code,
            lastErrorMessage: message,
            lastErrorStage: eligibility.stage,
            generationOrigin: eligibility.generation?.origin ?? "unknown",
            trendStatus: eligibility.trend.status,
          },
        },
        { expectedStatus: ["publishing"] },
      );
      await syncTerminalPublicationOccurrence(store, pub, "failed", `[${code}] ${message}`);
      await store.saveActivity(job.workspaceId, {
        workspaceId: job.workspaceId,
        timestamp: new Date(),
        event: "publication_publish_failed",
        postId: publicationId,
        reason: message,
        metadata: {
          publicationId,
          platform: pub.platform,
          deliveryMode: pub.deliveryMode,
          eligibilityStage: eligibility.stage,
          errorCode: code,
          generationOrigin: eligibility.generation?.origin ?? "unknown",
          trendStatus: eligibility.trend.status,
        },
      });
      // Terminal: eligibility failures cannot be healed by retry (missing
      // provenance, deterministic origin, blocked content, stale validation,
      // etc.). Do not throw — throwing would make the dispatcher schedule a
      // retry and re-run this same doomed attempt. The publication is already
      // marked failed above; complete the job.
      return;
    }
  }

  // 5. Resolve media attachments
  let media: import("@/lib/publishing/types").PublishMedia | undefined;
  if ((pub.metadata as any)?.media?.items?.length) {
    media = (pub.metadata as any).media;
  } else if ((pub.metadata as any)?.mediaUrl || (pub.metadata as any)?.imageUrl) {
    media = {
      items: [
        {
          type: "image",
          url: (pub.metadata as any).mediaUrl || (pub.metadata as any).imageUrl,
        },
      ],
    };
  } else if (pub.contentId && store.listMediaAssetsByContent) {
    try {
      const assets = await store.listMediaAssetsByContent(job.workspaceId, pub.contentId);
      if (assets && assets.length > 0) {
        media = {
          items: assets
            .filter((a: any) => a.publicUrl || a.storagePath)
            .map((a: any) => ({
              type: a.type === "video" ? ("video" as const) : ("image" as const),
              url: a.publicUrl || a.storagePath,
            })),
        };
      }
    } catch {
      // Non-blocking
    }
  }

  // 6. Resolve publisher and execute.
  // The platform is required. It was previously passed through unchecked, so a
  // publication with no platform would reach the registry as `undefined` and
  // fail somewhere less obvious.
  //
  // The registry decides the publisher, keyed by delivery mode. An ASSISTED
  // publication must resolve to the assisted publisher and must never reach a
  // network publisher.
  //
  // This previously read:
  //     platform === "linkedin" ? new LinkedInPublisher({ tokenStore: store }) : basePublisher
  // which bypassed the registry for every linkedin publication regardless of
  // delivery mode. An assisted post that reached a publish job was therefore
  // sent to the real LinkedIn API — the exact outcome assisted mode exists to
  // prevent. The token-store injection is now applied only where it belongs:
  // the real LinkedIn publisher, in api mode.
  //
  // The injection must not REBUILD the publisher either: doing so discards the
  // instance resolved from the registry, so `registerPublisher("api:linkedin",
  // …)` was silently ignored — test doubles became live calls to
  // api.linkedin.com, and the tripwire publishers used to prove "assisted mode
  // never touches the network" were never wired in for linkedin. Clone the
  // resolved instance instead, so the registry stays authoritative and the
  // injected transport/fetch survives.
  const platform = pub.platform;
  if (!platform) {
    const msg = `Publication ${publicationId} has no platform; refusing to publish.`;
    await store.updatePublication(
      job.workspaceId,
      publicationId,
      {
        status: "failed",
        errorMessage: `[NO_PLATFORM] ${msg}`,
        metadata: {
          ...((fresh?.metadata as Record<string, unknown>) || {}),
          lastErrorCode: "NO_PLATFORM",
          lastErrorMessage: msg,
        },
      },
      { expectedStatus: ["publishing"] },
    );
    await syncTerminalPublicationOccurrence(store, pub, "failed", `[NO_PLATFORM] ${msg}`);
    throw new Error(msg);
  }
  const basePublisher = getPublisher(platform, pub.deliveryMode);
  const publisher =
    basePublisher instanceof LinkedInPublisher
      ? basePublisher.withTokenStore(store as never)
      : basePublisher;
  // Belt-and-braces: assert the resolved publisher actually agrees with the
  // delivery mode before any call is made, so a future registry edit cannot
  // silently re-open the assisted->network path.
  if (pub.deliveryMode === "assisted" && publisher.deliveryMode !== "assisted") {
    const msg =
      `Refusing to publish ${publicationId}: deliveryMode=assisted resolved to a ` +
      `${publisher.deliveryMode} publisher.`;
    await store.updatePublication(
      job.workspaceId,
      publicationId,
      {
        status: "failed",
        errorMessage: `[ASSISTED_PUBLISHER_MISMATCH] ${msg}`,
        metadata: {
          ...((fresh?.metadata as Record<string, unknown>) || {}),
          lastErrorCode: "ASSISTED_PUBLISHER_MISMATCH",
          lastErrorMessage: msg,
        },
      },
      { expectedStatus: ["publishing"] },
    );
    await syncTerminalPublicationOccurrence(store, pub, "failed", `[ASSISTED_PUBLISHER_MISMATCH] ${msg}`);
    throw new Error(msg);
  }
  // Counterpart to the guard above: an API publication must resolve to a real
  // API publisher. `getPublisher` deliberately falls back to the
  // AssistedPublisher for a platform that has none (threads, facebook,
  // generic), and that publisher "succeeds" locally with a synthetic
  // `assisted_…` id and an empty URL. Persisting that as `api_published` would
  // both lie in the dashboard and fire a false "SOCIQ published this for you"
  // email. Refuse the delivery instead of faking it.
  if (pub.deliveryMode !== "assisted" && publisher.deliveryMode !== "api") {
    const msg =
      `Refusing to publish ${publicationId}: deliveryMode=${pub.deliveryMode ?? "api"} resolved to a ` +
      `${publisher.deliveryMode} publisher.`;
    await store.updatePublication(
      job.workspaceId,
      publicationId,
      {
        status: "failed",
        errorMessage: `[API_PUBLISHER_MISMATCH] ${msg}`,
        metadata: {
          ...((fresh?.metadata as Record<string, unknown>) || {}),
          lastErrorCode: "API_PUBLISHER_MISMATCH",
          lastErrorMessage: msg,
        },
      },
      { expectedStatus: ["publishing"] },
    );
    await syncTerminalPublicationOccurrence(store, pub, "failed", `[API_PUBLISHER_MISMATCH] ${msg}`);
    throw new Error(msg);
  }
  const publishStartTime = Date.now();

  // Double-check cancellation right before dispatch
  const currentPub = await store.getPublicationById(job.workspaceId, publicationId);
  if (!currentPub || currentPub.status === "cancelled") {
    return;
  }
  if (isAlreadyConfirmed(currentPub)) {
    await syncPublishedOccurrence(store, job.workspaceId, currentPub);
    return;
  }

  // Cross-workspace account-level deduplication: ensure another workspace sharing
  // this connected member account has not already published identical content.
  if (typeof (store as any).findActiveDuplicateForAccount === "function" && account) {
    const accDup = await (store as any).findActiveDuplicateForAccount({
      platform: pub.platform,
      accountId: account.accountId,
      accountHandle: account.accountHandle,
      exactText: contentText,
      textSha256: sha256Text(contentText),
      excludePublicationId: publicationId,
    });
    if (accDup && (accDup.status === "api_published" || accDup.status === "published")) {
      const msg = `Identical content has already been published to this ${platform} account in another workspace publication (${accDup._id}). Cancelling duplicate dispatch.`;
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "cancelled",
          errorMessage: `[ACCOUNT_DUPLICATE_PUBLICATION] ${msg}`,
          metadata: {
            ...((currentPub.metadata as Record<string, unknown>) || {}),
            lastErrorCode: "ACCOUNT_DUPLICATE_PUBLICATION",
            lastErrorMessage: msg,
            duplicateOfPublicationId: accDup._id,
          },
        },
        { expectedStatus: ["publishing"] },
      );
      return;
    }
  }

  await assertJobLeaseHeld(store, job);

  // Persist durable pre-transmission identity immediately before calling the
  // external provider so any crash, lost response, or DB outage after this
  // point leaves unambiguous evidence of an in-flight external attempt.
  const attemptId = `${operationId}:attempt:${attemptCount}`;
  const preTransmitMeta: Record<string, unknown> = {
    ...((currentPub.metadata as Record<string, unknown>) || {}),
    operationId,
    externalAttemptId: attemptId,
    externalTransmissionStartedAt: now.toISOString(),
    publishingJobId: job._id,
    publishingClaimToken: job.claimToken,
    reconcileStartedAt:
      ((currentPub.metadata as Record<string, unknown>) || {}).reconcileStartedAt ??
      now.toISOString(),
  };
  await store.updatePublication(
    job.workspaceId,
    publicationId,
    { metadata: preTransmitMeta },
    {
      expectedStatus: ["publishing"],
      expectedPublishingClaimToken: job.claimToken,
    },
  );

  const result = await publisher.publish({
    publicationId,
    workspaceId: job.workspaceId,
    platform,
    content: contentText,
    account,
    media,
    metadata: preTransmitMeta,
    idempotencyKey: operationId,
  });

  const publishDurationMs = Date.now() - publishStartTime;

  // Structured observability log (never logs tokens, keys or secrets)
  console.log(
    JSON.stringify({
      level: "info",
      type: "publishing_attempt",
      publicationId: publicationId,
      operationId,
      automationJobId: job._id,
      platform: pub.platform,
      accountId: account._id,
      attempt: attemptCount,
      durationMs: publishDurationMs,
      result: result.success ? "success" : "failure",
      externalPostId: result.externalPostId || null,
      errorCode: result.error?.code || result.errorCode || null,
      retryable: result.error?.retryable ?? result.retryable ?? null,
    }),
  );

  // 7. Handle publish result
  if (result.success) {
    await assertJobLeaseHeld(store, job);
    try {
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "api_published",
          publishedAt: result.publishedAt || now,
          externalPostId: result.externalPostId,
          externalUrl: result.externalUrl || result.permalink,
          errorMessage: null,
          metadata: {
            ...preTransmitMeta,
            operationId,
            externalPostUrn: result.externalPostUrn || result.externalPostId,
            permalink: result.permalink || result.externalUrl,
            publishLatencyMs: publishDurationMs,
            verified: result.verified ?? undefined,
          },
        },
        {
          expectedStatus: ["publishing"],
          expectedPublishingClaimToken: job.claimToken,
        },
      );
    } catch (persistErr) {
      try {
        await store.updatePublication(job.workspaceId, publicationId, {
          status: "reconciling",
          errorMessage: `[POST_PUBLISH_PERSIST_FAILED] ${(persistErr as Error).message}`,
          metadata: {
            ...preTransmitMeta,
            operationId,
            needsReconciliation: true,
            externalPostId: result.externalPostId,
            externalUrl: result.externalUrl || result.permalink,
          },
        });
      } catch {
        // Best effort: externalTransmissionStartedAt is already durably
        // persisted so any replacement worker enters reconciliation.
      }
      throw new TerminalJobError(
        `[POST_PUBLISH_PERSIST_FAILED] Published externally (${result.externalPostId || operationId}) but failed to persist api_published: ${(persistErr as Error).message}`,
      );
    }

    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: now,
      event: "publication_api_published",
      postId: publicationId,
      metadata: {
        publicationId: publicationId,
        platform: pub.platform,
        externalPostId: result.externalPostId,
        externalUrl: result.externalUrl || result.permalink,
        automationJobId: job._id,
        operationId,
        publishLatencyMs: publishDurationMs,
      },
    });

    // Occurrence lockstep: the durable `api_published` CAS above (fenced by
    // status + publishNow claim token) is the provider-proof write; only now
    // may the occurrence advance to `published`. If this throws, the job
    // retries and the already-confirmed path above re-syncs with no re-send.
    await syncPublishedOccurrence(store, job.workspaceId, {
      ...currentPub,
      _id: publicationId,
      status: "api_published",
      externalPostId: result.externalPostId,
      occurrenceId: currentPub.occurrenceId,
    });

    // Email 3 — SOCIQ published through the platform API. Awaited, but only
    // after the durable `api_published` write and the `publication_api_published`
    // activity above, and wrapped so an email failure cannot change the job
    // result. The publication object is rebuilt from the row that was actually
    // written plus the publisher result, so the helper's gates (a real
    // externalPostId, deliveryMode `api`, preserved `verified` flag) are
    // evaluated against the persisted facts rather than an optimistic guess.
    try {
      await sendAutonomousPublicationEmail({
        publication: {
          ...currentPub,
          status: "api_published",
          deliveryMode: currentPub.deliveryMode ?? "api",
          externalPostId: result.externalPostId,
          externalUrl: result.externalUrl || result.permalink,
          publishedAt: result.publishedAt || new Date(),
          metadata: {
            ...((currentPub.metadata as Record<string, unknown>) || {}),
            verified: result.verified,
          },
        },
        contentPreview: contentText,
        store,
      });
    } catch (emailErr) {
      console.warn(
        `[dispatcher] Autonomous confirmation email failed for publication ${publicationId}:`,
        sanitizeEmailError(emailErr),
      );
    }
  } else {
    await assertJobLeaseHeld(store, job);
    const errorDetails = result.error || {
      code: result.errorCode || "UNKNOWN_PUBLISH_ERROR",
      message: "Publication failed without specific error details.",
      retryable: result.retryable ?? false,
    };

    // Social Account Health Hardening:
    // If publish failed due to expired, invalid, or missing authentication, transition
    // the social account into "attention_required" so the user is immediately alerted.
    const isAuthError = [
      "AUTH_EXPIRED",
      "TOKEN_EXPIRED",
      "TOKEN_REFRESH_FAILED",
      "MISSING_TOKEN",
      "MISSING_AUTHOR_IDENTITY",
      "AUTH_DECRYPTION_FAILED",
      "INVALID_CREDENTIALS",
      "PERMISSION_DENIED",
    ].includes(errorDetails.code);

    if (isAuthError && account._id && store.updateSocialAccount) {
      try {
        await store.updateSocialAccount(job.workspaceId, account._id, {
          status: "attention_required",
        });
        await store.saveActivity(job.workspaceId, {
          workspaceId: job.workspaceId,
          timestamp: new Date(),
          event: "social_account_attention_required",
          postId: publicationId,
          metadata: {
            accountId: account._id,
            platform: pub.platform,
            accountHandle: account.accountHandle,
            errorCode: errorDetails.code,
            reason: errorDetails.message,
          },
        });
      } catch {
        // Non-blocking error logging
      }
    }

    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: now,
      event: "publication_publish_failed",
      postId: publicationId,
      metadata: {
        publicationId: publicationId,
        platform: pub.platform,
        errorCode: errorDetails.code,
        errorMessage: errorDetails.message,
        retryable: errorDetails.retryable,
        operationId,
      },
    });

    if (errorDetails.code === "AMBIGUOUS_PUBLISH") {
      // Transport died without confirmation: LinkedIn may already have the
      // post. Park as reconciling with full context — never mark FAILED here,
      // so the next worker pass re-checks instead of double-posting.
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "reconciling",
          errorMessage: `[${errorDetails.code}] ${errorDetails.message}`,
          metadata: {
            ...preTransmitMeta,
            operationId,
            lastErrorCode: errorDetails.code,
            lastErrorMessage: errorDetails.message,
            publishLatencyMs: publishDurationMs,
            needsReconciliation: true,
          },
        },
        {
          expectedStatus: ["publishing"],
          expectedPublishingClaimToken: job.claimToken,
        },
      );
      throw new Error(`[AMBIGUOUS_PUBLISH] Reconciliation required for operation ${operationId}.`);
    }

    if (errorDetails.retryable) {
      // Confirmed pre-creation retryable failure (e.g. 429): clear the
      // in-flight transmission marker and revert to scheduled.
      const { externalTransmissionStartedAt: _cleared, ...restMeta } = preTransmitMeta;
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "scheduled",
          errorMessage: `[${errorDetails.code}] ${errorDetails.message}`,
          metadata: {
            ...restMeta,
            operationId,
            lastErrorCode: errorDetails.code,
            lastErrorMessage: errorDetails.message,
            publishLatencyMs: publishDurationMs,
          },
        },
        {
          expectedStatus: ["publishing"],
          expectedPublishingClaimToken: job.claimToken,
        },
      );

      await store.saveActivity(job.workspaceId, {
        workspaceId: job.workspaceId,
        timestamp: now,
        event: "publication_retry_scheduled",
        postId: publicationId,
        metadata: {
          publicationId: publicationId,
          platform: pub.platform,
          errorCode: errorDetails.code,
          attempt: attemptCount,
          operationId,
        },
      });

      throw new RetryableJobError(`[${errorDetails.code}] ${errorDetails.message}`, errorDetails.retryAfterSec);
    } else {
      // Terminal failure — dead-letter immediately without retrying
      await store.updatePublication(
        job.workspaceId,
        publicationId,
        {
          status: "failed",
          errorMessage: `[${errorDetails.code}] ${errorDetails.message}`,
          metadata: {
            ...preTransmitMeta,
            operationId,
            lastErrorCode: errorDetails.code,
            lastErrorMessage: errorDetails.message,
            publishLatencyMs: publishDurationMs,
          },
        },
        {
          expectedStatus: ["publishing"],
          expectedPublishingClaimToken: job.claimToken,
        },
      );
      await syncTerminalPublicationOccurrence(
        store,
        pub,
        "failed",
        `[${errorDetails.code}] ${errorDetails.message}`,
      );
      throw new TerminalJobError(`[${errorDetails.code}] ${errorDetails.message}`);
    }
  }
}

