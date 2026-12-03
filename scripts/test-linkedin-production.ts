import assert from "node:assert";
import { MemoryBackend } from "../lib/db/memoryStore";
import { encryptSecret } from "../lib/security/encryption";
import { LinkedInPublisher } from "../lib/publishing/linkedin";
import {
  LINKEDIN_API_VERSION,
  buildLinkedInHeaders,
  buildLinkedInPermalink,
  classifyLinkedInStatus,
} from "../lib/social/linkedin/client";
import {
  authorUrnMetadata,
  buildAuthorUrn,
  resolveAuthorUrn,
} from "../lib/social/linkedin/identity";
import {
  getValidLinkedInAccessToken,
  LinkedInTokenError,
  __clearTokenRefreshState,
} from "../lib/social/linkedin/tokens";
import {
  ensureOperationId,
  getOperationId,
  isAlreadyConfirmed,
  classifyTransportOutcome,
} from "../lib/publication/idempotency";
import { calculateNextRetry } from "../lib/automation/queue";
import { createOAuthState, verifyAndConsumeOAuthState } from "../lib/social/oauth/state";
import { runQualityGate } from "../lib/content/qualityGate";
import { compactResearchText } from "../lib/content/generator";

const WS = "ws-linkedin-prod-test";

function mockAccount(overrides: Record<string, unknown> = {}) {
  return {
    _id: "acc_1",
    workspaceId: WS,
    platform: "linkedin",
    accountHandle: "@tester",
    displayName: "Tester",
    accountId: "member123",
    isActive: true,
    status: "connected",
    publishingSupported: true,
    encryptedAccessToken: encryptSecret("live-access-token"),
    tokenExpiresAt: new Date(Date.now() + 3600_000),
    metadata: authorUrnMetadata("member123"),
    ...overrides,
  } as never;
}

