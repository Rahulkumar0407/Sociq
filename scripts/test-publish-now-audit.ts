import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { registerPublisher } from "@/lib/publishing/registry";
import { LinkedInPublisher } from "@/lib/publishing/linkedin";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import { encryptSecret } from "@/lib/security/encryption";
import { POST as publishNowHandler } from "@/app/api/publications/[id]/publish-now/route";
import type { IPublication } from "@/lib/types";

const testWorkspaceA = "ws_audit_a";
const testWorkspaceB = "ws_audit_b";

class MockTestSuccessPublisher {
  readonly platform = "linkedin" as const;
  readonly deliveryMode = "api" as const;
  public publishCount = 0;
  public publishedBodies: string[] = [];

  async publish(input: any) {
    this.publishCount++;
    this.publishedBodies.push(input.content);
    return {
      success: true,
      platform: "linkedin",
      publishedAt: new Date(),
      externalPostId: "urn:li:share:test_mock_12345",
      externalUrl: "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3Atest_mock_12345",
      operationId: input.idempotencyKey,
    };
  }

  async verifyCredentials() {
    return { valid: true };
  }
}

async function runAuditTests(): Promise<void> {
  console.log("==================================================================");
  console.log("🧪 SOCIQ — POST /api/publications/[id]/publish-now Safety & Audit");
  console.log("==================================================================");

  const mockPublisher = new MockTestSuccessPublisher();
  registerPublisher("api:linkedin", mockPublisher as any);

  try {
    const store = new MemoryBackend();
    await store.init();

    // 1. Setup active LinkedIn account for Workspace A
    const accountA = await store.createSocialAccount(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      platform: "linkedin",
      accountId: "audit_li_member_123",
      accountName: "Audit Test User",
      displayName: "Audit User",
      accountHandle: "audit_handle",
      status: "connected",
      isActive: true,
      scopes: ["w_member_social", "openid", "profile"],
      publishingSupported: true,
      encryptedAccessToken: encryptSecret("mock-access-token"),
      tokenExpiresAt: new Date(Date.now() + 86400000 * 30),
      metadata: {
        authorUrn: "urn:li:person:audit_li_member_123",
      },
    });

    // -------------------------------------------------------------------------
    // TEST 1: Ineligible deterministic template fallback content is rejected
    // and left completely UNCHANGED in the store (no deliveryMode or status flip).
    // -------------------------------------------------------------------------
    const fallbackText = "Deterministic template fallback body text for preview testing.";
    const fallbackProvenance = buildGenerationProvenance({
      origin: "deterministic",
      fallbackOrigin: "deterministic",
      diagnosticCode: "PROVIDER_RATE_LIMITED",
      fallbackReason: "Model was rate limited so fallback was used",
      validated: false,
      textSha256: sha256Text(fallbackText),
    });

    const fallbackVariant = await store.createContentVariant(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentId: "cnt_fallback_1",
      platform: "linkedin",
      format: "linkedin_post",
      text: fallbackText,
      characterCount: fallbackText.length,
      metadata: {
        generation: fallbackProvenance,
      },
    });

    const fallbackPub = await store.createPublication(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentVariantId: fallbackVariant._id!,
      platform: "linkedin",
      deliveryMode: "assisted",
      status: "ready_to_publish",
      socialAccountId: accountA._id!,
      scheduledAt: new Date(Date.now() - 60000),
    });

    const req1 = new NextRequest("http://localhost:3000/api/publications/" + fallbackPub._id! + "/publish-now", {
      method: "POST",
    });
    const res1 = await publishNowHandler(
      req1,
      { params: Promise.resolve({ id: fallbackPub._id! }) },
      { testWorkspaceId: testWorkspaceA, testStore: store },
    );
    const json1 = await res1.json();

    assert.equal(res1.status, 400, "Must return HTTP 400 for deterministic fallback content");
    assert.equal(json1.code, "DETERMINISTIC_CONTENT", "Must flag code DETERMINISTIC_CONTENT");

    // CRITICAL REQUIREMENT: Verify publication was NOT mutated in the store!
    const reloadedFallbackPub = await store.getPublicationById(testWorkspaceA, fallbackPub._id!);
    assert.equal(reloadedFallbackPub?.deliveryMode, "assisted", "Delivery mode must remain 'assisted'");
    assert.equal(reloadedFallbackPub?.status, "ready_to_publish", "Status must remain 'ready_to_publish'");
    console.log("  ✓ 1. Ineligible deterministic fallback content rejected (400) and state left completely unchanged");

    // -------------------------------------------------------------------------
    // TEST 2: Cross-tenant isolation — User in Workspace B cannot publish Workspace A publication
    // -------------------------------------------------------------------------
    const req2 = new NextRequest("http://localhost:3000/api/publications/" + fallbackPub._id! + "/publish-now", {
      method: "POST",
    });
    const res2 = await publishNowHandler(
      req2,
      { params: Promise.resolve({ id: fallbackPub._id! }) },
      { testWorkspaceId: testWorkspaceB, testStore: store },
    );
    assert.equal(res2.status, 404, "Must deny cross-tenant publication lookup with HTTP 404");
    console.log("  ✓ 2. Cross-tenant request denied (404) with tenant boundary strictly enforced");

    // -------------------------------------------------------------------------
    // TEST 3: Genuinely model-generated eligible post publishes cleanly
    // -------------------------------------------------------------------------
    const modelText =
      "Autonomous cloud architectures require deterministic boundaries. Here is why server-side verification guarantees consistency across multi-tenant dispatchers.";
    const modelProvenance = buildGenerationProvenance({
      origin: "model",
      provider: "groq",
      model: "mimo-v2.6-flash-free",
      validated: true,
      validatedAt: new Date().toISOString(),
      textSha256: sha256Text(modelText),
      validator: "final-validator",
      researchSources: ["https://example.com/source"],
    });

    const modelVariant = await store.createContentVariant(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentId: "cnt_model_1",
      platform: "linkedin",
      format: "linkedin_post",
      text: modelText,
      characterCount: modelText.length,
      metadata: {
        generation: modelProvenance,
      },
    });

    const eligiblePub = await store.createPublication(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentVariantId: modelVariant._id!,
      platform: "linkedin",
      deliveryMode: "assisted",
      status: "ready_to_publish",
      socialAccountId: accountA._id!,
      scheduledAt: new Date(Date.now() - 60000),
    });

    const req3 = new NextRequest("http://localhost:3000/api/publications/" + eligiblePub._id! + "/publish-now", {
      method: "POST",
    });
    const res3 = await publishNowHandler(
      req3,
      { params: Promise.resolve({ id: eligiblePub._id! }) },
      { testWorkspaceId: testWorkspaceA, testStore: store },
    );
    const json3 = await res3.json();

    assert.equal(res3.status, 200, "Must return HTTP 200 for eligible model-generated content");
    assert.equal(json3.success, true);
    assert.equal(json3.publication.status, "api_published");
    assert.ok(json3.externalUrl, "Must return external post URL");
    assert.equal(
      mockPublisher.publishedBodies.at(-1),
      modelText,
      "The publisher must receive the exact body that passed eligibility",
    );
    assert.equal(
      json3.publication.metadata.customEditedText,
      modelText,
      "The exact dispatched body must be persisted on the publication",
    );
    console.log("  ✓ 3. Verified model-generated post passes all safety gates and publishes immediately");

    // -------------------------------------------------------------------------
    // TEST 4: An edit to validated model text is rechecked and rejected before
    // any publication mutation or dispatch.
    // -------------------------------------------------------------------------
    const changedModelVariant = await store.createContentVariant(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentId: "cnt_model_edited",
      platform: "linkedin",
      format: "linkedin_post",
      text: modelText,
      characterCount: modelText.length,
      metadata: { generation: modelProvenance },
    });
    const changedModelPub = await store.createPublication(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentVariantId: changedModelVariant._id!,
      platform: "linkedin",
      deliveryMode: "assisted",
      status: "ready_to_publish",
      socialAccountId: accountA._id!,
      metadata: { customEditedText: `${modelText} Edited after final validation.` },
    });
    const beforeChangedModelCount = mockPublisher.publishCount;
    const changedModelRes = await publishNowHandler(
      new NextRequest("http://localhost:3000/api/publications/" + changedModelPub._id! + "/publish-now", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: changedModelPub._id! }) },
      { testWorkspaceId: testWorkspaceA, testStore: store },
    );
    const changedModelJson = await changedModelRes.json();
    const unchangedModelPub = await store.getPublicationById(testWorkspaceA, changedModelPub._id!);
    assert.equal(changedModelRes.status, 400);
    assert.equal(changedModelJson.code, "FINAL_VALIDATION_STALE");
    assert.equal(unchangedModelPub?.deliveryMode, "assisted");
    assert.equal(unchangedModelPub?.status, "ready_to_publish");
    assert.equal(mockPublisher.publishCount, beforeChangedModelCount);
    console.log("  ✓ 4. Edited model body is revalidated and rejected without mutation");

    // -------------------------------------------------------------------------
    // TEST 5: An approved user edit is preserved byte-for-byte through the
    // claim, persistence, and publisher call.
    // -------------------------------------------------------------------------
    const userText = "User-authored post body with exact spacing.\n\n";
    const userVariant = await store.createContentVariant(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentId: "cnt_user_edit_1",
      platform: "linkedin",
      format: "linkedin_post",
      text: "Original user-authored variant.",
      characterCount: "Original user-authored variant.".length,
      metadata: {
        generation: buildGenerationProvenance({
          origin: "user-edit",
          textSha256: sha256Text("Original user-authored variant."),
        }),
      },
    });
    const userPub = await store.createPublication(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentVariantId: userVariant._id!,
      platform: "linkedin",
      deliveryMode: "assisted",
      status: "ready_to_publish",
      socialAccountId: accountA._id!,
      metadata: { customEditedText: userText },
    });
    const userRes = await publishNowHandler(
      new NextRequest("http://localhost:3000/api/publications/" + userPub._id! + "/publish-now", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: userPub._id! }) },
      { testWorkspaceId: testWorkspaceA, testStore: store },
    );
    const userJson = await userRes.json();
    assert.equal(userRes.status, 200);
    assert.equal(mockPublisher.publishedBodies.at(-1), userText);
    assert.equal(userJson.publication.metadata.customEditedText, userText);
    console.log("  ✓ 5. Exact user-edited body is the body sent and persisted");

    // -------------------------------------------------------------------------
    // TEST 6: Concurrent duplicate requests produce at most one publisher call.
    // -------------------------------------------------------------------------
    const concurrentText = "A different user-authored post body for concurrent dispatch.\n\n";
    const concurrentPub = await store.createPublication(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentVariantId: userVariant._id!,
      platform: "linkedin",
      deliveryMode: "assisted",
      status: "ready_to_publish",
      socialAccountId: accountA._id!,
      metadata: { customEditedText: concurrentText },
    });
    const beforeConcurrentCount = mockPublisher.publishCount;
    const concurrentResponses = await Promise.all(
      [1, 2].map(() =>
        publishNowHandler(
          new NextRequest("http://localhost:3000/api/publications/" + concurrentPub._id! + "/publish-now", {
            method: "POST",
          }),
          { params: Promise.resolve({ id: concurrentPub._id! }) },
          { testWorkspaceId: testWorkspaceA, testStore: store },
        ),
      ),
    );
    const concurrentPayloads = await Promise.all(
      concurrentResponses.map((response) => response.json()),
    );
    assert.ok(concurrentResponses.every((response) => [200, 409].includes(response.status)));
    assert.equal(
      mockPublisher.publishCount - beforeConcurrentCount,
      1,
      "Only the request that wins the atomic claim may dispatch",
    );
    assert.ok(
      concurrentPayloads.some((payload) => payload.success === true),
      "The winning request or its duplicate must observe the successful publication",
    );
    console.log("  ✓ 6. Concurrent duplicate requests result in exactly one mock publisher call");

    // -------------------------------------------------------------------------
    // TEST 7: Idempotency & In-flight duplicate guards
    // -------------------------------------------------------------------------
    // Duplicate click on already published post:
    const initialPublishCount = mockPublisher.publishCount;
    const req4a = new NextRequest("http://localhost:3000/api/publications/" + eligiblePub._id! + "/publish-now", {
      method: "POST",
    });
    const res4a = await publishNowHandler(
      req4a,
      { params: Promise.resolve({ id: eligiblePub._id! }) },
      { testWorkspaceId: testWorkspaceA, testStore: store },
    );
    const json4a = await res4a.json();
    assert.equal(res4a.status, 200);
    assert.equal(json4a.alreadyPublished, true, "Must flag alreadyPublished: true");
    assert.equal(mockPublisher.publishCount, initialPublishCount, "Must not trigger publisher again");

    // In-flight guard: If post is currently 'publishing', must return 409
    const inFlightPub = await store.createPublication(testWorkspaceA, {
      workspaceId: testWorkspaceA,
      contentVariantId: modelVariant._id!,
      platform: "linkedin",
      deliveryMode: "api",
      status: "publishing",
      socialAccountId: accountA._id!,
      scheduledAt: new Date(),
    });

    const req4b = new NextRequest("http://localhost:3000/api/publications/" + inFlightPub._id! + "/publish-now", {
      method: "POST",
    });
    const res4b = await publishNowHandler(
      req4b,
      { params: Promise.resolve({ id: inFlightPub._id! }) },
      { testWorkspaceId: testWorkspaceA, testStore: store },
    );
    assert.equal(res4b.status, 409, "Must return HTTP 409 for active in-flight dispatch");
    console.log("  ✓ 7. Idempotency guards prevent duplicate sends (already published returns 200, in-flight returns 409)");

    // -------------------------------------------------------------------------
    // TEST 8: Internal store/dispatch errors are not reflected to callers.
    // -------------------------------------------------------------------------
    const secretError = "provider access token should never be returned";
    const failingStore = {
      init: async () => {},
      getPublicationById: async () => {
        throw new Error(secretError);
      },
    };
    const sanitizedRes = await publishNowHandler(
      new NextRequest("http://localhost:3000/api/publications/fake/publish-now", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "fake" }) },
      { testWorkspaceId: testWorkspaceA, testStore: failingStore },
    );
    const sanitizedJson = await sanitizedRes.json();
    assert.equal(sanitizedRes.status, 500);
    assert.equal(sanitizedJson.code, "INTERNAL_ERROR");
    assert.ok(!JSON.stringify(sanitizedJson).includes(secretError));
    console.log("  ✓ 8. Internal errors are sanitized from the API response");

    console.log("==================================================================");
    console.log("RESULT: 8 passed, 0 failed — All audit criteria strictly verified!");
    console.log("==================================================================");
  } finally {
    // Restore default publisher
    registerPublisher("api:linkedin", new LinkedInPublisher());
  }
}

runAuditTests().catch((err) => {
  console.error("Audit test failure:", err);
  process.exit(1);
});
