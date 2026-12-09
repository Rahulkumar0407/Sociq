/**
 * SOCIQ external scheduler trigger — Cloudflare Worker (free tier).
 *
 * Vercel Hobby rejects sub-daily `vercel.json` cron expressions, so the
 * scheduling bell is rung here instead and the application endpoint stays
 * scheduler-provider neutral.
 *
 * This Worker knows exactly four things: the publish scheduler URL, the
 * reminder fallback URL, the trending-refresh URL, and the shared secret. It
 * knows nothing about Supabase — the database is reached only through the
 * application endpoints it calls.
 *
 * TWO SCHEDULES, ONE WORKER
 * -------------------------
 *   "* * * * *"      → per-minute publish + notification sweep (unchanged)
 *   "30 18 * * *"    → DAILY trending cache refresh
 *
 * Cloudflare Cron Trigger expressions are evaluated in UTC. 18:30 UTC is
 * 00:00 Asia/Kolkata on the following calendar date, so the second trigger is
 * precisely midnight IST — the app endpoint computes the IST batch date itself
 * and re-derives it at invocation, so a delayed delivery still files the batch
 * under the correct IST day.
 *
 * The two schedules are routed by `controller.cron`. The per-minute trigger
 * never calls the trending endpoint, so trending refreshes cannot be
 * triggered N times an hour by accident.
 *
 * Failure semantics: the reminder endpoint is NOT a second cron. It is called
 * at most once per invocation, and only when the primary call returns non-2xx
 * or fails outright. No recursion, no retry loop. A failed trending refresh is
 * reported but never escalates to the reminder fallback — that fallback is
 * about publishing, not discovery.
 */

// Kept just under each app route's `maxDuration` so a slow-but-successful
// tick is not misread as a failure and needlessly triggers the fallback.
// Budgets by endpoint (app route -> worker timeout):
//   publish        60s  -> 55s   (unchanged; bounded batch per tick)
//   notifications  30s  -> 15s   (unchanged)
//   prepare        60s  -> 55s   (was 25s; sweep + bounded batch of 2)
//   discovery      300s -> 270s  (was 12s; a full cycle legitimately runs
//                                 1-4 minutes — overlaps next minute safely:
//                                 atomic job claim + due-gate + generation
//                                 claim prevent duplicate work)
//   trending       300s -> 270s  (was 55s; daily cron, batch-claim idempotent)
// Worker-side abort does not cancel server work mid-flight beyond the app
// ceiling; every endpoint's own claiming/dedupe makes overlap harmless.
const PRIMARY_TIMEOUT_MS = 55_000;
const FALLBACK_TIMEOUT_MS = 30_000;
const DISCOVERY_TIMEOUT_MS = 270_000;
const PREPARE_TIMEOUT_MS = 55_000;
const TRENDING_TIMEOUT_MS = 270_000;

const TRENDING_CRON = "30 18 * * *";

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

function resolveQaDiscoveryUrl(rawUrl, qaWorkspaceId) {
  const parsed = new URL(rawUrl);
  if (qaWorkspaceId) {
    const existing = parsed.searchParams.get("workspaceId");
    if (existing && existing !== qaWorkspaceId) {
      throw new Error("DISCOVERY_SWEEP_URL workspaceId does not match QA_WORKSPACE_ID");
    }
    parsed.searchParams.set("workspaceId", qaWorkspaceId);
  }
  return parsed.toString();
}

export default {
  async scheduled(controller, env) {
    const cron = controller && controller.cron;

    // --- Isolated QA Discovery-Only Mode ------------------------------------
    // When QA_DISCOVERY_ONLY === "true", execute ONLY DISCOVERY_SWEEP_URL
    // (scoped to QA_WORKSPACE_ID when set). Never invoke publishing,
    // notifications, reminders, or shared trending refresh — even if set.
    if (env.QA_DISCOVERY_ONLY === "true") {
      if (cron === TRENDING_CRON) {
        console.log(
          JSON.stringify({
            cron,
            qaDiscoveryOnly: true,
            skipped: "trending_disabled_in_qa_mode",
          }),
        );
        return;
      }

      if (!env.DISCOVERY_SWEEP_URL || !env.CRON_SECRET) {
        console.log(
          JSON.stringify({
            cron,
            qaDiscoveryOnly: true,
            error: "config_missing",
            detail: "DISCOVERY_SWEEP_URL and CRON_SECRET are required in QA mode",
          }),
        );
        return;
      }

      let targetUrl;
      try {
        targetUrl = resolveQaDiscoveryUrl(env.DISCOVERY_SWEEP_URL, env.QA_WORKSPACE_ID);
      } catch (err) {
        console.log(
          JSON.stringify({
            cron,
            qaDiscoveryOnly: true,
            error: "qa_scope_mismatch",
            detail: (err && err.message) || "Invalid QA discovery URL",
          }),
        );
        return;
      }

      const sweep = await invoke(targetUrl, env.CRON_SECRET, DISCOVERY_TIMEOUT_MS);
      console.log(
        JSON.stringify({
          cron,
          qaDiscoveryOnly: true,
          qaWorkspaceId: env.QA_WORKSPACE_ID ?? null,
          at: sweep.at,
          discoverySweepStatus: sweep.status,
          discoverySweepError: sweep.error ?? null,
        }),
      );
      return;
    }

    // --- Daily trending cache refresh: 00:00 Asia/Kolkata (18:30 UTC) -------
    if (cron === TRENDING_CRON) {
      if (!env.TRENDING_URL || !env.CRON_SECRET) {
        console.log(
          JSON.stringify({
            cron,
            error: "config_missing",
            detail: "TRENDING_URL and CRON_SECRET must both be configured",
          }),
        );
        return;
      }
      const trending = await invoke(env.TRENDING_URL, env.CRON_SECRET, TRENDING_TIMEOUT_MS);
      console.log(
        JSON.stringify({
          cron,
          at: trending.at,
          trendingStatus: trending.status,
          trendingError: trending.error ?? null,
        }),
      );
      return;
    }

    // --- Per-minute publish + notification sweep ----------------------------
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

    // Independent operations: run regardless of whether the primary publishing
    // endpoint succeeded. Preparation and discovery must never be silently
    // skipped because an unrelated endpoint failed. Each reports separately.
    let notificationsStatus = null;
    if (primary.ok && env.NOTIFICATIONS_URL) {
      const notifRes = await invoke(env.NOTIFICATIONS_URL, env.CRON_SECRET, 15_000);
      notificationsStatus = notifRes.status;
    }
    let discoverySweepStatus = null;
    if (env.DISCOVERY_SWEEP_URL) {
      const sweepRes = await invoke(env.DISCOVERY_SWEEP_URL, env.CRON_SECRET, DISCOVERY_TIMEOUT_MS);
      discoverySweepStatus = sweepRes.status;
    }
    let prepareStatus = null;
    if (env.PREPARE_URL) {
      const prepRes = await invoke(env.PREPARE_URL, env.CRON_SECRET, PREPARE_TIMEOUT_MS);
      prepareStatus = prepRes.status;
    }

    if (primary.ok) {
      console.log(
        JSON.stringify({
          cron,
          at: primary.at,
          schedulerStatus: primary.status,
          ...(notificationsStatus !== null ? { notificationsStatus } : {}),
          ...(discoverySweepStatus !== null ? { discoverySweepStatus } : {}),
          ...(prepareStatus !== null ? { prepareStatus } : {}),
        }),
      );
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
        ...(discoverySweepStatus !== null ? { discoverySweepStatus } : {}),
        ...(prepareStatus !== null ? { prepareStatus } : {}),
      }),
    );
  },
};