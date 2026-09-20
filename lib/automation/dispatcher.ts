import { randomUUID } from "crypto";
import { ensureStore } from "@/lib/db/connect";
import { calculateNextRetry } from "@/lib/automation/queue";
import { executeAutonomousCycleForWorkspace } from "@/lib/automation/runAutonomousCycle";
import { getPublisher } from "@/lib/publishing/registry";
import type { IAutomationJob } from "@/lib/types";

export interface DispatcherOptions {
  workerId?: string;
  batchSize?: number;
  workspaceId?: string;
  customStore?: any;
}

export interface DispatcherResult {
  workerId: string;
  claimedCount: number;
  completedCount: number;
  failedCount: number;
  deadLetterCount: number;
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
      await store.completeAutomationJob(job._id);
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
        await store.failAutomationJob(job._id, errorMsg, undefined, true);
        jobResults.push({
          jobId: job._id,
          jobType: job.jobType,
          workspaceId: job.workspaceId,
          status: "dead_letter",
          durationMs: Date.now() - jobStartTime,
          error: errorMsg,
        });
      } else {
        failedCount++;
        await store.failAutomationJob(job._id, errorMsg, retry.nextRunAt, false);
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

  // 4. Sweep any direct due publication reminders as a fallback guarantee
  if (claimedJobs.length === 0) {
    try {
      const duePubs = await store.getPublicationsReadyForReminder(new Date(), opts?.workspaceId);
      for (const pub of duePubs) {
        if (!pub._id) continue;
        const now = new Date();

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

        await store.updatePublication(pub.workspaceId, pub._id, {
          status: "ready_to_publish",
          readyAt: now,
        });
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
          },
        });
      }
    } catch {
      // Non-blocking fallback
    }
  }

  return {
    workerId,
    claimedCount: claimedJobs.length,
    completedCount,
    failedCount,
    deadLetterCount,
    durationMs: Date.now() - startTime,
    jobResults,
  };
}

/**
 * Handles publication reminder job idempotently.
 * Transitions scheduled publication -> ready_to_publish, logs activity,
 * and enqueues a decoupled notification job so notification failure never affects publication state.
 */
