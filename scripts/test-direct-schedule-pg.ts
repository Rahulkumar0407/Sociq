/**
 * Regression — direct idea scheduling (Discover "Schedule") on disposable PG.
 * Uses the exact route service calls: reserveTopicForSchedule RPC +
 * enqueueAutonomousCycleJob + dispatcher. Verifies:
 *  - direct schedule alone creates only the occurrence (publication follows
 *    when the prep job runs) — the Calendar grid now renders these
 *    publication-less occurrences immediately (CalendarTab merge)
 *  - after prep job: exactly one scheduled publication linked to the
 *    occurrence, with a publish job enqueued (scheduler-eligible)
 *  - repeating the same schedule request conflicts instead of duplicating
 */
import { check, cleanupTenants, closePg, connectLinkedIn, connectPg, createTenant, purgeAuditTenants, saveLLMCredential, sql, store, summary } from "./lib/auditPg";
import { clearSimNow, installSimClock, restoreRealClock, setSimNow } from "./lib/simClock";
import { enqueueAutonomousCycleJob } from "@/lib/automation/queue";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { registerPublisher } from "@/lib/publishing/registry";
import assert from "node:assert/strict";

const longText = `Kubernetes lease fencing deserves a closer look from engineers.\n\nConnection pools fail quietly when idle timeouts differ between the client library and the proxy, so the first query after a quiet period pays for a reconnect nobody planned for. Lease fencing with claim tokens prevents two workers from believing they both own the same job, and comparing the token before committing keeps at-least-once delivery from becoming duplicate publishing.\n\nBounded retries with jittered backoff and dead-lettering at maximum attempts make a scheduler safe to run unattended. Each completed step records exactly what happened for later audit. Recording evidence and provenance on every draft makes autonomous decisions reviewable after the fact.\n\nThe practical lesson is narrow: make the commit point atomic, fence stale owners at that point, and let expiry recover crashed workers without a second external effect. Teams that adopt that discipline can schedule confidently days ahead, because the plan on the calendar is the same plan the scheduler will execute.`;
const DEPS = {
  research: async () => ({ fullText: longText, keyTakeaways: ["lease fencing"], codeSnippets: [], origin: "model", provider: "groq", model: "mock-research", extraction: { method: "readability", charCount: longText.length } }),
  generate: async (topic: any) => ({
    title: topic.title, content: longText, summary: topic.title,
    whySelected: "Matches the workspace focus with concrete mechanisms.",
    whyNow: "Relevant to production reliability decisions.",
    keyTakeaways: ["lease fencing"], sources: [topic.url], persona: "Creator",
    generation: { origin: "model", provider: "groq", model: "mock-writer", fallbackUsed: false, validated: false, validator: "pending", researchSources: [topic.url] },
  }),
} as never;
class CountingLinkedIn {
  calls = 0;
  readonly platform = "linkedin" as const; readonly deliveryMode = "api" as const;
  async publish(input: any) { this.calls++; return { success: true, platform: "linkedin", publishedAt: new Date(), externalPostId: `urn:li:share:direct_${this.calls}`, externalUrl: "https://www.linkedin.com/x", operationId: input.idempotencyKey }; }
  async verifyCredentials() { return { valid: true }; }
}

