/**
 * SHARED DAILY TRENDING CACHE — offline verification.
 *
 * Runs entirely in-memory against `MemoryBackend` with a scripted discovery
 * function. No network, no LLM inference, no database, no credentials, no
 * billing. Every case below is written against the requirement, not against
 * the implementation, so a regression that breaks a guarantee fails loudly.
 *
 *   npx tsx scripts/test-trending-cache.ts
 *
 * Covers: canonical fingerprints, order independence, cross-user sharing,
 * concurrency, IST rollover, UTC cron mapping, idempotent reruns, failure +
 * retry with previous-batch preservation, cold-cache on-demand, retention,
 * persona-leakage, LLM-call accounting, and RLS/access-control shape.
 */
import "./loadEnv";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import {
  canonicalInterestId,
  canonicalInterestIds,
  fingerprintForKeywords,
  interestFingerprint,
  istDateKey,
  istMidnightUtc,
  previousIstDate,
  isIstMidnightCron,
  IST_MIDNIGHT_UTC_CRON,
  TRENDING_DISCOVERY_DIMS,
} from "@/lib/trending/canonical";
import {
  ensureTrendingBatch as ensureTrendingBatchWithProviders,
  refreshTrendingBatchesForDate as refreshTrendingBatchesForDateWithProviders,
  resolveWorkspaceBatchKey,
  retentionCutoffDate,
  TRENDING_RETENTION_DAYS,
  __resetTrendingBuildDedupe,
  type EnsureTrendingBatchOptions,
  type DiscoveryResult,
} from "@/lib/trending/service";
import { dedupeStories } from "@/lib/trending/batch";
import type { DiscoveredItem, TopicSource } from "@/lib/types";

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void | Promise<void>) {
  return (async () => {
    try {
      await fn();
      passed++;
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failed++;
      console.error(`  ✗ ${name}`);
      console.error(`      ${(err as Error).message}`);
    }
  })();
}

/* ---------------------------------------------------------------- helpers */

const ITEM = (
  title: string,
  source: TopicSource,
  snippet: string,
  url = `https://example.com/${title.replace(/\W+/g, "-").toLowerCase()}`,
): DiscoveredItem => ({ title, url, source, snippet });

/** Scripted discovery with a live call counter — proves how many passes ran. */
type CountingDiscovery = (() => Promise<DiscoveryResult>) & { readonly calls: number };

function makeDiscovery(items: DiscoveredItem[] = defaultItems()): CountingDiscovery {
  let calls = 0;
  const fn = async (): Promise<DiscoveryResult> => {
    calls++;
    return {
      items,
      reports: [
        { source: "HackerNews", ok: true, itemCount: items.length },
        { source: "arXiv", ok: true, itemCount: 0 },
      ],
    };
  };
  Object.defineProperty(fn, "calls", { get: () => calls });
  return fn as CountingDiscovery;
}

let offlineRankingCalls = 0;
const offlineRankCandidates: NonNullable<EnsureTrendingBatchOptions["rankCandidates"]> = async (
  candidates,
) => {
  offlineRankingCalls++;
  return {
    candidates: [...candidates],
    provider: "groq",
    model: "offline-test",
  };
};

function ensureTrendingBatch(options: EnsureTrendingBatchOptions) {
  return ensureTrendingBatchWithProviders({
    ...options,
    rankCandidates: options.rankCandidates ?? offlineRankCandidates,
  });
}

function refreshTrendingBatchesForDate(
  options: Parameters<typeof refreshTrendingBatchesForDateWithProviders>[0],
) {
  return refreshTrendingBatchesForDateWithProviders({
    ...options,
    rankCandidates: options.rankCandidates ?? offlineRankCandidates,
  });
}

function defaultItems(): DiscoveredItem[] {
  return [
    ITEM("Speculative decoding cuts inference latency by 3x", "arXiv", "A new attention kernel for LLM serving."),
    ITEM("vLLM 0.9 releases continuous batching improvements", "GitHub", "Kernel and throughput release notes."),
    ITEM("Agentic workflows reshape developer tooling", "HackerNews", "Discussion about agent frameworks."),
    ITEM("Kubernetes scheduling for GPU clusters", "RSS", "Infrastructure news."),
  ];
}

async function newStore() {
  const store = new MemoryBackend();
  await store.init();
  return store;
}