async function handleReminderJob(job: IAutomationJob, store: any): Promise<void> {
  if (!job.publicationId) return;

  const pub = await store.getPublicationById(job.workspaceId, job.publicationId);
  if (!pub) return;

  // Idempotency check: if not scheduled, it was already handled or cancelled/published
  if (pub.status !== "scheduled") {
    return;
  }

  const now = new Date();
  await store.updatePublication(job.workspaceId, job.publicationId, {
    status: "ready_to_publish",
    readyAt: now,
  });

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
async function handlePublishJob(job: IAutomationJob, store: any): Promise<void> {
  if (!job.publicationId) return;

  const pub = await store.getPublicationById(job.workspaceId, job.publicationId);
  if (!pub) return;

  // 1. Idempotency guard:
  // If post was already published or has an external ID, do not publish again.
  if (pub.externalPostId || pub.status === "api_published") {
    return;
  }

  // If publication was cancelled, abort gracefully
  if (pub.status === "cancelled") {
    return;
  }

  // 2. Transition status to "publishing"
  const now = new Date();
  await store.updatePublication(job.workspaceId, pub._id, {
    status: "publishing",
  });

  await store.saveActivity(job.workspaceId, {
    workspaceId: job.workspaceId,
    timestamp: now,
    event: "publication_publish_started",
    postId: pub._id,
    metadata: {
      publicationId: pub._id,
      platform: pub.platform,
      deliveryMode: pub.deliveryMode,
      automationJobId: job._id,
    },
  });

  // 3. Resolve active social account for this platform
  const accounts = await store.listSocialAccounts(job.workspaceId);
  const account = accounts.find(
    (a: any) => a.platform === pub.platform && (a.isActive || accounts.length === 1)
  );

  if (!account) {
    const errorMsg = `No active ${pub.platform} social account found. Please connect your account in Settings.`;
    await store.updatePublication(job.workspaceId, pub._id, {
      status: "failed",
    });
    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: new Date(),
      event: "publication_publish_failed",
      postId: pub._id,
      metadata: {
        publicationId: pub._id,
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

  if (!contentText && pub.contentId) {
    const content = await store.getContentById(job.workspaceId, pub.contentId);
    if (content && content.body) {
      contentText = content.body;
    }
  }

  if (!contentText && (pub.metadata as any)?.content) {
    contentText = (pub.metadata as any).content;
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

  // 6. Resolve publisher and execute
  const publisher = getPublisher(pub.platform, pub.deliveryMode);
  const publishStartTime = Date.now();

  // Double-check cancellation right before dispatch
  const currentPub = await store.getPublicationById(job.workspaceId, pub._id);
  if (!currentPub || currentPub.status === "cancelled") {
    return;
  }
  if (currentPub.externalPostId || currentPub.status === "api_published") {
    return;
  }

  const result = await publisher.publish({
    publicationId: pub._id,
    workspaceId: job.workspaceId,
    platform: pub.platform,
    content: contentText,
    account,
    media,
    metadata: pub.metadata,
    idempotencyKey: `pub_${pub._id}`,
  });

  const publishDurationMs = Date.now() - publishStartTime;

  // Structured observability log (never logs tokens, keys or secrets)
  console.log(
    JSON.stringify({
      level: "info",
      type: "publishing_attempt",
      publicationId: pub._id,
      automationJobId: job._id,
      platform: pub.platform,
      accountId: account._id,
      attempt: (job.attempts || 0) + 1,
      durationMs: publishDurationMs,
      result: result.success ? "success" : "failure",
      externalPostId: result.externalPostId || null,
      errorCode: result.error?.code || null,
    }),
  );

  // 7. Handle publish result
  if (result.success) {
    await store.updatePublication(job.workspaceId, pub._id, {
      status: "api_published",
      publishedAt: result.publishedAt || new Date(),
      externalPostId: result.externalPostId,
      externalUrl: result.externalUrl,
    });

    await store.saveActivity(job.workspaceId, {
      workspaceId: job.workspaceId,
      timestamp: new Date(),
      event: "publication_api_published",
      postId: pub._id,
      metadata: {
        publicationId: pub._id,
        platform: pub.platform,
        externalPostId: result.externalPostId,
        externalUrl: result.externalUrl,
        automationJobId: job._id,
      },
    });
  } else {
    const errorDetails = result.error || {
      code: "UNKNOWN_PUBLISH_ERROR",
      message: "Publication failed without specific error details.",
      retryable: false,
    };

    // Social Account Health Hardening:
    // If publish failed due to expired, invalid, or missing authentication, transition
    // the social account into "attention_required" so the user is immediately alerted.
    const isAuthError = [
      "AUTH_EXPIRED",
      "TOKEN_EXPIRED",
      "MISSING_TOKEN",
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
          postId: pub._id,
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
      postId: pub._id,
      metadata: {
        publicationId: pub._id,
        platform: pub.platform,
        errorCode: errorDetails.code,
        errorMessage: errorDetails.message,
        retryable: errorDetails.retryable,
      },
    });

    if (errorDetails.retryable) {
      // Revert status to scheduled so subsequent retries can pick it up cleanly
      await store.updatePublication(job.workspaceId, pub._id, {
        status: "scheduled",
      });

      await store.saveActivity(job.workspaceId, {
        workspaceId: job.workspaceId,
        timestamp: new Date(),
        event: "publication_retry_scheduled",
        postId: pub._id,
        metadata: {
          publicationId: pub._id,
          platform: pub.platform,
          errorCode: errorDetails.code,
          attempt: (job.attempts || 0) + 1,
        },
      });

      throw new Error(`[${errorDetails.code}] ${errorDetails.message}`);
    } else {
      // Terminal failure
      await store.updatePublication(job.workspaceId, pub._id, {
        status: "failed",
      });
      throw new Error(`[${errorDetails.code}] ${errorDetails.message}`);
    }
  }
}


