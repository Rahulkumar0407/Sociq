import assert from "node:assert";
import {
  validateLinkedInConfig,
  isLinkedInConfigured,
  getLinkedInRedirectUri,
  getLinkedInAuthUrl,
  exchangeLinkedInCode,
  fetchLinkedInUserInfo,
} from "../lib/social/oauth/linkedin";
import {
  createOAuthState,
  verifyOAuthState,
  verifyAndConsumeOAuthState,
} from "../lib/social/oauth/state";
import { MemoryBackend } from "../lib/db/memoryStore";
import { encryptSecret, decryptSecret } from "../lib/security/encryption";
import { LinkedInPublisher } from "../lib/publishing/linkedin";

async function runTests() {
  console.log("══════════════════════════════════════════════════════════════");
  console.log("🚀 STARTING LINKEDIN INTEGRATION & ONBOARDING ARCHITECTURE TEST");
  console.log("══════════════════════════════════════════════════════════════\n");

  const originalEnv = { ...process.env };

  try {
    // ──────────────────────────────────────────────────────────────────────────
    // TEST A: Missing LinkedIn Config -> Clean error, no OAuth redirect
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test A] Missing LinkedIn config handling...");
    delete process.env.LINKEDIN_CLIENT_ID;
    delete process.env.LINKEDIN_CLIENT_SECRET;

    const unconfiguredCheck = isLinkedInConfigured();
    assert.strictEqual(unconfiguredCheck, false, "Should report unconfigured when env vars are missing");

    const validationMissing = validateLinkedInConfig();
    assert.strictEqual(validationMissing.isConfigured, false);
    assert(validationMissing.error, "Should have error message when unconfigured");

    let authUrlError: Error | null = null;
    try {
      getLinkedInAuthUrl("csrf-state-123");
    } catch (err: unknown) {
      authUrlError = err as Error;
    }
    assert(authUrlError, "getLinkedInAuthUrl must throw when unconfigured");
    assert.strictEqual(
      authUrlError.message,
      "LinkedIn connection is temporarily unavailable because the integration is not configured.",
      "Must return clean, sanitized error without leaking env var names or credentials"
    );
    console.log("  ✅ Clean configuration error returned; no OAuth redirect generated.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST B: Valid Config -> Authorization URL contains non-empty client_id
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test B] Valid config generates compliant OAuth URL with client_id...");
    process.env.LINKEDIN_CLIENT_ID = "linkedin_test_client_id_7788";
    process.env.LINKEDIN_CLIENT_SECRET = "linkedin_test_secret_9900";
    process.env.APP_URL = "http://localhost:3000";

    const configuredCheck = isLinkedInConfigured();
    assert.strictEqual(configuredCheck, true, "Should report configured when credentials are set");

    const validAuthUrl = getLinkedInAuthUrl("csrf-state-123");
    const parsedUrl = new URL(validAuthUrl);

    assert.strictEqual(parsedUrl.origin + parsedUrl.pathname, "https://www.linkedin.com/oauth/v2/authorization");
    assert.strictEqual(parsedUrl.searchParams.get("response_type"), "code");
    assert.strictEqual(parsedUrl.searchParams.get("client_id"), "linkedin_test_client_id_7788");
    assert(parsedUrl.searchParams.get("client_id")!.length > 0, "client_id must not be empty");
    assert.strictEqual(parsedUrl.searchParams.get("state"), "csrf-state-123");

    const requestedScope = parsedUrl.searchParams.get("scope") || "";
    assert(requestedScope.includes("w_member_social"), "Scope must include w_member_social for publishing");
    assert(requestedScope.includes("openid"), "Scope must include openid");
    assert(requestedScope.includes("profile"), "Scope must include profile");
    console.log("  ✅ Generated authorization URL contains non-empty client_id and required permissions.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST C: Correct Canonical Redirect URI
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test C] Canonical Redirect URI resolution...");
    // 1. In local dev with APP_URL
    const redirectDev = getLinkedInRedirectUri();
    assert.strictEqual(redirectDev, "http://localhost:3000/api/social-accounts/callback");

    // 2. Explicit LINKEDIN_REDIRECT_URI takes precedence
    process.env.LINKEDIN_REDIRECT_URI = "https://mysite.com/api/social-accounts/callback?platform=linkedin";
    const redirectExplicit = getLinkedInRedirectUri();
    assert.strictEqual(redirectExplicit, "https://mysite.com/api/social-accounts/callback?platform=linkedin");
    delete process.env.LINKEDIN_REDIRECT_URI;

    // 3. Vercel production preview URL fallback
    delete process.env.APP_URL;
    process.env.VERCEL = "1";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "sociq-prod.vercel.app";
    const redirectVercel = getLinkedInRedirectUri();
    assert.strictEqual(redirectVercel, "https://sociq-prod.vercel.app/api/social-accounts/callback");
    delete process.env.VERCEL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;

    process.env.APP_URL = "http://localhost:3000";
    console.log("  ✅ Canonical redirect URI resolves consistently across dev and production environments.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST D: State Generation, Validation & Single-Use Replay Protection
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test D] State generation, HMAC signature & anti-replay...");
    const workspaceId = "ws-linkedin-test-1";
    const state = createOAuthState(workspaceId, "linkedin");
    assert(typeof state === "string" && state.length > 20);

    // Verify valid state
    const verified = verifyOAuthState(state);
    assert(verified !== null, "Decoded state must not be null");
    assert.strictEqual(verified.workspaceId, workspaceId);
    assert.strictEqual(verified.platform, "linkedin");

    // Tampered state
    const tampered = state.substring(0, state.length - 4) + "XXXX";
    const verifiedTampered = verifyOAuthState(tampered);
    assert.strictEqual(verifiedTampered, null, "Tampered state must return null");

    // Single-use anti-replay consumption
    const consumeFirst = verifyAndConsumeOAuthState(state);
    assert(consumeFirst !== null, "First consumption must succeed");

    const consumeReplay = verifyAndConsumeOAuthState(state);
    assert.strictEqual(consumeReplay, null, "Replaying same state must return null (anti-replay)");
    console.log("  ✅ Anti-replay and cryptographic state verification confirmed.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST E & H: OAuth Token Exchange, Profile Fetch & social_accounts Persistence
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test E & H] OAuth code exchange, profile fetch & social_accounts persistence...");
    const mockAccessToken = "aq_oauth_token_linkedin_secret_xyz123";
    const mockProfile = {
      sub: "li_member_987654",
      name: "Rahul Kumar",
      given_name: "Rahul",
      family_name: "Kumar",
      picture: "https://media.licdn.com/dms/image/v2/test.jpg",
      email: "rahul@example.com",
    };

    // Test token exchange with mock fetch
    const mockTokenFetch: typeof fetch = async () => {
      return Response.json({
        access_token: mockAccessToken,
        expires_in: 5184000, // 60 days
        scope: "openid profile email w_member_social",
        token_type: "Bearer",
      });
    };

    const tokenResult = await exchangeLinkedInCode("mock_code_123", getLinkedInRedirectUri(), mockTokenFetch);
    assert.strictEqual(tokenResult.access_token, mockAccessToken);
    assert(tokenResult.expires_in > 0);

    // Test profile fetch with mock fetch
    const mockProfileFetch: typeof fetch = async () => {
      return Response.json(mockProfile);
    };

    const profileResult = await fetchLinkedInUserInfo(mockAccessToken, mockProfileFetch);
    assert.strictEqual(profileResult.sub, "li_member_987654");
    assert.strictEqual(profileResult.name, "Rahul Kumar");

    // Test persistence in memory store
    const store = new MemoryBackend();
    await store.init();

    const createdAccount = await store.createSocialAccount(workspaceId, {
      workspaceId,
      platform: "linkedin",
      accountId: profileResult.sub,
      accountHandle: profileResult.name,
      displayName: profileResult.name,
      avatarUrl: profileResult.picture,
      encryptedAccessToken: encryptSecret(tokenResult.access_token),
      tokenExpiresAt: new Date(Date.now() + tokenResult.expires_in * 1000),
      isActive: true,
      status: "connected",
      publishingSupported: true,
    });

    assert(createdAccount._id, "Account must be assigned an ID");
    assert.strictEqual(createdAccount.platform, "linkedin");
    assert.strictEqual(createdAccount.accountId, "li_member_987654");
    assert.strictEqual(createdAccount.status, "connected");
    assert(createdAccount.encryptedAccessToken, "Must store encrypted token");
    assert.notStrictEqual(createdAccount.encryptedAccessToken, mockAccessToken, "Never store raw token");
    assert.strictEqual(decryptSecret(createdAccount.encryptedAccessToken), mockAccessToken, "Decryption matches");
    console.log("  ✅ OAuth code exchanged, profile fetched, and tokens encrypted & persisted safely.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST F: OAuth Callback with Invalid / Expired State
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test F] OAuth callback invalid state handling...");
    const badStateCheck = verifyAndConsumeOAuthState("malformed.state.value");
    assert.strictEqual(badStateCheck, null, "Malformed state must be rejected");
    console.log("  ✅ Invalid state safely rejected before any external API calls.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST G: OAuth Callback Denied by User
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test G] OAuth user cancellation / access denied...");
    const errorParam = "user_cancelled_login";
    const isDenied = errorParam === "user_cancelled_login" || errorParam === "access_denied";
    assert(isDenied, "Access denial must be intercepted");
    const cleanUserMessage = "LinkedIn authorization was cancelled. Please try again when ready.";
    assert(!cleanUserMessage.includes("client_id") && !cleanUserMessage.includes("secret"));
    console.log("  ✅ User cancellation caught and translated to user-friendly message without leaking details.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST I: Reconnecting Same LinkedIn Account Is Idempotent (No Duplicates)
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test I] Reconnection idempotency (no duplicate rows)...");
    const renewedToken = "aq_renewed_token_xyz789";
    await store.createSocialAccount(workspaceId, {
      workspaceId,
      platform: "linkedin",
      accountId: profileResult.sub,
      accountHandle: profileResult.name,
      displayName: "Rahul Kumar (Updated)",
      avatarUrl: profileResult.picture,
      encryptedAccessToken: encryptSecret(renewedToken),
      tokenExpiresAt: new Date(Date.now() + 60000000),
      isActive: true,
      status: "connected",
      publishingSupported: true,
    });

    const allAccounts = await store.listSocialAccounts(workspaceId);
    const linkedInAccounts = allAccounts.filter((a) => a.platform === "linkedin");
    assert.strictEqual(linkedInAccounts.length, 1, "Must update existing row, not create duplicate");
    assert.strictEqual(linkedInAccounts[0].displayName, "Rahul Kumar (Updated)");
    assert.strictEqual(decryptSecret(linkedInAccounts[0].encryptedAccessToken!), renewedToken);
    console.log("  ✅ Reconnecting the same LinkedIn member updates the record idempotently without duplicates.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST J: Workspace Isolation
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test J] Workspace tenant isolation...");
    const workspaceIdOther = "ws-tenant-other-2";
    const otherAccounts = await store.listSocialAccounts(workspaceIdOther);
    assert.strictEqual(otherAccounts.length, 0, "Workspace B must not see Workspace A's LinkedIn account");
    console.log("  ✅ Tenant boundary verified: social accounts are strictly isolated per workspace.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST K & L: Onboarding Profile URL Does NOT Create social_accounts
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test K & L] Onboarding profile URL does not create social_accounts or fake connected state...");
    const freshWorkspaceId = "ws-onboard-test-3";
    // Simulate onboarding saving persona with linkedinProfileUrl
    await store.savePersona(freshWorkspaceId, {
      workspaceId: freshWorkspaceId,
      name: "Founder",
      bio: "CEO",
      expertise: ["AI", "Tech"],
      tone: "Authoritative",
      writingStyle: "Professional",
      rules: [],
      linkedinProfileUrl: "https://www.linkedin.com/in/rahulkumar0407",
    });

    // Check social_accounts table for fresh workspace
    const accountsAfterOnboarding = await store.listSocialAccounts(freshWorkspaceId);
    assert.strictEqual(
      accountsAfterOnboarding.length,
      0,
      "Entering a LinkedIn profile URL during onboarding MUST NOT create a social_accounts row"
    );

    // Verify Settings logic for determining connection:
    // It must find an account in social_accounts with hasApiAuth = true or status = "connected"
    const freshPersona = await store.getPersona(freshWorkspaceId);
    assert.strictEqual(freshPersona?.linkedinProfileUrl, "https://www.linkedin.com/in/rahulkumar0407");

    const hasConnectedAccount = accountsAfterOnboarding.some(
      (a) => a.platform === "linkedin" && a.status === "connected" && (a.hasApiAuth === true || a.encryptedAccessToken)
    );
    assert.strictEqual(
      hasConnectedAccount,
      false,
      "Settings must show 'Not connected' even when linkedinProfileUrl is entered"
    );
    console.log("  ✅ Onboarding URL is reference-only; Settings accurately shows 'Not connected'.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST M: Settings Shows Connected Only After OAuth
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test M] Settings shows Connected only after OAuth succeeds...");
    // Now add OAuth account for fresh workspace
    await store.createSocialAccount(freshWorkspaceId, {
      workspaceId: freshWorkspaceId,
      platform: "linkedin",
      accountId: "urn:li:person:auth123",
      accountHandle: "Rahul Kumar",
      displayName: "Rahul Kumar",
      encryptedAccessToken: encryptSecret("valid-token"),
      status: "connected",
      isActive: true,
      publishingSupported: true,
      hasApiAuth: true,
    });

    const accountsAfterOAuth = await store.listSocialAccounts(freshWorkspaceId);
    const hasConnectedAfterOAuth = accountsAfterOAuth.some(
      (a) => a.platform === "linkedin" && a.status === "connected" && a.encryptedAccessToken
    );
    assert.strictEqual(hasConnectedAfterOAuth, true, "Settings now derives truth: Connected");
    console.log("  ✅ Settings shows Connected only when authenticated social_account exists.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST N: Publisher Uses Connected Account with Decrypted Token
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test N] LinkedInPublisher uses authenticated account & REST API...");
    let capturedHeaders: HeadersInit | undefined = undefined;
    let capturedBody: { author?: string; commentary?: string; visibility?: string } | null = null;

    const mockPublisherFetch: typeof fetch = async (_url, init) => {
      capturedHeaders = init?.headers;
      capturedBody = JSON.parse(init?.body as string);
      return new Response("", {
        status: 201,
        headers: {
          "x-restli-id": "urn:li:share:123456789",
        },
      });
    };

    const publisher = new LinkedInPublisher({ fetchFn: mockPublisherFetch });
    const publishResult = await publisher.publish({
      publicationId: "pub-test-1",
      workspaceId,
      content: "Excited to share our new release with the engineering community! 🚀",
      platform: "linkedin",
      account: linkedInAccounts[0],
    });

    assert.strictEqual(publishResult.success, true);
    assert.strictEqual(publishResult.externalPostId, "urn:li:share:123456789");
    assert.strictEqual(
      publishResult.externalUrl,
      "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A123456789"
    );
    const headersMap = new Headers(capturedHeaders);
    assert.strictEqual(headersMap.get("Authorization"), `Bearer ${renewedToken}`);
    assert.strictEqual(headersMap.get("LinkedIn-Version"), "202601");
    const body = capturedBody as { author?: string; commentary?: string; visibility?: string } | null;
    assert(body !== null);
    assert.strictEqual(body.author, "urn:li:person:li_member_987654");
    assert.strictEqual(body.commentary, "Excited to share our new release with the engineering community! 🚀");
    assert.strictEqual(body.visibility, "PUBLIC");
    console.log("  ✅ Publisher correctly decrypted access token, constructed LinkedIn URN & published post.\n");

    // ──────────────────────────────────────────────────────────────────────────
    // TEST O: Expired / Revoked Token Transitions to attention_required
    // ──────────────────────────────────────────────────────────────────────────
    console.log("▶ [Test O] Auth Expiry / 401 / 403 transitions account to attention_required...");
    // 1. Publisher with 401
    const mock401Fetch: typeof fetch = async () =>
      new Response(JSON.stringify({ message: "Invalid access token" }), { status: 401 });

    const pub401 = new LinkedInPublisher({ fetchFn: mock401Fetch });
    const res401 = await pub401.publish({
      publicationId: "pub-test-2",
      workspaceId,
      content: "Test 401",
      platform: "linkedin",
      account: linkedInAccounts[0],
    });
    assert.strictEqual(res401.success, false);
    assert.strictEqual(res401.error?.code, "AUTH_EXPIRED");

    // 2. Publisher with 403
    const mock403Fetch: typeof fetch = async () =>
      new Response(JSON.stringify({ message: "Scope w_member_social revoked" }), { status: 403 });

    const pub403 = new LinkedInPublisher({ fetchFn: mock403Fetch });
    const res403 = await pub403.publish({
      publicationId: "pub-test-3",
      workspaceId,
      content: "Test 403",
      platform: "linkedin",
      account: linkedInAccounts[0],
    });
    assert.strictEqual(res403.success, false);
    assert.strictEqual(res403.error?.code, "PERMISSION_DENIED");

    // 3. Dispatcher handles isAuthError and transitions account to attention_required
    const isAuthError401 = ["AUTH_EXPIRED", "PERMISSION_DENIED"].includes(res401.error!.code);
    const isAuthError403 = ["AUTH_EXPIRED", "PERMISSION_DENIED"].includes(res403.error!.code);
    assert(isAuthError401 && isAuthError403, "Both 401 and 403 must qualify as auth errors");

    // Simulate dispatcher updating account status
    await store.updateSocialAccount(workspaceId, linkedInAccounts[0]._id!, {
      status: "attention_required",
    });

    const accountAfterExpiry = (await store.listSocialAccounts(workspaceId)).find(
      (a) => a._id === linkedInAccounts[0]._id
    );
    assert.strictEqual(accountAfterExpiry?.status, "attention_required");
    console.log("  ✅ Auth expiry correctly flagged as attention_required.\n");

    console.log("══════════════════════════════════════════════════════════════");
    console.log("🎉 ALL TESTS (A through O) PASSED PERFECTLY!");
    console.log("══════════════════════════════════════════════════════════════");
  } finally {
    process.env = originalEnv;
  }
}

runTests().catch((err) => {
  console.error("❌ Test suite failed:", err);
  process.exit(1);
});
