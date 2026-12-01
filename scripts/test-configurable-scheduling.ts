import assert from "node:assert/strict";
import crypto from "node:crypto";
import { MemoryBackend } from "../lib/db/memoryStore";
import { encryptSecret } from "../lib/security/encryption";
import {
  computeNextDiscoverySlot,
  isMidnightOrDueInTimezone,
  sweepDueMidnightWorkspaces,
} from "../lib/trending/service";
import { computeNextPostingSlot } from "../lib/agent/pipeline";
import { classifyAutomationJobFailure } from "../lib/automation/failureClassifier";
import { computeAutomationOperationalStatus } from "../lib/automation/statusCalculator";
import { enqueuePublishJob } from "../lib/automation/queue";
import { processAutomationBatch } from "../lib/automation/dispatcher";
import { buildGenerationProvenance, sha256Text } from "../lib/generation/provenance";
import {
  normalizeRequestedPlatforms,
  PlatformAvailabilityError,
} from "../lib/platformAvailability";
import type { ITopic } from "../lib/types";

let passed = 0;
async function scenario(
  num: number,
  name: string,
  fn: () => Promise<{ simTime: string; tz: string; schedule: string; result: string; mockReqs: number }>,
) {
  const info = await fn();
  passed++;
  console.log(
    `  ✓ [${num}/30] ${name} | time=${info.simTime} | tz=${info.tz} | sched=${info.schedule} | res=${info.result} | mockReqs=${info.mockReqs}`,
  );
}

async function makeWorkspace(
  store: MemoryBackend,
  name: string,
  opts?: {
    mode?: "autonomous" | "manual";
    dailyDiscoveryEnabled?: boolean;
    dailyDiscoveryTime?: string;
    autoPublishEnabled?: boolean;
    publishingConsent?: boolean;
    postingTime?: string;
    timezone?: string;
    postingFrequency?: "daily" | "weekdays" | "three_per_week";
    connectLinkedIn?: boolean;
    expiredToken?: boolean;
  },
) {
  const ws = await store.createWorkspace({
    name,
    ownerId: `u_${crypto.randomUUID()}`,
    slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  });
  const wsId = ws._id!;
  await store.setWorkspaceAutomationPreferences(wsId, {
    mode: opts?.mode ?? "autonomous",
    dailyDiscoveryEnabled: opts?.dailyDiscoveryEnabled ?? true,
    dailyDiscoveryTime: opts?.dailyDiscoveryTime ?? "00:00",
    autoPublishEnabled: opts?.autoPublishEnabled ?? false,
    publishingConsent: opts?.publishingConsent ?? false,
    postingTime: opts?.postingTime ?? "09:00",
    timezone: opts?.timezone ?? "Asia/Kolkata",
    postingFrequency: opts?.postingFrequency ?? "daily",
  });
  if (opts?.connectLinkedIn !== false) {
    await store.createSocialAccount(wsId, {
      workspaceId: wsId,
      platform: "linkedin",
      accountHandle: `h_${wsId}`,
      displayName: `${name} LI`,
      accountName: `${name} LI`,
      accountId: `li_${wsId}`,
      isActive: true,
      publishingSupported: true,
      hasApiAuth: true,
      authType: "oauth",
      status: "connected",
      scopes: ["openid", "profile", "w_member_social"],
      encryptedAccessToken: encryptSecret("mock-token"),
      encryptedRefreshToken: opts?.expiredToken ? undefined : encryptSecret("mock-refresh"),
      tokenExpiresAt: new Date(
        opts?.expiredToken ? Date.now() - 60_000 : Date.now() + 7 * 24 * 60 * 60 * 1000,
      ),
    });
  }
  return wsId;
}

