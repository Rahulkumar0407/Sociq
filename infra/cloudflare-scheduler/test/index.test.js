/**
 * Deterministic tests for the scheduler trigger Worker.
 *
 * Runs offline: `fetch` is stubbed per case, so nothing here can reach
 * production. `node --test test/` (see package.json).
 */
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const SECRET = "unit-test-cron-secret-must-never-be-logged";
const ENV = {
  SCHEDULER_URL: "https://app.invalid.test/api/cron/publish",
  REMINDER_URL: "https://app.invalid.test/api/publications/reminders/process",
  CRON_SECRET: SECRET,
};

const TRENDING_ENV = {
  ...ENV,
  TRENDING_URL: "https://app.invalid.test/api/cron/trending",
};

/** 00:00 Asia/Kolkata expressed in UTC (see lib/trending/canonical.ts). */
const IST_MIDNIGHT_UTC_CRON = "30 18 * * *";

const realFetch = globalThis.fetch;
const realLog = console.log;

/**
 * Drive one scheduled invocation against stubbed responses.
 * An `Error` entry makes that fetch reject instead of resolve.
 */
async function runTick(responses, env = ENV, cron = "* * * * *") {
  const calls = [];
  const logs = [];
  let index = 0;

  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init && init.method,
      secret: init && init.headers && init.headers["x-cron-secret"],
    });
    const next = responses[Math.min(index++, responses.length - 1)];
    if (next instanceof Error) throw next;
    return { ok: next.ok, status: next.status };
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

  return {
    calls,
    logs,
    text: logs.join("\n"),
    payload: JSON.parse(logs[logs.length - 1] ?? "{}"),
  };
}

const OK = { ok: true, status: 200 };
const FAILED = { ok: false, status: 500 };

test("CASE A — primary 200: fallback is not called", async () => {
  const r = await runTick([OK]);
  assert.equal(r.calls.length, 1, "exactly one fetch");
  assert.equal(r.calls[0].url, ENV.SCHEDULER_URL);
  assert.equal(r.calls[0].method, "GET");
  assert.deepEqual(
    r.calls.filter((c) => c.url === ENV.REMINDER_URL),
    [],
    "reminder endpoint must not be touched on success",
  );
  assert.equal(r.payload.schedulerStatus, 200);
  assert.ok(!r.payload.fallbackUsed);
  assert.equal(r.payload.cron, "* * * * *");
});

test("CASE B — primary 500: fallback called exactly once", async () => {
  const r = await runTick([FAILED, OK]);
  assert.equal(r.calls.length, 2);
  assert.equal(r.calls[0].url, ENV.SCHEDULER_URL);
  assert.equal(r.calls[1].url, ENV.REMINDER_URL);
  assert.equal(r.calls[1].method, "GET");
  assert.equal(r.payload.schedulerStatus, 500);
  assert.equal(r.payload.fallbackUsed, true);
  assert.equal(r.payload.fallbackStatus, 200);
});

test("CASE C — primary 401: fallback once, secret never logged", async () => {
  const r = await runTick([{ ok: false, status: 401 }, { ok: false, status: 401 }]);
  assert.equal(r.calls.length, 2);
  assert.equal(r.payload.schedulerStatus, 401);
  assert.equal(r.payload.fallbackStatus, 401);
  assert.ok(!r.text.includes(SECRET), "logs must not contain CRON_SECRET");
  // The secret is still sent as a header — the contract the route expects.
  assert.deepEqual(r.calls.map((c) => c.secret), [SECRET, SECRET]);
});

test("CASE D — primary fetch throws: fallback attempted exactly once", async () => {
  const r = await runTick([new TypeError("network unreachable"), OK]);
  assert.equal(r.calls.length, 2);
  assert.equal(r.calls[1].url, ENV.REMINDER_URL);
  assert.equal(r.payload.schedulerStatus, null);
  assert.equal(r.payload.schedulerError, "TypeError");
  assert.equal(r.payload.fallbackUsed, true);
  assert.equal(r.payload.fallbackStatus, 200);
});

test("CASE E — fallback also fails: both statuses logged, no retry loop", async () => {
  const r = await runTick([FAILED, new Error("fallback unreachable")]);
  assert.equal(r.calls.length, 2, "worker must never retry beyond one primary + one fallback");
  assert.equal(r.payload.schedulerStatus, 500);
  assert.equal(r.payload.fallbackStatus, null);
  assert.equal(r.payload.fallbackError, "Error");
  assert.ok(!r.text.includes(SECRET));
});

test("CASE F — missing config: no fetch at all, no secret leak", async () => {
  const r = await runTick([OK], { ...ENV, CRON_SECRET: "" });
  assert.equal(r.calls.length, 0);
  assert.equal(r.payload.error, "config_missing");
  assert.ok(!r.text.includes(SECRET));
});

