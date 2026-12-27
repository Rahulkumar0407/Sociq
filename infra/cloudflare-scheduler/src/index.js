/**
 * SOCIQ external scheduler trigger — Cloudflare Worker (free tier).
 *
 * Phase 1: database-driven selective dispatch.
 *
 * Flow per per-minute tick:
 *   1. Call Supabase RPC sociq_due_work once.
 *   2. If all flags false → log idle, return (ZERO Vercel requests).
 *   3. Dispatch only endpoints whose flags are true.
 *
 * Contains no application logic beyond dispatch gating. Heavy work stays on
 * Vercel, gated by the RPC result.
 */

const SUPABASE_TIMEOUT_MS = 5_000;
const PRIMARY_TIMEOUT_MS = 55_000;
const FALLBACK_TIMEOUT_MS = 30_000;
const DISCOVERY_TIMEOUT_MS = 270_000;
const PREPARE_TIMEOUT_MS = 55_000;
const NOTIFICATIONS_TIMEOUT_MS = 15_000;
const TRENDING_TIMEOUT_MS = 270_000;

const TRENDING_CRON = "30 18 * * *";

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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function callDueWorkRpc(env) {
  const base = String(env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = env.SUPABASE_ANON_KEY;
  if (!base || !key) {
    return { ok: false, error: "supabase_config_missing" };
  }
  let workspaceId = null;
  if (env.WORKSPACE_ID) {
    if (!UUID_RE.test(String(env.WORKSPACE_ID).trim())) {
      return { ok: false, error: "invalid_workspace_scope" };
    }
    workspaceId = String(env.WORKSPACE_ID).trim();
  }
  const url = `${base}/rest/v1/rpc/sociq_due_work`;
  const started = Date.now();
  try {
    const body = { p_now: new Date().toISOString(), p_scheduler_secret: env.SCHEDULER_RPC_SECRET };
    if (workspaceId) body.p_workspace_id = workspaceId;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });
    const rpcMs = Date.now() - started;
    if (!res.ok) {
      return { ok: false, error: `http_${res.status}`, rpcMs };
    }
    let json;
    try {
      json = await res.json();
    } catch {
      return { ok: false, error: "invalid_json", rpcMs };
    }
    if (!json || typeof json !== "object" || Array.isArray(json)) {
      return { ok: false, error: "invalid_response", rpcMs };
    }
    // Require all expected boolean fields; malformed → failure (not idle).
    if (typeof json.publishDue !== "boolean" ||
        typeof json.notificationsDue !== "boolean" ||
        typeof json.preparationDue !== "boolean" ||
        typeof json.discoveryDue !== "boolean") {
      return { ok: false, error: "invalid_response_fields", rpcMs };
    }
    const flags = {
      publishDue: json.publishDue,
      notificationsDue: json.notificationsDue,
      preparationDue: json.preparationDue,
      discoveryDue: json.discoveryDue,
    };
    return { ok: true, flags, rpcMs };
  } catch (err) {
    return { ok: false, error: (err && err.name) || "FetchError", rpcMs: Date.now() - started };
  }
}

