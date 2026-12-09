/**
 * RED regression (pre-fix) — preparation-job exhaustion must terminalize the
 * bound slot occurrence on disposable PG.
 *
 * Contract under test (implementation lands later; this file defines it):
 *  - A preparation (`autonomous_cycle`) job bound to an occurrence via
 *    `payload.occurrenceId` that exhausts / dead-letters through the REAL
 *    dispatcher failure path (`processAutomationBatch` ->
 *    `executeAutonomousCycleForWorkspace` -> pipeline failure ->
 *    `calculateNextRetry(attempts, maxAttempts)` -> `failAutomationJob`
 *    dead-letter) must terminalize that occurrence:
 *      * occurrence was `planned`/`preparing` with no `publicationId`
 *        -> status = 'missed' if scheduledAt <= now, else 'failed';
 *      * NEVER left in 'preparing' after exhaustion;
 *      * `errorMessage` non-empty and derived from the job error
 *        (here: contains the deterministic generation-failure marker that
 *        lands in the job's `last_error`).
 *  - An occurrence already 'cancelled' must NOT be overwritten by
 *    exhaustion terminalization (guard case).
 *  - An occurrence with an ACTIVE replacement preparation job
 *    (queued/processing `autonomous_cycle` bound via
 *    `payload.occurrenceId`, enqueued after the original job
 *    dead-lettered) must NOT be terminalized by the dead-letter
 *    sweep (step 4c); once the replacement is gone the sweep
 *    terminalizes it normally (Case 4).
 *  - Intermediate (non-final) attempts must NOT terminalize: while the job
 *    still has retries left the occurrence stays 'preparing' so a later
 *    retry can still prepare it.
 *
 * Driving the failure: generation is injected to throw deterministically
 * (`PREP_EXHAUSTION_BOOM`). `publishTopic` awaits the injected `generate`
 * with no local catch, so the throw surfaces as a failed cycle, the
 * dispatcher throws it as the job error, and exhaustion is reached either
 * by a real first retry followed by setting the job row near max attempts
 * (attempts = maxAttempts-1 via SQL, so the next claim bumps it to max and
 * `calculateNextRetry` dead-letters), or by pre-setting attempts near max
 * before the single processing pass. Terminalization itself is NEVER
 * faked with a direct occurrence UPDATE in this file — the only SQL
 * writes are (a) job attempts setup, (b) the cancelled-guard setup, and
 * (c) Case 4's dead-letter / active-replacement job-row setup (plus
 * removing the replacement's active state between its two batches).
 * Occurrence rows are only ever read here, never written directly.
 *
 * RED pre-fix expectation: jobs dead-letter correctly (existing dispatcher
 * behaviour), but occurrences stay 'preparing' with NULL error_message,
 * so the terminal-status / error assertions FAIL. The cancelled guard
 * passes both pre- and post-fix by design (it protects against a naive
 * terminalizer overwriting user cancellations).
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-prep-exhaustion-terminal-pg.ts
 */
import { check, cleanupTenants, closePg, connectLinkedIn, connectPg, createTenant, purgeAuditTenants, saveLLMCredential, sql, store, summary } from "./lib/auditPg";
import { clearSimNow, installSimClock, restoreRealClock, setSimNow } from "./lib/simClock";
import { enqueueAutonomousCycleJob } from "@/lib/automation/queue";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import assert from "node:assert/strict";

const longText = `Kubernetes lease fencing deserves a closer look from engineers.\n\nConnection pools fail quietly when idle timeouts differ between the client library and the proxy, so the first query after a quiet period pays for a reconnect nobody planned for. Lease fencing with claim tokens prevents two workers from believing they both own the same job, and comparing the token before committing keeps at-least-once delivery from becoming duplicate publishing.\n\nBounded retries with jittered backoff and dead-lettering at maximum attempts make a scheduler safe to run unattended. Each completed step records exactly what happened for later audit. Recording evidence and provenance on every draft makes autonomous decisions reviewable after the fact.\n\nThe practical lesson is narrow: make the commit point atomic, fence stale owners at that point, and let expiry recover crashed workers without a second external effect. Teams that adopt that discipline can schedule confidently days ahead, because the plan on the calendar is the same plan the scheduler will execute.`;