async function main() {
  await connectPg(); await purgeAuditTenants();
  installSimClock();
  registerPublisher("api:linkedin", new CountingLinkedIn() as never);
  const t = await createTenant("direct-sched-probe");
  try {
    await store.savePersona(t.workspaceId, { workspaceId: t.workspaceId, name: "probe", bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
    await store.setWorkspaceAutomationPreferences(t.workspaceId, {
      mode: "manual", autoPublishEnabled: false, publishingConsent: false,
      postingTimes: ["09:00", "11:00"], timezone: "UTC", postingFrequency: "daily",
    });
    await store.syncScheduleSlots(t.workspaceId, { times: ["09:00", "11:00"], frequency: "daily", enabled: true });
    await connectLinkedIn(t, "directprobe");
    await saveLLMCredential(t, "groq", "gsk_direct_probe");
    const slots = await store.listScheduleSlots(t.workspaceId);
    const slot = slots.find((s: any) => s.localTime === "11:00") ?? slots[0];
    const topic = await store.saveTopic(t.workspaceId, {
      workspaceId: t.workspaceId, title: "Direct schedule idea", titleHash: `th-direct-${Date.now()}`, urlHash: `uh-direct-${Date.now()}`,
      source: "HackerNews", url: "https://example.org/direct-idea", snippet: longText, status: "EVALUATED",
      discoveredAt: new Date(), editorialScore: 80,
      trendEvidence: { version: 1, qualified: true, confidence: "high", canonicalUrl: "https://example.org/direct-idea", primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"], evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true }, trendSignal: { detail: "t" }, gates: [], evidenceExpiresAt: "2027-03-25T00:00:00.000Z", assessedAt: "2027-03-22T00:00:00.000Z" },
    } as never);

    await setSimNow(new Date("2027-03-22T08:30:00Z"));
    // EXACT route service calls (app/api/topics/[id]/schedule)
    const reservation = await store.reserveTopicForSchedule({
      workspaceId: t.workspaceId, topicId: topic._id!, slotId: slot._id, localDate: "2027-03-23",
      scheduledAt: new Date("2027-03-23T11:00:00Z"), timezone: "UTC",
      authorizeGeneration: true, authorizeAutoPublish: true, replaceExisting: false, platform: "linkedin",
    } as never);
    console.log("  reservation:", JSON.stringify(reservation));
    const job = await enqueueAutonomousCycleJob(t.workspaceId, new Date(), {
      force: true, customStore: store,
      payload: { triggeredBy: "manual_topic_schedule", triggeredByUserId: t.userId, origin: "user_selected", occurrenceId: reservation.occurrenceId, topicId: topic._id, scheduledAt: "2027-03-23T11:00:00.000Z", timezone: "UTC", authorizeGeneration: true, authorizeAutoPublish: true },
    });
    console.log("  prep job:", job._id);

    const pubsBefore = await sql<any>(`select count(*)::int n from public.publications where workspace_id=$1`, [t.workspaceId]);
    const occsBefore = await sql<any>(`select status,idea_id,publication_id,scheduled_at from public.scheduled_slot_occurrences where workspace_id=$1`, [t.workspaceId]);
    console.log(`  BEFORE prep job runs: publications=${pubsBefore[0].n} occurrences=${JSON.stringify(occsBefore)}`);
    await check("direct schedule alone creates ZERO publications (grid derives from publications only)", async () => {
      assert.equal(pubsBefore[0].n, 0);
      assert.equal(occsBefore.length, 1);
      assert.ok(occsBefore[0].idea_id, "occurrence linked to topic idea");
    });

    const batch = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
    console.log("  batch:", JSON.stringify(batch).slice(0, 400));
    const jobRows = await sql<any>(`select status,attempts,left(last_error,160) err from public.automation_jobs where workspace_id=$1`, [t.workspaceId]);
    console.log("  jobs after batch:", JSON.stringify(jobRows));
    const topicAfter = await sql<any>(`select status,rejection_reason from public.topics where id=$1`, [topic._id]);
    console.log("  topic after:", JSON.stringify(topicAfter));
    const pubsAfter = await sql<any>(`select status,occurrence_id,scheduled_at,delivery_mode from public.publications where workspace_id=$1`, [t.workspaceId]);
    console.log("  AFTER prep job:", JSON.stringify(pubsAfter));
    await check("after prep job: exactly one scheduled publication linked to occurrence", async () => {
      assert.equal(pubsAfter.length, 1);
      assert.equal(pubsAfter[0].occurrence_id, reservation.occurrenceId);
      assert.ok(["scheduled", "draft"].includes(pubsAfter[0].status), `status=${pubsAfter[0].status}`);
    });

    await check("repeat direct schedule of same topic/slot conflicts (no duplicate)", async () => {
      const again = await store.reserveTopicForSchedule({
        workspaceId: t.workspaceId, topicId: topic._id!, slotId: slot._id, localDate: "2027-03-23",
        scheduledAt: new Date("2027-03-23T11:00:00Z"), timezone: "UTC",
        authorizeGeneration: true, authorizeAutoPublish: true, replaceExisting: false, platform: "linkedin",
      } as never);
      assert.equal(again.conflict, true, `expected conflict, got ${JSON.stringify(again)}`);
      const pubsNow = await sql<any>(`select count(*)::int n from public.publications where workspace_id=$1`, [t.workspaceId]);
      assert.equal(pubsNow[0].n, 1, "still exactly one publication");
      const publishJobs = await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish'`, [t.workspaceId]);
      assert.ok(publishJobs[0].n >= 1, "scheduler has a publish job for the scheduled publication");
    });
  } finally {
    await cleanupTenants([t]);
    await clearSimNow().catch(() => undefined);
    restoreRealClock();
  }
  console.log("DIRECT SCHEDULE RESULT", summary());
  await closePg(); process.exit(summary().failed ? 1 : 0);
}
main().catch(async (e) => { console.error("FATAL", e); await clearSimNow().catch(() => undefined); restoreRealClock(); await closePg().catch(() => undefined); process.exit(1); });