export default {
  async scheduled(controller, env) {
    const cron = controller && controller.cron;

    // --- Isolated QA Discovery-Only Mode (unchanged) -----------------------
    if (env.QA_DISCOVERY_ONLY === "true") {
      if (cron === TRENDING_CRON) {
        console.log(JSON.stringify({ cron, qaDiscoveryOnly: true, skipped: "trending_disabled_in_qa_mode" }));
        return;
      }
      if (!env.DISCOVERY_SWEEP_URL || !env.CRON_SECRET) {
        console.log(JSON.stringify({ cron, qaDiscoveryOnly: true, error: "config_missing", detail: "DISCOVERY_SWEEP_URL and CRON_SECRET are required in QA mode" }));
        return;
      }
      let targetUrl;
      try {
        targetUrl = resolveQaDiscoveryUrl(env.DISCOVERY_SWEEP_URL, env.QA_WORKSPACE_ID);
      } catch (err) {
        console.log(JSON.stringify({ cron, qaDiscoveryOnly: true, error: "qa_scope_mismatch", detail: (err && err.message) || "Invalid QA discovery URL" }));
        return;
      }
      const sweep = await invoke(targetUrl, env.CRON_SECRET, DISCOVERY_TIMEOUT_MS);
      console.log(JSON.stringify({ cron, qaDiscoveryOnly: true, qaWorkspaceId: env.QA_WORKSPACE_ID ?? null, at: sweep.at, discoverySweepStatus: sweep.status, discoverySweepError: sweep.error ?? null }));
      return;
    }

    // --- Daily trending cache refresh (workload control) -------------------
    if (cron === TRENDING_CRON) {
      if (env.DISABLE_TRENDING === "true") {
        console.log(JSON.stringify({ cron, at: new Date().toISOString(), skipped: "trending_disabled", workloadControl: true }));
        return;
      }
      if (!env.TRENDING_URL || !env.CRON_SECRET) {
        console.log(JSON.stringify({ cron, error: "config_missing", detail: "TRENDING_URL and CRON_SECRET must both be configured" }));
        return;
      }
      let trendingUrl = env.TRENDING_URL;
      if (env.DISABLE_DISCOVERY === "true" && !trendingUrl.includes("workspaces=")) {
        trendingUrl += (trendingUrl.includes("?") ? "&" : "?") + "workspaces=0";
      }
      const trending = await invoke(trendingUrl, env.CRON_SECRET, TRENDING_TIMEOUT_MS);
      console.log(JSON.stringify({ cron, at: trending.at, trendingStatus: trending.status, trendingError: trending.error ?? null }));
      return;
    }

    // --- Per-minute: config check -----------------------------------------
    if (!env.CRON_SECRET) {
      console.log(JSON.stringify({ cron, error: "config_missing", detail: "CRON_SECRET must be configured" }));
      return;
    }
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SCHEDULER_RPC_SECRET) {
      console.log(JSON.stringify({ cron, error: "config_missing", detail: "SUPABASE_URL, SUPABASE_ANON_KEY and SCHEDULER_RPC_SECRET must be configured for due-work RPC" }));
      return;
    }

    // --- Per-minute: due-work RPC (once) ----------------------------------
    const rpc = await callDueWorkRpc(env);
    if (!rpc.ok) {
      console.log(JSON.stringify({ correlationId: `${cron}_${Date.now()}`, cron, at: new Date().toISOString(), rpcError: rpc.error, rpcMs: rpc.rpcMs ?? null, dispatched: [], idle: false, note: "rpc_unavailable_no_dispatch" }));
      return;
    }
    const flags = { ...rpc.flags };
    // Phase 5: workload controls (env-based, no DB write per tick).
    if (env.DISABLE_PUBLISHING === "true") flags.publishDue = false;
    if (env.DISABLE_NOTIFICATIONS === "true") flags.notificationsDue = false;
    if (env.DISABLE_PREPARATION === "true") flags.preparationDue = false;
    if (env.DISABLE_DISCOVERY === "true") flags.discoveryDue = false;
    const allFalse = !flags.publishDue && !flags.notificationsDue && !flags.preparationDue && !flags.discoveryDue;

    const correlationId = `${cron}_${Date.now()}`;
    if (allFalse) {
      console.log(JSON.stringify({ correlationId, cron, at: new Date().toISOString(), rpcMs: rpc.rpcMs, flags, idle: true, dispatched: [] }));
      return;
    }

    // --- Selective dispatch (bounded: sequential, publish before notify) ---
    const dispatched = [];
    const statuses = {};

    // publish first (may enqueue notification jobs for the next tick)
    if (flags.publishDue && env.SCHEDULER_URL) {
      const r = await invoke(env.SCHEDULER_URL, env.CRON_SECRET, PRIMARY_TIMEOUT_MS);
      dispatched.push("publish");
      statuses.publish = r.status;
    }

    // notifications only if flagged due at snapshot time
    if (flags.notificationsDue && env.NOTIFICATIONS_URL) {
      const r = await invoke(env.NOTIFICATIONS_URL, env.CRON_SECRET, NOTIFICATIONS_TIMEOUT_MS);
      dispatched.push("notifications");
      statuses.notifications = r.status;
    }

    if (flags.preparationDue && env.PREPARE_URL) {
      const r = await invoke(env.PREPARE_URL, env.CRON_SECRET, PREPARE_TIMEOUT_MS);
      dispatched.push("prepare");
      statuses.prepare = r.status;
    }

    if (flags.discoveryDue && env.DISCOVERY_SWEEP_URL) {
      const r = await invoke(env.DISCOVERY_SWEEP_URL, env.CRON_SECRET, DISCOVERY_TIMEOUT_MS);
      dispatched.push("discovery");
      statuses.discovery = r.status;
    }

    // Fallback (reminder) only if publish was dispatched and failed.
    const publishDispatched = dispatched.includes("publish");
    const publishOk = publishDispatched && typeof statuses.publish === "number"
      && statuses.publish >= 200 && statuses.publish < 300;
    let fallbackStatus = null;
    let fallbackError = null;
    if (publishDispatched && !publishOk && env.REMINDER_URL) {
      const fb = await invoke(env.REMINDER_URL, env.CRON_SECRET, FALLBACK_TIMEOUT_MS);
      fallbackStatus = fb.status;
      fallbackError = fb.error ?? null;
    }

    const logPayload = {
      correlationId,
      cron,
      at: new Date().toISOString(),
      rpcMs: rpc.rpcMs,
      flags,
      idle: false,
      dispatched,
      statuses,
    };
    if (fallbackStatus !== null || fallbackError) {
      logPayload.fallbackUsed = true;
      logPayload.fallbackStatus = fallbackStatus;
      logPayload.fallbackError = fallbackError;
    }
    console.log(JSON.stringify(logPayload));
  },
};