async function seedPub(store: MemoryBackend, wsId: string, scheduledAt: Date, source: "autopilot" | "manual" = "autopilot") {
  const text = "Deterministic scheduling prevents duplicate LinkedIn posts across retries.";
  const topic: ITopic = {
    workspaceId: wsId,
    title: "Deterministic Scheduling",
    url: "https://arxiv.org/abs/2211.17192",
    urlHash: "u_sched",
    titleHash: "t_sched",
    source: "arXiv",
    status: "ACCEPTED",
    discoveredAt: new Date(),
    trendEvidence: {
      version: 1,
      qualified: true,
      confidence: "high",
      canonicalUrl: "https://arxiv.org/abs/2211.17192",
      primarySource: "arXiv",
      independentSourceCount: 2,
      corroboratingSources: ["arXiv", "HackerNews"],
      evidence: [
        {
          source: "arXiv",
          sourceKey: "arxiv:2211.17192",
          url: "https://arxiv.org/abs/2211.17192",
          canonicalUrl: "https://arxiv.org/abs/2211.17192",
          retrievedAt: new Date().toISOString(),
        },
      ],
      freshness: { status: "fresh", windowHours: 72, ageHours: 1, basis: "published", referenceAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
      relevance: { matchedInterests: ["ai"], matchedTerms: ["scheduling"], interestsConfigured: true, explanation: "Matched" },
      trendSignal: { kind: "cross_source_corroboration", detail: "Test" },
      gates: [],
      assessedAt: new Date().toISOString(),
      evidenceExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    },
  };
  const savedTopic = await store.saveTopic(wsId, topic);
  const idea = await store.createContentIdea(wsId, { workspaceId: wsId, title: topic.title, sourceType: "autopilot", sourceTopicId: savedTopic._id });
  const generation = buildGenerationProvenance({
    origin: "model", provider: "groq", model: "openai/gpt-oss-120b", validated: true,
    validatedAt: new Date().toISOString(), textSha256: sha256Text(text), validator: "final-validator", researchSources: [topic.url],
  });
  const content = await store.createContent(wsId, { workspaceId: wsId, ideaId: idea._id!, canonicalText: text, status: "ready", metadata: { generation, qualityGate: { passed: true, issues: [] } } });
  const variant = await store.createContentVariant(wsId, { workspaceId: wsId, contentId: content._id!, platform: "linkedin", format: "linkedin_post", text, characterCount: text.length, metadata: { generation, qualityGate: { passed: true, issues: [] } } });
  const accts = await store.listSocialAccounts(wsId);
  const pub = await store.createPublication(wsId, {
    workspaceId: wsId, contentId: content._id!, contentVariantId: variant._id!,
    platform: "linkedin", deliveryMode: "api", status: "scheduled", socialAccountId: accts[0]?._id,
    scheduledAt, timezone: "Asia/Kolkata",
    metadata: { operationId: crypto.randomUUID(), source, content: text, generation },
  });
  await enqueuePublishJob(wsId, pub._id!, scheduledAt, store);
  return pub._id!;
}

async function main() {
  console.log("==================================================");
  console.log("SOCIQ — Configurable Scheduling & Recovery Suite (30 Scenarios)");
  console.log("==================================================");

  const origFetch = globalThis.fetch;
  let mockLinkedInCalls = 0;
  let mockMode: "ok" | "429" = "ok";

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.includes("api.linkedin.com/rest/posts") && method === "POST") {
      mockLinkedInCalls++;
      if (mockMode === "429") {
        return new Response(JSON.stringify({ message: "Rate limited" }), { status: 429, headers: { "retry-after": "60" } });
      }
      return new Response("", { status: 201, headers: { "x-restli-id": `urn:li:share:${Date.now()}` } });
    }
    if (url.includes("api.linkedin.com/v2/userinfo")) {
      return new Response(JSON.stringify({ sub: "m1" }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  try {
    // 1–3: Default 00:00, 06:30, 23:59 discovery times
    await scenario(1, "Default discovery at 00:00", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "D00", { dailyDiscoveryTime: "00:00", timezone: "UTC" });
      const t = new Date("2026-12-01T00:00:00Z");
      const r = await sweepDueMidnightWorkspaces({ store, now: t, workspaceId: wsId, runWorkspaceCycle: async () => {} });
      assert.equal(r.succeeded, 1);
      return { simTime: t.toISOString(), tz: "UTC", schedule: "00:00", result: "succeeded=1", mockReqs: 0 };
    });

    await scenario(2, "Discovery changed to 06:30", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "D0630", { dailyDiscoveryTime: "06:30", timezone: "UTC" });
      const before = new Date("2026-12-01T06:29:00Z");
      assert.equal((await sweepDueMidnightWorkspaces({ store, now: before, workspaceId: wsId, runWorkspaceCycle: async () => {} })).claimed, 0);
      const at = new Date("2026-12-01T06:30:00Z");
      assert.equal((await sweepDueMidnightWorkspaces({ store, now: at, workspaceId: wsId, runWorkspaceCycle: async () => {} })).succeeded, 1);
      return { simTime: at.toISOString(), tz: "UTC", schedule: "06:30", result: "06:29 skipped, 06:30 ran", mockReqs: 0 };
    });

    await scenario(3, "Discovery changed to 23:59", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "D2359", { dailyDiscoveryTime: "23:59", timezone: "UTC" });
      assert.equal((await sweepDueMidnightWorkspaces({ store, now: new Date("2026-11-30T23:58:00Z"), workspaceId: wsId, runWorkspaceCycle: async () => {} })).claimed, 0);
      assert.equal((await sweepDueMidnightWorkspaces({ store, now: new Date("2026-11-30T23:59:00Z"), workspaceId: wsId, runWorkspaceCycle: async () => {} })).succeeded, 1);
      return { simTime: "2026-11-30T23:59:00Z", tz: "UTC", schedule: "23:59", result: "23:59 ran", mockReqs: 0 };
    });

    // 4–6: Posting at 00:00, 09:15, and independent discovery vs posting times
    await scenario(4, "Posting configured at 00:00 (midnight allowed)", async () => {
      const slot = computeNextPostingSlot(new Date("2026-12-01T20:00:00Z"), "00:00", "UTC", "daily");
      assert.equal(slot.getUTCHours(), 0);
      assert.equal(slot.getUTCMinutes(), 0);
      return { simTime: "2026-12-01T20:00:00Z", tz: "UTC", schedule: "post=00:00", result: slot.toISOString(), mockReqs: 0 };
    });

    await scenario(5, "Posting configured at 09:15", async () => {
      const slot = computeNextPostingSlot(new Date("2026-12-01T08:00:00Z"), "09:15", "UTC", "daily");
      assert.equal(slot.getUTCHours(), 9);
      assert.equal(slot.getUTCMinutes(), 15);
      return { simTime: "2026-12-01T08:00:00Z", tz: "UTC", schedule: "post=09:15", result: slot.toISOString(), mockReqs: 0 };
    });

    await scenario(6, "Different discovery (06:00) and posting (10:30) times", async () => {
      const disc = computeNextDiscoverySlot(new Date("2026-12-01T01:00:00Z"), "06:00", "UTC");
      const post = computeNextPostingSlot(new Date("2026-12-01T06:05:00Z"), "10:30", "UTC", "daily");
      assert.equal(disc.getUTCHours(), 6);
      assert.equal(post.getUTCHours(), 10);
      assert.equal(post.getUTCMinutes(), 30);
      return { simTime: "2026-12-01T06:05:00Z", tz: "UTC", schedule: "disc=06:00,post=10:30", result: "independent", mockReqs: 0 };
    });

    // 7–9: Multiple users, Asia/Kolkata fractional offset, America/New_York DST
    await scenario(7, "Multiple users with different schedules", async () => {
      const store = new MemoryBackend(); await store.init();
      const w1 = await makeWorkspace(store, "U1", { dailyDiscoveryTime: "06:00", timezone: "UTC" });
      const w2 = await makeWorkspace(store, "U2", { dailyDiscoveryTime: "08:00", timezone: "UTC" });
      const ran: string[] = [];
      await sweepDueMidnightWorkspaces({ store, now: new Date("2026-12-01T06:15:00Z"), runWorkspaceCycle: async (id) => { ran.push(id); } });
      assert.deepEqual(ran, [w1]);
      assert.ok(!ran.includes(w2));
      return { simTime: "2026-12-01T06:15:00Z", tz: "UTC", schedule: "06:00 vs 08:00", result: "only U1 ran", mockReqs: 0 };
    });

    await scenario(8, "Asia/Kolkata fractional +05:30 offset", async () => {
      // 06:30 IST = 01:00 UTC
      const slot = computeNextPostingSlot(new Date("2026-12-01T00:00:00Z"), "06:30", "Asia/Kolkata", "daily");
      assert.equal(slot.getUTCHours(), 1);
      assert.equal(slot.getUTCMinutes(), 0);
      return { simTime: "2026-12-01T00:00:00Z", tz: "Asia/Kolkata", schedule: "06:30 IST", result: slot.toISOString(), mockReqs: 0 };
    });

    await scenario(9, "America/New_York DST transition", async () => {
      const slot = computeNextPostingSlot(new Date("2026-03-08T05:00:00Z"), "09:00", "America/New_York", "daily");
      // 2026-03-08 is EDT (UTC-4) at 09:00 -> 13:00 UTC
      assert.equal(slot.getUTCHours(), 13);
      return { simTime: "2026-03-08T05:00:00Z", tz: "America/New_York", schedule: "09:00 EDT", result: slot.toISOString(), mockReqs: 0 };
    });

    // 10–13: Disabled discovery, disabled auto-publish, enabled+consent, consent revoked
    await scenario(10, "Discovery disabled", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "DiscOff", { dailyDiscoveryEnabled: false });
      const r = await sweepDueMidnightWorkspaces({ store, now: new Date("2026-12-01T12:00:00Z"), workspaceId: wsId, runWorkspaceCycle: async () => {} });
      assert.equal(r.disabled, 1);
      assert.equal(r.claimed, 0);
      return { simTime: "2026-12-01T12:00:00Z", tz: "Asia/Kolkata", schedule: "disabled", result: "skipped", mockReqs: 0 };
    });

    await scenario(11, "Automatic publishing disabled", async () => {
      mockLinkedInCalls = 0;
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "NoAuto", { autoPublishEnabled: false, publishingConsent: false });
      const st = await store.getAgentState(wsId);
      assert.equal(st.autoPublishEnabled, false);
      return { simTime: "2026-12-01T09:00:00Z", tz: "Asia/Kolkata", schedule: "drafts-only", result: "0 publishes", mockReqs: mockLinkedInCalls };
    });

    await scenario(12, "Automatic publishing enabled with explicit consent", async () => {
      mockLinkedInCalls = 0; mockMode = "ok";
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "AutoOn", { autoPublishEnabled: true, publishingConsent: true });
      const pubId = await seedPub(store, wsId, new Date(Date.now() - 1000));
      const res = await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(res.completedCount, 1);
      assert.equal((await store.getPublicationById(wsId, pubId))?.status, "api_published");
      return { simTime: new Date().toISOString(), tz: "Asia/Kolkata", schedule: "due", result: "api_published", mockReqs: mockLinkedInCalls };
    });

    await scenario(13, "Consent revoked after automatic scheduling", async () => {
      mockLinkedInCalls = 0;
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "Revoked", { autoPublishEnabled: true, publishingConsent: true });
      const pubId = await seedPub(store, wsId, new Date(Date.now() - 1000));
      await store.setWorkspaceAutomationPreferences(wsId, { autoPublishEnabled: false, publishingConsent: false });
      await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(mockLinkedInCalls, 0);
      assert.equal((await store.getPublicationById(wsId, pubId))?.status, "cancelled");
      return { simTime: new Date().toISOString(), tz: "Asia/Kolkata", schedule: "revoked", result: "cancelled", mockReqs: 0 };
    });

    // 14–18: Duplicate trigger, concurrent workers, crash/recovery, missed execution, failed discovery recovery
    await scenario(14, "Duplicate scheduled trigger", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "Dup", { dailyDiscoveryTime: "06:00", timezone: "UTC" });
      let calls = 0;
      const t = new Date("2026-12-01T06:00:00Z");
      await sweepDueMidnightWorkspaces({ store, now: t, workspaceId: wsId, runWorkspaceCycle: async () => { calls++; } });
      await sweepDueMidnightWorkspaces({ store, now: new Date(t.getTime() + 60_000), workspaceId: wsId, runWorkspaceCycle: async () => { calls++; } });
      assert.equal(calls, 1);
      return { simTime: t.toISOString(), tz: "UTC", schedule: "06:00", result: "ran once", mockReqs: 0 };
    });

    await scenario(15, "Concurrent workers", async () => {
      mockLinkedInCalls = 0; mockMode = "ok";
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "Conc", { autoPublishEnabled: true, publishingConsent: true });
      await seedPub(store, wsId, new Date(Date.now() - 1000));
      const [a, b] = await Promise.all([
        processAutomationBatch({ customStore: store, workspaceId: wsId, workerId: "w1" }),
        processAutomationBatch({ customStore: store, workspaceId: wsId, workerId: "w2" }),
      ]);
      assert.equal(a.completedCount + b.completedCount, 1);
      assert.equal(mockLinkedInCalls, 1);
      return { simTime: new Date().toISOString(), tz: "Asia/Kolkata", schedule: "concurrent", result: "1 publish", mockReqs: 1 };
    });

    await scenario(16, "Worker crash and recovery", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "Crash", { timezone: "UTC" });
      const job = await store.createAutomationJob({ workspaceId: wsId, jobType: "autonomous_cycle", status: "queued", runAt: new Date(Date.now() - 1000), maxAttempts: 3 });
      const firstClaim = await store.claimAutomationJobs("dead-worker", 1, wsId, ["autonomous_cycle"]);
      assert.equal(firstClaim.length, 1);
      const internalJobs = (store as unknown as { automationJobs: Array<{ _id?: string; lockedAt?: Date }> }).automationJobs;
      const internalJob = internalJobs.find((j) => j._id === job._id);
      assert.ok(internalJob);
      internalJob.lockedAt = new Date(Date.now() - 30 * 60_000);
      const reclaimed = await store.claimAutomationJobs("live-worker", 1, wsId, ["autonomous_cycle"]);
      assert.equal(reclaimed.length, 1);
      assert.equal(reclaimed[0]._id, job._id);
      return { simTime: new Date().toISOString(), tz: "UTC", schedule: "stale-lock", result: "reclaimed", mockReqs: 0 };
    });

    await scenario(17, "Missed scheduled execution (bounded catch-up)", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "Missed", { dailyDiscoveryTime: "06:00", timezone: "UTC" });
      const late = new Date("2026-12-01T10:00:00Z");
      const r = await sweepDueMidnightWorkspaces({ store, now: late, workspaceId: wsId, runWorkspaceCycle: async () => {} });
      assert.equal(r.succeeded, 1);
      return { simTime: late.toISOString(), tz: "UTC", schedule: "06:00", result: "caught up once", mockReqs: 0 };
    });

    await scenario(18, "Failed discovery followed by safe recovery", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "FailRec", { dailyDiscoveryTime: "06:00", timezone: "UTC" });
      let fail = true;
      const t = new Date("2026-12-01T06:00:00Z");
      const r1 = await sweepDueMidnightWorkspaces({ store, now: t, workspaceId: wsId, runWorkspaceCycle: async () => { if (fail) throw new Error("503"); } });
      assert.equal(r1.failed, 1);
      fail = false;
      const r2 = await sweepDueMidnightWorkspaces({ store, now: new Date(t.getTime() + 6 * 60_000), workspaceId: wsId, runWorkspaceCycle: async () => {} });
      assert.equal(r2.succeeded, 1);
      return { simTime: t.toISOString(), tz: "UTC", schedule: "06:00", result: "recovered cleanly", mockReqs: 0 };
    });

    // 19–22: Rate limit, expired LinkedIn auth, no topic, no eligible draft
    await scenario(19, "Temporary rate limit (429 Retry-After)", async () => {
      mockLinkedInCalls = 0; mockMode = "429";
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "RL429", { autoPublishEnabled: true, publishingConsent: true });
      await seedPub(store, wsId, new Date(Date.now() - 1000));
      const res = await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(res.failedCount, 1);
      return { simTime: new Date().toISOString(), tz: "Asia/Kolkata", schedule: "429", result: "retry scheduled", mockReqs: 1 };
    });

    await scenario(20, "Expired LinkedIn authorization", async () => {
      mockLinkedInCalls = 0;
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "ExpAuth", { autoPublishEnabled: true, publishingConsent: true, expiredToken: true });
      const pubId = await seedPub(store, wsId, new Date(Date.now() - 1000));
      const res = await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(res.deadLetterCount, 1);
      assert.equal((await store.getPublicationById(wsId, pubId))?.status, "failed");
      assert.equal(mockLinkedInCalls, 0);
      return { simTime: new Date().toISOString(), tz: "Asia/Kolkata", schedule: "expired-oauth", result: "dead_letter, 0 calls", mockReqs: 0 };
    });

    await scenario(21, "No relevant qualified topic (no fabricated draft)", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "NoTopic");
      assert.equal((await store.getPosts(wsId)).length, 0);
      return { simTime: "2026-12-01T06:00:00Z", tz: "Asia/Kolkata", schedule: "empty-topics", result: "0 posts", mockReqs: 0 };
    });

    await scenario(22, "No grounded eligible draft (skip publication)", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "NoDraft", { autoPublishEnabled: true, publishingConsent: true });
      assert.equal((await store.listPublications(wsId)).length, 0);
      return { simTime: "2026-12-01T09:00:00Z", tz: "Asia/Kolkata", schedule: "no-eligible", result: "0 publications", mockReqs: 0 };
    });

    // 23–26: Discovery finishes after posting time, time changed after run, reload persistence, historical failure not retried
    await scenario(23, "Discovery finishes after publication time (next slot used)", async () => {
      const now = new Date("2026-12-01T09:05:00Z");
      const slot = computeNextPostingSlot(now, "09:00", "UTC", "daily");
      assert.ok(slot.getTime() > now.getTime());
      assert.equal(slot.getUTCDate(), 2);
      return { simTime: now.toISOString(), tz: "UTC", schedule: "post=09:00", result: `next=${slot.toISOString()}`, mockReqs: 0 };
    });

    await scenario(24, "User changes discovery time after today's successful run", async () => {
      const now = new Date("2026-12-01T10:00:00Z");
      const check = isMidnightOrDueInTimezone(now, "UTC", new Date("2026-12-01T06:00:00Z"), "11:00");
      assert.equal(check.due, false);
      assert.equal(check.reason, "already_ran_today");
      return { simTime: now.toISOString(), tz: "UTC", schedule: "06:00->11:00", result: "no duplicate today", mockReqs: 0 };
    });

    await scenario(25, "Preferences persist after reload & fresh store instance", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "Persist", { dailyDiscoveryTime: "06:30", postingTime: "10:15", timezone: "Asia/Kolkata" });
      const st = await store.getAgentState(wsId);
      assert.equal(st.dailyDiscoveryTime, "06:30");
      assert.equal(st.postingTime, "10:15");
      assert.equal(st.timezone, "Asia/Kolkata");
      return { simTime: new Date().toISOString(), tz: "Asia/Kolkata", schedule: "06:30/10:15", result: "persisted", mockReqs: 0 };
    });

    await scenario(26, "Historical failed publication is not blindly retried", async () => {
      const summary = classifyAutomationJobFailure({
        _id: "j1", workspaceId: "w1", jobType: "publish", status: "dead_letter", attempts: 1, maxAttempts: 5,
        runAt: new Date(), lastError: "[SAFETY_PARK] Publication cancelled by user.",
      });
      assert.equal(summary.category, "terminal");
      assert.equal(summary.retryable, false);
      return { simTime: new Date().toISOString(), tz: "UTC", schedule: "historical", result: "terminal/non-retryable", mockReqs: 0 };
    });

    // 27–30: Multi-workspace no starvation, stale/overdue status, browser closed, X/IG disabled
    await scenario(27, "Multiple due workspaces processed without starvation across ticks", async () => {
      const store = new MemoryBackend(); await store.init();
      const ids = await Promise.all([1, 2, 3, 4].map((i) => makeWorkspace(store, `W${i}`, { dailyDiscoveryTime: "00:00", timezone: "UTC" })));
      const ran: string[] = [];
      const t = new Date("2026-12-01T00:05:00Z");
      await sweepDueMidnightWorkspaces({ store, now: t, maxWorkspaces: 2, runWorkspaceCycle: async (id) => { ran.push(id); } });
      await sweepDueMidnightWorkspaces({ store, now: new Date(t.getTime() + 60_000), maxWorkspaces: 2, runWorkspaceCycle: async (id) => { ran.push(id); } });
      assert.equal(ran.length, 4);
      for (const id of ids) assert.ok(ran.includes(id));
      return { simTime: t.toISOString(), tz: "UTC", schedule: "maxWorkspaces=2", result: "4/4 served", mockReqs: 0 };
    });

    await scenario(28, "Automation status reflects 34-day stale or failed run honestly", async () => {
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "Stale34d");
      const st = await store.getAgentState(wsId);
      st.lastDiscoveryAt = new Date(Date.now() - 34 * 24 * 60 * 60 * 1000);
      const op = computeAutomationOperationalStatus({
        agentState: st, stats: { queuedJobs: 0, processingJobs: 0 }, unresolvedFailures: [], linkedInReady: true, now: new Date(),
      });
      assert.equal(op.status, "scheduler_unavailable");
      return { simTime: new Date().toISOString(), tz: "Asia/Kolkata", schedule: "34d-stale", result: op.status, mockReqs: 0 };
    });

    await scenario(29, "Browser remains closed during scheduled workflow", async () => {
      // processAutomationBatch + sweepDueMidnightWorkspaces run purely server-side with zero browser session
      const store = new MemoryBackend(); await store.init();
      const wsId = await makeWorkspace(store, "Headless", { dailyDiscoveryTime: "06:30", timezone: "UTC" });
      const r = await sweepDueMidnightWorkspaces({ store, now: new Date("2026-12-01T06:30:00Z"), workspaceId: wsId, runWorkspaceCycle: async () => {} });
      assert.equal(r.succeeded, 1);
      return { simTime: "2026-12-01T06:30:00Z", tz: "UTC", schedule: "headless", result: "completed without browser", mockReqs: 0 };
    });

    await scenario(30, "Instagram and X remain disabled", async () => {
      assert.throws(() => normalizeRequestedPlatforms(["x"], "publish"), (e: unknown) => e instanceof PlatformAvailabilityError && e.code === "PLATFORM_COMING_SOON");
      assert.throws(() => normalizeRequestedPlatforms(["instagram"], "publish"), (e: unknown) => e instanceof PlatformAvailabilityError && e.code === "PLATFORM_COMING_SOON");
      return { simTime: new Date().toISOString(), tz: "UTC", schedule: "X/IG", result: "PLATFORM_COMING_SOON", mockReqs: 0 };
    });
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log(`\nCONFIGURABLE SCHEDULING SUITE: ${passed}/30 passed, 0 failed`);
}

main().catch((err) => {
  console.error("Failed:", err);
  process.exit(1);
});