test("CASE G — primary 200 with NOTIFICATIONS_URL: notifications endpoint invoked", async () => {
  const notifEnv = {
    ...ENV,
    NOTIFICATIONS_URL: "https://app.invalid.test/api/cron/notifications",
  };
  const r = await runTick([OK, OK], notifEnv);
  assert.equal(r.calls.length, 2, "primary and notifications calls");
  assert.equal(r.calls[0].url, ENV.SCHEDULER_URL);
  assert.equal(r.calls[1].url, notifEnv.NOTIFICATIONS_URL);
  assert.equal(r.calls[1].secret, SECRET);
  assert.equal(r.payload.schedulerStatus, 200);
  assert.equal(r.payload.notificationsStatus, 200);
});

test("CASE H — daily cron routes to trending only, never to publish", async () => {
  const r = await runTick([OK], TRENDING_ENV, IST_MIDNIGHT_UTC_CRON);
  assert.equal(r.calls.length, 1, "exactly one fetch");
  assert.equal(r.calls[0].url, TRENDING_ENV.TRENDING_URL);
  assert.equal(r.calls[0].secret, SECRET);
  assert.deepEqual(
    r.calls.filter((c) => c.url === ENV.SCHEDULER_URL),
    [],
    "the daily tick must not publish",
  );
  assert.equal(r.payload.trendingStatus, 200);
  assert.equal(r.payload.cron, IST_MIDNIGHT_UTC_CRON);
  assert.ok(!r.payload.fallbackUsed, "trending failure never uses the publish fallback");
});

test("CASE I — per-minute cron never calls the trending endpoint", async () => {
  const r = await runTick([OK], TRENDING_ENV, "* * * * *");
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].url, ENV.SCHEDULER_URL);
  assert.deepEqual(
    r.calls.filter((c) => c.url === TRENDING_ENV.TRENDING_URL),
    [],
    "trending must only run on its own schedule, not once a minute",
  );
});

test("CASE J — daily cron with trending misconfigured: no fetch, no secret leak", async () => {
  const r = await runTick([OK], { ...ENV, CRON_SECRET: "" }, IST_MIDNIGHT_UTC_CRON);
  assert.equal(r.calls.length, 0);
  assert.equal(r.payload.error, "config_missing");
  assert.ok(!r.text.includes(SECRET));
});

test("CASE K — daily trending failure is reported without escalating to fallback", async () => {
  const r = await runTick([FAILED], TRENDING_ENV, IST_MIDNIGHT_UTC_CRON);
  assert.equal(r.calls.length, 1, "no retry loop on the daily tick");
  assert.equal(r.payload.trendingStatus, 500);
  assert.ok(!r.payload.fallbackUsed);
  assert.ok(!r.text.includes(SECRET));
});

test("CASE L — QA_DISCOVERY_ONLY executes exactly one DISCOVERY_SWEEP_URL request scoped to QA_WORKSPACE_ID", async () => {
  const qaWs = "a58681d7-7bb7-41e5-a29d-33142587a89c";
  const qaEnv = {
    ...TRENDING_ENV,
    QA_DISCOVERY_ONLY: "true",
    QA_WORKSPACE_ID: qaWs,
    NOTIFICATIONS_URL: "https://app.invalid.test/api/cron/notifications",
    DISCOVERY_SWEEP_URL: "https://app.invalid.test/api/agent/run?mode=midnight",
  };
  const r = await runTick([OK], qaEnv, "* * * * *");
  assert.equal(r.calls.length, 1, "QA mode must make exactly one outbound request");
  assert.equal(
    r.calls[0].url,
    `https://app.invalid.test/api/agent/run?mode=midnight&workspaceId=${qaWs}`,
  );
  assert.equal(r.calls[0].secret, SECRET);
  assert.equal(r.payload.qaDiscoveryOnly, true);
  assert.equal(r.payload.discoverySweepStatus, 200);
});

test("CASE M — QA_DISCOVERY_ONLY failure never triggers REMINDER_URL fallback", async () => {
  const qaWs = "a58681d7-7bb7-41e5-a29d-33142587a89c";
  const qaEnv = {
    ...TRENDING_ENV,
    QA_DISCOVERY_ONLY: "true",
    QA_WORKSPACE_ID: qaWs,
    DISCOVERY_SWEEP_URL: `https://app.invalid.test/api/agent/run?mode=midnight&workspaceId=${qaWs}`,
  };
  const r = await runTick([FAILED], qaEnv, "* * * * *");
  assert.equal(r.calls.length, 1, "QA failure must not trigger fallback calls");
  assert.equal(r.payload.discoverySweepStatus, 500);
  assert.ok(!r.payload.fallbackUsed);
});

test("CASE N — QA_DISCOVERY_ONLY skips daily trending cron with zero outbound requests", async () => {
  const qaEnv = {
    ...TRENDING_ENV,
    QA_DISCOVERY_ONLY: "true",
    QA_WORKSPACE_ID: "a58681d7-7bb7-41e5-a29d-33142587a89c",
    DISCOVERY_SWEEP_URL: "https://app.invalid.test/api/agent/run?mode=midnight",
  };
  const r = await runTick([OK], qaEnv, IST_MIDNIGHT_UTC_CRON);
  assert.equal(r.calls.length, 0, "QA mode must skip trending cron completely");
  assert.equal(r.payload.qaDiscoveryOnly, true);
  assert.equal(r.payload.skipped, "trending_disabled_in_qa_mode");
});
