import assert from "node:assert/strict";
import { resolveCountryIso3 } from "../lib/analytics/countryIso";
import { fetchGa4Report, type Ga4ClientLike } from "../lib/analytics/ga4";
import {
  sanitizePublicationMetadata,
  canManagePublications,
} from "../lib/publication/permissions";
import {
  MemoryBackend,
} from "../lib/db/memoryStore";
import { buildGenerationProvenance, sha256Text } from "../lib/generation/provenance";
import { processAutomationBatch } from "../lib/automation/dispatcher";
import { createOAuthState, verifyOAuthState } from "../lib/social/oauth/state";
import { encryptSecret } from "../lib/security/encryption";
import { sanitizeSafeRelativeRedirect } from "../lib/security/redirect";
import { resolveControlledCronWorkspaceScope } from "../lib/security/cronScope";

async function runTests() {
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    try {
      await fn();
      console.log(`  PASS  ${name}`);
      passed++;
    } catch (err) {
      console.error(`  FAIL  ${name}:`, err);
      process.exitCode = 1;
    }
  };

  console.log("=== Security & Analytics Regression Suite ===");

  await test("1. Country ISO-3 normalization resolves ISO-2, aliases, and unknown locations", () => {
    assert.equal(resolveCountryIso3("US", "United States"), "USA");
    assert.equal(resolveCountryIso3("GB", "United Kingdom"), "GBR");
    assert.equal(resolveCountryIso3(undefined, "United States of America"), "USA");
    assert.equal(resolveCountryIso3(undefined, "Russia"), "RUS");
    assert.equal(resolveCountryIso3(undefined, "South Korea"), "KOR");
    assert.equal(resolveCountryIso3("IN", "India"), "IND");
    assert.equal(resolveCountryIso3("(not set)", "(not set)"), "");
    assert.equal(resolveCountryIso3("", ""), "");
  });

  await test("2. GA4 analytics distinguishes zero traffic, suppressed low-volume, unknown locations, and reportable traffic", async () => {
    // 2a. Zero traffic
    const zeroClient: Ga4ClientLike = {
      runReport: async () => [{ rows: [] }] as any,
    };
    const zeroRes = await fetchGa4Report("30d", {
      client: zeroClient,
      propertyId: "123456",
      minCountryPageViews: 3,
      now: new Date("2026-12-03T00:00:00Z"),
    });
    assert.equal(zeroRes.status, "zero_traffic");
    assert.equal(zeroRes.totals.pageViews, 0);
    assert.equal(zeroRes.countries.length, 0);

    // 2b. Low-volume production repro (5 pageViews, 2 activeUsers across 2 countries -> suppressed, no country names leaked)
    let callIdx = 0;
    const lowVolClient: Ga4ClientLike = {
      runReport: async () => {
        callIdx++;
        if (callIdx === 1) {
          return [{
            rows: [
              { dimensionValues: [{ value: "United States" }, { value: "US" }], metricValues: [{ value: "3" }, { value: "1" }, { value: "1" }] },
              { dimensionValues: [{ value: "India" }, { value: "IN" }], metricValues: [{ value: "1" }, { value: "1" }, { value: "1" }] },
              { dimensionValues: [{ value: "(not set)" }, { value: "(not set)" }], metricValues: [{ value: "1" }, { value: "1" }, { value: "1" }] },
            ],
          }] as any;
        }
        if (callIdx === 2) {
          return [{ rows: [{ metricValues: [{ value: "5" }, { value: "2" }, { value: "2" }] }] }] as any;
        }
        return [{ rows: [] }] as any;
      },
    };
    const lowRes = await fetchGa4Report("30d", {
      client: lowVolClient,
      propertyId: "123456",
      minCountryPageViews: 5,
      now: new Date("2026-12-03T00:00:00Z"),
    });
    assert.equal(lowRes.status, "suppressed_low_volume");
    assert.equal(lowRes.countries.length, 0);
    assert.equal(lowRes.suppressedSummary.countryCount, 2);
    assert.equal(lowRes.suppressedSummary.pageViews, 4);
    assert.equal(lowRes.unknownLocations.pageViews, 1);

    // 2c. Reportable traffic (countries >= threshold get normalized iso3)
    let callIdx2 = 0;
    const reportableClient: Ga4ClientLike = {
      runReport: async () => {
        callIdx2++;
        if (callIdx2 === 1) {
          return [{
            rows: [
              { dimensionValues: [{ value: "United States" }, { value: "US" }], metricValues: [{ value: "30" }, { value: "10" }, { value: "12" }] },
              { dimensionValues: [{ value: "Germany" }, { value: "DE" }], metricValues: [{ value: "12" }, { value: "5" }, { value: "6" }] },
            ],
          }] as any;
        }
        if (callIdx2 === 2) {
          return [{ rows: [{ metricValues: [{ value: "42" }, { value: "15" }, { value: "18" }] }] }] as any;
        }
        return [{ rows: [] }] as any;
      },
    };
    const repRes = await fetchGa4Report("30d", {
      client: reportableClient,
      propertyId: "123456",
      minCountryPageViews: 3,
      now: new Date("2026-12-03T00:00:00Z"),
    });
    assert.equal(repRes.status, "reportable");
    assert.equal(repRes.countries.length, 2);
    assert.equal(repRes.countries[0].iso3, "USA");
    assert.equal(repRes.countries[1].iso3, "DEU");
  });

  await test("3. Server metadata keys cannot be forged on publication create or update", () => {
    const forged = sanitizePublicationMetadata({
      customEditedText: "ok",
      automationAuthorized: true,
      manualOverride: { userId: "attacker" },
      publishingJobId: "job-1",
      publishingClaimToken: "tok-1",
      externalAttemptId: "ext-1",
      externalTransmissionStartedAt: "2026-01-01T00:00:00Z",
      origin: "system",
      verified: true,
      source: "cron",
    });
    assert.equal(forged.customEditedText, "ok");
    assert.equal(forged.automationAuthorized, undefined);
    assert.equal(forged.manualOverride, undefined);
    assert.equal(forged.publishingJobId, undefined);
    assert.equal(forged.publishingClaimToken, undefined);
    assert.equal(forged.externalAttemptId, undefined);
    assert.equal(forged.origin, undefined);
    assert.equal(forged.verified, undefined);
  });

  await test("4. Role permission helper rejects viewer and allows editor/admin/owner", () => {
    assert.equal(canManagePublications("viewer"), false);
    assert.equal(canManagePublications("editor"), true);
    assert.equal(canManagePublications("admin"), true);
    assert.equal(canManagePublications("owner"), true);
  });

  await test("5. OAuth state token + durable nonce prevents replay attacks", async () => {
    process.env.SOCIQ_ENCRYPTION_KEY = process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const store = new MemoryBackend();
    await store.init();

    const stateStr = createOAuthState("ws-1", "usr-1", "linkedin", "/dashboard?tab=settings");
    const verified = verifyOAuthState(stateStr);
    assert.ok(verified);
    assert.equal(verified.workspaceId, "ws-1");
    assert.equal(verified.userId, "usr-1");
    assert.equal(verified.platform, "linkedin");

    await store.recordOAuthStateNonce({
      nonce: verified.nonce,
      workspaceId: verified.workspaceId,
      userId: verified.userId,
      platform: verified.platform,
      expiresAt: new Date(Date.now() + 600_000),
    });

    const firstConsume = await store.consumeOAuthStateNonce({
      nonce: verified.nonce,
      workspaceId: verified.workspaceId,
      userId: verified.userId,
      platform: verified.platform,
    });
    assert.equal(firstConsume, true);

    const replayConsume = await store.consumeOAuthStateNonce({
      nonce: verified.nonce,
      workspaceId: verified.workspaceId,
      userId: verified.userId,
      platform: verified.platform,
    });
    assert.equal(replayConsume, false);
  });

  await test("6. Editorial override is invalidated if publication text changes after override", async () => {
    const store = new MemoryBackend();
    await store.init();
    const ws = await store.createWorkspace({ name: "Override WS", slug: "override-ws", ownerId: "user-1" });
    const wsId = ws._id!;

    await store.createSocialAccount(wsId, {
      workspaceId: wsId,
      platform: "linkedin",
      accountHandle: "@override-test",
      accountId: "123",
      platformAccountId: "urn:li:person:123",
      encryptedAccessToken: encryptSecret("dummy-token"),
      isActive: true,
      status: "connected",
      publishingSupported: true,
    } as any);

    const content = await store.createContent(wsId, {
      workspaceId: wsId,
      topicTitle: "Blocked topic",
      sourceText: "Draft",
      status: "needs-review",
      metadata: {
        finalValidation: { blocked: true, blockingCodes: ["unsupported_claims"] },
        generation: buildGenerationProvenance({
          origin: "model",
          validated: true,
          textSha256: sha256Text("Edited after override!"),
          researchSources: ["https://example.com/research"],
        }),
      },
    } as any);

    const variant = await store.createContentVariant(wsId, {
      workspaceId: wsId,
      contentId: content._id!,
      platform: "linkedin",
      text: "Original flagged text",
      status: "draft",
    } as any);

    const pub = await store.createPublication(wsId, {
      workspaceId: wsId,
      contentId: content._id!,
      contentVariantId: variant._id!,
      platform: "linkedin",
      deliveryMode: "api",
      status: "scheduled",
      scheduledAt: new Date(Date.now() - 1000),
      metadata: {
        customEditedText: "Edited after override!",
        manualOverride: {
          userId: "user-1",
          timestamp: new Date().toISOString(),
          contentHash: sha256Text("Original flagged text"),
          findings: ["unsupported_claims"],
          acknowledgement: "I have reviewed the flagged claims and accept responsibility for publishing this content.",
        },
      },
    } as any);

    await store.createAutomationJob({
      workspaceId: wsId,
      jobType: "publish",
      status: "queued",
      publicationId: pub._id!,
      runAt: new Date(Date.now() - 1000),
    } as any);

    await processAutomationBatch({
      workspaceId: wsId,
      batchSize: 5,
      customStore: store,
      jobTypes: ["publish"],
    });
    const afterPub = await store.getPublicationById(wsId, pub._id!);
    assert.equal(afterPub?.status, "failed");
    assert.match(afterPub?.errorMessage || "", /BLOCKED_CONTENT/);
  });

  await test("7. Redirect sanitizer blocks protocol-relative, backslash, and encoded open-redirect bypasses", () => {
    assert.equal(sanitizeSafeRelativeRedirect("/dashboard?tab=settings#slots"), "/dashboard?tab=settings#slots");
    assert.equal(sanitizeSafeRelativeRedirect("//evil.com"), "/dashboard");
    assert.equal(sanitizeSafeRelativeRedirect("/\\evil.com"), "/dashboard");
    assert.equal(sanitizeSafeRelativeRedirect("/%2fevil.com"), "/dashboard");
    assert.equal(sanitizeSafeRelativeRedirect("/%5cevil.com"), "/dashboard");
    assert.equal(sanitizeSafeRelativeRedirect("https://evil.com/phish"), "/dashboard");
    assert.equal(sanitizeSafeRelativeRedirect("/dashboard\nLocation: https://evil.com"), "/dashboard");
  });

  await test("8. Controlled cron workspace scope fails closed when CONTROLLED_ACCEPTANCE_WORKSPACE_ID is set", () => {
    const targetWs = "11111111-1111-4111-8111-111111111111";
    const otherWs = "22222222-2222-4222-8222-222222222222";
    const env = { CONTROLLED_ACCEPTANCE_WORKSPACE_ID: targetWs };

    const missing = resolveControlledCronWorkspaceScope(undefined, env);
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.equal(missing.status, 403);

    const mismatch = resolveControlledCronWorkspaceScope(otherWs, env);
    assert.equal(mismatch.ok, false);
    if (!mismatch.ok) assert.equal(mismatch.status, 403);

    const badUuid = resolveControlledCronWorkspaceScope("not-a-uuid", env);
    assert.equal(badUuid.ok, false);
    if (!badUuid.ok) assert.equal(badUuid.status, 400);

    const badEnv = resolveControlledCronWorkspaceScope(targetWs, { CONTROLLED_ACCEPTANCE_WORKSPACE_ID: "bad" });
    assert.equal(badEnv.ok, false);
    if (!badEnv.ok) assert.equal(badEnv.status, 403);

    const exact = resolveControlledCronWorkspaceScope(targetWs, env);
    assert.equal(exact.ok, true);
    if (exact.ok) {
      assert.equal(exact.controlledMode, true);
      assert.equal(exact.workspaceId, targetWs);
    }
  });

  console.log(`\n${passed} tests passed.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
