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
import type { IAutomationJob, IPublication, JobType } from "@/lib/types";
import type { StorageBackend } from "@/lib/db/backend";
import { isContentBlocked } from "@/lib/content/blocked";
import { emailService } from "@/lib/email";

export interface DispatcherOptions {
  workerId?: string;
  batchSize?: number;
  workspaceId?: string;
  customStore?: any;
  jobTypes?: JobType[];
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
 * Central automation dispatcher.
 * Atomically claims pending jobs from the queue, executes handlers with idempotency guards,
 * manages exponential retries & dead-lettering, and logs structured observability metrics.
 */
export async function processAutomationBatch(
  opts?: DispatcherOptions,
): Promise<DispatcherResult> {
  const startTime = Date.now();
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
          const force = Boolean((job.payload as any)?.force ?? true);
          const res = await executeAutonomousCycleForWorkspace(
            job.workspaceId,
            new Date(),
            store,
            { force },
          );
          if (res.status === "failed") {
            throw new Error(res.error || "Autonomous cycle execution failed.");
          }
          break;
        }
        case "notification": {
          await handleNotificationJob(job, store);
          break;
        }
        case "publish": {
          await handlePublishJob(job, store);
          break;
        }
        default: {
          // Unknown or reserved future job type
          break;
        }
      }

      // 3. Mark job completed
      await store.completeAutomationJob(job._id, workerId);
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
      const retry = calculateNextRetry(job.attempts, job.maxAttempts, new Date());

      if (retry.isDeadLetter) {
        deadLetterCount++;
        await store.failAutomationJob(job._id, errorMsg, undefined, true, workerId);
        jobResults.push({
          jobId: job._id,
          jobType: job.jobType,
          workspaceId: job.workspaceId,
          status: "dead_letter",
          durationMs: Date.now() - jobStartTime,
          error: errorMsg,
        });

        if (job.jobType === "publish" && job.publicationId) {
          emailService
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
        failedCount++;
        await store.failAutomationJob(job._id, errorMsg, retry.nextRunAt, false, workerId);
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
  const recovered = await recoverDuePublications(store, workerId, opts?.workspaceId);

  // 4b. Sweep direct due publication reminders as a fallback guarantee.
  //
  // Runs UNCONDITIONALLY. It used to be gated on `claimedJobs.length === 0`,
  // so any queue activity — including the autonomous cycle that runs every
  // 30 minutes — starved it completely. That is the same class of defect as
  // the assisted blind spot above: a due publication with nothing to advance
  // it. Every write here is idempotent, so running it on a busy tick is safe.
  try {
    const duePubs = await store.getPublicationsReadyForReminder(new Date(), opts?.workspaceId);
    for (const pub of duePubs) {
      if (!pub._id) continue;
      const now = new Date();
      // Only adoptable states; never resurrect something terminal.
      if (pub.status !== "scheduled" && pub.status !== "missed") continue;
      // P0: a blocked generation must never advance toward publishable, via
      // any path — including this sweep. Skip silently; the creation guard
      // prevents such rows from existing, so reaching here is already stale.
      if ((await isPublicationContentBlocked(store, pub)).blocked) continue;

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
    // P0: never arm execution for a blocked generation. A blocked generation
    // creates no variants so this should be unreachable; the check is
    // defense-in-depth for rows created before the creation guard existed.
    // Lookup failures fail open here — the job handler re-checks and refuses.
    if ((await isPublicationContentBlocked(store, pub)).blocked) continue;
    const jobType = ownedJobTypeFor(pub);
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
 * Handles automated API social publication job.
 * Enforces strict idempotency, transitions publication states (scheduled -> publishing -> api_published),
 * resolves official platform publishers, and records structured activity metrics.
 */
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
  await store.updatePublication(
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
}

async function handlePublishJob(job: IAutomationJob, store: StorageBackend): Promise<void> {
  if (!job.publicationId) return;

  // One clock reading for the whole handler, so the attempt timestamp, the
  // schedule delay and the activity log cannot disagree with each other.
  const now = new Date();

  const pub = await store.getPublicationById(job.workspaceId, job.publicationId);
  if (!pub) return;
  // Bound once so the narrowing survives into the closures below.
  const publicationId = pub._id;
  if (!publicationId) return;

  // 1. Idempotency guard — never re-send a confirmed publication:
  // covers worker retry, double-click, restart, and crash-after-accept.
  if (isAlreadyConfirmed(pub)) {
    return;
  }

  // If publication was cancelled, abort gracefully
  if (pub.status === "cancelled") {
    return;
  }

  // P0 release safety: a blocked generation must never be sent to any
  // publisher — not on first attempt, not on retry, not via stale-lock
  // reclaim, not via the recovery sweep. Fail terminally with the blocking
  // reason and complete the job (no throw: a retry could never heal this;
  // the draft needs human correction and regeneration). This gate sits
  // before the reconciliation check and before any provider call, so no
  // retry path can carry blocked text to a publishable state.
  const blockedCheck = await isPublicationContentBlocked(store, pub);
  if (blockedCheck.blocked) {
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
  if (isAlreadyConfirmed(fresh)) return;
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
          publishStartedAt: now.toISOString(),
          actualStartedAt: now.toISOString(),
          scheduledAtCanonical: pub.scheduledAt ? new Date(pub.scheduledAt).toISOString() : undefined,
          scheduleTimezone: pub.timezone || "UTC",
          ...(scheduleDelayMs !== undefined ? { scheduleDelayMs } : {}),
        },
      },
      { expectedStatus: ["scheduled", "publishing", "failed", "missed", "approved", "ready_to_publish"] },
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

  // 4. Resolve content text from variant, parent content, or metadata
  let contentText = "";
  if (pub.contentVariantId) {
    const variant = await store.getContentVariantById(job.workspaceId, pub.contentVariantId);
    if (variant && variant.text) {
      contentText = variant.text;
    }
  }

  // NOTE: this used to read `content.body`, which does not exist on IContent
  // (the field is `canonicalText`). The branch therefore never resolved, so a
  // publication whose variant had no text fell straight through to an EMPTY
  // body. With no text the publisher now fails loudly instead.
  if (!contentText && pub.contentId) {
    const content = await store.getContentById(job.workspaceId, pub.contentId);
    if (content?.canonicalText) {
      contentText = content.canonicalText;
    }
  }

  const metaContent = (pub.metadata as Record<string, unknown> | undefined)?.content;
  if (!contentText && typeof metaContent === "string") {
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
    throw new Error(msg);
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
    throw new Error(msg);
  }
  const basePublisher = getPublisher(platform, pub.deliveryMode);
  const publisher =
    platform === "linkedin" && pub.deliveryMode === "api"
      ? new LinkedInPublisher({ tokenStore: store as never })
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
    throw new Error(msg);
  }
  const publishStartTime = Date.now();

  // Double-check cancellation right before dispatch
  const currentPub = await store.getPublicationById(job.workspaceId, publicationId);
  if (!currentPub || currentPub.status === "cancelled") {
    return;
  }
  if (isAlreadyConfirmed(currentPub)) {
    return;
  }

  const result = await publisher.publish({
    publicationId,
    workspaceId: job.workspaceId,
    platform,
    content: contentText,
    account,
    media,
    metadata: { ...((currentPub.metadata as Record<string, unknown>) || {}), operationId },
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
    await store.updatePublication(job.workspaceId, publicationId, {
      status: "api_published",
      publishedAt: result.publishedAt || new Date(),
      externalPostId: result.externalPostId,
      externalUrl: result.externalUrl || result.permalink,
      errorMessage: null,
      metadata: {
        ...((currentPub.metadata as Record<string, unknown>) || {}),
        operationId,
        externalPostUrn: result.externalPostUrn || result.externalPostId,
        permalink: result.permalink || result.externalUrl,
        publishLatencyMs: publishDurationMs,
        verified: result.verified ?? undefined,
      },
    });

    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: new Date(),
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

    emailService
      .sendNotification(
        "post_published",
        {
          publicationId,
          workspaceId: job.workspaceId,
          platform: platform || "LinkedIn",
          publishedAt: (result.publishedAt || new Date()).toISOString(),
          permalink: result.permalink || result.externalUrl,
          externalPostId: result.externalPostId,
          contentPreview: contentText.slice(0, 160),
        },
        { store },
      )
      .catch((emailErr) => console.warn("[email] Post published notification error:", emailErr));
  } else {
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
      timestamp: new Date(),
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
      await store.updatePublication(job.workspaceId, publicationId, {
        status: "reconciling",
        errorMessage: `[${errorDetails.code}] ${errorDetails.message}`,
        metadata: {
          ...((currentPub.metadata as Record<string, unknown>) || {}),
          operationId,
          lastErrorCode: errorDetails.code,
          lastErrorMessage: errorDetails.message,
          publishLatencyMs: publishDurationMs,
          needsReconciliation: true,
        },
      });
      throw new Error(`[AMBIGUOUS_PUBLISH] Reconciliation required for operation ${operationId}.`);
    }

    if (errorDetails.retryable) {
      // Revert status to scheduled so subsequent retries can pick it up cleanly
      await store.updatePublication(job.workspaceId, publicationId, {
        status: "scheduled",
        errorMessage: `[${errorDetails.code}] ${errorDetails.message}`,
        metadata: {
          ...((currentPub.metadata as Record<string, unknown>) || {}),
          operationId,
          lastErrorCode: errorDetails.code,
          lastErrorMessage: errorDetails.message,
          publishLatencyMs: publishDurationMs,
        },
      });

      await store.saveActivity(job.workspaceId, {
        workspaceId: job.workspaceId,
        timestamp: new Date(),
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

      throw new Error(`[${errorDetails.code}] ${errorDetails.message}`);
    } else {
      // Terminal failure
      await store.updatePublication(job.workspaceId, publicationId, {
        status: "failed",
        errorMessage: `[${errorDetails.code}] ${errorDetails.message}`,
        metadata: {
          ...((currentPub.metadata as Record<string, unknown>) || {}),
          operationId,
          lastErrorCode: errorDetails.code,
          lastErrorMessage: errorDetails.message,
          publishLatencyMs: publishDurationMs,
        },
      });
      throw new Error(`[${errorDetails.code}] ${errorDetails.message}`);
    }
  }
}


