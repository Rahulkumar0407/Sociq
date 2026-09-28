/**
 * Bounded HTTP for provider calls (P0 §10, §11).
 *
 * WHY THIS EXISTS
 * ---------------
 * `fetch` with no `signal` can hang indefinitely. For the publish call that is
 * not a slow request, it is a correctness bug:
 *
 *   1. The worker holds the job's `processing` lock while awaiting.
 *   2. `claim_automation_jobs` re-claims any `processing` row whose
 *      `locked_at` is older than 10 minutes (migration 0007, line 80).
 *   3. So a hung socket guarantees a second worker re-claims the same job and
 *      re-sends the post. Nothing has recorded a provider post id, so
 *      `isAlreadyConfirmed()` is false and the second attempt publishes
 *      AGAIN. One slow socket, two public LinkedIn posts.
 *
 * With a bounded timeout the hang becomes an ordinary transport error, which
 * the publisher already classifies as AMBIGUOUS_PUBLISH — an explicit,
 * reconcilable state instead of a silent duplicate.
 *
 * The timeout is deliberately generous relative to LinkedIn's real latency
 * (seconds) so it fires on genuine hangs, not on slow successes. It is
 * comfortably under the 10-minute stale-lock window so the job is released
 * and rescheduled by the normal retry path rather than by lock theft.
 */
import { fetchWithTimeout } from "@/lib/agent/http";

/** Publish: generous, but far below the 10-minute stale-lock reclaim. */
export const DEFAULT_PUBLISH_TIMEOUT_MS = 30_000;
/** Follow-up verification read: short, and its failure is non-fatal anyway. */
export const DEFAULT_VERIFY_TIMEOUT_MS = 8_000;

export class ProviderTimeoutError extends Error {
  readonly code = "PROVIDER_TIMEOUT";
  readonly timeoutMs: number;
  constructor(timeoutMs: number, url?: string) {
    super(
      `Request to ${url || "provider"} did not complete within ${timeoutMs}ms. ` +
        `The provider may still have accepted it, so this is treated as an ambiguous outcome, not a failure.`,
    );
    this.name = "ProviderTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

/**
 * `fetch` that ALWAYS settles within `timeoutMs`.
 *
 * Uses an AbortSignal so the underlying socket is actually torn down rather
 * than merely abandoned — an abandoned promise still holds the worker's
 * event loop and the job lock.
 */
export async function fetchWithHardTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number = DEFAULT_PUBLISH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new ProviderTimeoutError(timeoutMs, url);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Exported for reuse by other providers; the agent helper stays unchanged. */
export { fetchWithTimeout };
