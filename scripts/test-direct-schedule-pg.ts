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
 *  - SECOND scenario (custom-time, slotId=null — the route's
 *    `body.scheduledAt` branch, app/api/topics/[id]/schedule/route.ts:189-249,
 *    which leaves resolvedSlotId=null): the same reserve + enqueue +
 *    dispatcher prep path must produce exactly one scheduled publication
 *    linked to the slot-less occurrence, exactly one publish job, and
 *    occurrence.publicationId linkage. RED pre-fix: reserve_idea_for_occurrence
 *    (0038) does its slot lookup unconditionally, so a NULL slot_id matches
 *    nothing and raises before the existing-idea return; pipeline converts
 *    that to "Idea reservation failed." and zero publications are created.
 *    Scheduled 2027-03-22T18:29:00Z (mirrors the production 18:29 custom
 *    schedule), sim clock 10 minutes earlier at 18:19.
 *  - THIRD scenario (RPC-level guards, migration 0041): direct
 *    `reserve_idea_for_occurrence` calls must reject an autonomous
 *    NULL-slot occurrence, a user_selected NULL-slot occurrence with no
 *    idea, and a NULL-slot occurrence carrying a cross-workspace idea
 *    (all /null schedule slot/); must reject a slot-bound occurrence
 *    whose slot was disabled (/missing or disabled/) or whose
 *    schedule_revision is stale (/stale occurrence revision/) even
 *    though an idea is already assigned; and must still return the
 *    assigned idea for an untouched user_selected NULL-slot occurrence.
 *    (R7/R8) the amended 0041 terminal-status guard also rejects a
 *    'missed' occurrence before any slot/existing-idea handling, and
 *    accepts it again once an explicit reschedule resets it to 'planned'.
 *  - FOURTH scenario (S4): evidence-less user_selected custom-time schedule
 *    (topic saved WITHOUT trendEvidence) MUST become an api scheduled
 *    publication with exactly one publish job (occurrence `scheduled`):
 *    trend evidence is OPTIONAL for publishing (user_selected bridge with
 *    authorizeAutoPublish no longer requires qualified trend evidence, and
 *    the eligibility gate no longer fails TREND_EVIDENCE_MISSING).
 *    Advancing to the slot and ticking publishes it exactly once
 *    (pub `api_published`, occurrence `published`). RED pre-fix: the bridge
 *    requires qualified/unexpired trend evidence for the api path, so it
 *    persists an assisted `draft` (occurrence `awaiting_approval`, zero
 *    publish jobs) that never publishes.
 *  - FIFTH scenario (S5): qualified-evidence custom-time prep that only
 *    starts >15min after the occurrence slot must create ZERO publications
 *    and ZERO publish jobs, marking the occurrence `missed` with
 *    [MISSED_DEADLINE]. RED pre-fix: the bridge creates a scheduled api pub
 *    for the already-past slot.
 *  - SIXTH scenario (S6, verification — passes pre- and post-fix): the full
 *    qualified custom-time lifecycle — prep at 18:19 creates the scheduled
 *    pub, advancing the clock to exactly the 18:29 slot and ticking publishes
 *    it exactly once (occurrence `published`, one publish job total).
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
  byPublication = new Map<string, number>();
  readonly platform = "linkedin" as const; readonly deliveryMode = "api" as const;
  async publish(input: any) {
    this.calls++;
    const id = String(input.publicationId ?? "");
    this.byPublication.set(id, (this.byPublication.get(id) ?? 0) + 1);
    return { success: true, platform: "linkedin", publishedAt: new Date(), externalPostId: `urn:li:share:direct_${this.calls}`, externalUrl: "https://www.linkedin.com/x", operationId: input.idempotencyKey };
  }
  callsFor(publicationId: string): number { return this.byPublication.get(publicationId) ?? 0; }
  async verifyCredentials() { return { valid: true }; }
}

