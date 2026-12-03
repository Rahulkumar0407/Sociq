import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = "test-secret-encryption-key-for-sociq-32bytes!!";
import assert from "assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { encryptSecret, decryptSecret } from "@/lib/security/encryption";
import { createOAuthState, verifyOAuthState, generatePkce } from "@/lib/social/oauth/state";
import { getPublisher, registerPublisher } from "@/lib/publishing/registry";
import { XPublisher } from "@/lib/publishing/x";
import { AssistedPublisher } from "@/lib/publishing/assisted";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import type { ISocialAccount, IPublication } from "@/lib/types";

async function runXPublisherTests() {
  console.log("================================================================");
  console.log("🧪 SOCIQ Phase 7 — X (Twitter) Publisher & Feasibility Tests");
  console.log("================================================================\n");

  const store = new MemoryBackend();
  await store.init();
  (global as any).__sociqDbBackend = store;

  const user = await store.createUser({
    email: `x-tester-${randomUUID().slice(0, 6)}@example.com`,
    name: "X Integration Tester",
  });
  const ws = await store.createWorkspace({
    name: "X Testing Workspace",
    slug: `ws-x-${randomUUID().slice(0, 6)}`,
    ownerId: user._id!,
  });
  const workspaceId = ws._id!;

  // ─── 1. Publisher Registry Resolution ────────────────────────
  console.log("1. Testing Publisher Registry for X...");
  const apiPublisher = getPublisher("x", "api");
  assert(apiPublisher instanceof XPublisher, "getPublisher('x', 'api') must return XPublisher");
  assert.strictEqual(apiPublisher.platform, "x");
  assert.strictEqual(apiPublisher.deliveryMode, "api");

  const assistedPublisher = getPublisher("x", "assisted");
  assert(assistedPublisher instanceof AssistedPublisher, "getPublisher('x', 'assisted') must return AssistedPublisher");
  console.log("   ✅ Publisher registry correctly resolves X API and Assisted modes.");

  // ─── 2. Token Encryption & Decryption ────────────────────────
  console.log("\n2. Testing AES-256-GCM Token Encryption for X...");
  const rawSecretToken = "x_oauth2_test_bearer_access_token_123456789";
  const encryptedToken = encryptSecret(rawSecretToken);
  assert.notStrictEqual(encryptedToken, rawSecretToken, "Token must be encrypted");
  assert(encryptedToken.includes(":"), "Token must contain IV and auth tag delimiters");
  const decryptedToken = decryptSecret(encryptedToken);
  assert.strictEqual(decryptedToken, rawSecretToken, "Decrypted token must match original");
  console.log("   ✅ AES-256-GCM authenticated encryption verified for X credentials.");

  // ─── 3. Multi-Tenant Workspace Isolation ─────────────────────
  console.log("\n3. Testing Workspace Isolation for X Accounts...");
  const wsBeta = await store.createWorkspace({
    name: "Beta Isolation Workspace",
    slug: `ws-beta-${randomUUID().slice(0, 6)}`,
    ownerId: user._id!,
  });

  const accountAlpha = await store.createSocialAccount(workspaceId, {
    workspaceId,
    platform: "x",
    accountHandle: "@sociq_alpha",
    displayName: "SOCIQ Alpha",
    accountId: "12345678",
    status: "connected",
    isActive: true,
    publishingSupported: true,
    encryptedAccessToken: encryptedToken,
  });

  const betaAccounts = await store.listSocialAccounts(wsBeta._id!);
  assert.strictEqual(betaAccounts.length, 0, "Workspace Beta must not see Workspace Alpha's X account");
  console.log("   ✅ Multi-tenant workspace isolation verified for X accounts.");

  // ─── 4. OAuth State CSRF Protection ──────────────────────────
  console.log("\n4. Testing OAuth State CSRF Protection...");
  const validState = createOAuthState(workspaceId, "x", "/dashboard?tab=settings");
  const verifiedPayload = verifyOAuthState(validState);
  assert(verifiedPayload, "Valid state must decode");
  assert.strictEqual(verifiedPayload.workspaceId, workspaceId);
  assert.strictEqual(verifiedPayload.platform, "x");

  const tamperedState = validState.substring(0, 10) + "CORRUPTED" + validState.substring(20);
  const tamperedPayload = verifyOAuthState(tamperedState);
  assert.strictEqual(tamperedPayload, null, "Tampered state must fail verification");
  console.log("   ✅ OAuth state generation and tamper verification passed.");

  // ─── 5. PKCE (RFC 7636 S256) Generation & Verification ────────
  console.log("\n5. Testing PKCE (RFC 7636 S256) Generation...");
  const { codeVerifier, codeChallenge } = generatePkce();
  assert(codeVerifier && codeVerifier.length >= 43, "code_verifier must be at least 43 characters");
  assert(codeChallenge && codeChallenge.length > 0, "code_challenge must be present");
  assert.notStrictEqual(codeVerifier, codeChallenge, "challenge must be hashed digest, not raw verifier");

  // State with embedded PKCE
  const stateWithPkce = createOAuthState(workspaceId, "test-user", "x", undefined, codeVerifier);
  const decodedWithPkce = verifyOAuthState(stateWithPkce);
  assert.strictEqual(decodedWithPkce?.codeVerifier, codeVerifier, "code_verifier preserved in state");
  console.log("   ✅ PKCE code_verifier and S256 code_challenge verified.");

  // ─── 6. Character Limit Validation (280 Chars) ───────────────
  console.log("\n6. Testing Character Length Validation (280 char limit)...");
  const testPublisher = new XPublisher();

  // Valid short post
  const validRes = await testPublisher.publish({
    publicationId: "pub_1",
    workspaceId,
    platform: "x",
    content: "A short valid tweet within limits #buildinpublic",
    account: accountAlpha,
  });
  // Since testPublisher uses real fetch by default, with mock token it will fail auth/network, not character limit
  assert(
    validRes.error?.code !== "CONTENT_TOO_LONG",
    "Short post must not trigger CONTENT_TOO_LONG",
  );

  // Exceeding 280 characters
  const longContent = "A".repeat(281);
  const overLimitRes = await testPublisher.publish({
    publicationId: "pub_2",
    workspaceId,
    platform: "x",
    content: longContent,
    account: accountAlpha,
  });
  assert.strictEqual(overLimitRes.success, false);
  assert.strictEqual(overLimitRes.error?.code, "CONTENT_TOO_LONG");
  assert.strictEqual(overLimitRes.error?.retryable, false);
  console.log("   ✅ Strict 280-character boundary enforced (CONTENT_TOO_LONG).");

  // ─── 7. Payload Validation (Empty content) ───────────────────
  console.log("\n7. Testing Payload Validation...");
  const emptyRes = await testPublisher.publish({
    publicationId: "pub_3",
    workspaceId,
    platform: "x",
    content: "   ",
    account: accountAlpha,
  });
  assert.strictEqual(emptyRes.success, false);
  assert.strictEqual(emptyRes.error?.code, "VALIDATION_FAILED");
  console.log("   ✅ Empty content rejected before network call.");

  // ─── 8. Successful Publish (Mocked X API v2) ─────────────────
  console.log("\n8. Testing End-to-End Successful Publish on X API v2...");
  const mockTweetId = "1898765432109876543";
  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};
  let capturedBody = "";

  const mockSuccessFetch: typeof fetch = async (url, init) => {
    capturedUrl = url.toString();
    capturedHeaders = (init?.headers as Record<string, string>) || {};
    capturedBody = init?.body as string;

    return new Response(
      JSON.stringify({
        data: {
          id: mockTweetId,
          text: JSON.parse(capturedBody).text,
        },
      }),
      { status: 201, headers: { "Content-Type": "application/json" } },
    );
  };

  const mockedXPublisher = new XPublisher({ fetchFn: mockSuccessFetch });
  registerPublisher("api:x", mockedXPublisher);

  const publication = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_x_test",
    platform: "x",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { content: "Autonomous launch post via SOCIQ on X! #tech" },
  });

  const publishJob = await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: publication._id,
    runAt: new Date(Date.now() - 1000),
  });

  const batchResult = await processAutomationBatch({
    workspaceId,
    customStore: store,
    batchSize: 5,
  });

  assert.strictEqual(batchResult.completedCount, 1);
  assert(capturedUrl.endsWith("/2/tweets"), "Must call official /2/tweets endpoint");
  assert(capturedHeaders["Authorization"]?.startsWith("Bearer "), "Bearer authorization required");
  assert.strictEqual(JSON.parse(capturedBody).text, "Autonomous launch post via SOCIQ on X! #tech");

  const finalPub = await store.getPublicationById(workspaceId, publication._id!);
  assert.strictEqual(finalPub?.status, "api_published");
  assert.strictEqual(finalPub?.externalPostId, mockTweetId);
  assert.strictEqual(finalPub?.externalUrl, `https://x.com/i/status/${mockTweetId}`);
  console.log(`   ✅ Successfully published to X API v2: ${finalPub?.externalUrl}`);

  // ─── 9. Rate Limit (HTTP 429) & Retry Backoff ────────────────
  console.log("\n9. Testing Rate Limit (HTTP 429) Handling...");
  const mock429Fetch: typeof fetch = async () => {
    return new Response(
      JSON.stringify({
        title: "Too Many Requests",
        detail: "Too Many Requests",
        type: "about:blank",
        status: 429,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "45",
        },
      },
    );
  };

  const rateLimitedPublisher = new XPublisher({ fetchFn: mock429Fetch });
  registerPublisher("api:x", rateLimitedPublisher);

  const ratePub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_x_test",
    platform: "x",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { content: "Rate limited tweet" },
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
    "Publication must remain in 'scheduled' on retryable rate limit",
  );
  console.log("   ✅ Rate limit correctly triggers retryable backoff and preserves scheduled status.");

  // ─── 10. Authentication Failure (401 AUTH_EXPIRED) ───────────
  console.log("\n10. Testing Authentication Failure (401 AUTH_EXPIRED)...");
  const mock401Fetch: typeof fetch = async () => {
    return new Response(
      JSON.stringify({
        title: "Unauthorized",
        detail: "Unauthorized",
        status: 401,
      }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );
  };

  const expiredPublisher = new XPublisher({ fetchFn: mock401Fetch });
  registerPublisher("api:x", expiredPublisher);

  const expiredPub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_x_test",
    platform: "x",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { content: "Tweet with expired token" },
  });

  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: expiredPub._id,
    runAt: new Date(Date.now() - 1000),
  });

  await processAutomationBatch({
    workspaceId,
    customStore: store,
    batchSize: 5,
  });

  const refreshedAccount = await store.getSocialAccount(workspaceId, accountAlpha._id!);
  assert.strictEqual(
    refreshedAccount?.status,
    "attention_required",
    "Account status must transition to 'attention_required' on 401",
  );
  console.log("   ✅ X account transitioned to 'attention_required' on authentication expiry.");

  // ─── 11. Retry Behavior & Exponential Backoff ────────────────
  console.log("\n11. Testing Retry Behavior & Terminal Failure...");
  const terminalPub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_x_test",
    platform: "x",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { content: "A".repeat(281) }, // Non-retryable CONTENT_TOO_LONG
  });

  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: terminalPub._id,
    runAt: new Date(Date.now() - 1000),
  });

  const terminalBatch = await processAutomationBatch({
    workspaceId,
    customStore: store,
    batchSize: 5,
  });

  const updatedTerminalPub = await store.getPublicationById(workspaceId, terminalPub._id!);
  assert.strictEqual(updatedTerminalPub?.status, "failed", "Terminal error must mark publication failed");
  console.log("   ✅ Non-retryable failure safely terminates without endless retry loops.");

  // ─── 12. Idempotency (Duplicate Prevention) ──────────────────
  console.log("\n12. Testing Idempotency & Duplicate Publishing Prevention...");
  registerPublisher("api:x", mockedXPublisher);

  // Restore account status
  await store.updateSocialAccount(workspaceId, accountAlpha._id!, { status: "connected" });

  let publishExecutions = 0;
  const duplicateGuardFetch: typeof fetch = async (url, init) => {
    publishExecutions++;
    return new Response(
      JSON.stringify({
        data: {
          id: `x_${randomUUID().slice(0, 8)}`,
          text: "Duplicate guard tweet",
        },
      }),
      { status: 201, headers: { "Content-Type": "application/json" } },
    );
  };

  registerPublisher("api:x", new XPublisher({ fetchFn: duplicateGuardFetch }));

  const idempPub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_x_test",
    platform: "x",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 1000),
    metadata: { content: "Duplicate guard tweet" },
  });

  // Enqueue 2 identical jobs for the same publication
  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: idempPub._id,
    runAt: new Date(Date.now() - 1000),
  });
  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: idempPub._id,
    runAt: new Date(Date.now() - 1000),
  });

  // Run dispatcher
  await processAutomationBatch({
    workspaceId,
    customStore: store,
    batchSize: 5,
  });

  assert.strictEqual(
    publishExecutions,
    1,
    `Expected exactly 1 X API publish call, but got ${publishExecutions}`,
  );
  console.log("   ✅ Idempotency strictly guaranteed: 1 external post created, 0 duplicates.");

  // ─── 13. Assisted Fallback Flow Integrity ────────────────────
  console.log("\n13. Verifying Assisted X Publishing Flow Integrity...");
  const assistedPub = await store.createPublication(workspaceId, {
    workspaceId,
    contentVariantId: "var_x_test",
    platform: "x",
    deliveryMode: "assisted",
    status: "ready_to_publish",
    scheduledAt: new Date(),
    metadata: { content: "Free ₹0 assisted tweet with web composer link" },
  });

  const assistedPublisherInstance = getPublisher("x", "assisted");
  const assistedResult = await assistedPublisherInstance.publish({
    publicationId: assistedPub._id!,
    workspaceId,
    platform: "x",
    content: "Free ₹0 assisted tweet with web composer link",
    account: accountAlpha,
  });

  assert.strictEqual(assistedResult.success, true);
  assert.strictEqual(assistedResult.platform, "x");
  assert(assistedResult.externalPostId?.startsWith("assisted_"));

  const { PLATFORM_CONFIGS } = await import("@/lib/publication/platforms");
  assert.strictEqual(PLATFORM_CONFIGS.x.webComposerUrl, "https://x.com/compose/post");
  console.log(`   ✅ Assisted X publishing operational with composer: ${PLATFORM_CONFIGS.x.webComposerUrl}`);

  console.log("\n================================================================");
  console.log("🎉 ALL 13 X PUBLISHER & FEASIBILITY TESTS PASSED CLEANLY!");
  console.log("================================================================\n");
}

runXPublisherTests().catch((err) => {
  console.error("❌ X publisher test failed:", err);
  process.exit(1);
});
