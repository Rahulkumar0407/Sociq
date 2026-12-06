/**
 * PART B — Concurrent Publish Now against the ACTUAL route handler, real PostgreSQL.
 *
 * Closes the Phase-1 gap: Kiro's Part A (test-create-job-conflict-pg.ts) covered
 * concurrent createAutomationJob against a processing job at the store layer.
 * This test fires 8 concurrent POSTs at the real handler
 * (app/api/publications/[id]/publish-now/route.ts via its testStore seam) with
 * an existing future-scheduled publish job present, then runs concurrent
 * dispatcher batches. Asserts exactly one external publish.
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-publish-now-concurrent-pg.ts
 */
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  check, cleanupTenants, closePg, connectLinkedIn, connectPg, createTenant,
  purgeAuditTenants, sql, store, summary,
} from "./lib/auditPg";
import { POST as publishNowHandler } from "@/app/api/publications/[id]/publish-now/route";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { registerPublisher } from "@/lib/publishing/registry";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";

class CountingPublisher {
  calls = 0;
  bodies: string[] = [];
  readonly platform = "linkedin" as const;
  readonly deliveryMode = "api" as const;
  async publish(input: any) {
    this.calls++;
    this.bodies.push(String(input.content));
    return {
      success: true, platform: "linkedin", publishedAt: new Date(),
      externalPostId: `urn:li:share:conc_${this.calls}`,
      externalUrl: "https://www.linkedin.com/feed/update/urn:li:share:conc",
      operationId: input.idempotencyKey,
    };
  }
  async verifyCredentials() { return { valid: true }; }
}

