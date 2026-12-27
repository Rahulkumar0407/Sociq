import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const SECRET = "unit-test-cron-secret-must-never-be-logged";
const SUPABASE_URL = "https://supabase.invalid.test";
const RPC_URL = `${SUPABASE_URL}/rest/v1/rpc/sociq_due_work`;

function env(extra = {}) {
  return {
    SUPABASE_URL,
    SUPABASE_ANON_KEY: "anon-key",
    SCHEDULER_RPC_SECRET: "test-rpc-secret",
    SCHEDULER_URL: "https://app.invalid.test/api/cron/publish",
    REMINDER_URL: "https://app.invalid.test/api/publications/reminders/process",
    CRON_SECRET: SECRET,
    DISCOVERY_SWEEP_URL: "https://app.invalid.test/api/agent/run?mode=midnight",
    PREPARE_URL: "https://app.invalid.test/api/cron/prepare",
    ...extra,
  };
}

function rpcResponse(flags) {
  return { ok: true, status: 200, body: flags };
}

async function runTick(responses, e, cron = "* * * * *") {
  const calls = [];
  const logs = [];
  let index = 0;
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url) });
    const next = responses[Math.min(index++, responses.length - 1)];
    if (next instanceof Error) throw next;
    return { ok: next.ok, status: next.status, json: async () => next.body };
  };
  console.log = (...args) => logs.push(args.join(" "));
  try {
    await worker.scheduled({ cron }, e, { waitUntil: () => {} });
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }
  return { calls, logs, text: logs.join("\n"), payload: JSON.parse(logs[logs.length - 1] ?? "{}") };
}

const OK = { ok: true, status: 200, body: {} };

test("Prep isolation: preparation and discovery run even when publish fails", async () => {
  const e = env();
  // RPC flags: publish, preparation, discovery all due. publish fails, others succeed.
  const r = await runTick([
    rpcResponse({ publishDue: true, notificationsDue: false, preparationDue: true, discoveryDue: true }),
    { ok: false, status: 500, body: {} }, // publish
    OK, // prepare
    OK, // discovery
  ], e);
  const urls = r.calls.map((c) => c.url);
  assert.ok(urls.includes(e.PREPARE_URL), "PREPARE_URL must be called even when publish fails");
  assert.ok(urls.includes(e.DISCOVERY_SWEEP_URL), "discovery sweep must be called even when publish fails");
  assert.equal(r.payload.statuses.prepare, 200);
  assert.equal(r.payload.statuses.discovery, 200);
});

test("Prep isolation: QA mode does not call PREPARE_URL", async () => {
  const qaWs = "a58681d7-7bb7-41e5-a29d-33142587a89c";
  const e = env({ QA_DISCOVERY_ONLY: "true", QA_WORKSPACE_ID: qaWs });
  const r = await runTick([OK], e);
  const urls = r.calls.map((c) => c.url);
  assert.ok(!urls.includes(e.PREPARE_URL), "QA mode must not call PREPARE_URL");
  assert.ok(!urls.includes(e.SCHEDULER_URL), "QA mode must not call scheduler");
  assert.equal(r.calls.length, 1, "QA mode makes exactly one discovery sweep call");
});