async function main() {
  await connectPg(); await purgeAuditTenants();
  installSimClock();
  const directLinkedInPublisher = new CountingLinkedIn();
  registerPublisher("api:linkedin", directLinkedInPublisher as never);
  const t = await createTenant("direct-sched-probe");
  const rpcTenants: Awaited<ReturnType<typeof createTenant>>[] = [];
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

    // ---- SECOND scenario: CUSTOM-TIME direct schedule (slotId null) ----
    // Mirrors the route's `body.scheduledAt` branch exactly (route.ts:189-249
    // + 237-249 + 290-308): resolvedSlotId stays null, localDate is derived
    // from the instant in the resolved timezone, explicit scheduledAt is
    // passed to reserveTopicForSchedule, then the same
    // enqueueAutonomousCycleJob payload shape (origin user_selected,
    // occurrenceId-bound) is dispatched through processAutomationBatch.
    const customTopic = await store.saveTopic(t.workspaceId, {
      workspaceId: t.workspaceId, title: "Custom-time direct schedule idea", titleHash: `th-direct-custom-${Date.now()}`, urlHash: `uh-direct-custom-${Date.now()}`,
      source: "HackerNews", url: "https://example.org/direct-idea-custom", snippet: longText, status: "EVALUATED",
      discoveredAt: new Date(), editorialScore: 80,
      trendEvidence: { version: 1, qualified: true, confidence: "high", canonicalUrl: "https://example.org/direct-idea-custom", primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"], evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true }, trendSignal: { detail: "t" }, gates: [], evidenceExpiresAt: "2027-03-25T00:00:00.000Z", assessedAt: "2027-03-22T00:00:00.000Z" },
    } as never);

    await setSimNow(new Date("2027-03-22T18:19:00Z")); // 10 min before the 18:29 custom slot (mirrors prod 18:29)
    const customScheduledAt = new Date("2027-03-22T18:29:00Z");
    const customReservation = await store.reserveTopicForSchedule({
      workspaceId: t.workspaceId, topicId: customTopic._id!, slotId: null, localDate: "2027-03-22",
      scheduledAt: customScheduledAt, timezone: "UTC",
      authorizeGeneration: true, authorizeAutoPublish: true, replaceExisting: false, platform: "linkedin",
      writingPreferencesOverride: null,
    } as never);
    console.log("  custom reservation:", JSON.stringify(customReservation));
    assert.equal(customReservation.conflict, false, `custom reservation must not conflict, got ${JSON.stringify(customReservation)}`);
    assert.ok(customReservation.occurrenceId, "custom reservation must return an occurrenceId");

    const customJob = await enqueueAutonomousCycleJob(t.workspaceId, new Date(), {
      force: true, customStore: store,
      payload: { triggeredBy: "manual_topic_schedule", triggeredByUserId: t.userId, origin: "user_selected", occurrenceId: customReservation.occurrenceId, topicId: customTopic._id, scheduledAt: "2027-03-22T18:29:00.000Z", timezone: "UTC", authorizeGeneration: true, authorizeAutoPublish: true },
    });
    console.log("  custom prep job:", customJob._id);

    const customOccBefore = await sql<any>(`select status,slot_id,idea_id,publication_id,origin,scheduled_at from public.scheduled_slot_occurrences where id=$1`, [customReservation.occurrenceId]);
    const customPubsBefore = await sql<any>(`select count(*)::int n from public.publications where workspace_id=$1 and occurrence_id=$2`, [t.workspaceId, customReservation.occurrenceId]);
    console.log(`  CUSTOM BEFORE prep: occurrence=${JSON.stringify(customOccBefore)} publications=${customPubsBefore[0].n}`);
    await check("custom-time reservation creates a slot-less preparing occurrence linked to the topic, with zero publications", async () => {
      assert.equal(customOccBefore.length, 1);
      assert.equal(customOccBefore[0].slot_id, null, "custom-time occurrence must have slot_id IS NULL");
      assert.equal(customOccBefore[0].idea_id, customTopic._id, "occurrence linked to the custom-time topic");
      assert.equal(customOccBefore[0].origin, "user_selected");
      assert.equal(customOccBefore[0].status, "preparing");
      assert.equal(customOccBefore[0].publication_id, null);
      assert.equal(customPubsBefore[0].n, 0);
    });

    const customBatch = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
    console.log("  custom batch:", JSON.stringify(customBatch).slice(0, 400));
    const customJobRows = await sql<any>(`select status,attempts,left(last_error,200) err from public.automation_jobs where id=$1`, [customJob._id]);
    console.log("  custom job after batch:", JSON.stringify(customJobRows));
    const customPubsAfter = await sql<any>(`select id,status,occurrence_id,scheduled_at,delivery_mode from public.publications where workspace_id=$1 and occurrence_id=$2`, [t.workspaceId, customReservation.occurrenceId]);
    console.log("  CUSTOM AFTER prep:", JSON.stringify(customPubsAfter));
    const customOccAfter = await sql<any>(`select status,slot_id,idea_id,publication_id,scheduled_at,left(error_message,200) err from public.scheduled_slot_occurrences where id=$1`, [customReservation.occurrenceId]);
    console.log("  custom occurrence after batch:", JSON.stringify(customOccAfter));

    await check("custom-time prep job completes (no 'Idea reservation failed.')", async () => {
      assert.equal(customJobRows.length, 1);
      assert.equal(customJobRows[0].status, "completed", `prep job must complete, got status=${customJobRows[0].status} err=${customJobRows[0].err}`);
      assert.ok(!String(customJobRows[0].err ?? "").includes("Idea reservation failed"), `prep must not fail with reservation error, got err=${customJobRows[0].err}`);
    });

    await check("after custom-time prep: exactly one scheduled publication linked to the slot-less occurrence", async () => {
      assert.equal(customPubsAfter.length, 1, `expected exactly 1 publication for custom occurrence, got ${customPubsAfter.length}`);
      assert.equal(customPubsAfter[0].occurrence_id, customReservation.occurrenceId);
      assert.ok(["scheduled", "draft"].includes(customPubsAfter[0].status), `status=${customPubsAfter[0].status}`);
    });

    await check("custom-time publication has exactly one publish job and occurrence publicationId linkage", async () => {
      assert.equal(customPubsAfter.length, 1, "precondition: exactly one custom publication");
      const customPublishJobs = await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish' and publication_id=$2`, [t.workspaceId, customPubsAfter[0].id]);
      assert.equal(customPublishJobs[0].n, 1, `expected exactly 1 publish job for the custom publication, got ${customPublishJobs[0].n}`);
      assert.equal(customOccAfter.length, 1);
      assert.equal(customOccAfter[0].publication_id, customPubsAfter[0].id, `occurrence.publicationId must link to the publication, got ${customOccAfter[0].publication_id}`);
    });

    // ---- THIRD scenario: RPC-LEVEL REJECTION GUARDS (migration 0041) ----
    // Direct `reserve_idea_for_occurrence($ws,$occ)` calls via the pg sql()
    // helper. Slot validation runs BEFORE the existing-idea return for every
    // slot-bound occurrence, and a NULL slot is admitted only for
    // origin='user_selected' carrying an assigned same-workspace idea.
    // Each case uses its own topic/occurrence (distinct scheduled_at /
    // localDate, so reserveTopicForSchedule never conflicts); mutations are
    // SQL UPDATEs on origin/idea_id/schedule_revision/slot enabled only.
    const rpcTenant = await createTenant("direct-sched-rpc");
    const rpcTenantB = await createTenant("direct-sched-rpc-b");
    rpcTenants.push(rpcTenant, rpcTenantB);
    await store.savePersona(rpcTenant.workspaceId, { workspaceId: rpcTenant.workspaceId, name: "rpc-probe", bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
    await store.setWorkspaceAutomationPreferences(rpcTenant.workspaceId, {
      mode: "manual", autoPublishEnabled: false, publishingConsent: false,
      postingTimes: ["09:00", "11:00"], timezone: "UTC", postingFrequency: "daily",
    });
    await store.syncScheduleSlots(rpcTenant.workspaceId, { times: ["09:00", "11:00"], frequency: "daily", enabled: true });
    const rpcSlots = await store.listScheduleSlots(rpcTenant.workspaceId);
    const rpcSlot = rpcSlots.find((s: any) => s.localTime === "11:00") ?? rpcSlots[0];
    assert.ok(rpcSlot?._id, "rpc scenario needs a schedule slot");

    let rpcSeq = 0;
    const makeRpcTopic = async (tenant: Awaited<ReturnType<typeof createTenant>>, label: string) => {
      rpcSeq++;
      return store.saveTopic(tenant.workspaceId, {
        workspaceId: tenant.workspaceId, title: `RPC rejection ${label} idea`, titleHash: `th-rpc-${label}-${rpcSeq}-${Date.now()}`, urlHash: `uh-rpc-${label}-${rpcSeq}-${Date.now()}`,
        source: "HackerNews", url: `https://example.org/rpc-${label}-${rpcSeq}`, snippet: longText, status: "EVALUATED",
        discoveredAt: new Date(), editorialScore: 80,
        trendEvidence: { version: 1, qualified: true, confidence: "high", canonicalUrl: `https://example.org/rpc-${label}-${rpcSeq}`, primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"], evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true }, trendSignal: { detail: "t" }, gates: [], evidenceExpiresAt: "2027-03-25T00:00:00.000Z", assessedAt: "2027-03-22T00:00:00.000Z" },
      } as never);
    };
    const reserveCustomRpc = async (topicId: string, scheduledAtIso: string) => {
      const res = await store.reserveTopicForSchedule({
        workspaceId: rpcTenant.workspaceId, topicId, slotId: null, localDate: scheduledAtIso.slice(0, 10),
        scheduledAt: new Date(scheduledAtIso), timezone: "UTC",
        authorizeGeneration: true, authorizeAutoPublish: true, replaceExisting: false, platform: "linkedin",
        writingPreferencesOverride: null,
      } as never);
      assert.equal(res.conflict, false, `rpc custom reservation must not conflict, got ${JSON.stringify(res)}`);
      assert.ok(res.occurrenceId, "rpc custom reservation must return an occurrenceId");
      return res.occurrenceId!;
    };
    const reserveSlotRpc = async (topicId: string, localDate: string, scheduledAtIso: string) => {
      const res = await store.reserveTopicForSchedule({
        workspaceId: rpcTenant.workspaceId, topicId, slotId: rpcSlot._id, localDate,
        scheduledAt: new Date(scheduledAtIso), timezone: "UTC",
        authorizeGeneration: true, authorizeAutoPublish: true, replaceExisting: false, platform: "linkedin",
      } as never);
      assert.equal(res.conflict, false, `rpc slot-bound reservation must not conflict, got ${JSON.stringify(res)}`);
      assert.ok(res.occurrenceId, "rpc slot-bound reservation must return an occurrenceId");
      return res.occurrenceId!;
    };
    const callReserveIdea = (occurrenceId: string) =>
      sql<any>(`select public.reserve_idea_for_occurrence($1,$2) as idea_id`, [rpcTenant.workspaceId, occurrenceId]);
    const expectReserveIdeaThrow = async (occurrenceId: string, pattern: RegExp) => {
      let thrown: Error | undefined;
      try {
        await callReserveIdea(occurrenceId);
      } catch (e) {
        thrown = e as Error;
      }
      assert.ok(thrown, `expected reserve_idea_for_occurrence to throw ${pattern}, but it returned`);
      assert.match((thrown as Error).message, pattern, `expected error matching ${pattern}, got: ${(thrown as Error).message}`);
      return (thrown as Error).message;
    };

    const r1Topic = await makeRpcTopic(rpcTenant, "r1");
    const r1Occ = await reserveCustomRpc(r1Topic._id!, "2027-04-01T18:29:00Z");
    const r2Topic = await makeRpcTopic(rpcTenant, "r2");
    const r2Occ = await reserveCustomRpc(r2Topic._id!, "2027-04-02T18:29:00Z");
    const r3Topic = await makeRpcTopic(rpcTenant, "r3");
    const r3Occ = await reserveCustomRpc(r3Topic._id!, "2027-04-03T18:29:00Z");
    const r6Topic = await makeRpcTopic(rpcTenant, "r6");
    const r6Occ = await reserveCustomRpc(r6Topic._id!, "2027-04-04T18:29:00Z");
    const r7Topic = await makeRpcTopic(rpcTenant, "r7");
    const r7Occ = await reserveCustomRpc(r7Topic._id!, "2027-04-05T18:29:00Z");
    const r4Topic = await makeRpcTopic(rpcTenant, "r4");
    const r4Occ = await reserveSlotRpc(r4Topic._id!, "2027-04-01", "2027-04-01T11:00:00Z");
    const r5Topic = await makeRpcTopic(rpcTenant, "r5");
    const r5Occ = await reserveSlotRpc(r5Topic._id!, "2027-04-02", "2027-04-02T11:00:00Z");
    const foreignTopic = await makeRpcTopic(rpcTenantB, "foreign");
    console.log(`  RPC scenario occurrences: r1=${r1Occ} r2=${r2Occ} r3=${r3Occ} r4=${r4Occ} r5=${r5Occ} r6=${r6Occ} r7=${r7Occ} foreignTopic=${foreignTopic._id}`);

    await check("R1 autonomous NULL-slot with assigned idea is rejected by reserve_idea_for_occurrence", async () => {
      await sql(`update public.scheduled_slot_occurrences set origin='autonomous' where id=$1 and workspace_id=$2`, [r1Occ, rpcTenant.workspaceId]);
      const msg = await expectReserveIdeaThrow(r1Occ, /null schedule slot/);
      console.log("  R1 RPC error:", msg);
    });

    await check("R2 user_selected NULL-slot with NULL idea_id is rejected by reserve_idea_for_occurrence", async () => {
      await sql(`update public.scheduled_slot_occurrences set idea_id=NULL where id=$1 and workspace_id=$2`, [r2Occ, rpcTenant.workspaceId]);
      const msg = await expectReserveIdeaThrow(r2Occ, /null schedule slot/);
      console.log("  R2 RPC error:", msg);
    });

    await check("R3 cross-workspace idea_id on NULL-slot occurrence is rejected by reserve_idea_for_occurrence", async () => {
      const foreignRows = await sql<any>(`select workspace_id from public.topics where id=$1`, [foreignTopic._id]);
      assert.equal(foreignRows.length, 1, "precondition: foreign topic exists");
      assert.notEqual(foreignRows[0].workspace_id, rpcTenant.workspaceId, "precondition: foreign topic belongs to tenant B");
      // The composite FK occurrence_topic_workspace_match (0023) is
      // DEFERRABLE INITIALLY DEFERRED, so an autocommit UPDATE is rejected
      // by the FK at statement commit before the RPC ever runs. Exercise
      // the RPC guard itself inside an explicit transaction (assignment
      // visible in-tx, deferred FK check not yet due) and roll back, so
      // the cross-workspace row never persists.
      await sql(`begin`);
      try {
        await sql(`update public.scheduled_slot_occurrences set idea_id=$3 where id=$1 and workspace_id=$2`, [r3Occ, rpcTenant.workspaceId, foreignTopic._id]);
        const msg = await expectReserveIdeaThrow(r3Occ, /null schedule slot/);
        console.log("  R3 RPC error:", msg);
      } finally {
        await sql(`rollback`).catch(() => undefined);
      }
    });

    await check("R4 disabled slot with existing idea is rejected by reserve_idea_for_occurrence (no existing-idea bypass)", async () => {
      try {
        await sql(`update public.publishing_schedule_slots set enabled=false where id=$1 and workspace_id=$2`, [rpcSlot._id, rpcTenant.workspaceId]);
        const msg = await expectReserveIdeaThrow(r4Occ, /missing or disabled/);
        console.log("  R4 RPC error:", msg);
      } finally {
        await sql(`update public.publishing_schedule_slots set enabled=true where id=$1 and workspace_id=$2`, [rpcSlot._id, rpcTenant.workspaceId]);
      }
    });

    await check("R5 stale occurrence revision with existing idea is rejected by reserve_idea_for_occurrence", async () => {
      await sql(`update public.scheduled_slot_occurrences set schedule_revision = schedule_revision + 99 where id=$1 and workspace_id=$2`, [r5Occ, rpcTenant.workspaceId]);
      const msg = await expectReserveIdeaThrow(r5Occ, /stale occurrence revision/);
      console.log("  R5 RPC error:", msg);
    });

    await check("R6 untouched user_selected NULL-slot occurrence returns its assigned idea (allowed)", async () => {
      const rows = await callReserveIdea(r6Occ);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].idea_id, r6Topic._id, `expected assigned idea ${r6Topic._id}, got ${rows[0].idea_id}`);
    });

    // R7/R8 share one fresh occurrence: the amended 0041 terminal-status
    // guard (`status IN ('cancelled','skipped','failed','published','missed')`)
    // must reject it while 'missed' — BEFORE slot checks / existing-idea
    // return — and accept it again after an explicit reschedule reset to
    // 'planned' (the route's missed->planned reset; simulated here by SQL).
    await check("R7 missed occurrence is terminal: reserve_idea_for_occurrence rejects it and leaves idea_id unchanged", async () => {
      const before = await sql<any>(`select idea_id,status from public.scheduled_slot_occurrences where id=$1 and workspace_id=$2`, [r7Occ, rpcTenant.workspaceId]);
      assert.equal(before.length, 1, "precondition: R7 occurrence exists");
      assert.equal(before[0].idea_id, r7Topic._id, "precondition: R7 occurrence carries its assigned same-workspace idea");
      await sql(`update public.scheduled_slot_occurrences set status='missed' where id=$1 and workspace_id=$2`, [r7Occ, rpcTenant.workspaceId]);
      const msg = await expectReserveIdeaThrow(r7Occ, /not reservable in status missed/);
      console.log("  R7 RPC error:", msg);
      const after = await sql<any>(`select idea_id,status from public.scheduled_slot_occurrences where id=$1 and workspace_id=$2`, [r7Occ, rpcTenant.workspaceId]);
      assert.equal(after.length, 1, "postcondition: R7 occurrence still exists");
      assert.equal(after[0].idea_id, before[0].idea_id, "rejected reservation must not change idea_id");
      assert.equal(after[0].status, "missed", "rejected reservation must not change status");
    });

    await check("R8 explicitly rescheduled occurrence (missed reset to planned) is reservable again and returns its assigned idea", async () => {
      await sql(`update public.scheduled_slot_occurrences set status='planned' where id=$1 and workspace_id=$2`, [r7Occ, rpcTenant.workspaceId]);
      const rows = await callReserveIdea(r7Occ);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].idea_id, r7Topic._id, `expected assigned idea ${r7Topic._id}, got ${rows[0].idea_id}`);
    });

    // ---- FOURTH-SIXTH scenarios (S4-S6): evidence / deadline / lifecycle ----
    // Each scenario uses a FRESH tenant (pushed onto rpcTenants so the
    // existing finally cleanup removes it) and the exact Scenario-2 custom-
    // time route calls: reserveTopicForSchedule(slotId=null) +
    // enqueueAutonomousCycleJob(origin=user_selected, occurrence-bound) +
    // processAutomationBatch with the existing success DEPS.
    let postSeq = 0;
    const makeDirectTenant = async (label: string) => {
      const tt = await createTenant(label);
      rpcTenants.push(tt);
      await store.savePersona(tt.workspaceId, { workspaceId: tt.workspaceId, name: label, bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
      await store.setWorkspaceAutomationPreferences(tt.workspaceId, {
        mode: "manual", autoPublishEnabled: false, publishingConsent: false,
        postingTimes: ["09:00", "11:00"], timezone: "UTC", postingFrequency: "daily",
      });
      await store.syncScheduleSlots(tt.workspaceId, { times: ["09:00", "11:00"], frequency: "daily", enabled: true });
      await connectLinkedIn(tt, label);
      await saveLLMCredential(tt, "groq", `gsk_${label}`);
      return tt;
    };
    const makeDirectTopic = async (tenant: Awaited<ReturnType<typeof createTenant>>, label: string, withEvidence: boolean) => {
      postSeq++;
      const n = postSeq;
      const topicUrl = `https://example.org/${label}-${n}`;
      return store.saveTopic(tenant.workspaceId, {
        workspaceId: tenant.workspaceId, title: `Direct schedule ${label} idea`, titleHash: `th-direct-${label}-${n}-${Date.now()}`, urlHash: `uh-direct-${label}-${n}-${Date.now()}`,
        source: "HackerNews", url: topicUrl, snippet: longText, status: "EVALUATED",
        discoveredAt: new Date(), editorialScore: 80,
        ...(withEvidence
          ? { trendEvidence: { version: 1, qualified: true, confidence: "high", canonicalUrl: topicUrl, primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"], evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true }, trendSignal: { detail: "t" }, gates: [], evidenceExpiresAt: "2028-03-25T00:00:00.000Z", assessedAt: "2027-03-22T00:00:00.000Z" } }
          : {}),
      } as never);
    };
    const reserveAndEnqueuePrep = async (tenant: Awaited<ReturnType<typeof createTenant>>, topicId: string, scheduledAt: Date) => {
      const reservation = await store.reserveTopicForSchedule({
        workspaceId: tenant.workspaceId, topicId, slotId: null, localDate: scheduledAt.toISOString().slice(0, 10),
        scheduledAt, timezone: "UTC",
        authorizeGeneration: true, authorizeAutoPublish: true, replaceExisting: false, platform: "linkedin",
        writingPreferencesOverride: null,
      } as never);
      assert.equal(reservation.conflict, false, `custom reservation must not conflict, got ${JSON.stringify(reservation)}`);
      assert.ok(reservation.occurrenceId, "custom reservation must return an occurrenceId");
      const prepJob = await enqueueAutonomousCycleJob(tenant.workspaceId, new Date(), {
        force: true, customStore: store,
        payload: { triggeredBy: "manual_topic_schedule", triggeredByUserId: tenant.userId, origin: "user_selected", occurrenceId: reservation.occurrenceId, topicId, scheduledAt: scheduledAt.toISOString(), timezone: "UTC", authorizeGeneration: true, authorizeAutoPublish: true },
      });
      return { reservation, prepJobId: prepJob._id };
    };

    /* ---------------------------------------------------------- S4 evidence-less */
    {
      const s4Tenant = await makeDirectTenant("direct-s4-evidenceless");
      // trendEvidence deliberately UNDEFINED: saveTopic without trendEvidence.
      const s4Topic = await makeDirectTopic(s4Tenant, "s4evidenceless", false);
      const s4ScheduledAt = new Date("2027-03-22T18:29:00Z");
      await setSimNow(new Date("2027-03-22T18:19:00Z")); // 10 min before the slot
      const s4 = await reserveAndEnqueuePrep(s4Tenant, s4Topic._id!, s4ScheduledAt);
      console.log(`  S4 reservation=${JSON.stringify(s4.reservation)} prepJob=${s4.prepJobId} topic=${s4Topic._id}`);
      const s4Batch = await processAutomationBatch({ customStore: store, workspaceId: s4Tenant.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  S4 batch:", JSON.stringify(s4Batch).slice(0, 400));
      const s4Pubs = await sql<any>(`select id,status,occurrence_id,scheduled_at,delivery_mode from public.publications where workspace_id=$1 and occurrence_id=$2`, [s4Tenant.workspaceId, s4.reservation.occurrenceId]);
      const s4Occ = await sql<any>(`select status,publication_id,left(error_message,200) err from public.scheduled_slot_occurrences where id=$1`, [s4.reservation.occurrenceId]);
      const s4PublishJobs = await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish'`, [s4Tenant.workspaceId]);
      console.log(`  S4 AFTER prep: pubs=${JSON.stringify(s4Pubs)} occ=${JSON.stringify(s4Occ)} publishJobs=${s4PublishJobs[0].n}`);
      const s4PubId: string | null = s4Pubs[0]?.id ?? null;
      await check("S4 evidence-less user_selected: exactly 1 api scheduled pub, occurrence scheduled, exactly 1 publish job", async () => {
        assert.equal(s4Pubs.length, 1, `expected exactly 1 publication for the S4 occurrence, got ${s4Pubs.length}: ${JSON.stringify(s4Pubs)}`);
        assert.equal(s4Pubs[0].delivery_mode, "api", `evidence-less user_selected pub must be deliveryMode=api (trend evidence optional), got delivery_mode=${s4Pubs[0].delivery_mode} status=${s4Pubs[0].status}`);
        assert.equal(s4Pubs[0].status, "scheduled", `evidence-less user_selected pub must be status=scheduled, got status=${s4Pubs[0].status} delivery_mode=${s4Pubs[0].delivery_mode}`);
        assert.equal(s4Occ.length, 1);
        assert.equal(s4Occ[0].status, "scheduled", `occurrence must be scheduled (not draft/awaiting_approval), got ${s4Occ[0].status} (err=${s4Occ[0].err})`);
        assert.equal(s4Occ[0].publication_id, s4Pubs[0].id, "occurrence must link to the api scheduled publication");
        assert.equal(Number(s4PublishJobs[0].n), 1, `expected exactly 1 publish job for the evidence-less pub, got ${s4PublishJobs[0].n}`);
      });
      // Extend S4: advance to the slot and tick — publisher exactly once.
      await setSimNow(new Date("2027-03-22T18:29:00Z"));
      const s4PublishBatch = await processAutomationBatch({ customStore: store, workspaceId: s4Tenant.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  S4 publish batch (exactly T):", JSON.stringify(s4PublishBatch).slice(0, 400));
      const s4PubsAfterTick = await sql<any>(`select id,status,occurrence_id,scheduled_at,delivery_mode,external_post_id,left(error_message,200) err from public.publications where workspace_id=$1 and occurrence_id=$2`, [s4Tenant.workspaceId, s4.reservation.occurrenceId]);
      const s4OccAfterTick = await sql<any>(`select status,publication_id,left(error_message,200) err from public.scheduled_slot_occurrences where id=$1`, [s4.reservation.occurrenceId]);
      const s4PublishJobsForPub = s4PubId
        ? await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish' and publication_id=$2`, [s4Tenant.workspaceId, s4PubId])
        : [{ n: -1 }];
      const s4Calls = s4PubId ? directLinkedInPublisher.callsFor(s4PubId) : 0;
      console.log(`  S4 AFTER publish tick: pubs=${JSON.stringify(s4PubsAfterTick)} occ=${JSON.stringify(s4OccAfterTick)} publishJobsForPub=${s4PublishJobsForPub[0].n} publisherCallsForPub=${s4Calls}`);
      await check("S4 evidence-less user_selected publishes at slot exactly once (api_published, occurrence published)", async () => {
        assert.ok(s4PubId, "precondition: prep must create a publication id for the S4 occurrence");
        assert.equal(s4PubsAfterTick.length, 1, `expected exactly 1 publication for the S4 occurrence, got ${s4PubsAfterTick.length}`);
        assert.equal(s4Calls, 1, `CountingLinkedIn calls for this pub must == 1, got ${s4Calls}`);
        assert.equal(s4PubsAfterTick[0].status, "api_published", `pub must be api_published at the slot, got ${s4PubsAfterTick[0].status} (err=${s4PubsAfterTick[0].err})`);
        assert.ok(s4PubsAfterTick[0].external_post_id, "pub must have externalPostId set");
        assert.equal(s4OccAfterTick.length, 1);
        assert.equal(s4OccAfterTick[0].status, "published", `occurrence must be published, got ${s4OccAfterTick[0].status} (err=${s4OccAfterTick[0].err})`);
        assert.equal(s4OccAfterTick[0].publication_id, s4PubId, "occurrence must link to the published publication");
        assert.equal(Number(s4PublishJobsForPub[0].n), 1, `expected exactly 1 publish job total for this pub, got ${s4PublishJobsForPub[0].n}`);
      });
    }

    /* ------------------------------------------------------- S5 post-deadline prep */
    {
      const s5Tenant = await makeDirectTenant("direct-s5-postdeadline");
      const s5Topic = await makeDirectTopic(s5Tenant, "s5postdeadline", true);
      const s5ScheduledAt = new Date("2027-03-22T18:29:00Z"); // T
      await setSimNow(new Date("2027-03-22T18:19:00Z"));
      const s5 = await reserveAndEnqueuePrep(s5Tenant, s5Topic._id!, s5ScheduledAt);
      console.log(`  S5 reservation=${JSON.stringify(s5.reservation)} prepJob=${s5.prepJobId} topic=${s5Topic._id} T=${s5ScheduledAt.toISOString()}`);
      // Prep batch only starts T+30min (>15min late): move the clock BEFORE it runs.
      await setSimNow(new Date("2027-03-22T18:59:00Z"));
      const s5Batch = await processAutomationBatch({ customStore: store, workspaceId: s5Tenant.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  S5 batch (prep starts T+30m):", JSON.stringify(s5Batch).slice(0, 400));
      const s5Pubs = await sql<any>(`select id,status,occurrence_id,scheduled_at,delivery_mode from public.publications where workspace_id=$1 and occurrence_id=$2`, [s5Tenant.workspaceId, s5.reservation.occurrenceId]);
      const s5Occ = await sql<any>(`select status,publication_id,left(error_message,300) err from public.scheduled_slot_occurrences where id=$1`, [s5.reservation.occurrenceId]);
      const s5PublishJobs = await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish'`, [s5Tenant.workspaceId]);
      console.log(`  S5 AFTER late prep: pubs=${JSON.stringify(s5Pubs)} occ=${JSON.stringify(s5Occ)} publishJobs=${s5PublishJobs[0].n}`);
      await check("S5 post-deadline prep (>15m late): zero publications, zero publish jobs, occurrence missed [MISSED_DEADLINE]", async () => {
        assert.equal(s5Pubs.length, 0, `expected ZERO publications for the post-deadline occurrence, got ${s5Pubs.length}: ${JSON.stringify(s5Pubs)}`);
        assert.equal(Number(s5PublishJobs[0].n), 0, `expected ZERO publish jobs, got ${s5PublishJobs[0].n}`);
        assert.equal(s5Occ.length, 1);
        assert.equal(s5Occ[0].status, "missed", `occurrence must be missed, got ${s5Occ[0].status} (err=${s5Occ[0].err})`);
        assert.match(String(s5Occ[0].err ?? ""), /\[MISSED_DEADLINE\]/, `occurrence error must contain [MISSED_DEADLINE], got ${s5Occ[0].err}`);
      });
    }

    /* ------------------------------------------------- S6 full custom-time lifecycle */
    {
      const s6Tenant = await makeDirectTenant("direct-s6-lifecycle");
      const s6Topic = await makeDirectTopic(s6Tenant, "s6lifecycle", true);
      const s6ScheduledAt = new Date("2027-03-22T18:29:00Z"); // T (Scenario-2 pattern)
      await setSimNow(new Date("2027-03-22T18:19:00Z")); // prep 10 min before T
      const s6 = await reserveAndEnqueuePrep(s6Tenant, s6Topic._id!, s6ScheduledAt);
      console.log(`  S6 reservation=${JSON.stringify(s6.reservation)} prepJob=${s6.prepJobId} topic=${s6Topic._id} T=${s6ScheduledAt.toISOString()}`);
      const s6PrepBatch = await processAutomationBatch({ customStore: store, workspaceId: s6Tenant.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  S6 prep batch (18:19):", JSON.stringify(s6PrepBatch).slice(0, 400));
      const s6PubsAfterPrep = await sql<any>(`select id,status,occurrence_id,scheduled_at,delivery_mode,external_post_id from public.publications where workspace_id=$1 and occurrence_id=$2`, [s6Tenant.workspaceId, s6.reservation.occurrenceId]);
      const s6PubId: string | null = s6PubsAfterPrep[0]?.id ?? null;
      console.log(`  S6 AFTER prep: pubs=${JSON.stringify(s6PubsAfterPrep)} publisherCalls=${s6PubId ? directLinkedInPublisher.callsFor(s6PubId) : "n/a"}`);
      // Advance to exactly T and tick: the publish job must fire exactly once.
      await setSimNow(new Date("2027-03-22T18:29:00Z"));
      const s6PublishBatch = await processAutomationBatch({ customStore: store, workspaceId: s6Tenant.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  S6 publish batch (exactly T):", JSON.stringify(s6PublishBatch).slice(0, 400));
      const s6Pubs = await sql<any>(`select id,status,occurrence_id,scheduled_at,delivery_mode,external_post_id,left(error_message,200) err from public.publications where workspace_id=$1 and occurrence_id=$2`, [s6Tenant.workspaceId, s6.reservation.occurrenceId]);
      const s6Occ = await sql<any>(`select status,publication_id,left(error_message,200) err from public.scheduled_slot_occurrences where id=$1`, [s6.reservation.occurrenceId]);
      const s6PublishJobs = s6PubId
        ? await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish' and publication_id=$2`, [s6Tenant.workspaceId, s6PubId])
        : [{ n: -1 }];
      const s6Calls = s6PubId ? directLinkedInPublisher.callsFor(s6PubId) : 0;
      console.log(`  S6 AFTER publish tick: pubs=${JSON.stringify(s6Pubs)} occ=${JSON.stringify(s6Occ)} publishJobs=${s6PublishJobs[0].n} publisherCallsForPub=${s6Calls}`);
      await check("S6 full custom-time lifecycle: prep at 18:19 -> publish at exactly 18:29 exactly once, occurrence published", async () => {
        assert.equal(s6PubsAfterPrep.length, 1, `precondition: prep must create exactly 1 publication, got ${s6PubsAfterPrep.length}: ${JSON.stringify(s6PubsAfterPrep)}`);
        assert.ok(s6PubId, "precondition: prepared publication id must exist");
        assert.equal(s6Pubs.length, 1, `expected exactly 1 publication for the S6 occurrence, got ${s6Pubs.length}`);
        assert.equal(s6Calls, 1, `CountingLinkedIn calls for this pub must == 1, got ${s6Calls}`);
        assert.ok(["published", "api_published"].includes(s6Pubs[0].status), `pub status must be published/api_published, got ${s6Pubs[0].status} (err=${s6Pubs[0].err})`);
        assert.ok(s6Pubs[0].external_post_id, `pub must have externalPostId set, got ${s6Pubs[0].external_post_id}`);
        assert.equal(s6Occ.length, 1);
        assert.equal(s6Occ[0].status, "published", `occurrence must be published, got ${s6Occ[0].status} (err=${s6Occ[0].err})`);
        assert.equal(s6Occ[0].publication_id, s6PubId, "occurrence must link to the published publication");
        assert.equal(Number(s6PublishJobs[0].n), 1, `expected exactly 1 publish job total, got ${s6PublishJobs[0].n}`);
      });
    }
  } finally {
    await cleanupTenants([t, ...rpcTenants]);
    await clearSimNow().catch(() => undefined);
    restoreRealClock();
  }
  console.log("DIRECT SCHEDULE RESULT", summary());
  await closePg(); process.exit(summary().failed ? 1 : 0);
}
main().catch(async (e) => { console.error("FATAL", e); await clearSimNow().catch(() => undefined); restoreRealClock(); await closePg().catch(() => undefined); process.exit(1); });
