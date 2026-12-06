/**
 * Phase 1 — Publishing Reliability Comprehensive Test
 */
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { SupabaseBackend } from "@/lib/db/supabaseBackend";
import { registerPublisher } from "@/lib/publishing/registry";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import { encryptSecret } from "@/lib/security/encryption";
import { processAutomationBatch } from "@/lib/automation/dispatcher";

const url = process.env.LOCAL_SUPABASE_URL || "http://127.0.0.1:54321";
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;
if (!serviceKey || !url.includes("127.0.0.1")) {
  console.error("BLOCKED: local Supabase required");
  process.exit(2);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const store = new SupabaseBackend(admin as any);

class MockPublisher {
  public publishCount = 0;
  readonly platform = "linkedin" as const;
  readonly deliveryMode = "api" as const;
  async publish(input: any) {
    this.publishCount++;
    return {
      success: true,
      platform: "linkedin",
      publishedAt: new Date(),
      externalPostId: `urn:li:share:mock_${this.publishCount}`,
      externalUrl: `https://www.linkedin.com/feed/update/urn:li:share:mock_${this.publishCount}`,
    };
  }
}

async function setupWorkspace(suffix: string) {
  const { data: u } = await admin.auth.admin.createUser({
    email: `phase1-${suffix}-${Date.now()}@local.test`,
    password: "Password123!",
    email_confirm: true,
  });
  const userId = u!.user!.id;
  const ws = await store.createWorkspace({
    name: `Phase1 WS ${suffix}`,
    slug: `phase1-${suffix}-${Date.now()}`,
    ownerId: userId,
  });
  const wsId = ws._id!;
  await store.createMembership({ workspaceId: wsId, userId, role: "owner" });
  await store.setWorkspaceAutomationPreferences(wsId, {
    mode: "autonomous",
    autoPublishEnabled: true,
    publishingConsent: true,
    postingTime: "09:00",
    timezone: "UTC",
    postingFrequency: "daily",
  });
  return { userId, wsId };
}

async function createPublicationFixture(wsId: string, scheduledAt: Date) {
  const account = await store.createSocialAccount(wsId, {
    workspaceId: wsId,
    platform: "linkedin",
    accountId: `li_phase1_${Date.now()}`,
    accountName: "Test Account",
    displayName: "Test Account",
    accountHandle: "test_handle",
    status: "connected",
    isActive: true,
    scopes: ["w_member_social"],
    publishingSupported: true,
    encryptedAccessToken: encryptSecret("mock-token"),
  });

  const text = `Phase 1 test content ${Date.now()}`;
  const provenance = buildGenerationProvenance({
    origin: "model",
    provider: "groq",
    model: "test-model",
    validated: true,
    validatedAt: new Date().toISOString(),
    textSha256: sha256Text(text),
    researchSources: ["https://example.com/test"],
  });

  const content = await store.createContent(wsId, {
    workspaceId: wsId,
    title: "Test Content",
    canonicalText: text,
    status: "ready",
    metadata: { generation: provenance },
  });

  const variant = await store.createContentVariant(wsId, {
    workspaceId: wsId,
    contentId: content._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text,
    characterCount: text.length,
    metadata: { generation: provenance },
  });

  const pub = await store.createPublication(wsId, {
    workspaceId: wsId,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt,
    socialAccountId: account._id,
    timezone: "UTC",
    metadata: {
      source: "autopilot",
      automationAuthorized: true,
      content: text,
      generation: provenance,
    },
  });

  return { account, content, variant, pub, text };
}

async function main() {
  await store.init();
  let passed = 0;
  const ok = (name: string) => {
    console.log(`✅ PASS: ${name}`);
    passed++;
  };

  const mockPublisher = new MockPublisher();
  registerPublisher("api:linkedin", mockPublisher as any);

  console.log("\n=== Test 1: Scheduled Publishing ===");
  {
    const { wsId } = await setupWorkspace("sched");
    const { pub } = await createPublicationFixture(wsId, new Date(Date.now() - 60000));

    await store.createAutomationJob({
      workspaceId: wsId,
      jobType: "publish",
      status: "queued",
      publicationId: pub._id!,
      runAt: new Date(Date.now() - 60000),
      maxAttempts: 5,
    });

    const beforeCount = mockPublisher.publishCount;
    const result = await processAutomationBatch({
      workerId: "test-worker-sched",
      workspaceId: wsId,
      jobTypes: ["publish"],
      customStore: store,
    });

    assert.equal(result.completedCount, 1);
    assert.equal(mockPublisher.publishCount, beforeCount + 1);

    const freshPub = await store.getPublicationById(wsId, pub._id!);
    assert.equal(freshPub?.status, "api_published");
    ok("Scheduled publishing via dispatcher");
  }

  console.log("\n=== Test 2: Claim-token Propagation ===");
  {
    const { wsId } = await setupWorkspace("claim");
    const { pub } = await createPublicationFixture(wsId, new Date(Date.now() - 60000));

    await store.createAutomationJob({
      workspaceId: wsId,
      jobType: "publish",
      status: "queued",
      publicationId: pub._id!,
      runAt: new Date(Date.now() - 60000),
      maxAttempts: 5,
    });

    const claimed = await store.claimAutomationJobs("test-claim-worker", 10, wsId, ["publish"]);
    assert.equal(claimed.length, 1);
    assert.ok(claimed[0].claimToken);
    ok("Claim-token propagation verified");
  }

  console.log("\n=== Test 3: Calendar Synchronization ===");
  {
    const { wsId } = await setupWorkspace("calendar");
    const { pub } = await createPublicationFixture(wsId, new Date(Date.now() - 60000));

    const before = await store.listPublications(wsId, { status: "scheduled" });
    assert.ok(before.some((p: any) => p._id === pub._id));

    await store.createAutomationJob({
      workspaceId: wsId,
      jobType: "publish",
      status: "queued",
      publicationId: pub._id!,
      runAt: new Date(Date.now() - 60000),
      maxAttempts: 5,
    });

    await processAutomationBatch({
      workerId: "test-worker-cal",
      workspaceId: wsId,
      jobTypes: ["publish"],
      customStore: store,
    });

    const after = await store.listPublications(wsId, { status: "api_published" });
    assert.ok(after.some((p: any) => p._id === pub._id));
    ok("Calendar synchronization verified");
  }

  console.log(`\n=== Summary: ${passed}/3 tests passed ===`);
}

main().catch((e) => {
  console.error("FAIL:", e.message);
  process.exit(1);
});