const BOOM = "PREP_EXHAUSTION_BOOM mocked generation failure";
// Deterministic failure injected at the generation dependency: the real
// pipeline/dispatcher code runs end-to-end, only the LLM writer is replaced.
const FAILING_DEPS = {
  research: async () => ({ fullText: longText, keyTakeaways: ["lease fencing"], codeSnippets: [], origin: "model", provider: "groq", model: "mock-research", extraction: { method: "readability", charCount: longText.length } }),
  generate: async () => { throw new Error(BOOM); },
} as never;

async function makeTopic(workspaceId: string, label: string, urlPath: string) {
  return store.saveTopic(workspaceId, {
    workspaceId, title: `Prep exhaustion idea ${label}`, titleHash: `th-prepexh-${label}-${Date.now()}`, urlHash: `uh-prepexh-${label}-${Date.now()}`,
    source: "HackerNews", url: `https://example.org/${urlPath}`, snippet: longText, status: "EVALUATED",
    discoveredAt: new Date(), editorialScore: 80,
    trendEvidence: { version: 1, qualified: true, confidence: "high", canonicalUrl: `https://example.org/${urlPath}`, primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"], evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true }, trendSignal: { detail: "t" }, gates: [], evidenceExpiresAt: "2027-03-25T00:00:00.000Z", assessedAt: "2027-03-22T00:00:00.000Z" },
  } as never);
}

async function occRow(occurrenceId: string) {
  const rows = await sql<any>(`select status,slot_id,idea_id,publication_id,origin,scheduled_at,left(error_message,300) err from public.scheduled_slot_occurrences where id=$1`, [occurrenceId]);
  return rows[0];
}
async function jobRow(jobId: string) {
  const rows = await sql<any>(`select status,attempts,max_attempts,left(last_error,300) err from public.automation_jobs where id=$1`, [jobId]);
  return rows[0];
}
async function pubCountForOccurrence(workspaceId: string, occurrenceId: string) {
  const rows = await sql<any>(`select count(*)::int n from public.publications where workspace_id=$1 and occurrence_id=$2`, [workspaceId, occurrenceId]);
  return rows[0].n as number;
}

async function main() {
  await connectPg(); await purgeAuditTenants();
  installSimClock();
  const t = await createTenant("prep-exhaustion-probe");
  const t4 = await createTenant("prep-exhaustion-active-replacement");
  try {
    await store.savePersona(t.workspaceId, { workspaceId: t.workspaceId, name: "probe", bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
    await store.setWorkspaceAutomationPreferences(t.workspaceId, {
      mode: "manual", autoPublishEnabled: false, publishingConsent: false,
      postingTimes: ["09:00", "11:00"], timezone: "UTC", postingFrequency: "daily",
    });
    await store.syncScheduleSlots(t.workspaceId, { times: ["09:00", "11:00"], frequency: "daily", enabled: true });
    await connectLinkedIn(t, "prepexhprobe");
    await saveLLMCredential(t, "groq", "gsk_prep_exhaustion_probe");
    const slots = await store.listScheduleSlots(t.workspaceId);
    const slotAt = (localTime: string) => slots.find((s: any) => s.localTime === localTime) ?? slots[0];

    async function reserveAndEnqueue(label: string, slotLocalTime: string, localDate: string, scheduledAtIso: string) {
      const topic = await makeTopic(t.workspaceId, label, `prep-exhaustion-${label}`);
      const reservation = await store.reserveTopicForSchedule({
        workspaceId: t.workspaceId, topicId: topic._id!, slotId: slotAt(slotLocalTime)._id, localDate,
        scheduledAt: new Date(scheduledAtIso), timezone: "UTC",
        authorizeGeneration: true, authorizeAutoPublish: true, replaceExisting: false, platform: "linkedin",
      } as never);
      assert.equal(reservation.conflict, false, `reservation for ${label} must not conflict: ${JSON.stringify(reservation)}`);
      assert.ok(reservation.occurrenceId, `reservation for ${label} must return occurrenceId`);
      const job = await enqueueAutonomousCycleJob(t.workspaceId, new Date(), {
        force: true, customStore: store,
        payload: { triggeredBy: "manual_topic_schedule", triggeredByUserId: t.userId, origin: "user_selected", occurrenceId: reservation.occurrenceId, topicId: topic._id, scheduledAt: new Date(scheduledAtIso).toISOString(), timezone: "UTC", authorizeGeneration: true, authorizeAutoPublish: true },
      });
      return { topic, reservation, job };
    }

    async function setAttemptsNearMax(jobId: string) {
      // Setup only (allowed driving method): next claim bumps attempts to
      // max_attempts, so the dispatcher failure dead-letters via
      // calculateNextRetry(attempts >= maxAttempts).
      await sql(`update public.automation_jobs set attempts = greatest(coalesce(max_attempts,5) - 1, 0) where id=$1`, [jobId]);
    }

    async function processBatch(workspaceId: string = t.workspaceId) {
      const batch = await processAutomationBatch({ customStore: store, workspaceId, batchSize: 5, now: new Date(), dependencies: FAILING_DEPS });
      console.log("  batch:", JSON.stringify(batch).slice(0, 400));
      return batch;
    }

    // ---------- Case 1: future slot -> 'failed' (real retry, then exhaustion) ----------
    await setSimNow(new Date("2027-03-22T08:30:00Z"));
    const c1 = await reserveAndEnqueue("failed-branch", "11:00", "2027-03-23", "2027-03-23T11:00:00.000Z");
    console.log("  case1 occurrence/job:", c1.reservation.occurrenceId, c1.job._id);

    await check("case1 precondition: occurrence preparing, no publicationId, no publications", async () => {
      const occ = await occRow(c1.reservation.occurrenceId!);
      assert.equal(occ.status, "preparing");
      assert.equal(occ.publication_id, null);
      assert.equal(occ.idea_id, c1.topic._id);
      assert.equal(await pubCountForOccurrence(t.workspaceId, c1.reservation.occurrenceId!), 0);
    });

    await processBatch(); // attempt 1 of 5: retryable failure, must NOT terminalize yet
    await check("case1 intermediate attempt: job re-queued for retry (not dead-lettered) with the generation error", async () => {
      const job = await jobRow(c1.job._id!);
      console.log("  case1 job after attempt1:", JSON.stringify(job));
      assert.equal(job.status, "queued", `non-final failure must requeue for retry, got ${job.status}`);
      assert.ok(String(job.err ?? "").includes(BOOM), `job error must carry the failure marker, got ${job.err}`);
    });
    await check("case1 intermediate attempt: occurrence stays 'preparing' while retries remain", async () => {
      const occ = await occRow(c1.reservation.occurrenceId!);
      console.log("  case1 occurrence after attempt1:", JSON.stringify(occ));
      assert.equal(occ.status, "preparing", `occurrence must remain preparing until exhaustion, got ${occ.status}`);
    });

    // Advance past the jittered retry delay (max 60s for attempt 1), then
    // put the job one claim away from exhaustion and process for real.
    await setSimNow(new Date("2027-03-22T08:40:00Z"));
    await setAttemptsNearMax(c1.job._id!);
    await processBatch();
    await check("case1 exhaustion (future slot): job dead-letters at max attempts with the generation error", async () => {
      const job = await jobRow(c1.job._id!);
      console.log("  case1 job after exhaustion:", JSON.stringify(job));
      assert.equal(job.status, "dead_letter", `job must dead-letter, got ${job.status}`);
      assert.equal(job.attempts, job.max_attempts, `attempts ${job.attempts} must equal max_attempts ${job.max_attempts}`);
      assert.ok(String(job.err ?? "").includes(BOOM), `job error must carry the failure marker, got ${job.err}`);
    });
    await check("case1 exhaustion (future slot): occurrence terminalized to 'failed', never left 'preparing', errorMessage derived from job error", async () => {
      const occ = await occRow(c1.reservation.occurrenceId!);
      console.log("  case1 occurrence after exhaustion:", JSON.stringify(occ));
      assert.equal(occ.status, "failed", `scheduledAt (2027-03-23) > now (2027-03-22) must terminalize to failed, got ${occ.status}`);
      assert.notEqual(occ.status, "preparing");
      assert.ok(String(occ.err ?? "").trim().length > 0, "occurrence errorMessage must be non-empty");
      assert.ok(String(occ.err ?? "").includes(BOOM), `occurrence errorMessage must be derived from the job error (${BOOM}), got ${occ.err}`);
      assert.equal(occ.publication_id, null);
      assert.equal(await pubCountForOccurrence(t.workspaceId, c1.reservation.occurrenceId!), 0);
    });

    // ---------- Case 2: past slot -> 'missed' (pre-set near max, single pass) ----------
    await setSimNow(new Date("2027-03-22T09:05:00Z")); // scheduledAt 09:00 is now in the past
    const c2 = await reserveAndEnqueue("missed-branch", "09:00", "2027-03-22", "2027-03-22T09:00:00.000Z");
    console.log("  case2 occurrence/job:", c2.reservation.occurrenceId, c2.job._id);
    await setAttemptsNearMax(c2.job._id!);
    await processBatch();
    await check("case2 exhaustion (past slot): job dead-letters at max attempts with the generation error", async () => {
      const job = await jobRow(c2.job._id!);
      console.log("  case2 job after exhaustion:", JSON.stringify(job));
      assert.equal(job.status, "dead_letter", `job must dead-letter, got ${job.status}`);
      assert.equal(job.attempts, job.max_attempts, `attempts ${job.attempts} must equal max_attempts ${job.max_attempts}`);
      assert.ok(String(job.err ?? "").includes(BOOM), `job error must carry the failure marker, got ${job.err}`);
    });
    await check("case2 exhaustion (past slot): occurrence terminalized to 'missed', never left 'preparing', errorMessage derived from job error", async () => {
      const occ = await occRow(c2.reservation.occurrenceId!);
      console.log("  case2 occurrence after exhaustion:", JSON.stringify(occ));
      assert.equal(occ.status, "missed", `scheduledAt (2027-03-22T09:00) <= now (2027-03-22T09:05) must terminalize to missed, got ${occ.status}`);
      assert.notEqual(occ.status, "preparing");
      assert.ok(String(occ.err ?? "").trim().length > 0, "occurrence errorMessage must be non-empty");
      assert.ok(String(occ.err ?? "").includes(BOOM), `occurrence errorMessage must be derived from the job error (${BOOM}), got ${occ.err}`);
      assert.equal(occ.publication_id, null);
      assert.equal(await pubCountForOccurrence(t.workspaceId, c2.reservation.occurrenceId!), 0);
    });

    // ---------- Case 3: cancelled guard (exhaustion must NOT overwrite) ----------
    const c3 = await reserveAndEnqueue("cancelled-guard", "09:00", "2027-03-24", "2027-03-24T09:00:00.000Z");
    console.log("  case3 occurrence/job:", c3.reservation.occurrenceId, c3.job._id);
    await setAttemptsNearMax(c3.job._id!);
    // Setup only: user cancels the occurrence before the final attempt runs.
    await store.updateSlotOccurrence(t.workspaceId, c3.reservation.occurrenceId!, { status: "cancelled", cancelledAt: new Date() } as never);
    await check("case3 precondition: occurrence cancelled before final attempt", async () => {
      const occ = await occRow(c3.reservation.occurrenceId!);
      assert.equal(occ.status, "cancelled");
      assert.equal(occ.publication_id, null);
    });
    await processBatch();
    await check("case3 exhaustion: job dead-letters through the dispatcher (reservation rejected for cancelled occurrence)", async () => {
      const job = await jobRow(c3.job._id!);
      console.log("  case3 job after exhaustion:", JSON.stringify(job));
      assert.equal(job.status, "dead_letter", `job must dead-letter, got ${job.status}`);
      assert.equal(job.attempts, job.max_attempts);
      assert.ok(String(job.err ?? "").trim().length > 0, "job error must be recorded");
    });
    await check("case3 guard: cancelled occurrence is NOT overwritten by exhaustion terminalization", async () => {
      const occ = await occRow(c3.reservation.occurrenceId!);
      console.log("  case3 occurrence after exhaustion:", JSON.stringify(occ));
      assert.equal(occ.status, "cancelled", `cancelled occurrence must stay cancelled, got ${occ.status}`);
    });

    // ---------- Case 4: active replacement guard (dead-letter sweep, step 4c) ----------
    // Fresh tenant (t4) so the sweep's dead-letter list contains exactly
    // this case's J1. J1 is a dead-lettered prep job (status/attempts/
    // last_error set up via SQL on the job row only, following the
    // job-attempts setup pattern above — the occurrence is never written
    // directly). J2 is an ACTIVE replacement prep job bound to the same
    // occurrence, with run_at safely in the future so the batch claim
    // due-gate never executes it. Sweep 4c must skip the occurrence while
    // J2 is active, and terminalize it once J2 is no longer active.
    await store.savePersona(t4.workspaceId, { workspaceId: t4.workspaceId, name: "probe", bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
    await store.setWorkspaceAutomationPreferences(t4.workspaceId, {
      mode: "manual", autoPublishEnabled: false, publishingConsent: false,
      postingTimes: ["09:00", "11:00"], timezone: "UTC", postingFrequency: "daily",
    });
    await store.syncScheduleSlots(t4.workspaceId, { times: ["09:00", "11:00"], frequency: "daily", enabled: true });
    await connectLinkedIn(t4, "prepexh4probe");
    await saveLLMCredential(t4, "groq", "gsk_prep_exhaustion_probe4");
    const t4Slots = await store.listScheduleSlots(t4.workspaceId);
    const t4Slot = t4Slots.find((s: any) => s.localTime === "11:00") ?? t4Slots[0];
    assert.ok(t4Slot?._id, "case4 needs a schedule slot");

    await setSimNow(new Date("2027-03-22T09:15:00Z")); // occurrence slot (2027-03-23) is in the future
    const c4Topic = await makeTopic(t4.workspaceId, "active-replacement", "prep-exhaustion-active-replacement");
    const c4Reservation = await store.reserveTopicForSchedule({
      workspaceId: t4.workspaceId, topicId: c4Topic._id!, slotId: t4Slot._id, localDate: "2027-03-23",
      scheduledAt: new Date("2027-03-23T11:00:00.000Z"), timezone: "UTC",
      authorizeGeneration: true, authorizeAutoPublish: true, replaceExisting: false, platform: "linkedin",
    } as never);
    assert.equal(c4Reservation.conflict, false, `case4 reservation must not conflict: ${JSON.stringify(c4Reservation)}`);
    assert.ok(c4Reservation.occurrenceId, "case4 reservation must return occurrenceId");
    const c4OccId = c4Reservation.occurrenceId!;
    const c4Payload = { triggeredBy: "manual_topic_schedule", triggeredByUserId: t4.userId, origin: "user_selected", occurrenceId: c4OccId, topicId: c4Topic._id, scheduledAt: "2027-03-23T11:00:00.000Z", timezone: "UTC", authorizeGeneration: true, authorizeAutoPublish: true };

    // J1: the original prep job, dead-lettered at max attempts with BOOM.
    const c4J1 = await enqueueAutonomousCycleJob(t4.workspaceId, new Date(), {
      force: true, customStore: store, payload: c4Payload,
    });
    await sql(`update public.automation_jobs set status='dead_letter', attempts=max_attempts, last_error=$2 where id=$1`, [c4J1._id, BOOM]);

    // J2: ACTIVE replacement (queued, same occurrenceId), run_at safely
    // future so the claim due-gate never executes it during the batches.
    const c4J2 = await enqueueAutonomousCycleJob(t4.workspaceId, new Date("2027-03-24T09:15:00.000Z"), {
      force: true, customStore: store, payload: c4Payload,
    });
    console.log("  case4 occurrence/J1/J2:", c4OccId, c4J1._id, c4J2._id);

    await check("case4 precondition: occurrence preparing with J1 dead-lettered (BOOM) and J2 active replacement queued", async () => {
      const occ = await occRow(c4OccId);
      assert.equal(occ.status, "preparing", `case4 occurrence must start preparing, got ${occ.status}`);
      assert.equal(occ.publication_id, null);
      assert.equal(occ.idea_id, c4Topic._id);
      assert.equal(await pubCountForOccurrence(t4.workspaceId, c4OccId), 0);
      const j1 = await jobRow(c4J1._id!);
      assert.equal(j1.status, "dead_letter", `J1 must be dead-lettered in setup, got ${j1.status}`);
      assert.equal(j1.attempts, j1.max_attempts, `J1 attempts ${j1.attempts} must equal max_attempts ${j1.max_attempts}`);
      assert.ok(String(j1.err ?? "").includes(BOOM), `J1 last_error must carry BOOM, got ${j1.err}`);
      const j2 = await jobRow(c4J2._id!);
      assert.equal(j2.status, "queued", `J2 must be an active (queued) replacement, got ${j2.status}`);
    });

    await processBatch(t4.workspaceId); // workspace-scoped so sweep 4c runs; J2 not due, J1 not claimable
    await check("case4 active replacement guard: sweep skips occurrence while J2 queued — still 'preparing', error_message null", async () => {
      const occ = await occRow(c4OccId);
      console.log("  case4 occurrence after batch with active J2:", JSON.stringify(occ));
      assert.equal(occ.status, "preparing", `active replacement must protect occurrence from sweep terminalization, got ${occ.status}`);
      assert.equal(occ.err, null, `error_message must stay null while replacement is active, got ${occ.err}`);
      assert.equal(occ.publication_id, null);
    });

    // Remove J2's active state by marking it completed: disposable audit
    // DB, so the row is kept for evidence but no longer counts as an
    // active replacement — exactly the sweep's guard predicate.
    await sql(`update public.automation_jobs set status='completed' where id=$1`, [c4J2._id]);
    await processBatch(t4.workspaceId);
    await check("case4 sweep terminalizes once replacement gone: occurrence 'failed' (future slot) with BOOM errorMessage", async () => {
      const occ = await occRow(c4OccId);
      console.log("  case4 occurrence after batch without active replacement:", JSON.stringify(occ));
      assert.equal(occ.status, "failed", `scheduledAt (2027-03-23) > now (2027-03-22) must terminalize to failed, got ${occ.status}`);
      assert.ok(String(occ.err ?? "").includes(BOOM), `occurrence errorMessage must be derived from J1 last_error (${BOOM}), got ${occ.err}`);
      assert.equal(occ.publication_id, null);
      assert.equal(await pubCountForOccurrence(t4.workspaceId, c4OccId), 0);
    });
  } finally {
    await cleanupTenants([t, t4]);
    await clearSimNow().catch(() => undefined);
    restoreRealClock();
  }
  console.log("PREP EXHAUSTION TERMINAL RESULT", summary());
  await closePg(); process.exit(summary().failed ? 1 : 0);
}
main().catch(async (e) => { console.error("FATAL", e); await clearSimNow().catch(() => undefined); restoreRealClock(); await closePg().catch(() => undefined); process.exit(1); });
