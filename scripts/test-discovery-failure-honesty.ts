import assert from "node:assert/strict";
import { MemoryBackend } from "../lib/db/memoryStore";
import { runAutonomousCycle } from "../lib/agent/pipeline";
import { ensureTrendingBatch } from "../lib/trending/service";
import {
  fingerprintForKeywords,
  istDateKey,
  TRENDING_DISCOVERY_DIMS,
} from "../lib/trending/canonical";

async function main() {
  const store = new MemoryBackend();
  await store.init();

  // 1. Changed radar interests produce a distinct cache fingerprint
  const fpA = fingerprintForKeywords(["AI agents", "System design"]);
  const fpB = fingerprintForKeywords(["AI agents", "Model Context Protocol", "System design"]);
  assert.notEqual(fpA.fingerprint, fpB.fingerprint, "Changed radar interests must produce a new cache identity");

  // 2. Missing BYOK credentials must fail with AI_PROVIDER_REQUIRED and NOT advance lastDiscoveryAt
  const ws1 = await store.createWorkspace({ name: "Missing BYOK WS", slug: "missing-byok", ownerId: "u1" });
  const ws1Id = ws1._id!;
  await store.savePersona(ws1Id, {
    workspaceId: ws1Id,
    name: "Test",
    bio: "Engineer",
    tone: "Direct",
    expertise: ["AI agents"],
    writingStyle: "Clear",
    rules: [],
  });
  await store.addInterest(ws1Id, "AI agents");
  const priorDate = new Date("2026-10-28T13:37:58.298Z");
  await store.updateAgentState(ws1Id, { lastDiscoveryAt: priorDate });

  const missingCredCycle = await runAutonomousCycle(ws1Id, store, { credentials: {} });
  assert.equal(missingCredCycle.success, false, "Missing BYOK credentials must fail the cycle");
  assert.equal(missingCredCycle.status, "error");
  assert.equal(missingCredCycle.errorCode, "AI_PROVIDER_REQUIRED");
  const stateAfterMissingCred = await store.getAgentState(ws1Id);
  assert.equal(
    stateAfterMissingCred.lastDiscoveryAt?.toISOString(),
    priorDate.toISOString(),
    "Missing BYOK credentials must NOT advance lastDiscoveryAt",
  );

  // 3. Genuine Layer A research failure must NOT advance lastDiscoveryAt and must return status="error"
  const today = istDateKey();
  const fp1 = fingerprintForKeywords(["AI agents"]);
  const failedBatch = await store.createTrendingBatch({
    batchDate: today,
    interestFingerprint: fp1.fingerprint,
    ...TRENDING_DISCOVERY_DIMS,
    canonicalInterestIds: fp1.interestIds,
    status: "failed",
    candidates: [],
    sourceEvidence: { fetchedAt: new Date().toISOString(), sources: [], rawItemCount: 0, dedupedItemCount: 0 },
    llmRankingCalls: 0,
    maxAttempts: 3,
    lastError: "Mocked research provider timeout",
  });
  // Exhaust attempts so inline claim does not re-run it; ensureTrendingBatch returns failed batch
  await store.updateTrendingBatch(failedBatch._id!, {
    attemptCount: 3,
    status: "failed",
    lastError: "Mocked research provider timeout",
    nextAttemptAt: new Date(Date.now() + 60_000),
  });

  const cycleRes = await runAutonomousCycle(ws1Id, store, {
    credentials: { groqApiKey: "user-groq-key" },
  });
  assert.equal(cycleRes.success, false, "Failed trending batch must fail the cycle");
  assert.equal(cycleRes.status, "error", "Failed trending batch must report status='error'");
  assert.ok(Boolean(cycleRes.message && cycleRes.message.length > 0), "Error message must surface root cause");

  const stateAfterFail = await store.getAgentState(ws1Id);
  assert.equal(
    stateAfterFail.lastDiscoveryAt?.toISOString(),
    priorDate.toISOString(),
    "Failed discovery must NOT advance lastDiscoveryAt",
  );

  // 4. Stale/building trending batch must NOT advance lastDiscoveryAt
  const fp2 = fingerprintForKeywords(["Distributed systems"]);
  const ws2 = await store.createWorkspace({ name: "Building WS", slug: "building-disc", ownerId: "u2" });
  const ws2Id = ws2._id!;
  await store.savePersona(ws2Id, {
    workspaceId: ws2Id,
    name: "Test 2",
    bio: "Engineer",
    tone: "Direct",
    expertise: ["Distributed systems"],
    writingStyle: "Clear",
    rules: [],
  });
  await store.addInterest(ws2Id, "Distributed systems");
  await store.updateAgentState(ws2Id, { lastDiscoveryAt: priorDate });

  const runningBatch = await store.createTrendingBatch({
    batchDate: today,
    interestFingerprint: fp2.fingerprint,
    ...TRENDING_DISCOVERY_DIMS,
    canonicalInterestIds: fp2.interestIds,
    status: "running",
    lockedBy: "other-worker",
    lockedAt: new Date(),
    leaseExpiresAt: new Date(Date.now() + 300_000),
    candidates: [],
    sourceEvidence: { fetchedAt: new Date().toISOString(), sources: [], rawItemCount: 0, dedupedItemCount: 0 },
    llmRankingCalls: 0,
    maxAttempts: 3,
  });
  assert.ok(runningBatch._id);

  const cycleBuilding = await runAutonomousCycle(ws2Id, store, {
    credentials: { groqApiKey: "user-groq-key" },
  });
  assert.equal(cycleBuilding.acceptedCount, 0);
  const stateAfterBuilding = await store.getAgentState(ws2Id);
  assert.equal(
    stateAfterBuilding.lastDiscoveryAt?.toISOString(),
    priorDate.toISOString(),
    "Unavailable/building batch must NOT advance lastDiscoveryAt",
  );

  // 5. ensureTrendingBatch surfaces failed batch status when build fails (offline mock)
  const ws3Interests = ["Unique Offline Keyword 999"];
  const built = await ensureTrendingBatch({
    store,
    interestKeywords: ws3Interests,
    buildInline: true,
    discovery: async () => {
      throw new Error("Mocked research provider timeout");
    },
  });
  assert.equal(built.batch.status, "failed");
  assert.ok(built.batch.lastError?.includes("Mocked research provider timeout"));

  console.log("DISCOVERY FAILURE HONESTY REGRESSION: 5/5 passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
