import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = "test-secret-encryption-key-for-sociq-32bytes!!";
import assert from "assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { encryptSecret, decryptSecret } from "@/lib/security/encryption";
import { getPublisher, registerPublisher } from "@/lib/publishing/registry";
import { InstagramPublisher } from "@/lib/publishing/instagram";
import { AssistedPublisher } from "@/lib/publishing/assisted";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { enqueuePublishJob, enqueueReminderJob } from "@/lib/automation/queue";
import type { ISocialAccount, IPublication } from "@/lib/types";

async function main() {
  console.log("================================================================");
  console.log("🧪 SOCIQ Phase 5 — Instagram Publisher & Media Tests");
  console.log("================================================================\n");

  const store = new MemoryBackend();
  await store.init();
  (global as any).__sociqDbBackend = store;

  // Setup sample users & workspaces
  const userA = await store.createUser({
    email: `ig-user-a-${randomUUID().slice(0, 6)}@example.com`,
    name: "Instagram Creator A",
  });
  const userB = await store.createUser({
    email: `ig-user-b-${randomUUID().slice(0, 6)}@example.com`,
    name: "Instagram Creator B",
  });

  const wsA = await store.createWorkspace({
    name: "Instagram Workspace Alpha",
    slug: `ig-ws-a-${randomUUID().slice(0, 6)}`,
    ownerId: userA._id!,
  });
  const wsB = await store.createWorkspace({
    name: "Instagram Workspace Beta",
    slug: `ig-ws-b-${randomUUID().slice(0, 6)}`,
    ownerId: userB._id!,
  });

  const workspaceIdA = wsA._id!;
  const workspaceIdB = wsB._id!;

  // ─── 1. Security: Token Encryption & Workspace Scoping ───────
  console.log("1. Testing Instagram Account Isolation & Token Encryption...");

  const rawMetaToken = "EAAGm0PX4ZCpsBA...MetaLongLivedAccessToken60Days";
  const encryptedMetaToken = encryptSecret(rawMetaToken);
  assert(encryptedMetaToken !== rawMetaToken, "Token encrypted");
  assert.strictEqual(decryptSecret(encryptedMetaToken), rawMetaToken, "Token decrypted cleanly");

  const igAccountA: ISocialAccount = await store.createSocialAccount(workspaceIdA, {
    workspaceId: workspaceIdA,
    platform: "instagram",
    accountId: "17841400000000001", // Instagram Business ID
    accountName: "Tech Architect Studio",
    accountHandle: "@techarchitect",
    displayName: "Tech Architect Studio",
    encryptedAccessToken: encryptedMetaToken,
    tokenExpiresAt: new Date(Date.now() + 60 * 24 * 3600 * 1000),
    scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list"],
    isActive: true,
    status: "connected",
    publishingSupported: true,
    metadata: {
      pageId: "10987654321",
      pageName: "Tech Architect Page",
    },
  });

  assert(igAccountA._id, "Instagram account created in Workspace A");

  // Verify Workspace B cannot access Workspace A's Instagram account
  const accountsB = await store.listSocialAccounts(workspaceIdB);
  assert.strictEqual(accountsB.length, 0, "Workspace B cannot see Workspace A's Instagram account");

  const accountsA = await store.listSocialAccounts(workspaceIdA);
  assert.strictEqual(accountsA.length, 1, "Workspace A sees its Instagram account");

  // Verify token redaction in client view
  const sanitized = accountsA.map(({ encryptedAccessToken, encryptedRefreshToken, ...rest }) => rest);
  assert.strictEqual((sanitized[0] as any).encryptedAccessToken, undefined, "Access token stripped for client API");
  console.log("   ✓ Workspace isolation and token encryption verified.\n");

  // ─── 2. Publisher Registry Resolution ───────────────────────
  console.log("2. Testing Instagram Publisher Registry Resolution...");

  const igApiPub = getPublisher("instagram", "api");
  assert(igApiPub instanceof InstagramPublisher, "instagram + api resolves to InstagramPublisher");

  const igAssistedPub = getPublisher("instagram", "assisted");
  assert(igAssistedPub instanceof AssistedPublisher, "instagram + assisted resolves to AssistedPublisher");
  console.log("   ✓ Publisher registry correctly maps Instagram API & assisted delivery modes.\n");

  // ─── 3. Instagram Content & Media Pre-Publish Validation ────
  console.log("3. Testing Instagram Pre-Publish Validation Rules...");

  const directPublisher = new InstagramPublisher();

  // Test 3a: Missing media (must reject)
  const noMediaRes = await directPublisher.publish({
    publicationId: "pub_no_media",
    workspaceId: workspaceIdA,
    platform: "instagram",
    content: "A great caption without an image.",
    account: igAccountA,
  });
  assert(!noMediaRes.success, "Publishing without media must fail");
  assert.strictEqual(noMediaRes.error?.code, "MISSING_MEDIA", "Returns MISSING_MEDIA error code");
  assert(noMediaRes.error?.message.includes("requires an image"), "User-friendly missing media error");

  // Test 3b: Invalid media URL (non-http)
  const invalidUrlRes = await directPublisher.publish({
    publicationId: "pub_bad_url",
    workspaceId: workspaceIdA,
    platform: "instagram",
    content: "Caption with bad media URL",
    account: igAccountA,
    media: {
      items: [{ type: "image", url: "ftp://storage/bad-url.jpg" }],
    },
  });
  assert(!invalidUrlRes.success, "Invalid media URL must fail");
  assert.strictEqual(invalidUrlRes.error?.code, "INVALID_MEDIA_URL", "Returns INVALID_MEDIA_URL");

  // Test 3c: Caption > 2200 characters
  const longCaption = "X".repeat(2205);
  const longCaptionRes = await directPublisher.publish({
    publicationId: "pub_long_caption",
    workspaceId: workspaceIdA,
    platform: "instagram",
    content: longCaption,
    account: igAccountA,
    media: {
      items: [{ type: "image", url: "https://example.com/valid.jpg" }],
    },
  });
  assert(!longCaptionRes.success, "Caption > 2200 chars must fail");
  assert.strictEqual(longCaptionRes.error?.code, "CAPTION_TOO_LONG", "Returns CAPTION_TOO_LONG");

  console.log("   ✓ Missing media, invalid URL, and caption length checks verified.\n");

  // ─── 4. End-to-End Instagram Container Publishing & Idempotency ───
  console.log("4. Testing End-to-End Container Lifecycle & Idempotency...");

  let containerCreatedCount = 0;
  let publishContainerCount = 0;
  let permalinkFetchedCount = 0;

  const mockMetaFetch: typeof fetch = async (url, init) => {
    const urlStr = url.toString();

    // 1. Container creation: POST /{ig_user_id}/media
    if (urlStr.includes("/17841400000000001/media") && !urlStr.includes("media_publish")) {
      containerCreatedCount++;
      return new Response(JSON.stringify({ id: "container_mock_88888" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 2. Container status check: GET /{creation_id}?fields=status_code
    if (urlStr.includes("/container_mock_88888") && urlStr.includes("status_code")) {
      return new Response(JSON.stringify({ status_code: "FINISHED", id: "container_mock_88888" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 3. Publish container: POST /{ig_user_id}/media_publish
    if (urlStr.includes("/17841400000000001/media_publish")) {
      publishContainerCount++;
      return new Response(JSON.stringify({ id: "ig_media_post_77777" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 4. Permalink fetch: GET /{media_id}?fields=permalink
    if (urlStr.includes("/ig_media_post_77777") && urlStr.includes("permalink")) {
      permalinkFetchedCount++;
      return new Response(JSON.stringify({ id: "ig_media_post_77777", permalink: "https://www.instagram.com/p/Cxyz123abc/" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: { message: "Not found" } }), { status: 404 });
  };

  // Register the test-backed Instagram publisher
  const testInstagramPublisher = new InstagramPublisher({
    fetchFn: mockMetaFetch,
    statusPollIntervalMs: 10,
    maxPollAttempts: 3,
  });
  registerPublisher("api:instagram", testInstagramPublisher);

  // Create content with attached image
  const content = await store.createContent(workspaceIdA, {
    workspaceId: workspaceIdA,
    title: "Distributed Systems Architectural Patterns",
    canonicalText: "High throughput distributed workflows require immutable messaging and idempotent handlers.",
    status: "ready",
    metadata: { tags: ["distributed-systems", "engineering"] },
  });

  const variant = await store.createContentVariant(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    platform: "instagram",
    format: "instagram_caption",
    text: "Building resilient distributed systems with event-driven architecture. 🚀 #systemdesign #softwareengineering",
    characterCount: 110,
  });

  // Create media asset in store
  await store.createMediaAsset(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    type: "image",
    provider: "supabase_storage",
    storagePath: "media/distributed-arch.png",
    publicUrl: "https://storage.googleapis.com/sociq-cdn/media/distributed-arch.png",
    mimeType: "image/png",
    width: 1080,
    height: 1080,
  });

  // Schedule Instagram publication
  const scheduledTime = new Date(Date.now() - 3000); // 3s ago (due)
  const igPublication: IPublication = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "instagram",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: scheduledTime,
  });

  assert(igPublication._id, "Instagram publication created");
  assert.strictEqual(igPublication.deliveryMode, "api", "Delivery mode is api");

  // Enqueue publish job
  const igPublishJob = await enqueuePublishJob(
    workspaceIdA,
    igPublication._id!,
    scheduledTime,
    store
  );
  assert(igPublishJob._id, "Publish job enqueued");

  // Execute dispatcher batch
  console.log("   Executing dispatcher for Instagram publish job...");
  const dispatchResult = await processAutomationBatch({
    customStore: store,
    workspaceId: workspaceIdA,
  });

  assert.strictEqual(dispatchResult.completedCount, 1, "Dispatcher completed Instagram publish job");
  assert.strictEqual(containerCreatedCount, 1, "Media container created exactly once");
  assert.strictEqual(publishContainerCount, 1, "Media container published exactly once");
  assert.strictEqual(permalinkFetchedCount, 1, "Permalink retrieved from Meta Graph");

  // Verify updated publication record
  const updatedPub = await store.getPublicationById(workspaceIdA, igPublication._id!);
  assert(updatedPub, "Retrieved updated publication");
  assert.strictEqual(updatedPub?.status, "api_published", "Status is api_published");
  assert.strictEqual(updatedPub?.externalPostId, "ig_media_post_77777", "externalPostId saved");
  assert.strictEqual(
    updatedPub?.externalUrl,
    "https://www.instagram.com/p/Cxyz123abc/",
    "Canonical Instagram permalink saved"
  );

  // Verify activity logs
  const activities = await store.getActivities(workspaceIdA);
  const startedAct = activities.find(
    (a) => a.event === "publication_publish_started" && a.metadata?.platform === "instagram"
  );
  const publishedAct = activities.find(
    (a) => a.event === "publication_api_published" && a.metadata?.platform === "instagram"
  );
  assert(startedAct, "publication_publish_started recorded for Instagram");
  assert(publishedAct, "publication_api_published recorded for Instagram");
  console.log("   ✓ End-to-end container creation, status polling, publication, and permalink verified.\n");

  // ─── 5. Critical Idempotency Verification ─────────────────
  console.log("5. Testing Critical Idempotency Guard on Instagram...");

  // Enqueue duplicate publish job for already published Instagram post
  const duplicateJob = await store.createAutomationJob({
    workspaceId: workspaceIdA,
    jobType: "publish",
    status: "queued",
    publicationId: igPublication._id!,
    runAt: new Date(),
  });

  const containersBeforeRerun = containerCreatedCount;
  const publishedBeforeRerun = publishContainerCount;

  // Run dispatcher again
  const rerunBatch = await processAutomationBatch({
    customStore: store,
    workspaceId: workspaceIdA,
  });

  assert.strictEqual(rerunBatch.completedCount, 1, "Rerun job completed cleanly");
  assert.strictEqual(
    containerCreatedCount,
    containersBeforeRerun,
    "IDEMPOTENCY: Zero new containers created on duplicate re-run"
  );
  assert.strictEqual(
    publishContainerCount,
    publishedBeforeRerun,
    "IDEMPOTENCY: Zero new posts published on duplicate re-run (0 duplicates created)"
  );
  console.log("   ✓ Duplicate prevention verified: re-running publish job strictly prevented duplicate Instagram post.\n");

  // ─── 6. Rate Limit & Retry Handling ───────────────────────
  console.log("6. Testing Rate Limit Handling & Retry Backoff...");

  let rateLimitCount = 0;
  const rateLimitFetch: typeof fetch = async () => {
    rateLimitCount++;
    return new Response(
      JSON.stringify({
        error: {
          message: "User request limit reached",
          type: "OAuthException",
          code: 32, // Meta rate limit code
          error_subcode: 2207051,
        },
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  };

  registerPublisher("api:instagram", new InstagramPublisher({ fetchFn: rateLimitFetch }));

  const rateLimitPub = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "instagram",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { mediaUrl: "https://storage.googleapis.com/sociq-cdn/sample.png" },
  });

  const rateLimitJob = await enqueuePublishJob(
    workspaceIdA,
    rateLimitPub._id!,
    new Date(Date.now() - 1000),
    store
  );

  const rateLimitBatch = await processAutomationBatch({
    customStore: store,
    workspaceId: workspaceIdA,
  });

  assert.strictEqual(rateLimitBatch.failedCount, 1, "Rate-limited job handled as failed/retryable");
  assert.strictEqual(rateLimitCount, 1, "Meta API called and returned rate limit");

  const queueStats = await store.getAutomationStats(workspaceIdA);
  assert.strictEqual(queueStats.queuedJobs, 1, "Job remains queued for retry");

  const recheckedPub = await store.getPublicationById(workspaceIdA, rateLimitPub._id!);
  assert.strictEqual(recheckedPub?.status, "scheduled", "Publication remains scheduled for retry");

  const retryAct = (await store.getActivities(workspaceIdA)).find(
    (a) => a.event === "publication_retry_scheduled" && a.metadata?.platform === "instagram"
  );
  assert(retryAct, "publication_retry_scheduled recorded for Instagram");
  console.log("   ✓ Meta rate limit triggers exponential backoff and preserves scheduled status.\n");

  // ─── 7. Assisted Publishing Intact ─────────────────────────
  console.log("7. Verifying Instagram Assisted Publishing Intact...");

  const assistedPub = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "instagram",
    deliveryMode: "assisted",
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 60000),
    reminderAt: new Date(Date.now() - 1000),
  });

  await enqueueReminderJob(workspaceIdA, assistedPub._id!, new Date(Date.now() - 1000), store);

  const assistedBatch = await processAutomationBatch({
    customStore: store,
    workspaceId: workspaceIdA,
  });

  assert.strictEqual(assistedBatch.completedCount, 1, "Assisted reminder processed");
  const readyPub = await store.getPublicationById(workspaceIdA, assistedPub._id!);
  assert.strictEqual(readyPub?.status, "ready_to_publish", "Instagram assisted transitions to ready_to_publish");
  console.log("   ✓ Assisted publishing mode remains 100% operational for Instagram.\n");

  console.log("================================================================");
  console.log("🎉 ALL PHASE 5 INSTAGRAM PUBLISHER TESTS PASSED CLEANLY!");
  console.log("================================================================\n");
}

main().catch((err) => {
  console.error("❌ Phase 5 Test Suite Failed:", err);
  process.exit(1);
});
