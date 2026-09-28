import { ensureStore } from "@/lib/db/connect";
import type { IAutomationJob, JobType } from "@/lib/types";

/**
 * Exponential backoff delays in seconds:
 * Attempt 1: 1 minute (60s)
 * Attempt 2: 5 minutes (300s)
 * Attempt 3: 15 minutes (900s)
 * Attempt 4: 30 minutes (1800s)
 * Attempt 5+: Dead letter
 */
export const RETRY_DELAYS_SECONDS = [60, 300, 900, 1800];
export const DEFAULT_MAX_ATTEMPTS = 5;

export interface RetryCalculation {
  isDeadLetter: boolean;
  nextRunAt?: Date;
  delaySeconds: number;
}

export function calculateNextRetry(
  attempts: number,
  maxAttempts: number = DEFAULT_MAX_ATTEMPTS,
  now: Date = new Date(),
  jitterSeed?: number,
): RetryCalculation {
  if (attempts >= maxAttempts) {
    return { isDeadLetter: true, delaySeconds: 0 };
  }

  const delayIdx = Math.min(attempts - 1, RETRY_DELAYS_SECONDS.length - 1);
  const baseSeconds = RETRY_DELAYS_SECONDS[Math.max(0, delayIdx)];
  // Full jitter: randomize 50–100% of the base delay so concurrent failures
  // do not retry in lockstep against LinkedIn rate limits.
  const rand = typeof jitterSeed === "number" ? jitterSeed : Math.random();
  const delaySeconds = Math.max(1, Math.round(baseSeconds * (0.5 + rand * 0.5)));
  const nextRunAt = new Date(now.getTime() + delaySeconds * 1000);

  return {
    isDeadLetter: false,
    nextRunAt,
    delaySeconds,
  };
}

export async function enqueueAutomationJob(
  workspaceId: string,
  jobType: JobType,
  runAt: Date = new Date(),
  opts?: {
    publicationId?: string;
    maxAttempts?: number;
    payload?: Record<string, unknown>;
    customStore?: any;
  },
): Promise<IAutomationJob> {
  const store = opts?.customStore?.customStore ?? opts?.customStore ?? (await ensureStore());
  if (typeof store.init === "function") {
    await store.init();
  }

  return store.createAutomationJob({
    workspaceId,
    jobType,
    status: "queued",
    publicationId: opts?.publicationId,
    runAt,
    maxAttempts: opts?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    payload: opts?.payload,
  });
}

export async function enqueueReminderJob(
  workspaceId: string,
  publicationId: string,
  reminderAt: Date,
  customStoreOrOpts?: any,
): Promise<IAutomationJob> {
  const customStore = customStoreOrOpts?.customStore ?? customStoreOrOpts;
  return enqueueAutomationJob(workspaceId, "reminder", reminderAt, {
    publicationId,
    customStore,
  });
}

export async function enqueuePublishJob(
  workspaceId: string,
  publicationId: string,
  publishAt: Date,
  customStoreOrOpts?: any,
): Promise<IAutomationJob> {
  const customStore = customStoreOrOpts?.customStore ?? customStoreOrOpts;
  return enqueueAutomationJob(workspaceId, "publish", publishAt, {
    publicationId,
    customStore,
  });
}

export async function enqueueAutonomousCycleJob(
  workspaceId: string,
  runAt: Date = new Date(),
  opts?: {
    force?: boolean;
    payload?: Record<string, unknown>;
    customStore?: any;
  },
): Promise<IAutomationJob> {
  return enqueueAutomationJob(workspaceId, "autonomous_cycle", runAt, {
    customStore: opts?.customStore,
    payload: {
      force: opts?.force ?? true,
      ...opts?.payload,
    },
  });
}

export async function enqueueNotificationJob(
  workspaceId: string,
  publicationId: string,
  payload?: Record<string, unknown>,
  runAt: Date = new Date(),
  customStore?: any,
): Promise<IAutomationJob> {
  return enqueueAutomationJob(workspaceId, "notification", runAt, {
    publicationId,
    payload,
    customStore,
  });
}

