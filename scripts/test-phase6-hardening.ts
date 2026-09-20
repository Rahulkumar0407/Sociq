import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = "test-secret-encryption-key-for-sociq-32bytes!!";
import assert from "assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { encryptSecret } from "@/lib/security/encryption";
import { registerPublisher, getPublisher } from "@/lib/publishing/registry";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { enqueuePublishJob } from "@/lib/automation/queue";
import type { SocialPublisher, PublishInput, PublishResult } from "@/lib/publishing/types";
import type { ISocialAccount, IPublication } from "@/lib/types";

async function runHardeningTests() {
  console.log("================================================================");
  console.log("🧪 SOCIQ Phase 6 — Production Hardening & Resilience Test Suite");
  console.log("================================================================\n");

  const store = new MemoryBackend();
  await store.init();
  (global as any).__sociqDbBackend = store;

  const user = await store.createUser({
    email: `hardened-tester-${randomUUID().slice(0, 6)}@example.com`,
    name: "Hardening Tester",
  });
  const ws = await store.createWorkspace({
    name: "Production Hardening Workspace",
    slug: `ws-hardened-${randomUUID().slice(0, 6)}`,
    ownerId: user._id!,
  });
  const workspaceId = ws._id!;

  // ─── 1. Auth Expiry & "attention_required" Transition ────────
  console.log("1. Testing Auth Expiry -> attention_required Social Account State...");

  // Mock LinkedIn publisher that returns AUTH_EXPIRED
  let publishCalls = 0;
  const mockExpiringPublisher: SocialPublisher = {
    platform: "linkedin",
    deliveryMode: "api",
    async publish(input: PublishInput): Promise<PublishResult> {
      publishCalls++;
      return {
        success: false,
        platform: "linkedin",
        publishedAt: new Date(),
        error: {
          code: "AUTH_EXPIRED",
          message: "The LinkedIn access token has expired or was revoked by member.",
          retryable: false,
        },
      };
    },
  };
  registerPublisher("api:linkedin", mockExpiringPublisher);

  const account = await store.createSocialAccount(workspaceId, {
    workspaceId,
    platform: "linkedin",
    accountHandle: "linkedin-test-user",
    displayName: "LinkedIn Test User",
    status: "connected",
    isActive: true,
    publishingSupported: true,
    encryptedAccessToken: encryptSecret("mock-expired-token"),
  });

  const pub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_hardened_test",
    platform: "linkedin",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { content: "Test post with expired auth" },
  });

  const publishJob = await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: pub._id,
    runAt: new Date(Date.now() - 1000),
  });

  // Execute automation batch
  const batchResult = await processAutomationBatch({
    workspaceId,
    customStore: store,
    batchSize: 10,
  });

  // Verify social account status transitioned to attention_required
  const updatedAccount = await store.getSocialAccount(workspaceId, account._id!);
  assert.strictEqual(
    updatedAccount?.status,
    "attention_required",
    "Social account must transition to 'attention_required' on AUTH_EXPIRED",
  );

  // Verify publication status marked as failed
  const updatedPub = await store.getPublicationById(workspaceId, pub._id!);
  assert.strictEqual(updatedPub?.status, "failed", "Publication must be marked failed");

  // Verify structured activity recorded
  const activities = await store.getActivities(workspaceId);
  const attentionActivity = activities.find((a) => a.event === "social_account_attention_required");
  assert(attentionActivity, "Activity event 'social_account_attention_required' must be logged");
  assert.strictEqual(attentionActivity?.metadata?.errorCode, "AUTH_EXPIRED");

  console.log("   ✅ Account cleanly marked 'attention_required' and activity logged.");

  // ─── 2. Cancellation Guard & Race Condition Handling ────────
  console.log("\n2. Testing Cancelled Post Guard & Abort Safety...");

  const cancelledPub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_hardened_test",
    platform: "linkedin",
    deliveryMode: "api",
    status: "cancelled", // User cancelled post before runner reached it
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { content: "This post was cancelled" },
  });

  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: cancelledPub._id,
    runAt: new Date(Date.now() - 1000),
  });

  const initialCallCount = publishCalls;
  await processAutomationBatch({
    workspaceId,
    customStore: store,
    batchSize: 10,
  });

  assert.strictEqual(
    publishCalls,
    initialCallCount,
    "Publisher must NOT be invoked for cancelled publication",
  );
  console.log("   ✅ Cancelled publication safely aborted without calling external API.");

  // ─── 3. Concurrency & Duplicate Publishing Prevention ────────
  console.log("\n3. Testing Concurrent Worker Execution & Idempotency Duplicate Prevention...");

  let realPubCounter = 0;
  const mockWorkingPublisher: SocialPublisher = {
    platform: "instagram",
    deliveryMode: "api",
    async publish(input: PublishInput): Promise<PublishResult> {
      realPubCounter++;
      return {
        success: true,
        platform: "instagram",
        publishedAt: new Date(),
        externalPostId: `ig_${randomUUID().slice(0, 8)}`,
        externalUrl: "https://instagram.com/p/test-post",
      };
    },
  };
  registerPublisher("api:instagram", mockWorkingPublisher);

  await store.createSocialAccount(workspaceId, {
    workspaceId,
    platform: "instagram",
    accountHandle: "instagram-business",
    displayName: "Instagram Business",
    status: "connected",
    isActive: true,
    publishingSupported: true,
    encryptedAccessToken: encryptSecret("mock-working-token"),
  });

  const singlePub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_hardened_test",
    platform: "instagram",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: {
      content: "Exclusive single post test",
      mediaUrl: "https://images.unsplash.com/photo-test.jpg",
    },
  });

  // Simulate 3 concurrent jobs queued for the exact same publication
  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: singlePub._id,
    runAt: new Date(Date.now() - 1000),
  });
  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: singlePub._id,
    runAt: new Date(Date.now() - 1000),
  });

  // Run two concurrent dispatchers simulating two Edge Function instances simultaneously
  await Promise.all([
    processAutomationBatch({
      workerId: "edge-worker-1",
      workspaceId,
      customStore: store,
      batchSize: 5,
    }),
    processAutomationBatch({
      workerId: "edge-worker-2",
      workspaceId,
      customStore: store,
      batchSize: 5,
    }),
  ]);

  assert.strictEqual(
    realPubCounter,
    1,
    `Expected exactly 1 external publish execution, but got ${realPubCounter}`,
  );

  const finalPub = await store.getPublicationById(workspaceId, singlePub._id!);
  assert.strictEqual(finalPub?.status, "api_published");
  assert(finalPub?.externalPostId, "externalPostId must be set");
  console.log(`   ✅ Exactly ONE external post created (${finalPub?.externalPostId}), 0 duplicates.`);

  // ─── 4. Stale Publishing Recovery & Crash Tolerance ──────────
  console.log("\n4. Testing Crash Recovery with Pre-existing External Post ID...");

  const crashedPub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_hardened_test",
    platform: "instagram",
    deliveryMode: "api",
    status: "publishing", // Was left in 'publishing' during a simulated worker crash
    scheduledAt: new Date(Date.now() - 1000),
    externalPostId: "ig_already_published_external_123",
    metadata: { content: "Already completed post" },
  });

  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: crashedPub._id,
    runAt: new Date(Date.now() - 1000),
  });

  const countBefore = realPubCounter;
  await processAutomationBatch({
    workspaceId,
    customStore: store,
    batchSize: 5,
  });

  assert.strictEqual(
    realPubCounter,
    countBefore,
    "Must not re-call publisher if externalPostId is already present",
  );
  console.log("   ✅ Stale job recognized existing external post and prevented duplicate.");

  // ─── 5. Rate Limit Backoff & Rescheduling ────────────────────
  console.log("\n5. Testing 429 Rate Limit Handling & Retry Rescheduling...");

  const mockRateLimitedPublisher: SocialPublisher = {
    platform: "linkedin",
    deliveryMode: "api",
    async publish(): Promise<PublishResult> {
      return {
        success: false,
        platform: "linkedin",
        publishedAt: new Date(),
        error: {
          code: "RATE_LIMITED",
          message: "Rate limit exceeded. Please retry in 60 seconds.",
          retryable: true,
        },
      };
    },
  };
  registerPublisher("api:linkedin", mockRateLimitedPublisher);

  // Restore account to connected
  await store.updateSocialAccount(workspaceId, account._id!, { status: "connected" });

  const ratePub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_hardened_test",
    platform: "linkedin",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { content: "Rate limited post" },
  });

  const rateJob = await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: ratePub._id,
    runAt: new Date(Date.now() - 1000),
    maxAttempts: 3,
  });

  const rateBatch = await processAutomationBatch({
    workspaceId,
    customStore: store,
    batchSize: 5,
  });

  assert.strictEqual(rateBatch.failedCount, 1, "Job should fail retryably");

  const refreshedRatePub = await store.getPublicationById(workspaceId, ratePub._id!);
  assert.strictEqual(
    refreshedRatePub?.status,
    "scheduled",
    "Retryable failure must revert publication status to 'scheduled'",
  );

  const updatedRateJob = (store as any).automationJobs.find(
    (j: any) => j._id === rateJob._id,
  );
  assert.strictEqual(
    updatedRateJob?.status,
    "queued",
    "Retryable job must be requeued with status 'queued'",
  );
  assert(
    updatedRateJob?.runAt && updatedRateJob.runAt.getTime() > Date.now(),
    "Next runAt must be backoff in the future",
  );
  console.log("   ✅ Rate limit correctly reverted publication to scheduled and applied backoff.");

  // ─── 6. Multi-Tenant Workspace Isolation ─────────────────────
  console.log("\n6. Testing Workspace Boundary Isolation...");

  const userBeta = await store.createUser({
    email: `tenant-b-${randomUUID().slice(0, 6)}@example.com`,
    name: "Tenant B User",
  });
  const wsBeta = await store.createWorkspace({
    name: "Workspace Beta",
    slug: `ws-beta-${randomUUID().slice(0, 6)}`,
    ownerId: userBeta._id!,
  });

  // Beta cannot access Alpha's social accounts
  const betaAccounts = await store.listSocialAccounts(wsBeta._id!);
  assert.strictEqual(betaAccounts.length, 0, "Beta must not see Alpha's social accounts");

  // Beta cannot fetch Alpha's publication
  const crossPub = await store.getPublicationById(wsBeta._id!, pub._id!);
  assert.strictEqual(crossPub, null, "Beta must not access Alpha's publication");
  console.log("   ✅ Strict multi-tenant isolation verified.");

  // ─── 7. Safe Mock Load Test (10, 50, 100 Jobs) ───────────────
  console.log("\n7. Executing Safe Queue Load Benchmark (10, 50, 100 Jobs)...");

  // Re-register working publisher
  registerPublisher("api:instagram", mockWorkingPublisher);

  const loadSizes = [10, 50, 100];
  for (const count of loadSizes) {
    const loadStartTime = Date.now();
    for (let i = 0; i < count; i++) {
      const p = await store.createPublication(workspaceId, {
        workspaceId,
        contentVariantId: "var_hardened_test",
        platform: "instagram",
        deliveryMode: "api",
        status: "scheduled",
        scheduledAt: new Date(Date.now() - 1000),
        metadata: {
          content: `Load test post #${i}`,
          mediaUrl: "https://example.com/image.jpg",
        },
      });
      await store.createAutomationJob({
        workspaceId,
        jobType: "publish",
        status: "queued",
        publicationId: p._id,
        runAt: new Date(Date.now() - 1000),
      });
    }

    let processed = 0;
    const batchSize = 25;
    while (true) {
      const res = await processAutomationBatch({
        workspaceId,
        customStore: store,
        batchSize,
      });
      if (res.claimedCount === 0) break;
      processed += res.completedCount;
    }

    const elapsedMs = Date.now() - loadStartTime;
    const throughput = ((count / elapsedMs) * 1000).toFixed(1);
    console.log(
      `   ⚡ Completed ${count} jobs: ${elapsedMs}ms (${throughput} jobs/sec, batchSize=${batchSize})`,
    );
    assert.strictEqual(processed, count, `All ${count} jobs must be completed`);
  }

  console.log("\n================================================================");
  console.log("🎉 ALL PHASE 6 HARDENING & SMOKE CHECKS PASSED SUCCESSFULLY!");
  console.log("================================================================\n");
}

runHardeningTests().catch((err) => {
  console.error("❌ Phase 6 hardening test failed:", err);
  process.exit(1);
});
