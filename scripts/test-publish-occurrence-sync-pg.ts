/**
 * Production regression — occurrence status synchronization, actual publish
 * route vs disposable PostgreSQL (mocked LinkedIn publisher).
 *
 * Production incident: publication api_published (1 attempt, job completed)
 * while its occurrence remained `scheduled` forever despite correct
 * forward+reverse links. The success path never wrote occurrence status.
 *
 * Phase 1: scheduled publication + linked occurrence + due job, invoked via
 * GET /api/cron/publish (actual route handler) -> publication api_published,
 * occurrence "published", exactly 1 external call.
 * Phase 2 (recovery): occurrence reset to `scheduled`, fresh job enqueued,
 * route invoked again -> occurrence "published", still 1 external call
 * (already-confirmed reconciliation, no re-send).
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-publish-occurrence-sync-pg.ts
 */
import { NextRequest } from "next/server";
import { check, cleanupTenants, closePg, connectLinkedIn, connectPg, createTenant, purgeAuditTenants, sql, store, summary } from "./lib/auditPg";
import { GET as cronPublishHandler } from "@/app/api/cron/publish/route";
import { registerPublisher } from "@/lib/publishing/registry";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import { LinkedInPublisher } from "@/lib/publishing/linkedin";
import assert from "node:assert/strict";

// Real LinkedInPublisher with injected capture fetch: assertions below inspect
// the ACTUAL final outgoing HTTP payload body (JSON commentary), not a double.
const capturedPosts: Array<{ url: string; commentary: string }> = [];
async function captureFetch(url: any, init?: any) {
  const u = String(url);
  if (init?.method === "POST") {
    const body = JSON.parse(String(init.body ?? "{}"));
    capturedPosts.push({ url: u, commentary: String(body.commentary ?? "") });
    return new Response("", { status: 201, headers: { "x-restli-id": `urn:li:share:sync_${capturedPosts.length}` } });
  }
  return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
}

async function invokeRoute(wsId: string) {
  const req = new NextRequest(`http://localhost/api/cron/publish?workspaceId=${wsId}`, { headers: { "x-cron-secret": "probe-secret" } });
  return cronPublishHandler(req);
}