async function main() {
  await connectPg();
  await purgeAuditTenants();
  const t = await createTenant("pubnow-conc");
  const publisher = new CountingPublisher();
  registerPublisher("api:linkedin", publisher as never);

  try {
    await store.setWorkspaceAutomationPreferences(t.workspaceId, {
      mode: "autonomous", autoPublishEnabled: true, publishingConsent: true,
      postingTime: "09:00", postingTimes: ["09:00"], timezone: "UTC", postingFrequency: "daily",
    });
    const account = await connectLinkedIn(t, "conc");

    const trendEvidence: any = {
      version: 1, qualified: true, confidence: "high",
      canonicalUrl: "https://example.org/kubernetes/leases",
      primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"],
      evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true },
      trendSignal: { detail: "trend" }, gates: [],
      evidenceExpiresAt: new Date(Date.now() + 86400000).toISOString(),
      assessedAt: new Date().toISOString(),
    };
    const topic = await store.saveTopic(t.workspaceId, {
      workspaceId: t.workspaceId, title: "Lease fencing", titleHash: `th-${Date.now()}`,
      urlHash: `uh-${Date.now()}`, source: "HackerNews",
      url: "https://example.org/kubernetes/leases", status: "ACCEPTED",
      discoveredAt: new Date(), trendEvidence,
    } as never);
    const idea = await store.createContentIdea(t.workspaceId, {
      workspaceId: t.workspaceId, title: "Lease fencing", sourceType: "autopilot", sourceTopicId: topic._id,
    } as never);
    const bodyText = `Concurrent publish-now body ${Date.now()}`;
    const content = await store.createContent(t.workspaceId, {
      workspaceId: t.workspaceId, ideaId: idea._id!, title: "Lease fencing",
      canonicalText: bodyText, status: "ready", metadata: { trendEvidence },
    } as never);
    const variant = await store.createContentVariant(t.workspaceId, {
      workspaceId: t.workspaceId, contentId: content._id!, platform: "linkedin",
      format: "linkedin_post", title: "Lease fencing", text: bodyText,
      characterCount: bodyText.length, metadata: {},
    } as never);
    const provenance = buildGenerationProvenance({
      origin: "model", provider: "groq", model: "mock", validated: true,
      validatedAt: new Date().toISOString(), textSha256: sha256Text(bodyText),
      researchSources: ["https://example.org/kubernetes/leases"],
    });
    await store.updateContent(t.workspaceId, content._id!, { metadata: { generation: provenance, trendEvidence } });

    const futureDate = new Date(Date.now() + 3600000);
    const pub = await store.createPublication(t.workspaceId, {
      workspaceId: t.workspaceId, contentId: content._id!, contentVariantId: variant._id!,
      platform: "linkedin", deliveryMode: "api", status: "scheduled",
      socialAccountId: account._id, scheduledAt: futureDate, timezone: "UTC",
      metadata: { source: "autopilot", automationAuthorized: true, content: bodyText, generation: provenance },
    } as never);
    const pubId = pub._id!;
    const job = await store.createAutomationJob({
      workspaceId: t.workspaceId, jobType: "publish", status: "queued",
      publicationId: pubId, runAt: futureDate, maxAttempts: 5, payload: {},
    } as never);

    await check("8 concurrent Publish Now handler calls: exactly one external publish", async () => {
      const results = await Promise.allSettled(
        Array.from({ length: 8 }, () => {
          const req = new NextRequest(`http://localhost/api/publications/${pubId}/publish-now`, { method: "POST" });
          return publishNowHandler(req, { params: Promise.resolve({ id: pubId }) }, { testWorkspaceId: t.workspaceId, testStore: store });
        }),
      );
      const statuses = results.map((r) => (r.status === "fulfilled" ? r.value.status : `rejected:${String(r.reason).slice(0, 80)}`));
      console.log("  handler statuses:", statuses.join(","));
      assert.equal(publisher.calls, 1, `expected exactly 1 LinkedIn publish call, got ${publisher.calls}`);
      const ok = statuses.filter((s) => s === 200).length;
      assert.equal(ok, 1, `expected exactly one 200 winner, got ${ok}`);
    });

    await check("concurrent dispatcher batches afterwards publish nothing more", async () => {
      await Promise.allSettled([
        processAutomationBatch({ customStore: store, batchSize: 25 }),
        processAutomationBatch({ customStore: store, batchSize: 25 }),
        processAutomationBatch({ customStore: store, batchSize: 25 }),
      ]);
      assert.equal(publisher.calls, 1, `duplicate external publish: calls=${publisher.calls}`);
    });

    await check("publication terminal state consistent (api_published, one external id, job completed)", async () => {
      const rows = await sql<any>(`select status, external_post_id, attempt_count from public.publications where id=$1`, [pubId]);
      assert.equal(rows[0].status, "api_published");
      assert.ok(rows[0].external_post_id, "external_post_id persisted");
      const jrows = await sql<any>(
        `select status, count(*)::int n from public.automation_jobs where workspace_id=$1 and publication_id=$2 group by 1`,
        [t.workspaceId, pubId],
      );
      console.log("  jobs by status:", JSON.stringify(jrows));
      assert.ok(jrows.every((r: any) => r.status === "completed"), "all publish jobs for publication completed");
      void job;
    });

    await check("repeat Publish Now after publish is a no-op (no second external call)", async () => {
      const req = new NextRequest(`http://localhost/api/publications/${pubId}/publish-now`, { method: "POST" });
      const res = await publishNowHandler(req, { params: Promise.resolve({ id: pubId }) }, { testWorkspaceId: t.workspaceId, testStore: store });
      const body = await res.json().catch(() => ({}));
      // Idempotent alreadyPublished 200 (route.ts) is acceptable; a fresh
      // dispatch would show up as a second publisher call.
      assert.ok(res.status === 409 || body.alreadyPublished === true, `expected 409 or alreadyPublished, got ${res.status} ${JSON.stringify(body).slice(0, 160)}`);
      assert.equal(publisher.calls, 1);
    });
  } finally {
    await cleanupTenants([t]);
  }

  console.log(`\nPART B RESULT: ${summary().passed} passed, ${summary().failed} failed`);
  await closePg();
  process.exit(summary().failed ? 1 : 0);
}

main().catch(async (e) => { console.error("FATAL", e); process.exit(1); });
