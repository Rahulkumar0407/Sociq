import assert from "node:assert/strict";
import crypto from "node:crypto";
import { MemoryBackend } from "../lib/db/memoryStore";
import { sweepDueMidnightWorkspaces } from "../lib/trending/service";
import {
  canManagePublications,
  sanitizePublicationMetadata,
} from "../lib/publication/permissions";
import { SupabaseBackend } from "../lib/db/supabaseBackend";
import cfWorker from "../infra/cloudflare-scheduler/src/index.js";

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

async function createWs(
  store: MemoryBackend,
  name: string,
  tz: string,
  dailyDiscoveryEnabled = true,
) {
  const ws = await store.createWorkspace({
    name,
    ownerId: `u_${crypto.randomUUID()}`,
    slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  });
  await store.setWorkspaceAutomationPreferences(ws._id!, {
    mode: "autonomous",
    dailyDiscoveryEnabled,
    timezone: tz,
  });
  return ws._id!;
}

async function main() {
  console.log("==================================================");
  console.log("SOCIQ — Sprint 4 Scheduler Routing & Durable Consent Suite");
  console.log("==================================================");

  // 1. Cloudflare Worker actual scheduled() routing
  await check("A1: Cloudflare Worker minute cron routes to publish, notifications, and midnight discovery sweep", async () => {
    const origFetch = globalThis.fetch;
    const calledUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    try {
      await cfWorker.scheduled(
        { cron: "* * * * *" },
        {
          SCHEDULER_URL: "https://www.sociq.live/api/cron/publish",
          NOTIFICATIONS_URL: "https://www.sociq.live/api/cron/notifications",
          DISCOVERY_SWEEP_URL: "https://www.sociq.live/api/agent/run?mode=midnight",
          REMINDER_URL: "https://www.sociq.live/api/publications/reminders/process",
          TRENDING_URL: "https://www.sociq.live/api/cron/trending",
          CRON_SECRET: "test-secret",
        },
      );
      assert.deepEqual(calledUrls, [
        "https://www.sociq.live/api/cron/publish",
        "https://www.sociq.live/api/cron/notifications",
        "https://www.sociq.live/api/agent/run?mode=midnight",
      ]);

      calledUrls.length = 0;
      await cfWorker.scheduled(
        { cron: "30 18 * * *" },
        {
          SCHEDULER_URL: "https://www.sociq.live/api/cron/publish",
          TRENDING_URL: "https://www.sociq.live/api/cron/trending",
          CRON_SECRET: "test-secret",
        },
      );
      assert.deepEqual(calledUrls, ["https://www.sociq.live/api/cron/trending"]);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  // 2. Multi-timezone + fractional-offset + DST + 23:59/00:00/00:01 + disabled
  await check("A2: Minute sweep triggers at local midnight across IST, NY, London, Tokyo, Adelaide (+09:30), and DST", async () => {
    const store = new MemoryBackend();
    await store.init();

    const wsIst = await createWs(store, "IST", "Asia/Kolkata"); // UTC+5:30
    const wsNyc = await createWs(store, "NYC", "America/New_York"); // UTC-5 / -4
    const wsLon = await createWs(store, "LON", "Europe/London"); // UTC+0 / +1
    const wsTok = await createWs(store, "TOK", "Asia/Tokyo"); // UTC+9
    const wsAdl = await createWs(store, "ADL", "Australia/Adelaide"); // UTC+9:30 / +10:30
    const wsOff = await createWs(store, "OFF", "UTC", false);

    // Seed all enabled workspaces as already run on 2026-03-07 in their local TZ
    const prevRun = new Date("2026-03-07T12:00:00.000Z");
    for (const id of [wsIst, wsNyc, wsLon, wsTok, wsAdl]) {
      await store.updateAgentState(id, { lastDiscoveryAt: prevRun });
    }

    const runs: string[] = [];
    // 2026-03-07T13:29:00Z -> 23:59 ACDT (still Mar 7 in Adelaide +10:30, and Mar 7 everywhere else)
    const t2329Adl = new Date("2026-03-07T13:29:00.000Z");
    const r0 = await sweepDueMidnightWorkspaces({
      store,
      now: t2329Adl,
      maxWorkspaces: 10,
      runWorkspaceCycle: async (id) => { runs.push(id); },
    });
    assert.equal(r0.claimed, 0);
    assert.equal(r0.disabled, 1);

    // 2026-03-07T13:30:00Z -> 00:00 ACDT (Mar 8 in Adelaide fractional +10:30)
    const t0000Adl = new Date("2026-03-07T13:30:00.000Z");
    const rAdl = await sweepDueMidnightWorkspaces({
      store,
      now: t0000Adl,
      maxWorkspaces: 10,
      runWorkspaceCycle: async (id) => { runs.push(id); },
    });
    assert.deepEqual(runs, [wsAdl]);
    assert.equal(rAdl.succeeded, 1);

    // 2026-03-07T15:00:00Z -> 00:00 JST (Mar 8 in Tokyo)
    const t0000Jst = new Date("2026-03-07T15:00:00.000Z");
    const r1 = await sweepDueMidnightWorkspaces({
      store,
      now: t0000Jst,
      maxWorkspaces: 10,
      runWorkspaceCycle: async (id) => { runs.push(id); },
    });
    assert.deepEqual(runs, [wsAdl, wsTok]);
    assert.equal(r1.succeeded, 1);

    // 2026-03-07T15:01:00Z -> 00:01 JST (already ran Mar 8 in Adelaide & Tokyo -> idempotent)
    const t0001Jst = new Date("2026-03-07T15:01:00.000Z");
    const r2 = await sweepDueMidnightWorkspaces({
      store,
      now: t0001Jst,
      maxWorkspaces: 10,
      runWorkspaceCycle: async (id) => { runs.push(id); },
    });
    assert.equal(r2.claimed, 0);
    assert.equal(runs.length, 2);

    // 2026-03-08T10:00:00Z -> catches IST, London, and NY (US DST day)
    const tDst = new Date("2026-03-08T10:00:00.000Z");
    const r3 = await sweepDueMidnightWorkspaces({
      store,
      now: tDst,
      maxWorkspaces: 10,
      runWorkspaceCycle: async (id) => { runs.push(id); },
    });
    assert.equal(r3.succeeded, 3);
    assert.ok(!runs.includes(wsOff));
  });

  // 3. Concurrent invocations & failure recovery
  await check("A3: Concurrent midnight sweeps claim atomically; failed runs recover instead of completing", async () => {
    const store = new MemoryBackend();
    await store.init();
    const wsId = await createWs(store, "Concurrent", "UTC");

    let calls = 0;
    let shouldFail = true;
    const now = new Date("2026-04-01T00:00:30.000Z");

    const [s1, s2] = await Promise.all([
      sweepDueMidnightWorkspaces({
        store,
        now,
        workerId: "w1",
        runWorkspaceCycle: async () => {
          calls++;
          if (shouldFail) throw new Error("Simulated transient error");
        },
      }),
      sweepDueMidnightWorkspaces({
        store,
        now,
        workerId: "w2",
        runWorkspaceCycle: async () => {
          calls++;
          if (shouldFail) throw new Error("Simulated transient error");
        },
      }),
    ]);

    assert.equal(s1.claimed + s2.claimed, 1);
    assert.equal(s1.failed + s2.failed, 1);
    assert.equal(calls, 1);
    // Failed run must NOT mark lastDiscoveryAt for 2026-04-01
    const stAfterFail = await store.getAgentState(wsId);
    assert.equal(stAfterFail.lastDiscoveryAt, undefined);

    // Retry after backoff succeeds cleanly
    shouldFail = false;
    const retryNow = new Date(now.getTime() + 6 * 60 * 1000);
    const s3 = await sweepDueMidnightWorkspaces({
      store,
      now: retryNow,
      workerId: "w3",
      runWorkspaceCycle: async () => { calls++; },
    });
    assert.equal(s3.succeeded, 1);
    assert.equal(calls, 2);

    // workspaceId filter must scope strictly & { status: "error" } must NOT mark lastDiscoveryAt
    const wsOther = await createWs(store, "Other", "UTC");
    const wsScoped = await createWs(store, "Scoped", "UTC");
    const scopedRuns: string[] = [];
    const sScoped = await sweepDueMidnightWorkspaces({
      store,
      now: new Date("2026-04-02T00:00:30.000Z"),
      workspaceId: wsScoped,
      runWorkspaceCycle: async (id) => {
        scopedRuns.push(id);
        return { status: "error", error: "Shared cache incomplete" };
      },
    });
    assert.deepEqual(scopedRuns, [wsScoped]);
    assert.equal(sScoped.failed, 1);
    assert.equal((await store.getAgentState(wsScoped)).lastDiscoveryAt, undefined);
    assert.equal((await store.getAgentState(wsOther)).lastDiscoveryAt, undefined);
  });

  // 4. Durable consent & Supabase fallback safety
  await check("B1: Viewer role cannot modify consent; client metadata cannot spoof source/automationAuthorized", () => {
    assert.equal(canManagePublications("viewer"), false);
    assert.equal(canManagePublications("editor"), true);
    assert.equal(canManagePublications("owner"), true);

    const sanitized = sanitizePublicationMetadata({
      source: "manual",
      automationAuthorized: true,
      customEditedText: "Safe edit",
    });
    assert.equal(sanitized.source, undefined);
    assert.equal(sanitized.automationAuthorized, undefined);
    assert.equal(sanitized.customEditedText, "Safe edit");
  });

  await check("B2: SupabaseBackend fallback fails closed on error & respects latest opt-out over stale events", async () => {
    // Faithful PostgREST-like mock client for SupabaseBackend
    const activityRows: Array<{ workspace_id: string; event: string; metadata: Record<string, unknown>; event_at: string }> = [
      {
        workspace_id: "ws-1",
        event: "autopilot_preferences_updated",
        metadata: { autoPublishEnabled: true, publishingConsent: true, postingTime: "09:00", timezone: "UTC", postingFrequency: "daily" },
        event_at: "2026-01-01T00:00:00.000Z",
      },
      {
        workspace_id: "ws-1",
        event: "autopilot_preferences_updated",
        metadata: { autoPublishEnabled: false, publishingConsent: false, postingTime: "09:00", timezone: "UTC", postingFrequency: "daily" },
        event_at: "2026-01-02T00:00:00.000Z",
      },
    ];
    let forceEventReadError = false;

    const fakeClient = {
      from(table: string) {
        const eqFilters: Record<string, unknown> = {};
        let orderDesc = false;
        const builder = {
          select() { return builder; },
          eq(k: string, v: unknown) { eqFilters[k] = v; return builder; },
          order(_k: string, opts?: { ascending?: boolean }) { orderDesc = opts?.ascending === false; return builder; },
          limit() { return builder; },
          async maybeSingle() {
            if (table === "agent_state") {
              return {
                data: {
                  id: "as-1",
                  workspace_id: "ws-1",
                  agent_name: "Byte",
                  is_processing: false,
                  automation_mode: "autonomous",
                  automation_interval_minutes: 30,
                  last_run_at: null,
                  last_discovery_at: null,
                  last_publication_at: null,
                  next_automation_run_at: null,
                  topics_discovered: 0,
                  topics_rejected: 0,
                  topics_queued: 0,
                  posts_published: 0,
                  duplicates_avoided: 0,
                  updated_at: "2026-01-02T00:00:00.000Z",
                },
                error: null,
              };
            }
            if (table === "activities") {
              if (forceEventReadError) return { data: null, error: { message: "DB read failed" } };
              const filtered = activityRows
                .filter((r) => r.workspace_id === eqFilters.workspace_id && r.event === eqFilters.event)
                .sort((a, b) => (orderDesc ? b.event_at.localeCompare(a.event_at) : a.event_at.localeCompare(b.event_at)));
              return { data: filtered[0] ?? null, error: null };
            }
            return { data: null, error: null };
          },
        };
        return builder;
      },
    };

    const sb = new SupabaseBackend(fakeClient as unknown as ConstructorParameters<typeof SupabaseBackend>[0]);
    const state = await sb.getAgentState("ws-1");
    // Newer opt-out (Jan 2) MUST win over stale opt-in (Jan 1)
    assert.equal(state.autoPublishEnabled, false);
    assert.equal(state.publishingConsent, false);

    // Unreadable fallback event MUST fail closed (false)
    forceEventReadError = true;
    const failClosedState = await sb.getAgentState("ws-1");
    assert.equal(failClosedState.autoPublishEnabled, false);
    assert.equal(failClosedState.publishingConsent, false);
  });

  console.log(`\nSPRINT 4 SCHEDULER + CONSENT SUITE: ${passed} passed, 0 failed`);
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