async function run() {
  console.log("▶ LinkedIn production test suite");
  const savedEnv = { ...process.env };
  process.env.LINKEDIN_CLIENT_ID = process.env.LINKEDIN_CLIENT_ID || "test_client_id";
  process.env.LINKEDIN_CLIENT_SECRET = process.env.LINKEDIN_CLIENT_SECRET || "test_client_secret";
  process.env.APP_URL = process.env.APP_URL || "http://localhost:3000";

  // 1. API version default
  assert.strictEqual(LINKEDIN_API_VERSION, "202609", "default API version must be 202609");
  assert.strictEqual(buildLinkedInHeaders("t")["LinkedIn-Version"], "202609");
  assert.strictEqual(buildLinkedInHeaders("t")["X-Restli-Protocol-Version"], "2.0.0");

  // 2. OAuth state: valid, tampered, replay
  const state = createOAuthState(WS, "test-user", "linkedin");
  const first = verifyAndConsumeOAuthState(state);
  assert(first && first.workspaceId === WS, "valid state must verify");
  assert.strictEqual(verifyAndConsumeOAuthState(state), null, "replay must be rejected");
  assert.strictEqual(
    verifyAndConsumeOAuthState(state.slice(0, -4) + "XXXX"),
    null,
    "tampered state must be rejected",
  );

  // 3. Identity: canonical URN, never guessed from client
  assert.strictEqual(buildAuthorUrn("abc123"), "urn:li:person:abc123");
  assert.strictEqual(
    resolveAuthorUrn({ accountId: "abc123", metadata: authorUrnMetadata("abc123") }),
    "urn:li:person:abc123",
  );
  assert.throws(() => resolveAuthorUrn({ metadata: {} }), /reconnect/i);

  // 4. Token service: fresh token — no refresh round-trip
  __clearTokenRefreshState();
  let refreshCalls = 0;
  const noRefreshFetch: typeof fetch = async () => {
    refreshCalls++;
    return Response.json({ access_token: "x", expires_in: 3600, token_type: "Bearer" });
  };
  const fresh = await getValidLinkedInAccessToken(
    { updateSocialAccount: async () => ({}) as never },
    WS,
    mockAccount(),
    { fetchFn: noRefreshFetch },
  );
  assert.strictEqual(fresh.accessToken, "live-access-token");
  assert.strictEqual(fresh.refreshed, false);
  assert.strictEqual(refreshCalls, 0, "fresh tokens must not trigger refresh");

  // 5. Token service: near-expiry refreshes once, coalesces concurrent callers
  __clearTokenRefreshState();
  let upstream = 0;
  const refreshFetch: typeof fetch = async () => {
    upstream++;
    await new Promise((r) => setTimeout(r, 20));
    return Response.json({ access_token: "rotated-token", expires_in: 3600, token_type: "Bearer" });
  };
  const store = new MemoryBackend();
  await store.init();
  const created = await store.createSocialAccount(WS, {
    workspaceId: WS,
    platform: "linkedin",
    accountId: "member123",
    accountHandle: "@tester",
    displayName: "Tester",
    isActive: true,
    status: "connected",
    publishingSupported: true,
    encryptedAccessToken: encryptSecret("old-token"),
    encryptedRefreshToken: encryptSecret("refresh-token"),
    tokenExpiresAt: new Date(Date.now() + 60_000), // inside 5-min window
    metadata: authorUrnMetadata("member123"),
  } as never);
  const [a, b] = await Promise.all([
    getValidLinkedInAccessToken(store, WS, { ...created } as never, { fetchFn: refreshFetch }),
    getValidLinkedInAccessToken(store, WS, { ...created } as never, { fetchFn: refreshFetch }),
  ]);
  assert.strictEqual(a.accessToken, "rotated-token");
  assert.strictEqual(b.accessToken, "rotated-token");
  assert.strictEqual(upstream, 1, "concurrent refreshes must coalesce to one upstream call");

  // 6. Token service: hard-expired without refresh token -> reconnect error
  await assert.rejects(
    getValidLinkedInAccessToken(
      {},
      WS,
      mockAccount({ encryptedRefreshToken: undefined, tokenExpiresAt: new Date(Date.now() - 1000) }),
    ),
    (e: unknown) => e instanceof LinkedInTokenError && (e as LinkedInTokenError).code === "TOKEN_EXPIRED",
  );

  // 7. Publish success: normalized result
  const okFetch: typeof fetch = async (_url, init) => {
    const body = JSON.parse(init?.body as string);
    assert.strictEqual(body.author, "urn:li:person:member123");
    assert.strictEqual(body.lifecycleState, "PUBLISHED");
    return new Response("", { status: 201, headers: { "x-restli-id": "urn:li:share:999" } });
  };
  const pub = new LinkedInPublisher({ fetchFn: okFetch, tokenStore: { updateSocialAccount: async () => undefined } });
  const ok = await pub.publish({
    publicationId: "pub1",
    workspaceId: WS,
    platform: "linkedin",
    content: "A grounded, specific engineering observation worth sharing.",
    account: mockAccount(),
    idempotencyKey: "pub_pub1",
  });
  assert.strictEqual(ok.success, true);
  assert.strictEqual(ok.externalPostId, "urn:li:share:999");
  assert.strictEqual(ok.externalPostUrn, "urn:li:share:999");
  assert.strictEqual(ok.permalink, buildLinkedInPermalink("urn:li:share:999"));
  assert.ok(ok.publishedAt instanceof Date);

  // 8. Duplicate prevention helpers
  assert.strictEqual(isAlreadyConfirmed({ externalPostId: "urn:li:share:999" } as never), true);
  assert.strictEqual(isAlreadyConfirmed({ status: "api_published" } as never), true);
  assert.strictEqual(isAlreadyConfirmed({ status: "scheduled" } as never), false);
  const opPub = { _id: "xyz", metadata: {} } as never;
  assert.strictEqual(ensureOperationId(opPub), getOperationId(opPub));
  assert.strictEqual(getOperationId({ _id: "xyz", metadata: { operationId: "pub_xyz" } }), "pub_xyz");
  assert.strictEqual(classifyTransportOutcome(new Error("fetch failed")), "NEEDS_RECONCILIATION");
  assert.strictEqual(classifyTransportOutcome(new Error("HTTP_400")), "CONFIRMED_FAILURE");

  // 9. Retryable vs non-retryable classification
  assert.deepStrictEqual(
    [classifyLinkedInStatus(429).retryable, classifyLinkedInStatus(503).retryable],
    [true, true],
  );
  assert.deepStrictEqual(
    [classifyLinkedInStatus(400).retryable, classifyLinkedInStatus(403).retryable, classifyLinkedInStatus(401).retryable],
    [false, false, false],
  );
  assert.match(classifyLinkedInStatus(401).userMessage, /reconnect/i);
  assert.ok(!/403/.test(classifyLinkedInStatus(403).userMessage), "no raw codes in UX copy");

  // 10. Publisher maps failures without leaking provider internals
  const badFetch = (status: number): typeof fetch => async () =>
    new Response(JSON.stringify({ message: "provider-internal-detail" }), { status });
  for (const [status, code, retryable] of [[429, "RATE_LIMITED", true], [500, "HTTP_500", true], [400, "HTTP_400", false], [403, "PERMISSION_DENIED", false]] as const) {
    const p = new LinkedInPublisher({ fetchFn: badFetch(status) });
    const r = await p.publish({
      publicationId: "p", workspaceId: WS, platform: "linkedin",
      content: "valid content", account: mockAccount(),
    });
    assert.strictEqual(r.success, false);
    assert.strictEqual(r.errorCode, code, `status ${status}`);
    assert.strictEqual(r.retryable, retryable, `status ${status}`);
    assert.ok(!JSON.stringify(r).includes("provider-internal-detail"), "raw provider errors never surface");
  }

  // 11. Ambiguous transport failure -> reconcile, never silent FAILED
  const flaky: typeof fetch = async () => { throw new TypeError("fetch failed"); };
  const amb = await new LinkedInPublisher({ fetchFn: flaky }).publish({
    publicationId: "p2", workspaceId: WS, platform: "linkedin",
    content: "valid content", account: mockAccount(),
  });
  assert.strictEqual(amb.success, false);
  assert.strictEqual(amb.errorCode, "AMBIGUOUS_PUBLISH");
  assert.strictEqual(amb.retryable, true);

  // 12. Validation: empty, too long, media rejected (P0 text-only)
  const v = new LinkedInPublisher({ fetchFn: okFetch });
  assert.strictEqual((await v.publish({ publicationId: "e", workspaceId: WS, platform: "linkedin", content: "  ", account: mockAccount() })).errorCode, "VALIDATION_FAILED");
  assert.strictEqual((await v.publish({ publicationId: "e", workspaceId: WS, platform: "linkedin", content: "x".repeat(3001), account: mockAccount() })).errorCode, "CONTENT_TOO_LONG");
  const mediaRes = await v.publish({
    publicationId: "e", workspaceId: WS, platform: "linkedin",
    content: "text", account: mockAccount(), media: { items: [{ type: "image", url: "https://x/y.png" }] },
  });
  assert.strictEqual(mediaRes.success, false);
  assert.match(mediaRes.errorCode || "", /MEDIA_NOT_YET_SUPPORTED/);

  // 13. Hashtag gate: 3–5 preferred and ALLOWED, 6+ flagged.
  // The gate permits up to 5 (the product rule is "usually 3–5 highly relevant
  // hashtags"), so asserting that 4 is excessive contradicted the requirement
  // and the gate's own message.
  const fiveTags = "Sharp observation.\n\nDetail.\n\n#a #b #c #d #e";
  const fiveTagsResult = runQualityGate({ text: fiveTags, platform: "linkedin" });
  assert.ok(
    !fiveTagsResult.issues.some((i) => i.code === "excessive-hashtags"),
    "5 hashtags must be allowed",
  );
  const manyTags = runQualityGate({ text: "Sharp observation.\n\nDetail.\n\n#a #b #c #d #e #f", platform: "linkedin" });
  assert.ok(manyTags.issues.some((i) => i.code === "excessive-hashtags"), "6+ hashtags must be flagged");
  const fewTags = runQualityGate({ text: "Sharp observation with specifics.\n\nSecond paragraph with evidence.\n\n#a #b", platform: "linkedin" });
  assert.ok(!fewTags.issues.some((i) => i.code === "excessive-hashtags"));

  // 14. Retry backoff has jitter and dead-letters at max attempts
  const d1 = calculateNextRetry(1, 5, new Date("2026-01-01T00:00:00Z"), 0);
  const d2 = calculateNextRetry(1, 5, new Date("2026-01-01T00:00:00Z"), 1);
  assert.ok(d1.nextRunAt && d2.nextRunAt && d1.delaySeconds !== d2.delaySeconds, "backoff must jitter");
  assert.strictEqual(calculateNextRetry(5, 5).isDeadLetter, true);

  // 15. Research compaction bounds context
  const big = "x".repeat(5000);
  assert.ok(compactResearchText(big).length < big.length);
  assert.strictEqual(compactResearchText("short"), "short");

  console.log("✅ All LinkedIn production tests passed.");
  process.env = savedEnv;
  process.exit(0);
}

run().catch((err) => {
  console.error("❌ LinkedIn production tests failed:", err);
  process.exit(1);
});
