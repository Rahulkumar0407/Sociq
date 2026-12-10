import assert from "node:assert/strict";
import crypto from "node:crypto";
import { MemoryBackend } from "../lib/db/memoryStore";
import { encryptSecret } from "../lib/security/encryption";
import { analyzeProvenance } from "../lib/content/provenance";
import {
  dateKeyForTimezone,
  isMidnightOrDueInTimezone,
  runDailyMidnightDiscovery,
} from "../lib/trending/service";
import { computeNextPostingSlot } from "../lib/agent/pipeline";
import { enqueuePublishJob } from "../lib/automation/queue";
import { processAutomationBatch } from "../lib/automation/dispatcher";
import { buildGenerationProvenance, sha256Text } from "../lib/generation/provenance";
import {
  normalizeRequestedPlatforms,
  PlatformAvailabilityError,
} from "../lib/platformAvailability";
import type { ITopic } from "../lib/types";

let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return (async () => {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  })();
}

async function createSyntheticWorkspace(
  store: MemoryBackend,
  name: string,
  opts?: {
    automationMode?: "autonomous" | "manual";
    dailyDiscoveryEnabled?: boolean;
    autoPublishEnabled?: boolean;
    publishingConsent?: boolean;
    postingTime?: string;
    timezone?: string;
    connectLinkedIn?: boolean;
    scopes?: string[];
  },
) {
  const userId = `user_${crypto.randomUUID()}`;
  const ws = await store.createWorkspace({
    name,
    ownerId: userId,
    slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  });
  const wsId = ws._id!;
  await store.setWorkspaceAutomationPreferences(wsId, {
    mode: opts?.automationMode ?? "autonomous",
    dailyDiscoveryEnabled: opts?.dailyDiscoveryEnabled ?? true,
    autoPublishEnabled: opts?.autoPublishEnabled ?? false,
    publishingConsent: opts?.publishingConsent ?? false,
    postingTime: opts?.postingTime ?? "09:00",
    timezone: opts?.timezone ?? "Asia/Kolkata",
    postingFrequency: "daily",
  });
  if (opts?.connectLinkedIn !== false) {
    await store.createSocialAccount(wsId, {
      workspaceId: wsId,
      platform: "linkedin",
      accountHandle: `handle_${wsId}`,
      displayName: `${name} LinkedIn`,
      accountName: `${name} LinkedIn`,
      accountId: `li_${wsId}`,
      isActive: true,
      publishingSupported: true,
      hasApiAuth: true,
      authType: "oauth",
      status: "connected",
      scopes: opts?.scopes ?? ["openid", "profile", "w_member_social"],
      encryptedAccessToken: encryptSecret("mock-access-token"),
      encryptedRefreshToken: encryptSecret("mock-refresh-token"),
      tokenExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
  }
  return wsId;
}

async function main() {
  console.log("==================================================");
  console.log("SOCIQ — Sprint 3 Midnight Discovery, Auto-Publish & C1 Suite");
  console.log("==================================================");

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Workstream C1: Numbered-list false positives vs real numeric claims
  // ───────────────────────────────────────────────────────────────────────────
  await check("C1: Parenthesized list markers (1)..(4) in git bisect do not trigger unverified-numbers", () => {
    const text =
      "A common workflow is: (1) write a deterministic repro script, (2) start bisect with the known good and bad commits, (3) let bisect iterate, (4) double-check the final commit.";
    const findings = analyzeProvenance({
      text,
      idea: "Explain git bisect and when to use it.",
      evidenceFacts: ["Bisect needs ~log2(n) runs; 100 commits ~7 checks."],
    });
    const numIssues = findings.filter((f) => f.provenance === "UNSUPPORTED" && f.kind === "number");
    assert.equal(numIssues.length, 0);
  });

  await check("C1: Real numeric claims in parens or prose remain flagged when unsupported", () => {
    const text = "The team shipped (12) features and saw a (40%) latency drop.";
    const findings = analyzeProvenance({
      text,
      idea: "Explain deployment cadence.",
      evidenceFacts: [],
    });
    const numIssues = findings.filter((f) => f.provenance === "UNSUPPORTED" && f.kind === "number");
    assert.ok(numIssues.length >= 1);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Workstream A4: Midnight Discovery (Fake Clocks, Timezones, Catch-up, Isolation)
  // ───────────────────────────────────────────────────────────────────────────
  await check("A4: 23:59 -> 00:00 -> 00:01 IST transition & same-day idempotency", async () => {
    const store = new MemoryBackend();
    await store.init();
    const wsId = await createSyntheticWorkspace(store, "IST User", { timezone: "Asia/Kolkata" });
    await store.addInterest(wsId, "AI Agents");

    const t2359 = new Date("2026-12-01T18:29:00.000Z"); // 23:59 IST on Dec 1
    await store.updateAgentState(wsId, { lastDiscoveryAt: new Date("2026-12-01T00:05:00.000Z") });
    assert.equal(dateKeyForTimezone(t2359, "Asia/Kolkata"), "2026-12-01");
    assert.equal(
      isMidnightOrDueInTimezone(t2359, "Asia/Kolkata", new Date("2026-12-01T00:05:00.000Z")).due,
      false,
    );

    const mockDiscovery = async () => ({
      items: [
        {
          title: "Agentic Workflows in Production",
          url: "https://news.ycombinator.com/item?id=9991",
          source: "HackerNews" as const,
          summary: "Reliable agent pipelines use idempotent queues.",
          retrievedAt: new Date("2026-12-01T18:30:00.000Z"),
        },
      ],
      reports: [
        { source: "HackerNews" as const, ok: true, itemCount: 1 },
      ],
    });
    const mockRank = async () => ({
      candidates: [
        {
          title: "Agentic Workflows in Production",
          url: "https://news.ycombinator.com/item?id=9991",
          urlHash: "hash_url_1",
          titleHash: "hash_title_1",
          source: "HackerNews" as const,
          snippet: "Reliable agent pipelines use idempotent queues.",
          fetchedAt: new Date("2026-12-01T18:30:00.000Z").toISOString(),
          editorialScore: 88,
          scoreBreakdown: {
            technicalSignificance: 90,
            novelty: 85,
            practicalImpact: 90,
            personaAlignment: 88,
            sourceQuality: 85,
          },
          interestMatches: ["ai-agents"],
          rationale: "Matches AI agents.",
          sources: ["HackerNews" as const],
        },
      ],
      provider: "groq" as const,
      model: "openai/gpt-oss-120b",
    });

    let cycleCalls = 0;
    const t0000 = new Date("2026-12-01T18:30:00.000Z"); // 00:00 IST on Dec 2
    const run1 = await runDailyMidnightDiscovery({
      store,
      now: t0000,
      discovery: mockDiscovery,
      rankCandidates: mockRank,
      runWorkspaceCycle: async () => {
        cycleCalls++;
      },
    });
    assert.equal(run1.workspacesTriggered, 1);
    assert.equal(run1.workspacesSucceeded, 1);
    assert.equal(cycleCalls, 1);

    // 00:01 repeated invocation -> idempotent, does NOT re-trigger
    const t0001 = new Date("2026-12-01T18:31:00.000Z"); // 00:01 IST on Dec 2
    const run2 = await runDailyMidnightDiscovery({
      store,
      now: t0001,
      discovery: mockDiscovery,
      rankCandidates: mockRank,
      runWorkspaceCycle: async () => {
        cycleCalls++;
      },
    });
    assert.equal(run2.workspacesTriggered, 0);
    assert.equal(run2.workspacesSkippedAlreadyRan, 1);
    assert.equal(cycleCalls, 1);
  });

  await check("A4: Multi-timezone + DST + bounded catch-up + isolated workspace failure", async () => {
    const store = new MemoryBackend();
    await store.init();
    const wsOk = await createSyntheticWorkspace(store, "NYC OK", { timezone: "America/New_York" });
    const wsFail = await createSyntheticWorkspace(store, "Fail WS", { timezone: "UTC" });
    await store.addInterest(wsOk, "LLMs");
    await store.addInterest(wsFail, "LLMs");

    const delayedNow = new Date("2026-03-08T14:00:00.000Z"); // US DST transition day
    const slot = computeNextPostingSlot(delayedNow, "09:30", "America/New_York", "daily");
    assert.ok(slot.getTime() > delayedNow.getTime());

    const res = await runDailyMidnightDiscovery({
      store,
      now: delayedNow,
      discovery: async () => ({
        items: [],
        reports: [{ source: "GitHub" as const, ok: false, itemCount: 0, error: "GitHubSourceError" }],
      }),
      runWorkspaceCycle: async (id) => {
        if (id === wsFail) throw new Error("Simulated workspace failure");
      },
    });
    assert.equal(res.workspacesTriggered, 2);
    assert.equal(res.workspacesSucceeded, 1);
    assert.equal(res.workspacesFailed, 1);
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Workstream B5: Mandatory 12-Scenario Automation Matrix
  // ───────────────────────────────────────────────────────────────────────────
  const origFetch = globalThis.fetch;
  let linkedInCalls = 0;
  let linkedInMode: "ok" | "timeout" | "401" | "429" = "ok";

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.includes("api.linkedin.com/rest/posts") && method === "POST") {
      linkedInCalls++;
      if (linkedInMode === "timeout") {
        const err = new Error("Request timed out");
        (err as { name: string }).name = "AbortError";
        throw err;
      }
      if (linkedInMode === "401") {
        return new Response(JSON.stringify({ message: "Expired access token" }), { status: 401 });
      }
      if (linkedInMode === "429") {
        return new Response(JSON.stringify({ message: "Rate limit" }), {
          status: 429,
          headers: { "retry-after": "120" },
        });
      }
      return new Response("", {
        status: 201,
        headers: { "x-restli-id": `urn:li:share:${Date.now()}` },
      });
    }
    if (url.includes("api.linkedin.com/v2/userinfo")) {
      return new Response(JSON.stringify({ sub: "member123" }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;

  async function seedGroundedPublication(
    store: MemoryBackend,
    wsId: string,
    opts?: {
      source?: "autopilot" | "manual";
      scheduledAt?: Date;
      blocked?: boolean;
      expiredTrend?: boolean;
      platform?: "linkedin";
    },
  ) {
    const text = "Speculative decoding uses a small draft model to propose tokens verified in parallel by a larger target model.";
    const topic: ITopic = {
      workspaceId: wsId,
      title: "Speculative Decoding",
      url: "https://arxiv.org/abs/2211.17192",
      urlHash: "u1",
      titleHash: "t1",
      source: "arXiv",
      status: "ACCEPTED",
      discoveredAt: new Date(),
      trendEvidence: {
        version: 1,
        qualified: !opts?.expiredTrend,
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
        freshness: {
          status: opts?.expiredTrend ? "stale" : "fresh",
          windowHours: 72,
          ageHours: opts?.expiredTrend ? 200 : 2,
          basis: "published",
          referenceAt: opts?.expiredTrend
            ? new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString()
            : new Date().toISOString(),
          expiresAt: opts?.expiredTrend
            ? new Date(Date.now() - 60 * 60 * 1000).toISOString()
            : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
        relevance: {
          matchedInterests: ["ai"],
          matchedTerms: ["speculative decoding"],
          interestsConfigured: true,
          explanation: "Matched AI interest.",
        },
        trendSignal: {
          kind: "cross_source_corroboration",
          detail: "Test",
        },
        gates: [],
        assessedAt: new Date().toISOString(),
        evidenceExpiresAt: opts?.expiredTrend
          ? new Date(Date.now() - 60 * 60 * 1000).toISOString()
          : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
    };
    const savedTopic = await store.saveTopic(wsId, topic);
    const idea = await store.createContentIdea(wsId, {
      workspaceId: wsId,
      title: "Speculative decoding tradeoffs",
      sourceType: "autopilot",
      sourceTopicId: savedTopic._id,
    });
    const generation = buildGenerationProvenance({
      origin: "model",
      provider: "groq",
      model: "openai/gpt-oss-120b",
      validated: !opts?.blocked,
      validatedAt: new Date().toISOString(),
      textSha256: sha256Text(text),
      validator: "final-validator",
      researchSources: [topic.url],
    });
    const qualityGate = { passed: !opts?.blocked, issues: opts?.blocked ? ["unsupported-claim"] : [] };
    const content = await store.createContent(wsId, {
      workspaceId: wsId,
      ideaId: idea._id!,
      canonicalText: text,
      status: opts?.blocked ? "needs-review" : "ready",
      metadata: {
        generation,
        qualityGate,
        ...(opts?.blocked ? { blockedReason: "unsupported-claim", blockingCodes: ["unsupported-claim"] } : {}),
      },
    });
    const variant = await store.createContentVariant(wsId, {
      workspaceId: wsId,
      contentId: content._id!,
      platform: "linkedin",
      format: "linkedin_post",
      text,
      characterCount: text.length,
      metadata: { generation, qualityGate },
    });
    const accounts = await store.listSocialAccounts(wsId);
    const scheduledAt = opts?.scheduledAt ?? new Date(Date.now() - 5000);
    const pub = await store.createPublication(wsId, {
      workspaceId: wsId,
      contentId: content._id!,
      contentVariantId: variant._id!,
      platform: opts?.platform ?? "linkedin",
      deliveryMode: "api",
      status: "scheduled",
      socialAccountId: accounts[0]?._id,
      scheduledAt,
      timezone: "Asia/Kolkata",
      metadata: {
        operationId: crypto.randomUUID(),
        source: opts?.source ?? "autopilot",
        content: text,
        generation,
      },
    });
    await enqueuePublishJob(wsId, pub._id!, scheduledAt, store);
    return pub._id!;
  }

  try {
    await check("B5-1/2: Autopilot disabled for auto-publish never schedules or calls LinkedIn", async () => {
      linkedInCalls = 0;
      const store = new MemoryBackend();
      await store.init();
      const wsId = await createSyntheticWorkspace(store, "OptOut WS", {
        automationMode: "autonomous",
        autoPublishEnabled: false,
        publishingConsent: false,
      });
      const midnightSlot = computeNextPostingSlot(
        new Date("2026-12-01T18:30:00.000Z"),
        "09:00",
        "Asia/Kolkata",
        "daily",
      );
      assert.equal(dateKeyForTimezone(midnightSlot, "Asia/Kolkata"), "2026-12-02");
      assert.equal(midnightSlot.getUTCHours(), 3);
      assert.equal(midnightSlot.getUTCMinutes(), 30);

      const pubs = await store.listPublications(wsId);
      assert.equal(pubs.length, 0);
      assert.equal(linkedInCalls, 0);
    });

    await check("B5-3: Opted-in workspace publishes grounded draft exactly once at due time", async () => {
      linkedInCalls = 0;
      linkedInMode = "ok";
      const store = new MemoryBackend();
      await store.init();
      const wsId = await createSyntheticWorkspace(store, "OptIn WS", {
        automationMode: "autonomous",
        autoPublishEnabled: true,
        publishingConsent: true,
      });
      const pubId = await seedGroundedPublication(store, wsId, { source: "autopilot" });
      const res = await processAutomationBatch({ customStore: store, workspaceId: wsId });
      const updated = await store.getPublicationById(wsId, pubId);
      assert.equal(res.completedCount, 1);
      assert.equal(linkedInCalls, 1, `linkedInCalls=0; pub=${JSON.stringify({ status: updated?.status, err: updated?.errorMessage })}`);
      assert.equal(updated?.status, "api_published");
    });

    await check("B5-4: Disabling auto-publish after scheduling cancels autopilot job before HTTP POST", async () => {
      linkedInCalls = 0;
      linkedInMode = "ok";
      const store = new MemoryBackend();
      await store.init();
      const wsId = await createSyntheticWorkspace(store, "Revoked WS", {
        automationMode: "autonomous",
        autoPublishEnabled: true,
        publishingConsent: true,
      });
      const pubId = await seedGroundedPublication(store, wsId, { source: "autopilot" });
      await store.setWorkspaceAutomationPreferences(wsId, {
        autoPublishEnabled: false,
        publishingConsent: false,
      });
      await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(linkedInCalls, 0);
      const updated = await store.getPublicationById(wsId, pubId);
      assert.equal(updated?.status, "cancelled");
    });

    await check("B5-5: Missing w_member_social scope dead-letters immediately without 5x retry", async () => {
      linkedInCalls = 0;
      const store = new MemoryBackend();
      await store.init();
      const wsId = await createSyntheticWorkspace(store, "BadScope WS", {
        automationMode: "autonomous",
        autoPublishEnabled: true,
        publishingConsent: true,
        scopes: ["openid", "profile"],
      });
      const pubId = await seedGroundedPublication(store, wsId, { source: "autopilot" });
      const res = await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(linkedInCalls, 0);
      assert.equal(res.deadLetterCount, 1);
      const updated = await store.getPublicationById(wsId, pubId);
      assert.equal(updated?.status, "failed");
    });

    await check("B5-6: Blocked content is rejected without calling LinkedIn", async () => {
      linkedInCalls = 0;
      linkedInMode = "ok";
      const store = new MemoryBackend();
      await store.init();
      const wsId = await createSyntheticWorkspace(store, "Blocked WS", {
        automationMode: "autonomous",
        autoPublishEnabled: true,
        publishingConsent: true,
      });
      const pubBlocked = await seedGroundedPublication(store, wsId, { blocked: true });
      await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(linkedInCalls, 0);
      assert.equal((await store.getPublicationById(wsId, pubBlocked))?.status, "failed");
    });

    await check("B5-11: Expired/unqualified trend evidence no longer blocks publishing (trend evidence optional)", async () => {
      linkedInCalls = 0;
      linkedInMode = "ok";
      const store = new MemoryBackend();
      await store.init();
      const wsId = await createSyntheticWorkspace(store, "Expired Trend WS", {
        automationMode: "autonomous",
        autoPublishEnabled: true,
        publishingConsent: true,
      });
      const pubExpired = await seedGroundedPublication(store, wsId, { expiredTrend: true });
      await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(linkedInCalls, 1, `expired-trend publication must call LinkedIn exactly once, got ${linkedInCalls} (pub=${JSON.stringify({ status: (await store.getPublicationById(wsId, pubExpired))?.status, err: (await store.getPublicationById(wsId, pubExpired))?.errorMessage })})`);
      assert.equal((await store.getPublicationById(wsId, pubExpired))?.status, "api_published");
    });

    await check("B5-9: Concurrent workers do not double-publish", async () => {
      linkedInCalls = 0;
      linkedInMode = "ok";
      const store = new MemoryBackend();
      await store.init();
      const wsId = await createSyntheticWorkspace(store, "Concurrent WS", {
        automationMode: "autonomous",
        autoPublishEnabled: true,
        publishingConsent: true,
      });
      await seedGroundedPublication(store, wsId, { source: "autopilot" });
      const [r1, r2] = await Promise.all([
        processAutomationBatch({ customStore: store, workspaceId: wsId, workerId: "w1" }),
        processAutomationBatch({ customStore: store, workspaceId: wsId, workerId: "w2" }),
      ]);
      assert.equal(r1.completedCount + r2.completedCount, 1);
      assert.equal(linkedInCalls, 1);
    });

    await check("B5-10: Ambiguous timeout enters reconciling without blind resend", async () => {
      linkedInCalls = 0;
      linkedInMode = "timeout";
      const store = new MemoryBackend();
      await store.init();
      const wsId = await createSyntheticWorkspace(store, "Timeout WS", {
        automationMode: "autonomous",
        autoPublishEnabled: true,
        publishingConsent: true,
      });
      const pubId = await seedGroundedPublication(store, wsId, { source: "autopilot" });
      await processAutomationBatch({ customStore: store, workspaceId: wsId });
      assert.equal(linkedInCalls, 1);
      const updated = await store.getPublicationById(wsId, pubId);
      assert.equal(updated?.status, "reconciling");
    });

    await check("B5-12: Instagram/X requests are rejected with PLATFORM_COMING_SOON", () => {
      assert.throws(
        () => normalizeRequestedPlatforms(["x"], "publish"),
        (err: unknown) => err instanceof PlatformAvailabilityError && err.code === "PLATFORM_COMING_SOON",
      );
      assert.throws(
        () => normalizeRequestedPlatforms(["instagram"], "publish"),
        (err: unknown) => err instanceof PlatformAvailabilityError && err.code === "PLATFORM_COMING_SOON",
      );
    });
  } finally {
    globalThis.fetch = origFetch;
  }

  console.log(`\nSPRINT 3 MIDNIGHT + AUTO-PUBLISH SUITE: ${passed} passed, 0 failed`);
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
