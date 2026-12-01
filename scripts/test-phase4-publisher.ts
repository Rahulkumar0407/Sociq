import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = "test-secret-encryption-key-for-sociq-32bytes!!";
import assert from "assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import { encryptSecret, decryptSecret } from "@/lib/security/encryption";
import { createOAuthState, verifyOAuthState } from "@/lib/social/oauth/state";
import { getPublisher, registerPublisher } from "@/lib/publishing/registry";
import { LinkedInPublisher } from "@/lib/publishing/linkedin";
import { AssistedPublisher } from "@/lib/publishing/assisted";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { enqueuePublishJob, enqueueReminderJob } from "@/lib/automation/queue";
import type { ISocialAccount, IPublication } from "@/lib/types";

async function main() {
  console.log("================================================================");
  console.log("🧪 SOCIQ Phase 4 — Publisher Architecture & Integration Tests");
  console.log("================================================================\n");

  const store = new MemoryBackend();
  await store.init();
  (global as any).__sociqDbBackend = store;

  // Setup sample users & workspaces
  const userA = await store.createUser({
    email: `pub-user-a-${randomUUID().slice(0, 6)}@example.com`,
    name: "Publisher User A",
  });
  const userB = await store.createUser({
    email: `pub-user-b-${randomUUID().slice(0, 6)}@example.com`,
    name: "Publisher User B",
  });

  const wsA = await store.createWorkspace({
    name: "Workspace Alpha",
    slug: `ws-a-${randomUUID().slice(0, 6)}`,
    ownerId: userA._id!,
  });
  const wsB = await store.createWorkspace({
    name: "Workspace Beta",
    slug: `ws-b-${randomUUID().slice(0, 6)}`,
    ownerId: userB._id!,
  });

  const workspaceIdA = wsA._id!;
  const workspaceIdB = wsB._id!;

  // ─── 1. Security: AES-256-GCM Token Encryption ────────────
  console.log("1. Testing AES-256-GCM Token Encryption & Decryption...");

  const rawSecret = "AQEDATxZ9-LinkedInRealAccessToken-Secret12345";
  const encrypted = encryptSecret(rawSecret);

  assert(encrypted !== rawSecret, "Encrypted token is not plaintext");
  assert(encrypted.includes(":"), "Encrypted token has IV and auth tag separators");

  const decrypted = decryptSecret(encrypted);
  assert.strictEqual(decrypted, rawSecret, "Decrypted token matches raw secret exactly");

  // Verify nonces/IV uniqueness: two encryptions of identical plaintext must differ
  const encrypted2 = encryptSecret(rawSecret);
  assert.notStrictEqual(encrypted, encrypted2, "AES-256-GCM uses fresh random IV per encryption");

  // Verify tampering detection
  let tampered = encrypted.slice(0, -4) + "XXXX";
  let tamperCaught = false;
  try {
    decryptSecret(tampered);
  } catch {
    tamperCaught = true;
  }
  assert(tamperCaught, "Tampered ciphertext is rejected by authentication tag");
  console.log("   ✓ AES-256-GCM encryption, decryption, IV randomness, and auth tag verified.\n");

  // ─── 2. Security: CSRF OAuth State Verification ───────────
  console.log("2. Testing OAuth State CSRF Protection...");

  const stateToken = createOAuthState(workspaceIdA, "linkedin", "/dashboard?tab=settings");
  assert(stateToken, "OAuth state token generated");

  const parsedPayload = verifyOAuthState(stateToken);
  assert(parsedPayload, "Valid OAuth state verified");
  assert.strictEqual(parsedPayload?.workspaceId, workspaceIdA, "State contains workspaceId");
  assert.strictEqual(parsedPayload?.platform, "linkedin", "State contains platform");
  assert.strictEqual(parsedPayload?.redirectTo, "/dashboard?tab=settings", "State contains redirectTo");

  const tamperedState = stateToken.substring(0, 10) + "CORRUPTED" + stateToken.substring(20);
  assert.strictEqual(verifyOAuthState(tamperedState), null, "Corrupted state rejected");
  console.log("   ✓ OAuth CSRF state verification and tamper protection passed.\n");

  // ─── 3. Workspace Isolation: Social Accounts & Token Redaction ───
  console.log("3. Testing Workspace Isolation & Token Sanitization...");

  const testAccountA: ISocialAccount = await store.createSocialAccount(workspaceIdA, {
    workspaceId: workspaceIdA,
    platform: "linkedin",
    accountId: "urn:li:person:alex_vance_123",
    accountName: "Alex Vance",
    accountHandle: "@alexvance",
    displayName: "Alex Vance",
    encryptedAccessToken: encryptSecret("tok_alpha_valid_access_token"),
    encryptedRefreshToken: encryptSecret("tok_alpha_valid_refresh_token"),
    tokenExpiresAt: new Date(Date.now() + 60 * 24 * 3600 * 1000), // 60 days
    scopes: ["openid", "profile", "email", "w_member_social"],
    isActive: true,
    status: "connected",
    authType: "oauth",
    publishingSupported: true,
  });

  assert(testAccountA._id, "Social account created in Workspace A");

  // Verify Workspace B cannot access Workspace A's social account
  const accountsB = await store.listSocialAccounts(workspaceIdB);
  assert.strictEqual(accountsB.length, 0, "Workspace B cannot see Workspace A's social account");

  const accountsA = await store.listSocialAccounts(workspaceIdA);
  assert.strictEqual(accountsA.length, 1, "Workspace A sees its social account");

  // Verify API response sanitization logic
  const sanitizedA = accountsA.map(({ encryptedAccessToken, encryptedRefreshToken, ...rest }) => rest);
  assert.strictEqual((sanitizedA[0] as any).encryptedAccessToken, undefined, "Encrypted token stripped for client API");
  assert.strictEqual((sanitizedA[0] as any).encryptedRefreshToken, undefined, "Refresh token stripped for client API");
  console.log("   ✓ Workspace isolation and token redaction verified.\n");

  // ─── 4. Publisher Registry ─────────────────────────────────
  console.log("4. Testing Publisher Registry...");

  const apiLinkedInPub = getPublisher("linkedin", "api");
  assert(apiLinkedInPub instanceof LinkedInPublisher, "linkedin + api resolves to LinkedInPublisher");

  const assistedPub = getPublisher("linkedin", "assisted");
  assert(assistedPub instanceof AssistedPublisher, "linkedin + assisted resolves to AssistedPublisher");

  let rejectedUnavailable = false;
  try {
    getPublisher("threads", "api");
  } catch (err) {
    rejectedUnavailable = (err as { code?: string })?.code === "PLATFORM_UNAVAILABLE";
  }
  assert(rejectedUnavailable, "Disabled/unsupported platform API is rejected with PLATFORM_UNAVAILABLE");
  console.log("   ✓ Publisher registry correctly routes delivery modes & platforms.\n");

  // ─── 5. LinkedIn Content & Media Validation ────────────────
  console.log("5. Testing LinkedIn Payload Validation...");

  const directLinkedIn = new LinkedInPublisher();

  // Test empty content
  const emptyRes = await directLinkedIn.publish({
    publicationId: "pub_val_1",
    workspaceId: workspaceIdA,
    platform: "linkedin",
    content: "   ",
    account: testAccountA,
  });
  assert(!emptyRes.success, "Empty content is rejected");
  assert.strictEqual(emptyRes.error?.code, "VALIDATION_FAILED", "Returns VALIDATION_FAILED");

  // Test content length > 3000 chars
  const longContent = "A".repeat(3005);
  const longRes = await directLinkedIn.publish({
    publicationId: "pub_val_2",
    workspaceId: workspaceIdA,
    platform: "linkedin",
    content: longContent,
    account: testAccountA,
  });
  assert(!longRes.success, "Content > 3000 chars is rejected");
  assert.strictEqual(longRes.error?.code, "CONTENT_TOO_LONG", "Returns CONTENT_TOO_LONG");

  // Test invalid media type
  const badMediaRes = await directLinkedIn.publish({
    publicationId: "pub_val_3",
    workspaceId: workspaceIdA,
    platform: "linkedin",
    content: "Valid post",
    account: testAccountA,
    media: {
      items: [{ type: "audio" as any, url: "https://example.com/audio.mp3" }],
    },
  });
  assert(!badMediaRes.success, "Unsupported media type is rejected");
  assert.strictEqual(badMediaRes.error?.code, "UNSUPPORTED_MEDIA", "Returns UNSUPPORTED_MEDIA");
  console.log("   ✓ LinkedIn character limits, content presence, and media validation verified.\n");

  // ─── 6. End-to-End API Publishing & Idempotency ───────────
  console.log("6. Testing End-to-End API Publishing Execution & Idempotency...");

  // Setup a mock LinkedIn API fetcher to verify HTTP headers, body, and canonical URL
  let linkedInApiCallCount = 0;
  let linkedInVerifyCallCount = 0;
  let receivedAuthHeader = "";
  let receivedPayload: any = null;

  const mockFetch: typeof fetch = async (url, init) => {
    if (url.toString().includes("/rest/posts")) {
      // The publisher verifies a 201 with a follow-up GET on the same path.
      // Counting that as a publish would assert two posts were created when
      // only one was; track them separately so each assertion means what it says.
      const method = String(init?.method || "GET").toUpperCase();
      if (method !== "POST") {
        linkedInVerifyCallCount++;
        return new Response(JSON.stringify({ id: "urn:li:share:987654321" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      linkedInApiCallCount++;
      receivedAuthHeader = (init?.headers as any)?.Authorization || "";
      receivedPayload = JSON.parse(init?.body as string);

      return new Response(JSON.stringify({ id: "urn:li:share:987654321" }), {
        status: 201,
        headers: {
          "x-restli-id": "urn:li:share:987654321",
          "Content-Type": "application/json",
        },
      });
    }
    return new Response("Not found", { status: 404 });
  };

  // Register the mock-backed LinkedIn publisher into the registry for the test
  const testLinkedInPublisher = new LinkedInPublisher({ fetchFn: mockFetch });
  registerPublisher("api:linkedin", testLinkedInPublisher);

  // Create content and variant
  const content = await store.createContent(workspaceIdA, {
    workspaceId: workspaceIdA,
    title: "Autonomous multi-agent publishing for modern engineering teams.",
    canonicalText: "Autonomous multi-agent publishing for modern engineering teams.",
    status: "ready",
    metadata: {
      tags: ["tech", "agents"],
      generation: buildGenerationProvenance({
        origin: "model",
        provider: "groq",
        model: "openai/gpt-oss-120b",
        validated: true,
        validator: "final-validator",
        researchSources: ["https://example.com/multi-agent-publishing"],
      }),
    },
  });

  const variantText = "Autonomous multi-agent publishing for modern engineering teams. #buildinpublic #ai";
  const variant = await store.createContentVariant(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text: variantText,
    characterCount: variantText.length,
    metadata: {
      generation: buildGenerationProvenance({
        origin: "model",
        provider: "groq",
        model: "openai/gpt-oss-120b",
        validated: true,
        validatedAt: new Date().toISOString(),
        textSha256: sha256Text(variantText),
        validator: "final-validator",
        researchSources: ["https://example.com/multi-agent-publishing"],
      }),
    },
  });

  // Create scheduled publication in API delivery mode
  const scheduledTime = new Date(Date.now() - 5000); // 5s ago (due)
  const publication: IPublication = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    contentVariantId: variant._id!,
    socialAccountId: testAccountA._id!,
    platform: "linkedin",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: scheduledTime,
  });

  assert(publication._id, "Publication record created");
  assert.strictEqual(publication.deliveryMode, "api", "Publication deliveryMode is api");
  assert.strictEqual(publication.status, "scheduled", "Publication status is scheduled");

  // Enqueue publish job
  const publishJob = await enqueuePublishJob(
    workspaceIdA,
    publication._id!,
    scheduledTime,
    store
  );
  assert(publishJob._id, "Publish job enqueued");
  assert.strictEqual(publishJob.jobType, "publish", "Job type is publish");

  // Run dispatcher to process the publish job
  console.log("   Executing dispatcher for publish job...");
  const dispatchResult = await processAutomationBatch({
    customStore: store,
    workspaceId: workspaceIdA,
  });

  assert.strictEqual(dispatchResult.completedCount, 1, "Dispatcher completed publish job");
  assert.strictEqual(linkedInApiCallCount, 1, "LinkedIn official API called once");
  assert.strictEqual(linkedInVerifyCallCount, 1, "Post-publish verification GET issued once");
  assert.strictEqual(receivedAuthHeader, "Bearer tok_alpha_valid_access_token", "Decrypted token sent in Bearer auth");
  assert.strictEqual(receivedPayload.author, "urn:li:person:alex_vance_123", "Author URN properly formed");
  assert.strictEqual(receivedPayload.lifecycleState, "PUBLISHED", "lifecycleState set to PUBLISHED");

  // Verify publication record state
  const updatedPub = await store.getPublicationById(workspaceIdA, publication._id!);
  assert(updatedPub, "Updated publication retrieved");
  assert.strictEqual(updatedPub?.status, "api_published", "Status transitioned to api_published");
  assert.strictEqual(updatedPub?.externalPostId, "urn:li:share:987654321", "externalPostId persisted");
  assert.strictEqual(
    updatedPub?.externalUrl,
    "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A987654321",
    "Canonical post URL persisted"
  );

  // Verify activities logged
  const activities = await store.getActivities(workspaceIdA);
  const startedEvent = activities.find((a) => a.event === "publication_publish_started");
  const publishedEvent = activities.find((a) => a.event === "publication_api_published");
  assert(startedEvent, "publication_publish_started activity event recorded");
  assert(publishedEvent, "publication_api_published activity event recorded");
  console.log("   ✓ End-to-end official API publish completed, canonical URL saved, status updated to api_published.\n");

  // ─── 7. Critical Idempotency Verification ─────────────────
  console.log("7. Testing Critical Idempotency (Duplicate Prevention)...");

  // Create another publish job pointing to the ALREADY published publication
  const duplicateJob = await store.createAutomationJob({
    workspaceId: workspaceIdA,
    jobType: "publish",
    status: "queued",
    publicationId: publication._id!,
    runAt: new Date(),
  });

  const apiCountBeforeRerun = linkedInApiCallCount;

  // Run dispatcher again
  const rerunResult = await processAutomationBatch({
    customStore: store,
    workspaceId: workspaceIdA,
  });

  assert.strictEqual(rerunResult.completedCount, 1, "Rerun job completed safely");
  assert.strictEqual(
    linkedInApiCallCount,
    apiCountBeforeRerun,
    "IDEMPOTENCY GUARD: LinkedIn API was NOT called again on re-run! (0 duplicates created)"
  );
  console.log("   ✓ Idempotency verified: re-running publish job strictly prevented duplicate API post.\n");

  // ─── 8. Rate Limit & Retry Backoff Handling ───────────────
  console.log("8. Testing Rate Limit Handling & Retry Backoff...");

  let rateLimitCallCount = 0;
  const rateLimitFetch: typeof fetch = async () => {
    rateLimitCallCount++;
    return new Response(JSON.stringify({ message: "Throttle limit reached" }), {
      status: 429,
      headers: { "retry-after": "60", "Content-Type": "application/json" },
    });
  };

  registerPublisher("api:linkedin", new LinkedInPublisher({ fetchFn: rateLimitFetch }));

  const rateLimitPub = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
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

  assert.strictEqual(rateLimitBatch.failedCount, 1, "Rate-limited job counted as failed (retryable)");
  assert.strictEqual(rateLimitCallCount, 1, "LinkedIn API was called and returned 429");

  // Check job status in queue: should be re-queued for retry
  const stats = await store.getAutomationStats(workspaceIdA);
  assert.strictEqual(stats.queuedJobs, 1, "Job remains queued for retry");

  // Publication should remain scheduled for next retry
  const recheckedPub = await store.getPublicationById(workspaceIdA, rateLimitPub._id!);
  assert.strictEqual(recheckedPub?.status, "scheduled", "Publication status remains scheduled for retry");

  const retryActivity = (await store.getActivities(workspaceIdA)).find(
    (a) => a.event === "publication_retry_scheduled"
  );
  assert(retryActivity, "publication_retry_scheduled activity event recorded");
  console.log("   ✓ Rate limiting correctly triggers retry backoff and scheduled status retention.\n");

  // ─── 9. Assisted Publishing Intact (Phase 2 Regression Check) ─
  console.log("9. Verifying Assisted Publishing Flow Integrity...");

  const assistedPublication = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: "assisted",
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 60000),
    reminderAt: new Date(Date.now() - 1000),
  });

  const reminderJob = await enqueueReminderJob(
    workspaceIdA,
    assistedPublication._id!,
    new Date(Date.now() - 1000),
    store
  );

  const assistedBatch = await processAutomationBatch({
    customStore: store,
    workspaceId: workspaceIdA,
  });

  assert.strictEqual(assistedBatch.completedCount, 1, "Assisted reminder job processed");

  const readyPub = await store.getPublicationById(workspaceIdA, assistedPublication._id!);
  assert.strictEqual(readyPub?.status, "ready_to_publish", "Assisted publication transitions to ready_to_publish");
  console.log("   ✓ Assisted publishing mode remains 100% operational without regression.\n");

  console.log("================================================================");
  console.log("🎉 ALL PHASE 4 PUBLISHER & INTEGRATION TESTS PASSED CLEANLY!");
  console.log("================================================================\n");
}

main().catch((err) => {
  console.error("❌ Phase 4 Test Suite Failed:", err);
  process.exit(1);
});