async function main() {
  await connectPg(); await purgeAuditTenants();
  process.env.CRON_SECRET = "probe-secret";
  registerPublisher("api:linkedin", new LinkedInPublisher({ apiBaseUrl: "https://mock.linkedin.local", fetchFn: captureFetch as never }) as never);
  const t = await createTenant("occ-sync-probe");
  try {
    await store.setWorkspaceAutomationPreferences(t.workspaceId, {
      mode: "autonomous", autoPublishEnabled: true, publishingConsent: true,
      postingTimes: ["09:00"], timezone: "UTC", postingFrequency: "daily",
    });
    await store.syncScheduleSlots(t.workspaceId, { times: ["09:00"], frequency: "daily", enabled: true });
    const account = await connectLinkedIn(t, "syncprobe");
    const slots = await store.listScheduleSlots(t.workspaceId);
    const slot = slots[0];

    const trendEvidence: any = {
      version: 1, qualified: true, confidence: "high", canonicalUrl: "https://example.org/sync",
      primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"],
      evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true },
      trendSignal: { detail: "t" }, gates: [],
      evidenceExpiresAt: new Date(Date.now() + 86400000).toISOString(), assessedAt: new Date().toISOString(),
    };
    const topic = await store.saveTopic(t.workspaceId, {
      workspaceId: t.workspaceId, title: "Lease fencing", titleHash: `th-sync-${Date.now()}`, urlHash: `uh-sync-${Date.now()}`,
      source: "HackerNews", url: "https://example.org/sync", status: "ACCEPTED", discoveredAt: new Date(), trendEvidence,
    } as never);
    const idea = await store.createContentIdea(t.workspaceId, { workspaceId: t.workspaceId, title: "Lease fencing", sourceType: "autopilot", sourceTopicId: topic._id } as never);
    const bodyText = `Occurrence sync body (v1) ${Date.now()}\n\n#LeaseFencing #SyncTest`;
    const content = await store.createContent(t.workspaceId, {
      workspaceId: t.workspaceId, ideaId: idea._id!, title: "Lease fencing", canonicalText: bodyText, status: "ready", metadata: { trendEvidence },
    } as never);
    const variant = await store.createContentVariant(t.workspaceId, {
      workspaceId: t.workspaceId, contentId: content._id!, platform: "linkedin", format: "linkedin_post",
      title: "Lease fencing", text: bodyText, characterCount: bodyText.length, metadata: {},
    } as never);
    const provenance = buildGenerationProvenance({
      origin: "model", provider: "groq", model: "mock", validated: true,
      validatedAt: new Date().toISOString(), textSha256: sha256Text(bodyText),
      researchSources: ["https://example.org/sync"],
    });
    await store.updateContent(t.workspaceId, content._id!, { metadata: { generation: provenance, trendEvidence } });

    const scheduledAt = new Date(Date.now() - 60000); // due 1 min ago (within 15m tolerance)
    const occRes = await store.reserveSlotOccurrence({
      workspaceId: t.workspaceId, slotId: slot._id, localDate: scheduledAt.toISOString().slice(0, 10),
      scheduledAt, expectedRevision: slot.revision, origin: "autonomous",
    } as never);
    const pub = await store.createPublication(t.workspaceId, {
      workspaceId: t.workspaceId, contentId: content._id!, contentVariantId: variant._id!, platform: "linkedin",
      deliveryMode: "api", status: "scheduled", socialAccountId: account._id, scheduledAt, timezone: "UTC",
      occurrenceId: occRes.occurrenceId,
      metadata: { source: "autopilot", automationAuthorized: true, content: bodyText, generation: provenance, trendEvidence },
    } as never);
    await store.updateSlotOccurrence(t.workspaceId, occRes.occurrenceId, { publicationId: pub._id!, status: "scheduled" });
    await store.createAutomationJob({
      workspaceId: t.workspaceId, jobType: "publish", status: "queued", publicationId: pub._id!,
      runAt: new Date(Date.now() - 60000), maxAttempts: 5, payload: {},
    } as never);

    await check("Phase 1: actual cron/publish route publishes once AND occurrence becomes published", async () => {
      const res = await invokeRoute(t.workspaceId);
      assert.equal(res.status, 200, `route status ${res.status}`);
      assert.equal(capturedPosts.length, 1, `exactly one external HTTP publish, got ${capturedPosts.length}`);
      const commentary = capturedPosts[0].commentary;
      assert.ok(commentary.includes("{hashtag|\\#|LeaseFencing}"), `correct hashtag template in outgoing payload: ${commentary}`);
      assert.ok(commentary.includes("\\(v1\\)"), `parentheses single-escaped in outgoing payload: ${commentary}`);
      assert.ok(!commentary.includes("{hashtag|\\#LeaseFencing}"), "legacy malformed template must not reach LinkedIn");
      const p = await sql<any>(`select status,external_post_id from public.publications where id=$1`, [pub._id]);
      assert.equal(p[0].status, "api_published");
      const o = await sql<any>(`select status,publication_id from public.scheduled_slot_occurrences where id=$1`, [occRes.occurrenceId]);
      assert.equal(o[0].status, "published", `occurrence status must sync to published, got ${o[0].status}`);
      assert.equal(o[0].publication_id, pub._id);
    });

    await check("Phase 2 (prod recovery): reset occurrence to scheduled + fresh job -> route syncs it with NO second external call", async () => {
      await sql(`update public.scheduled_slot_occurrences set status='scheduled' where id=$1`, [occRes.occurrenceId]);
      await store.createAutomationJob({
        workspaceId: t.workspaceId, jobType: "publish", status: "queued", publicationId: pub._id!,
        runAt: new Date(), maxAttempts: 5, payload: {},
      } as never);
      const res = await invokeRoute(t.workspaceId);
      assert.equal(res.status, 200, `route status ${res.status}`);
      assert.equal(capturedPosts.length, 1, `no second external publish allowed, got ${capturedPosts.length}`);
      const o = await sql<any>(`select status from public.scheduled_slot_occurrences where id=$1`, [occRes.occurrenceId]);
      assert.equal(o[0].status, "published", `occurrence must be reconciled to published, got ${o[0].status}`);
    });
  } finally { await cleanupTenants([t]); }
  console.log("OCCURRENCE SYNC RESULT", summary());
  await closePg(); process.exit(summary().failed ? 1 : 0);
}
main().catch(async (e) => { console.error("FATAL", e); await closePg().catch(() => undefined); process.exit(1); });
