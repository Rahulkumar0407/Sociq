import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SupabaseBackend } from "@/lib/db/supabaseBackend";
import { registerPublisher } from "@/lib/publishing/registry";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import { encryptSecret } from "@/lib/security/encryption";
import { POST as publishNowHandler } from "@/app/api/publications/[id]/publish-now/route";

const url = process.env.LOCAL_SUPABASE_URL || "http://127.0.0.1:54321";
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!serviceKey || !url.includes("127.0.0.1")) { console.error("BLOCKED"); process.exit(2); }

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const store = new SupabaseBackend(admin as any);

class MockPublisher {
  public publishCount = 0;
  public publishedBodies: string[] = [];
  readonly platform = "linkedin" as const;
  readonly deliveryMode = "api" as const;
  async publish(input: any) {
    this.publishCount++;
    this.publishedBodies.push(input.content);
    return { success: true, platform: "linkedin", publishedAt: new Date(), externalPostId: "urn:li:share:e2e_mock", externalUrl: "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3Ae2e_mock", operationId: input.idempotencyKey };
  }
  async verifyCredentials() { return { valid: true }; }
}

async function main() {
  await store.init();
  const { data: u } = await admin.auth.admin.createUser({ email: `e2e-${Date.now()}@local.test`, password: "Password123!", email_confirm: true });
  const userId = u!.user!.id;
  const ws = await store.createWorkspace({ name: "E2E WS", slug: `e2e-${Date.now()}`, ownerId: userId });
  const wsId = ws._id!;
  await store.createMembership({ workspaceId: wsId, userId, role: "owner" });
  await store.setWorkspaceAutomationPreferences(wsId, { mode: "autonomous", autoPublishEnabled: true, publishingConsent: true, postingTime: "09:00", timezone: "UTC", postingFrequency: "daily" });
  const as = await store.getAgentState(wsId);
  console.log("agentState:", as.automationMode, as.autoPublishEnabled, as.publishingConsent);

  const account = await store.createSocialAccount(wsId, {
    workspaceId: wsId, platform: "linkedin", accountId: "li_e2e", accountName: "E2E User",
    displayName: "E2E User", accountHandle: "e2e_handle",
    status: "connected", isActive: true, scopes: ["w_member_social"], publishingSupported: true,
    encryptedAccessToken: encryptSecret("mock-token"), tokenExpiresAt: new Date(Date.now() + 86400000),
    metadata: { authorUrn: "urn:li:person:li_e2e" },
  });

  const trendEvidence: any = {
    version: 1 as const, qualified: true, confidence: "high" as any, canonicalUrl: "https://github.com/NousResearch/hermes-agent",
    primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"],
    evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true }, trendSignal: { detail: "trend" },
    gates: [], evidenceExpiresAt: new Date(Date.now() + 86400000).toISOString(), assessedAt: new Date().toISOString(),
  };

  const topic = await store.saveTopic(wsId, {
    workspaceId: wsId, title: "Hermes Agent", titleHash: `h-${Date.now()}`, urlHash: `u-${Date.now()}`,
    source: "HackerNews", url: "https://github.com/NousResearch/hermes-agent", status: "ACCEPTED",
    discoveredAt: new Date(), trendEvidence,
  });

  const idea = await store.createContentIdea(wsId, { workspaceId: wsId, title: "Hermes Agent", sourceType: "autopilot", sourceTopicId: topic._id });
  const content = await store.createContent(wsId, { workspaceId: wsId, ideaId: idea._id!, title: "Hermes Agent", canonicalText: "Hermes Agent content", status: "ready", metadata: { trendEvidence } });
  const bodyText = "Hermes Agent published text " + Date.now();
  const variant = await store.createContentVariant(wsId, { workspaceId: wsId, contentId: content._id!, platform: "linkedin", format: "linkedin_post", title: "Hermes", text: bodyText, characterCount: bodyText.length, metadata: {} });

  const provenance = buildGenerationProvenance({ origin: "model", provider: "groq", model: "openai/gpt-oss-120b", validated: true, validatedAt: new Date().toISOString(), textSha256: sha256Text(bodyText), researchSources: ["https://github.com/NousResearch/hermes-agent"] });
  await store.updateContent(wsId, content._id!, { metadata: { generation: provenance, trendEvidence } });

  // Future-scheduled publication
  const futureDate = new Date(Date.now() + 3600000);
  const pub = await store.createPublication(wsId, {
    workspaceId: wsId, contentId: content._id!, contentVariantId: variant._id!, platform: "linkedin",
    deliveryMode: "api", status: "scheduled", socialAccountId: account._id, scheduledAt: futureDate,
    timezone: "UTC", metadata: { source: "autopilot", automationAuthorized: true, content: bodyText, generation: provenance },
  });
  const pubId = pub._id!;

  // Existing queued publishing job (future run_at)
  const existingJob = await store.createAutomationJob({ workspaceId: wsId, jobType: "publish", status: "queued", publicationId: pubId, runAt: futureDate, maxAttempts: 5, payload: {} });

  // Unrelated queued job
  const unrelatedVariant = await store.createContentVariant(wsId, { workspaceId: wsId, contentId: content._id!, platform: "linkedin", format: "linkedin_post", title: "Unrelated", text: "Unrelated text", characterCount: 14, metadata: {} });
  const unrelatedDate = new Date(futureDate.getTime() + 3600000);
  const unrelatedPub = await store.createPublication(wsId, { workspaceId: wsId, contentId: content._id!, contentVariantId: unrelatedVariant._id!, platform: "linkedin", deliveryMode: "api", status: "scheduled", socialAccountId: account._id, scheduledAt: unrelatedDate, timezone: "UTC", metadata: { source: "autopilot" } });
  const unrelatedJob = await store.createAutomationJob({ workspaceId: wsId, jobType: "publish", status: "queued", publicationId: unrelatedPub._id!, runAt: unrelatedDate, maxAttempts: 5, payload: {} });

  const mockPublisher = new MockPublisher();
  registerPublisher("api:linkedin", mockPublisher as any);

  // Invoke Publish Now
  const req = new NextRequest(`http://localhost/api/publications/${pubId}/publish-now`, { method: "POST" });
  const res = await publishNowHandler(req, { params: Promise.resolve({ id: pubId }) }, { testWorkspaceId: wsId, testStore: store });
  const data = await res.json();
  console.log("FULL_RESPONSE:", JSON.stringify(data));
  console.log("Response:", res.status, JSON.stringify(data).slice(0, 300));

  // Assertions
  assert.equal(mockPublisher.publishCount, 1, "Exactly one LinkedIn POST");
  const freshPub = await store.getPublicationById(wsId, pubId);
  assert.equal(freshPub?.status, "api_published", "Publication status = api_published");
  assert.ok(freshPub?.externalPostId, "External post ID persisted");
  assert.equal(freshPub?.attemptCount, 1, "Attempt count = 1");

  const freshJob = await store.getAutomationJob(wsId, existingJob._id!);
  // The job may be the reused one; check a publish job completed
  const jobs = await store.listAutomationJobs(wsId);
  const completedJobs = jobs.filter((j: any) => j.status === "completed" && j.publicationId === pubId);
  assert.ok(completedJobs.length >= 1, "Job completed for publication");
  const completedJob = completedJobs[0];
  assert.equal(completedJob.attempts, 1, "Job attempts = 1");

  // Unrelated job untouched
  const unrelatedJobAfter = await store.getAutomationJob(wsId, unrelatedJob._id!);
  assert.equal(unrelatedJobAfter?.status, "queued", "Unrelated job remains queued");

  // Calendar reflects published status
  const pubs = await store.listPublications(wsId, { status: "api_published" });
  assert.ok(pubs.some((p: any) => p._id === pubId), "Calendar shows published");

  // Concurrent repeat
  const req2 = new NextRequest(`http://localhost/api/publications/${pubId}/publish-now`, { method: "POST" });
  const res2 = await publishNowHandler(req2, { params: Promise.resolve({ id: pubId }) }, { testWorkspaceId: wsId, testStore: store });
  const data2 = await res2.json();
  console.log("Repeat response:", res2.status, data2.alreadyPublished || data2.code);
  assert.equal(mockPublisher.publishCount, 1, "No duplicate publish on repeat");

  console.log("\nALL E2E ASSERTIONS PASSED");
  console.log("publishCount =", mockPublisher.publishCount);
}

main().catch(e => { console.error("FAIL:", e.message, e.stack); process.exit(1); });