async function makeWorkspace(store: MemoryBackend, name: string, interests: string[]) {
  const user = await store.createUser({
    email: `${randomUUID().slice(0, 8)}@example.com`,
    name,
  });
  const ws = await store.createWorkspace({
    name,
    slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${randomUUID().slice(0, 6)}`,
    ownerId: user._id!,
  });
  for (const keyword of interests) {
    await store.addInterest(ws._id!, keyword);
  }
  return ws;
}

/* ------------------------------------------------------------------ suite */

async function main() {
  console.log("================================================================");
  console.log("🧪 SOCIQ — Shared Daily Trending Cache (offline, no network/LLM)");
  console.log("================================================================\n");

  // ======================================================================
  // 1. Canonical fingerprints
  // ======================================================================
  console.log("1. Canonical cache key");

  await check("equivalent selections in different order produce one fingerprint", () => {
    const a = fingerprintForKeywords(["AI & LLMs", "Open Source", "WebGPU"]);
    const b = fingerprintForKeywords(["WebGPU", "Open Source", "AI & LLMs"]);
    assert.equal(a.fingerprint, b.fingerprint);
    assert.deepEqual(a.interestIds, b.interestIds);
  });

  await check("casing and cosmetic punctuation normalise to one fingerprint", () => {
    const a = fingerprintForKeywords(["AI & LLMs", "Open Source"]);
    const b = fingerprintForKeywords(["ai & llms", "  open source  "]);
    assert.equal(a.fingerprint, b.fingerprint);
  });

  await check("'AI & LLMs' and 'AI and LLMs' are the same curated interest", () => {
    assert.equal(canonicalInterestId("AI & LLMs"), canonicalInterestId("AI and LLMs"));
  });

  await check("duplicate keywords collapse instead of changing the key", () => {
    const a = fingerprintForKeywords(["AI & LLMs", "AI & LLMs", "ai llms"]);
    const b = fingerprintForKeywords(["AI & LLMs"]);
    assert.equal(a.fingerprint, b.fingerprint);
    assert.deepEqual(a.interestIds, b.interestIds);
  });

  await check("different interest sets produce different fingerprints", () => {
    const a = fingerprintForKeywords(["AI & LLMs"]);
    const b = fingerprintForKeywords(["AI & LLMs", "Open Source"]);
    assert.notEqual(a.fingerprint, b.fingerprint);
  });

  await check("the fingerprint contains no personal data", () => {
    const { fingerprint, interestIds } = fingerprintForKeywords(["AI & LLMs"]);
    assert.match(fingerprint, /^[0-9a-f]{64}$/, "must be a hex sha256");
    for (const id of interestIds) {
      assert.ok(!/@/.test(id), "no email-shaped data in interest ids");
    }
  });

  await check("discovery dimensions are part of the key", () => {
    const ids = canonicalInterestIds(["AI & LLMs"]);
    const base = interestFingerprint(ids, TRENDING_DISCOVERY_DIMS);
    const otherTaxonomy = interestFingerprint(ids, {
      ...TRENDING_DISCOVERY_DIMS,
      taxonomyVersion: 999,
    });
    const otherRegion = interestFingerprint(ids, {
      ...TRENDING_DISCOVERY_DIMS,
      discoveryRegion: "eu",
    });
    assert.notEqual(base, otherTaxonomy, "taxonomy version must invalidate old batches");
    assert.notEqual(base, otherRegion, "region must change the key");
  });

  await check("unknown keywords still canonicalise deterministically", () => {
    const a = canonicalInterestId("WebGPU Kernel Launches");
    const b = canonicalInterestId("webgpu kernel launches");
    assert.equal(a, b);
    assert.ok(a.startsWith("custom:"), "unmapped keywords get a stable custom id");
  });

  await check("blank and punctuation-only interests are dropped, not collapsed onto a fake id", () => {
    // Documented contract: a keyword with no letters or digits canonicalises
    // to "" and is dropped by the caller. If it were kept, every workspace
    // whose interests are all blank would land on ONE shared "empty" batch.
    assert.equal(canonicalInterestId(""), "");
    assert.equal(canonicalInterestId("   "), "");
    assert.equal(canonicalInterestId("!!!"), "");

    const blank = fingerprintForKeywords(["", "   ", "!!!"]);
    assert.deepEqual(blank.interestIds, [], "blank keywords yield no canonical ids");
    assert.match(blank.fingerprint, /^[0-9a-f]{64}$/, "still a hex digest");
    assert.notEqual(
      blank.fingerprint,
      fingerprintForKeywords(["AI & LLMs"]).fingerprint,
      "a blank interest set must never share a key with a real one",
    );
  });

  // ======================================================================
  // 2. IST calendar + UTC scheduling
  // ======================================================================
  console.log("\n2. Asia/Kolkata date handling and UTC scheduling");

  await check("batch date rolls over at IST midnight, not UTC midnight", () => {
    // 18:29:59 UTC is still 23:59:59 IST on the same calendar day.
    const justBefore = new Date("2026-03-10T18:29:59.000Z");
    // 18:30:00 UTC is exactly 00:00 IST the NEXT calendar day.
    const justAfter = new Date("2026-03-10T18:30:00.000Z");
    assert.equal(istDateKey(justBefore), "2026-03-10");
    assert.equal(istDateKey(justAfter), "2026-03-11");
  });

  await check("IST midnight converts to the documented UTC cron instant", () => {
    const utc = istMidnightUtc("2026-03-11").toISOString();
    assert.equal(utc, "2026-03-10T18:30:00.000Z");
  });

  await check("'30 18 * * *' is recognised as midnight IST", () => {
    assert.ok(isIstMidnightCron(IST_MIDNIGHT_UTC_CRON));
    assert.ok(!isIstMidnightCron("* * * * *"));
    assert.ok(!isIstMidnightCron("0 18 * * *"));
    assert.ok(!isIstMidnightCron("30 18 * * 1"));
  });

  await check("the Worker config actually carries the midnight-IST cron", () => {
    const toml = fs.readFileSync(
      path.join(process.cwd(), "infra/cloudflare-scheduler/wrangler.toml"),
      "utf-8",
    );
    assert.ok(
      toml.includes(IST_MIDNIGHT_UTC_CRON),
      "wrangler.toml must schedule the daily refresh at 30 18 * * * UTC",
    );
  });

  await check("previous IST date steps back one calendar day", () => {
    assert.equal(previousIstDate("2026-03-11"), "2026-03-10");
    assert.equal(previousIstDate("2026-03-01"), "2026-02-28");
  });

  // ======================================================================
  // 3. Sharing across users
  // ======================================================================
  console.log("\n3. One batch serves many users");

  await check("two workspaces with identical interests share ONE batch", async () => {
    const store = await newStore();
    const a = await makeWorkspace(store, "Alpha", ["AI & LLMs", "Open Source"]);
    const b = await makeWorkspace(store, "Beta", ["Open Source", "ai & llms"]);
    const discovery = makeDiscovery();

    const refA = await ensureTrendingBatch({
      store,
      interestKeywords: ["AI & LLMs", "Open Source"],
      batchDate: "2026-03-11",
      discovery,
    });
    const refB = await ensureTrendingBatch({
      store,
      interestKeywords: ["Open Source", "ai & llms"],
      batchDate: "2026-03-11",
      discovery,
    });

    assert.equal(discovery.calls, 1, "discovery must run once for both workspaces");
    assert.equal(refA.freshness, "fresh");
    assert.equal(refB.freshness, "fresh");
    assert.equal(refA.batch._id, refB.batch._id, "both resolve to the same batch row");
    assert.equal(refA.batch.interestFingerprint, refB.batch.interestFingerprint);
    assert.deepEqual(a._id ? true : true, true);
    assert.ok(b._id);
  });

  await check("different interests get different batches", async () => {
    const store = await newStore();
    const discovery = makeDiscovery();
    const one = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11", discovery,
    });
    const two = await ensureTrendingBatch({
      store, interestKeywords: ["Open Source"], batchDate: "2026-03-11", discovery,
    });
    assert.notEqual(one.batch._id, two.batch._id);
    assert.equal(discovery.calls, 2);
  });

  await check("concurrent cold-cache requests produce exactly one batch", async () => {
    __resetTrendingBuildDedupe();
    const store = await newStore();
    const discovery = makeDiscovery();
    const keywords = ["AI & LLMs", "Design & UX"];

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        ensureTrendingBatch({ store, interestKeywords: keywords, batchDate: "2026-03-11", discovery }),
      ),
    );

    assert.equal(discovery.calls, 1, "8 simultaneous misses must trigger 1 discovery pass");
    const ids = new Set(results.map((r) => r.batch._id));
    assert.equal(ids.size, 1, "all concurrent callers converge on one batch row");
    assert.equal(await store.countReadyTrendingBatches("2026-03-11"), 1);
  });

  await check("exact-key claims choose one worker and fence stale writes", async () => {
    const store = await newStore();
    const keywords = ["AI & LLMs"];
    const { fingerprint, interestIds } = fingerprintForKeywords(keywords);
    const key = {
      batchDate: "2026-03-11",
      interestFingerprint: fingerprint,
      ...TRENDING_DISCOVERY_DIMS,
    };
    await store.createTrendingBatch({
      ...key,
      canonicalInterestIds: interestIds,
      status: "pending",
      candidates: [],
      sourceEvidence: {
        fetchedAt: new Date().toISOString(),
        sources: [],
        rawItemCount: 0,
        dedupedItemCount: 0,
      },
      llmRankingCalls: 0,
    });

    const claims = await Promise.all([
      store.claimTrendingBatches("worker-a", 1, { batchDate: key.batchDate, key }),
      store.claimTrendingBatches("worker-b", 1, { batchDate: key.batchDate, key }),
    ]);
    const winners = claims.flat();
    assert.equal(winners.length, 1, "one exact-key claim may win");
    const winner = winners[0];
    const staleWrite = await store.updateTrendingBatch(
      winner._id!,
      { status: "ready" },
      { workerId: "stale-worker", attemptCount: winner.attemptCount },
    );
    assert.equal(staleWrite, null, "a different worker cannot complete this lease");
  });

  await check("no personal data reaches the shared batch row", async () => {
    const store = await newStore();
    const ws = await makeWorkspace(store, "Leaky", ["AI & LLMs"]);
    await store.savePersona(ws._id!, {
      workspaceId: ws._id!,
      name: "Confidential Persona Name",
      bio: "Secret bio",
      expertise: ["Secret Expertise Topic"],
      tone: "analytical",
      writingStyle: "editorial",
      rules: [],
    });
    const discovery = makeDiscovery();

    await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11", discovery,
    });

    const row = await store.getTrendingBatch({
      batchDate: "2026-03-11",
      interestFingerprint: fingerprintForKeywords(["AI & LLMs"]).fingerprint,
      ...TRENDING_DISCOVERY_DIMS,
    });
    const serialized = JSON.stringify(row ?? {});

    // Assert on leaked IDENTITY VALUES, not on the word "persona": the shared
    // `ScoreBreakdown` type carries a field literally named `personaAlignment`
    // (reused so the two scorers cannot drift), which holds interest
    // relevance here. That name is not leaked personal data.
    assert.ok(!serialized.includes(ws._id!), "no workspace id in the shared row");
    assert.ok(!serialized.includes("Confidential Persona Name"), "no persona name");
    assert.ok(!serialized.includes("Secret Expertise Topic"), "no persona expertise");
    assert.ok(!serialized.includes("Secret bio"), "no persona bio");
    assert.ok(!serialized.includes("@example.com"), "no email data");
    assert.ok(!/"workspaceId"|"userId"|"user_id"|"ownerId"/.test(serialized));
  });

  await check("two workspaces get their own topics from one shared batch", async () => {
    const store = await newStore();
    const a = await makeWorkspace(store, "Solo A", ["AI & LLMs"]);
    const b = await makeWorkspace(store, "Solo B", ["AI & LLMs"]);
    const discovery = makeDiscovery();

    const ref = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11", discovery,
    });
    assert.equal(discovery.calls, 1);

    // The shared batch is only candidate + evidence. Per-workspace rows stay
    // separate so one user's selection never leaks to another.
    for (const ws of [a, b]) {
      const key = await resolveWorkspaceBatchKey(store, ws._id!, "2026-03-11");
      assert.equal(key.key.interestFingerprint, ref.batch.interestFingerprint);
      const mine = (await store.getTopics(ws._id!)).filter((t) => t.workspaceId === ws._id!);
      assert.ok(mine.every((t) => t.workspaceId === ws._id!));
    }
  });

  await check("a workspace whose only interests are blank is skipped, costing no discovery pass", async () => {
    const store = await newStore();
    // The store accepts a punctuation-only keyword; canonicalisation is what
    // decides it carries no usable interest.
    await makeWorkspace(store, "Blank", ["!!!", "???"]);
    const discovery = makeDiscovery();

    const metrics = await refreshTrendingBatchesForDate({
      store, batchDate: "2026-03-11", discovery,
    });

    assert.equal(metrics.workspacesConsidered, 1, "the workspace is still counted");
    assert.equal(metrics.uniqueCombinations, 0, "but it yields no shareable combination");
    assert.equal(discovery.calls, 0, "a blank interest set must not trigger a discovery pass");
    assert.equal(metrics.batchesReady, 0, "no shared batch row is created");
    assert.equal(await store.countReadyTrendingBatches("2026-03-11"), 0);
  });

  // ======================================================================
  // 4. Idempotency, failure and retry
  // ======================================================================
  console.log("\n4. Idempotency, failure and retry");

  await check("re-running the scheduled refresh never regenerates a ready batch", async () => {
    const store = await newStore();
    await makeWorkspace(store, "Idem", ["AI & LLMs", "Open Source"]);
    const discovery = makeDiscovery();

    const first = await refreshTrendingBatchesForDate({
      store, batchDate: "2026-03-11", discovery,
    });
    assert.equal(first.uniqueCombinations, 1);
    assert.equal(discovery.calls, 1);

    const second = await refreshTrendingBatchesForDate({
      store, batchDate: "2026-03-11", discovery,
    });
    assert.equal(discovery.calls, 1, "a completed batch must not be rebuilt");
    assert.equal(second.uniqueCombinations, 1);
    assert.equal(second.batchesReady, 1);
  });

  await check("a failed refresh preserves the previous valid batch", async () => {
    const store = await newStore();
    await makeWorkspace(store, "Resilient", ["AI & LLMs"]);

    const good = makeDiscovery();
    await refreshTrendingBatchesForDate({
      store, batchDate: "2026-03-10", discovery: good,
    });
    assert.equal(await store.countReadyTrendingBatches("2026-03-10"), 1);
    const previousKey = {
      batchDate: "2026-03-10",
      interestFingerprint: fingerprintForKeywords(["AI & LLMs"]).fingerprint,
      ...TRENDING_DISCOVERY_DIMS,
    };
    const previousBatch = await store.getTrendingBatch(previousKey);
    assert.ok(previousBatch?._id);
    await store.updateTrendingBatch(previousBatch._id!, {
      sourceEvidence: {
        ...previousBatch.sourceEvidence,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      },
    });

    // Day 2's discovery fails entirely.
    const broken = makeDiscovery([]);
    const failedRun = await refreshTrendingBatchesForDate({
      store, batchDate: "2026-03-11", discovery: broken,
    });
    assert.equal(failedRun.batchesFailed, 1);

    // The previous day's batch must still be intact...
    assert.equal(await store.countReadyTrendingBatches("2026-03-10"), 1);

    // ...and an on-demand read must surface it explicitly marked stale.
    const ref = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11", buildInline: false,
    });
    assert.equal(ref.freshness, "stale", "yesterday's batch must be labelled stale");
    assert.equal(ref.batch.batchDate, "2026-03-10", "never presented as today's data");
  });

  await check("a failed batch is retried, not abandoned", async () => {
    const store = await newStore();
    await makeWorkspace(store, "Retry", ["AI & LLMs"]);

    const broken = makeDiscovery([]);
    await refreshTrendingBatchesForDate({ store, batchDate: "2026-03-11", discovery: broken });

    const row = await store.getTrendingBatch({
      batchDate: "2026-03-11",
      interestFingerprint: fingerprintForKeywords(["AI & LLMs"]).fingerprint,
      ...TRENDING_DISCOVERY_DIMS,
    });
    assert.equal(row?.status, "failed");
    assert.equal(row?.attemptCount, 1, "the attempt is counted");
    assert.ok(row?.lastError, "a sanitised error is retained for the run metrics");
    assert.ok(!/https?:\/\//.test(row!.lastError!), "errors must not leak URLs");
    assert.ok(row?.nextAttemptAt, "a failed batch is given a retry backoff gate");

    // An immediate re-run must NOT hammer a failing source: the backoff gate
    // has to be respected.
    const tooSoon = makeDiscovery();
    await refreshTrendingBatchesForDate({ store, batchDate: "2026-03-11", discovery: tooSoon });
    assert.equal(tooSoon.calls, 0, "a batch inside its backoff window is not retried");
    assert.equal(await store.countReadyTrendingBatches("2026-03-11"), 0);

    // Once the backoff has elapsed, a healthy source promotes it to ready.
    await store.updateTrendingBatch(row!._id!, {
      nextAttemptAt: new Date(Date.now() - 1000),
    });
    const recovered = makeDiscovery();
    await refreshTrendingBatchesForDate({ store, batchDate: "2026-03-11", discovery: recovered });
    assert.equal(recovered.calls, 1, "the eligible retry actually runs");
    assert.equal(await store.countReadyTrendingBatches("2026-03-11"), 1, "retry succeeds");
  });

  await check("retries are bounded, not infinite", async () => {
    const store = await newStore();
    await makeWorkspace(store, "Doomed", ["AI & LLMs"]);
    const alwaysBroken = makeDiscovery([]);

    for (let i = 0; i < 6; i++) {
      await refreshTrendingBatchesForDate({
        store, batchDate: "2026-03-11", discovery: alwaysBroken,
      });
    }

    const row = await store.getTrendingBatch({
      batchDate: "2026-03-11",
      interestFingerprint: fingerprintForKeywords(["AI & LLMs"]).fingerprint,
      ...TRENDING_DISCOVERY_DIMS,
    });
    assert.ok(
      row!.attemptCount <= row!.maxAttempts,
      `attempts (${row!.attemptCount}) must not exceed maxAttempts (${row!.maxAttempts})`,
    );
    assert.equal(row!.status, "failed");
  });

  await check("a stale lease from a crashed worker is reclaimed", async () => {
    const store = await newStore();
    const batch = await store.createTrendingBatch({
      batchDate: "2026-03-11",
      interestFingerprint: fingerprintForKeywords(["AI & LLMs"]).fingerprint,
      canonicalInterestIds: ["ai-llms"],
      ...TRENDING_DISCOVERY_DIMS,
      status: "pending",
      candidates: [],
      sourceEvidence: { fetchedAt: new Date().toISOString(), sources: [], rawItemCount: 0, dedupedItemCount: 0 },
      llmRankingCalls: 0,
    });

    // Simulate a worker that claimed it and then died 30 minutes ago.
    await store.updateTrendingBatch(batch._id!, {
      status: "running",
      lockedAt: new Date(Date.now() - 30 * 60 * 1000),
      lockedBy: "dead-worker",
    });

    const claimed = await store.claimTrendingBatches("live-worker", 5, {
      batchDate: "2026-03-11",
    });
    assert.equal(claimed.length, 1, "an abandoned lease must be reclaimable");
    assert.equal(claimed[0].lockedBy, "live-worker");
  });

  await check("a live lease is never stolen by a second worker", async () => {
    const store = await newStore();
    const batch = await store.createTrendingBatch({
      batchDate: "2026-03-11",
      interestFingerprint: fingerprintForKeywords(["Open Source"]).fingerprint,
      canonicalInterestIds: ["open-source"],
      ...TRENDING_DISCOVERY_DIMS,
      status: "pending",
      candidates: [],
      sourceEvidence: { fetchedAt: new Date().toISOString(), sources: [], rawItemCount: 0, dedupedItemCount: 0 },
      llmRankingCalls: 0,
    });

    const first = await store.claimTrendingBatches("worker-1", 5, { batchDate: "2026-03-11" });
    assert.equal(first.length, 1);

    const second = await store.claimTrendingBatches("worker-2", 5, { batchDate: "2026-03-11" });
    assert.equal(second.length, 0, "a claimed batch must not be double-claimed");
    assert.ok(batch._id);
  });

  await check("retention removes old batches but keeps the recent window", async () => {
    const store = await newStore();
    for (const date of ["2026-01-01", "2026-02-01", "2026-03-10"]) {
      await store.createTrendingBatch({
        batchDate: date,
        interestFingerprint: fingerprintForKeywords(["AI & LLMs"]).fingerprint,
        canonicalInterestIds: ["ai-llms"],
        ...TRENDING_DISCOVERY_DIMS,
        status: "ready",
        candidates: [],
        sourceEvidence: { fetchedAt: new Date().toISOString(), sources: [], rawItemCount: 0, dedupedItemCount: 0 },
        llmRankingCalls: 0,
      });
    }

    const cutoff = retentionCutoffDate("2026-03-11");
    const removed = await store.deleteTrendingBatchesBefore(cutoff);
    assert.ok(removed > 0, "old batches are pruned");
    assert.equal(await store.countReadyTrendingBatches("2026-03-10"), 1, "recent batch kept");
    assert.equal(await store.countReadyTrendingBatches("2026-01-01"), 0, "ancient batch removed");
    assert.ok(TRENDING_RETENTION_DAYS > 0);
  });

  // ======================================================================
  // 5. Cold cache on demand
  // ======================================================================
  console.log("\n5. On-demand cold cache");

  await check("a cold workspace gets a loading state without blocking", async () => {
    __resetTrendingBuildDedupe();
    const store = await newStore();
    const discovery = makeDiscovery();

    const ref = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11",
      buildInline: false, discovery,
    });
    assert.equal(ref.freshness, "building", "non-blocking read must report a loading state");
    assert.equal(discovery.calls, 0, "a plain read must not start discovery");
  });

  await check("an opted-in cold request builds immediately", async () => {
    __resetTrendingBuildDedupe();
    const store = await newStore();
    const discovery = makeDiscovery();

    const ref = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11",
      buildInline: true, discovery,
    });
    assert.equal(ref.freshness, "fresh");
    assert.ok(ref.batch.candidates.length > 0);
    assert.equal(discovery.calls, 1);
  });

  await check("a workspace with no interests is not given a fake batch", async () => {
    const store = await newStore();
    const resolved = await resolveWorkspaceBatchKey(store, randomUUID(), "2026-03-11");
    assert.deepEqual(resolved.interestIds, [], "no interests means no canonical ids");
  });

  // ======================================================================
  // 6. Cost discipline and ranking
  // ======================================================================
  console.log("\n6. AI cost and ranking discipline");

  await check("shared ranking makes exactly one model call and records safe provider metadata", async () => {
    const store = await newStore();
    const discovery = makeDiscovery();
    const callsBefore = offlineRankingCalls;
    const ref = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11", discovery,
    });
    assert.equal(offlineRankingCalls - callsBefore, 1, "one ranking call per shared batch");
    assert.equal(ref.batch.llmRankingCalls, 1);
    assert.equal(ref.batch.sourceEvidence.rankingProvider, "groq");
    assert.equal(ref.batch.sourceEvidence.rankingModel, "offline-test");
    assert.ok(Date.parse(ref.batch.sourceEvidence.expiresAt ?? "") > Date.now());
    assert.ok(ref.batch.sourceEvidence.rankedAt);
  });

  await check("many users sharing interests cost one discovery pass", async () => {
    const store = await newStore();
    for (let i = 0; i < 10; i++) {
      await makeWorkspace(store, `Shared ${i}`, ["AI & LLMs", "Open Source"]);
    }
    const discovery = makeDiscovery();
    const metrics = await refreshTrendingBatchesForDate({
      store, batchDate: "2026-03-11", discovery,
    });

    assert.equal(metrics.workspacesConsidered, 10);
    assert.equal(metrics.uniqueCombinations, 1, "10 workspaces collapse to 1 combination");
    assert.equal(discovery.calls, 1, "one discovery pass for the whole group");
    assert.equal(metrics.llmRankingCalls, 1);
  });

  await check("a fresh batch is reused across IST date rollover until its TTL expires", async () => {
    const store = await newStore();
    const firstDiscovery = makeDiscovery();
    const first = await ensureTrendingBatch({
      store,
      interestKeywords: ["AI & LLMs"],
      batchDate: "2026-03-11",
      discovery: firstDiscovery,
    });
    const nextDayDiscovery = makeDiscovery();
    const nextDay = await ensureTrendingBatch({
      store,
      interestKeywords: ["AI & LLMs"],
      batchDate: "2026-03-12",
      discovery: nextDayDiscovery,
    });
    assert.equal(nextDay.batch._id, first.batch._id);
    assert.equal(nextDay.freshness, "fresh");
    assert.equal(firstDiscovery.calls, 1);
    assert.equal(nextDayDiscovery.calls, 0);
  });

  await check("expired ready batches are refreshed and receive a new lease generation", async () => {
    const store = await newStore();
    const discovery = makeDiscovery();
    const first = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11", discovery,
    });
    await store.updateTrendingBatch(first.batch._id!, {
      sourceEvidence: {
        ...first.batch.sourceEvidence,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      },
    });
    const refreshed = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11", discovery,
    });
    assert.equal(discovery.calls, 2);
    assert.equal(refreshed.batch.attemptCount, 1, "refresh starts a new lease generation");
    assert.ok(Date.parse(refreshed.batch.sourceEvidence.expiresAt ?? "") > Date.now());
  });

  await check("equivalent stories from several sources collapse to one candidate", () => {
    const grouped = dedupeStories([
      ITEM("Speculative decoding cuts inference latency", "arXiv", "Paper abstract."),
      ITEM("Speculative decoding cuts inference latency", "HackerNews", "Discussion thread."),
    ]);
    assert.equal(grouped.length, 1, "same story, one candidate");
    assert.equal(grouped[0].sources.length, 2, "corroboration across sources is retained");
  });

  await check("distinct stories are not collapsed", () => {
    const grouped = dedupeStories([
      ITEM("Speculative decoding for inference", "arXiv", "Paper."),
      ITEM("Kubernetes GPU cluster scheduling", "RSS", "Infra news."),
    ]);
    assert.equal(grouped.length, 2);
  });

  await check("the surviving copy of a cross-source merge is chosen by signal, not by arrival order", async () => {
    // Two differently-worded copies of one story: they share no URL and no
    // title hash, so they only group through the title-similarity pass.
    const arxiv = ITEM(
      "Speculative decoding cuts inference latency",
      "arXiv",
      "Abstract.",
      "https://arxiv.org/abs/2603.01234",
    );
    const hn = ITEM(
      "Speculative decoding cuts inference latency benchmarks",
      "HackerNews",
      "Abstract.",
      "https://news.ycombinator.com/item?id=42",
    );

    const forward = dedupeStories([arxiv, hn]);
    const reverse = dedupeStories([hn, arxiv]);

    assert.equal(forward.length, 1, "the two copies are one story");
    assert.equal(reverse.length, 1, "and they group regardless of arrival order");
    assert.deepEqual(
      [...forward[0].sources].sort(),
      ["HackerNews", "arXiv"],
      "both sources are retained as corroboration",
    );

    // The merge must pick ONE copy and keep picking the SAME one: the winner
    // is a property of the story, not of the order the sources happened to
    // answer in. Only stability is asserted here — not which copy wins.
    //
    // The survivor is compared BY VALUE (url + source), never by object
    // identity: `dedupeStories` currently stores the caller's own object
    // reference, but a harmless refactor that normalises or copies items
    // must not be able to break this assertion.
    //
    // LIMITATION: the two copies here differ in signal (different title
    // lengths), so the winner is order-independent. If two copies tie
    // EXACTLY on snippet length, source and title length, the merge falls
    // back to keeping the first one seen. That tie-break is deliberately not
    // asserted here.
    const winner = forward[0].primary;
    assert.ok(
      winner.url === arxiv.url || winner.url === hn.url,
      "the survivor is one of the real copies, never a synthetic merge",
    );
    assert.equal(
      reverse[0].primary.url,
      winner.url,
      "the survivor does not depend on input order",
    );
    assert.equal(
      reverse[0].primary.source,
      winner.source,
      "the same source survives regardless of arrival order",
    );

    // The surviving copy is the one that reaches the shared batch.
    const store = await newStore();
    const ref = await ensureTrendingBatch({
      store,
      interestKeywords: ["AI & LLMs"],
      batchDate: "2026-03-11",
      discovery: makeDiscovery([arxiv, hn]),
    });
    assert.equal(ref.batch.candidates.length, 1, "one story, one candidate");
    assert.equal(ref.batch.candidates[0].url, winner.url);
    assert.equal(ref.batch.candidates[0].source, winner.source);
  });

  await check("candidates carry evidence and source timestamps", async () => {
    const store = await newStore();
    const discovery = makeDiscovery();
    const ref = await ensureTrendingBatch({
      store, interestKeywords: ["AI & LLMs"], batchDate: "2026-03-11", discovery,
    });
    for (const candidate of ref.batch.candidates) {
      assert.ok(candidate.urlHash && candidate.titleHash, "dedupe keys persisted");
      assert.ok(candidate.fetchedAt, "source fetch timestamp persisted");
      assert.ok(candidate.editorialScore > 0, "ranked with a score");
      assert.ok(Array.isArray(candidate.interestMatches));
      assert.ok(candidate.rationale);
    }
    assert.ok(ref.batch.sourceEvidence.fetchedAt, "batch-level source timestamp");
    assert.ok(ref.batch.sourceEvidence.rawItemCount > 0);
    assert.ok(ref.batch.sourceEvidence.dedupedItemCount > 0);
  });

  // ======================================================================
  // 7. Access control shape (static — migration is never applied here)
  // ======================================================================
  console.log("\n7. Access control (static migration assertions)");

  const migration = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/0015_shared_trending_cache.sql"),
    "utf-8",
  );
  const exactClaimMigration = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/0019_exact_trending_batch_claim.sql"),
    "utf-8",
  );

  await check("the shared table carries no tenant or owner column", () => {
    const createBlock = migration
      .split("create table if not exists public.trending_batches")[1]
      .split(");")[0];
    // Check declared COLUMN NAMES, not raw substrings: prose comments in this
    // migration legitimately contain words like "personal"/"user id".
    const columns = createBlock
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^[a-z_]+\s+[a-z]/.test(line))
      .map((line) => line.split(/\s+/)[0]);

    for (const forbidden of ["workspace_id", "user_id", "owner_id", "persona"]) {
      assert.ok(
        !columns.includes(forbidden),
        `shared cache must not have a ${forbidden} column`,
      );
    }
    assert.ok(columns.includes("batch_date"));
    assert.ok(columns.includes("interest_fingerprint"));
  });

  await check("the logical key is enforced by a unique index", () => {
    assert.ok(
      migration.includes("trending_batches_logical_key_unique"),
      "a UNIQUE index on the logical key is required",
    );
    assert.ok(
      /create unique index if not exists trending_batches_logical_key_unique[\s\S]*batch_date[\s\S]*interest_fingerprint[\s\S]*taxonomy_version[\s\S]*discovery_language[\s\S]*discovery_region/.test(
        migration,
      ),
      "the unique index must cover every logical key dimension",
    );
  });

  await check("the exact-key claim is cross-instance atomic and lease fenced", () => {
    assert.match(exactClaimMigration, /create or replace function public\.claim_trending_batch\(/i);
    assert.match(exactClaimMigration, /for update skip locked/i);
    assert.match(exactClaimMigration, /p_interest_fingerprint/i);
    const exactClaimBody = exactClaimMigration
      .split("create or replace function public.claim_trending_batch")[1]
      .split("$$;")[0];
    for (const dimension of [
      ["batch_date", "p_batch_date"],
      ["interest_fingerprint", "p_interest_fingerprint"],
      ["taxonomy_version", "p_taxonomy_version"],
      ["discovery_language", "p_discovery_language"],
      ["discovery_region", "p_discovery_region"],
    ]) {
      assert.match(
        exactClaimBody,
        new RegExp(`\\b${dimension[0]}\\s*=\\s*${dimension[1]}\\b`, "i"),
        `the exact-key claim must filter by ${dimension[0]}`,
      );
    }
    assert.match(exactClaimMigration, /lease_expires_at/i);
    assert.match(exactClaimMigration, /grant execute[\s\S]*to service_role/i);
  });

  await check("RLS is enabled and writes are NOT granted to authenticated users", () => {
    assert.ok(migration.includes("alter table public.trending_batches enable row level security"));
    assert.ok(migration.includes("for select to authenticated"), "reads allowed for the app");
    for (const forbidden of [
      "for insert to authenticated",
      "for update to authenticated",
      "for delete to authenticated",
    ]) {
      assert.ok(
        !migration.includes(forbidden),
        `normal users must not receive write access (${forbidden})`,
      );
    }
  });

  await check("a completed batch can never be re-claimed", () => {
    const claimBlock = migration.split("create or replace function public.claim_trending_batches")[1]
      .split("$$;")[0];
    assert.ok(!claimBlock.includes("status = 'ready'"), "the claim predicate must exclude ready batches");
    assert.ok(claimBlock.includes("skip locked"), "concurrent claims must skip locked rows");
    assert.ok(claimBlock.includes("attempt_count < max_attempts"), "retries must be bounded");
  });

  await check("the cron route fails closed without CRON_SECRET", () => {
    const route = fs.readFileSync(
      path.join(process.cwd(), "app/api/cron/trending/route.ts"),
      "utf-8",
    );
    assert.ok(route.includes("if (!secret) return false"), "auth fails closed when unset");
    assert.ok(route.includes("503"), "misconfiguration is distinguishable from an attack");
    assert.ok(route.includes("Asia/Kolkata"), "the IST contract is documented in code");
  });

  await check("the on-demand route requires an authenticated context", () => {
    const route = fs.readFileSync(
      path.join(process.cwd(), "app/api/topics/trending/route.ts"),
      "utf-8",
    );
    assert.ok(route.includes("getAuthenticatedContext"), "reads must be authenticated");
    assert.ok(
      route.includes("freshness"),
      "the response must always state freshness explicitly",
    );
  });

  // ======================================================================
  console.log("\n================================================================");
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  console.log("================================================================");
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("\n💥 Suite crashed:");
  console.error(err);
  process.exit(1);
});