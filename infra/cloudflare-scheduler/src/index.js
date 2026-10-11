/**
 * SOCIQ external scheduler trigger — Cloudflare Worker (free tier).
 *
 * Vercel Hobby rejects sub-daily `vercel.json` cron expressions, so the
 * scheduling bell is rung here instead and the application endpoint stays
 * scheduler-provider neutral.
 *
 * This Worker knows exactly three things: the scheduler URL, the reminder
 * fallback URL, and the shared secret. It knows nothing about Supabase — the
 * database is reached only through the application endpoint it calls.
 *
 * Failure semantics: the reminder endpoint is NOT a second cron. It is called
 * at most once per invocation, and only when the primary call returns non-2xx
 * or fails outright. No recursion, no retry loop.
 */

// Kept under the route's `maxDuration = 60` so a slow-but-successful tick is
// not misread as a failure and needlessly triggers the fallback.
const PRIMARY_TIMEOUT_MS = 55_000;
const FALLBACK_TIMEOUT_MS = 30_000;

/**
 * One authenticated GET. Resolves to an outcome object instead of throwing, so
 * the caller can decide whether the fallback is warranted.
 */
async function invoke(url, secret, timeoutMs) {
  const at = new Date().toISOString();
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { "x-cron-secret": secret },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { at, status: res.status, ok: res.ok };
  } catch (err) {
    // Report the failure class only. The secret lives in a header and is never
    // part of an error message, and nothing here echoes the request options.
    return { at, status: null, ok: false, error: (err && err.name) || "FetchError" };
  }
}

export default {
  async scheduled(controller, env) {
    const cron = controller && controller.cron;

    if (!env.SCHEDULER_URL || !env.CRON_SECRET) {
      // A config error must not burn the fallback or emit a misleading failure
      // every minute. Log it once per tick with no secret material.
      console.log(
        JSON.stringify({
          cron,
          error: "config_missing",
          detail: "SCHEDULER_URL and CRON_SECRET must both be configured",
        }),
      );
      return;
    }

    const primary = await invoke(env.SCHEDULER_URL, env.CRON_SECRET, PRIMARY_TIMEOUT_MS);

    if (primary.ok) {
      let notificationsStatus = null;
      if (env.NOTIFICATIONS_URL) {
        const notifRes = await invoke(env.NOTIFICATIONS_URL, env.CRON_SECRET, 15_000);
        notificationsStatus = notifRes.status;
      }
      console.log(JSON.stringify({ cron, at: primary.at, schedulerStatus: primary.status, ...(notificationsStatus !== null ? { notificationsStatus } : {}) }));
      return;
    }

    const fallback = env.REMINDER_URL
      ? await invoke(env.REMINDER_URL, env.CRON_SECRET, FALLBACK_TIMEOUT_MS)
      : { at: new Date().toISOString(), status: null, ok: false, error: "REMINDER_URL_not_set" };

    console.log(
      JSON.stringify({
        cron,
        at: primary.at,
        schedulerStatus: primary.status,
        schedulerError: primary.error ?? null,
        fallbackUsed: true,
        fallbackStatus: fallback.status,
        fallbackError: fallback.error ?? null,
      }),
    );
  },
};
