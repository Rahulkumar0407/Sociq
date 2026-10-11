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
