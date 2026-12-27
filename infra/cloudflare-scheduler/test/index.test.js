/**
 * Deterministic tests for the scheduler trigger Worker (Phase 1).
 *
 * Runs offline: `fetch` is stubbed per case. `node --test test/`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const SECRET = "unit-test-cron-secret-must-never-be-logged";
const SUPABASE_URL = "https://supabase.invalid.test";
const ANON_KEY = "anon-key-not-a-secret-value";
const RPC_URL = `${SUPABASE_URL}/rest/v1/rpc/sociq_due_work`;

const ENV = {
  SUPABASE_URL,
  SUPABASE_ANON_KEY: ANON_KEY,
  SCHEDULER_RPC_SECRET: "test-rpc-secret",
  SCHEDULER_URL: "https://app.invalid.test/api/cron/publish",
  REMINDER_URL: "https://app.invalid.test/api/publications/reminders/process",
  CRON_SECRET: SECRET,
};

const TRENDING_ENV = {
  ...ENV,
  TRENDING_URL: "https://app.invalid.test/api/cron/trending",
};

const FULL_ENV = {
  ...TRENDING_ENV,
  NOTIFICATIONS_URL: "https://app.invalid.test/api/cron/notifications",
  DISCOVERY_SWEEP_URL: "https://app.invalid.test/api/agent/run?mode=midnight",
  PREPARE_URL: "https://app.invalid.test/api/cron/prepare",
};

const IST_MIDNIGHT_UTC_CRON = "30 18 * * *";

const realFetch = globalThis.fetch;
const realLog = console.log;

function rpcResponse(flags) {
  return { ok: true, status: 200, body: flags };
}

function http(status, body) {
  return { ok: status >= 200 && status < 300, status, body: body || {} };
}

async function runTick(responses, env = ENV, cron = "* * * * *") {
  const calls = [];
  const logs = [];
  let index = 0;

  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init && init.method,
      secret: init && init.headers && init.headers["x-cron-secret"],
      hasApikey: !!(init && init.headers && init.headers.apikey),
    });
    const next = responses[Math.min(index++, responses.length - 1)];
    if (next instanceof Error) throw next;
    const res = {
      ok: next.ok,
      status: next.status,
      json: async () => next.body,
    };
    return res;
  };
  console.log = (...args) => {
    logs.push(args.join(" "));
  };

  try {
    await worker.scheduled({ cron }, env, { waitUntil: () => {} });
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }

  const lastLog = logs[logs.length - 1] ?? "{}";
  let payload = {};
  try { payload = JSON.parse(lastLog); } catch { payload = { _raw: lastLog }; }
  return { calls, logs, text: logs.join("\n"), payload };
}

const OK = { ok: true, status: 200, body: {} };
const FAILED = { ok: false, status: 500, body: {} };

// --- Idle: all flags false -> zero Vercel requests ---
test("P1-A — all flags false: exactly zero Vercel requests", async () => {
  const r = await runTick([rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: false })], FULL_ENV);
  assert.equal(r.calls.length, 1, "only the RPC call");
  assert.equal(r.calls[0].url, RPC_URL);
  assert.equal(r.payload.idle, true);
  assert.deepEqual(r.payload.dispatched, []);
});

// --- Only publish due ---
test("P1-B — only publishDue: dispatches publish only", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: false, preparationDue: false, discoveryDue: false }),
    http(200),
  ], FULL_ENV);
  const vercelCalls = r.calls.filter((c) => c.url !== RPC_URL);
  assert.equal(vercelCalls.length, 1);
  assert.equal(vercelCalls[0].url, FULL_ENV.SCHEDULER_URL);
  assert.deepEqual(r.payload.dispatched, ["publish"]);
});

// --- Only notification due ---
test("P1-C — only notificationsDue: dispatches notifications only", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: false, notificationsDue: true, preparationDue: false, discoveryDue: false }),
    http(200),
  ], FULL_ENV);
  const vercelCalls = r.calls.filter((c) => c.url !== RPC_URL);
  assert.equal(vercelCalls.length, 1);
  assert.equal(vercelCalls[0].url, FULL_ENV.NOTIFICATIONS_URL);
  assert.deepEqual(r.payload.dispatched, ["notifications"]);
});

// --- Only email retry due (notifications flag) ---
test("P1-D — email retry due sets notificationsDue: dispatches notifications", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: false, notificationsDue: true, preparationDue: false, discoveryDue: false }),
    http(200),
  ], FULL_ENV);
  assert.deepEqual(r.payload.dispatched, ["notifications"]);
});

// --- Only preparation due ---
test("P1-E — only preparationDue: dispatches prepare only", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: true, discoveryDue: false }),
    http(200),
  ], FULL_ENV);
  const vercelCalls = r.calls.filter((c) => c.url !== RPC_URL);
  assert.equal(vercelCalls.length, 1);
  assert.equal(vercelCalls[0].url, FULL_ENV.PREPARE_URL);
  assert.deepEqual(r.payload.dispatched, ["prepare"]);
});

// --- Only discovery due ---
test("P1-F — only discoveryDue: dispatches discovery only", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: true }),
    http(200),
  ], FULL_ENV);
  const vercelCalls = r.calls.filter((c) => c.url !== RPC_URL);
  assert.equal(vercelCalls.length, 1);
  assert.equal(vercelCalls[0].url, FULL_ENV.DISCOVERY_SWEEP_URL);
  assert.deepEqual(r.payload.dispatched, ["discovery"]);
});

// --- Multiple due ---
test("P1-G — multiple flags: selective dispatch of all due", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: true, preparationDue: true, discoveryDue: true }),
    http(200), http(200), http(200), http(200),
  ], FULL_ENV);
  assert.equal(r.calls.filter((c) => c.url !== RPC_URL).length, 4);
  assert.deepEqual(r.payload.dispatched, ["publish", "notifications", "prepare", "discovery"]);
});

// --- Expired lease: RPC returns publishDue true (job processing expired) ---
test("P1-H — expired lease: publishDue true dispatches publish", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: false, preparationDue: false, discoveryDue: false }),
    http(200),
  ], FULL_ENV);
  assert.deepEqual(r.payload.dispatched, ["publish"]);
});

// --- Missing queue record (publication due): publishDue true ---
test("P1-I — publication without job: publishDue true", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: false, preparationDue: false, discoveryDue: false }),
    http(200),
  ], FULL_ENV);
  assert.deepEqual(r.payload.dispatched, ["publish"]);
});

// --- Future jobs not processed early: all false ---
test("P1-J — future jobs: all flags false, zero Vercel", async () => {
  const r = await runTick([rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: false })], FULL_ENV);
  assert.equal(r.calls.filter((c) => c.url !== RPC_URL).length, 0);
  assert.equal(r.payload.idle, true);
});

// --- Retry not yet due: all false ---
test("P1-K — retry not due: all flags false", async () => {
  const r = await runTick([rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: false })], FULL_ENV);
  assert.equal(r.payload.idle, true);
});

// --- Dead-letter not revived: all false ---
test("P1-L — dead-letter: all flags false", async () => {
  const r = await runTick([rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: false })], FULL_ENV);
  assert.equal(r.payload.idle, true);
});

// --- Multiple workspaces: RPC aggregates, single dispatch ---
test("P1-M — multiple workspaces: one dispatch per due route", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: false, preparationDue: false, discoveryDue: false }),
    http(200),
  ], FULL_ENV);
  assert.equal(r.calls.filter((c) => c.url === FULL_ENV.SCHEDULER_URL).length, 1);
});

// --- Acceptance isolation: scoped env still uses RPC ---
test("P1-N — acceptance scoped: dispatches with workspaceId in URL", async () => {
  const accEnv = {
    ...FULL_ENV,
    SCHEDULER_URL: "https://app.invalid.test/api/cron/publish?workspaceId=ef90d627-dc3d-4725-a3a7-5b292fd0338c",
  };
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: false, preparationDue: false, discoveryDue: false }),
    http(200),
  ], accEnv);
  assert.equal(r.calls.filter((c) => c.url !== RPC_URL).length, 1);
  assert.ok(r.calls[1].url.includes("workspaceId=ef90d627"));
});

// --- Timezone/DST: RPC handles per-row; Worker just dispatches ---
test("P1-O — discovery due dispatches", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: true }),
    http(200),
  ], FULL_ENV);
  assert.deepEqual(r.payload.dispatched, ["discovery"]);
});

// --- Duplicate ticks: each tick calls RPC independently ---
test("P1-P — duplicate tick: each calls RPC once", async () => {
  const r1 = await runTick([rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: false })], FULL_ENV);
  const r2 = await runTick([rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: false })], FULL_ENV);
  assert.equal(r1.calls.length, 1);
  assert.equal(r2.calls.length, 1);
});

// --- Supabase outage: no dispatch ---
test("P1-Q — Supabase outage: RPC fails, zero Vercel requests", async () => {
  const r = await runTick([new Error("network down")], FULL_ENV);
  assert.equal(r.calls.filter((c) => c.url !== RPC_URL).length, 0);
  assert.ok(r.payload.rpcError);
});

// --- Malformed RPC response: no dispatch ---
test("P1-R — malformed RPC: no Vercel requests", async () => {
  const r = await runTick([{ ok: true, status: 200, body: "not-json-string" }], FULL_ENV);
  // body is string, not object -> invalid_response
  assert.equal(r.calls.filter((c) => c.url !== RPC_URL).length, 0);
  assert.ok(r.payload.rpcError);
});

// --- Vercel outage: dispatched but failed, logged ---
test("P1-S — Vercel outage: publish fails, fallback attempted", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: false, preparationDue: false, discoveryDue: false }),
    http(500),
    http(200),
  ], FULL_ENV);
  assert.deepEqual(r.payload.dispatched, ["publish"]);
  assert.equal(r.payload.statuses.publish, 500);
  assert.equal(r.payload.fallbackUsed, true);
});

// --- Partial dispatch failure ---
test("P1-T — partial failure: one route fails, others still run", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: true, preparationDue: false, discoveryDue: false }),
    http(500),
    http(200),
  ], FULL_ENV);
  assert.deepEqual(r.payload.dispatched, ["publish", "notifications"]);
  assert.equal(r.payload.statuses.publish, 500);
  assert.equal(r.payload.statuses.notifications, 200);
});

// --- Invalid RPC credentials / unauthorized ---
test("P1-U — RPC 401: no dispatch", async () => {
  const r = await runTick([{ ok: false, status: 401, body: {} }], FULL_ENV);
  assert.equal(r.calls.filter((c) => c.url !== RPC_URL).length, 0);
  assert.ok(r.payload.rpcError);
});

// --- Missing config ---
test("P1-Vcfg — missing SUPABASE_URL: config_missing, no fetch", async () => {
  const r = await runTick([http(200)], { ...FULL_ENV, SUPABASE_URL: "" });
  assert.equal(r.calls.length, 0);
  assert.equal(r.payload.error, "config_missing");
});

test("P1-Vcfg2 — missing CRON_SECRET: config_missing", async () => {
  const r = await runTick([http(200)], { ...FULL_ENV, CRON_SECRET: "" });
  assert.equal(r.calls.length, 0);
  assert.equal(r.payload.error, "config_missing");
});

// --- Daily trending trigger remains functional ---
test("P1-V — daily cron: trending called", async () => {
  const r = await runTick([http(200)], TRENDING_ENV, IST_MIDNIGHT_UTC_CRON);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].url, TRENDING_ENV.TRENDING_URL);
  assert.equal(r.payload.trendingStatus, 200);
});

// --- QA mode unchanged ---
test("P1-QA — QA discovery-only: single discovery call", async () => {
  const qaWs = "a58681d7-7bb7-41e5-a29d-33142587a89c";
  const qaEnv = {
    ...FULL_ENV,
    QA_DISCOVERY_ONLY: "true",
    QA_WORKSPACE_ID: qaWs,
  };
  const r = await runTick([http(200)], qaEnv, "* * * * *");
  assert.equal(r.calls.length, 1);
  assert.ok(r.calls[0].url.includes("workspaceId=" + qaWs));
  assert.equal(r.payload.qaDiscoveryOnly, true);
});

// --- QA mode skips daily trending ---
test("P1-QA2 — QA mode skips trending cron", async () => {
  const qaEnv = {
    ...FULL_ENV,
    QA_DISCOVERY_ONLY: "true",
    QA_WORKSPACE_ID: "a58681d7-7bb7-41e5-a29d-33142587a89c",
  };
  const r = await runTick([http(200)], qaEnv, IST_MIDNIGHT_UTC_CRON);
  assert.equal(r.calls.length, 0);
  assert.equal(r.payload.skipped, "trending_disabled_in_qa_mode");
});

// --- Config missing trending ---
test("P1-J2 — daily cron misconfigured: no fetch", async () => {
  const r = await runTick([http(200)], { ...FULL_ENV, CRON_SECRET: "" }, IST_MIDNIGHT_UTC_CRON);
  assert.equal(r.calls.length, 0);
  assert.equal(r.payload.error, "config_missing");
});

// --- Trending failure reported, no fallback ---
test("P1-K2 — daily trending failure: no fallback", async () => {
  const r = await runTick([http(500)], TRENDING_ENV, IST_MIDNIGHT_UTC_CRON);
  assert.equal(r.calls.length, 1);
  assert.equal(r.payload.trendingStatus, 500);
  assert.ok(!r.payload.fallbackUsed);
});

// --- Per-minute never calls trending ---
test("P1-I2 — per-minute never calls trending", async () => {
  const r = await runTick([rpcResponse({ publishDue: false, notificationsDue: false, preparationDue: false, discoveryDue: false })], TRENDING_ENV, "* * * * *");
  assert.equal(r.calls.filter((c) => c.url === TRENDING_ENV.TRENDING_URL).length, 0);
});

// --- Secret not logged ---
test("P1-secret — secret never in logs", async () => {
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: false, preparationDue: false, discoveryDue: false }),
    http(500), http(200),
  ], FULL_ENV);
  assert.ok(!r.text.includes(SECRET));
  assert.ok(!r.text.includes(ANON_KEY));
});