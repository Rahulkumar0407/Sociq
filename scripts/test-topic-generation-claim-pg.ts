/**
 * Atomic autonomous topic exclusivity — concurrent discovery vs occurrence
 * preparation race (same topic, different slots), disposable PostgreSQL,
 * actual pipeline + dispatcher paths. Requires migration 0039 claim columns.
 *
 * Barrier: the injected generate() blocks the FIRST caller until released.
 * Discovery enters generation; occurrence preparation then begins (advisory
 * cycle lock stale via sim-clock advance) while discovery is blocked.
 * Correct: exactly ONE generate call and ONE live publication; the loser
 * fails bounded/retryable and its retry hits the live-publication guard.
 *
 * Further phases: provider failure releases the claim and a legitimate retry
 * succeeds; expired claims are recoverable and stale holders are fenced;
 * cross-workspace claims are rejected; user-authorized (user_selected)
 * reuse of an already-published topic still generates.
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-topic-generation-claim-pg.ts
 */
import { check, cleanupTenants, closePg, connectLinkedIn, connectPg, createTenant, purgeAuditTenants, saveLLMCredential, sql, store, summary } from "./lib/auditPg";
import { clearSimNow, installSimClock, restoreRealClock, setSimNow } from "./lib/simClock";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { fingerprintForKeywords, istDateKey, TRENDING_DISCOVERY_DIMS } from "@/lib/trending/canonical";
import { generateTitleHash, generateUrlHash } from "@/lib/agent/deduplication";
import { registerPublisher } from "@/lib/publishing/registry";
import assert from "node:assert/strict";

const RealFetch = globalThis.fetch;
function mockJudge() {
  const AUDIT = process.env.AUDIT_REST_URL!;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : (input as Request).url;
    if (url.startsWith(AUDIT)) return RealFetch(input as never, init);
    if (url.startsWith("https://api.groq.com/openai/v1/chat/completions")) {
      const content = JSON.stringify({ technicalSignificance: 18, novelty: 16, practicalImpact: 16, personaAlignment: 17, sourceQuality: 16, totalScore: 83, decision: "ACCEPT", rationale: "ok" });
      return new Response(JSON.stringify({ id: "m", model: "openai/gpt-oss-120b", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }], usage: {} }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`BLOCKED external fetch: ${url}`);
  }) as typeof fetch;
}

const PARAS = [
  "Connection pools fail quietly when idle timeouts differ between the client library and the proxy, so the first query after a quiet period pays for a reconnect nobody planned for.",
  "Lease fencing with claim tokens prevents two workers from believing they both own the same job, and comparing the token before committing keeps at-least-once delivery from becoming duplicate publishing.",
  "Bounded retries with jittered backoff and dead-lettering at maximum attempts make a scheduler safe to run unattended. Each completed step records exactly what happened for later audit.",
  "Recording evidence scores and provenance on every draft makes autonomous decisions reviewable after the fact, which matters before trusting automation to publish in your name.",
  "The practical lesson is narrow: make the commit point atomic, fence stale owners at that point, and let expiry recover crashed workers without a second external effect.",
];
const longText = `Kubernetes lease fencing deserves a closer look from engineers.\n\n${PARAS.join("\n\n")}`;

let genCalls = 0;
let barrierArmed = true;
const throwOnceFor = new Set<string>();
let enteredFirst!: () => void;
const firstEntered = new Promise<void>((r) => { enteredFirst = r; });
let releaseFirst!: () => void;
const firstRelease = new Promise<void>((r) => { releaseFirst = r; });
const DEPS = {
  research: async () => ({ fullText: longText, keyTakeaways: ["lease fencing"], codeSnippets: [], origin: "model", provider: "groq", model: "mock-research", extraction: { method: "readability", charCount: longText.length } }),
  generate: async (topic: any) => {
    genCalls++;
    if (barrierArmed && genCalls === 1) {
      enteredFirst();
      await firstRelease;
    }
    if (topic._id && throwOnceFor.has(topic._id)) {
      throwOnceFor.delete(topic._id);
      throw new Error("provider boom (injected)");
    }
    return {
      title: topic.title, content: longText, summary: topic.title,
      whySelected: "Matches the workspace focus with concrete mechanisms.",
      whyNow: "Relevant to production reliability decisions.",
      keyTakeaways: ["lease fencing"], sources: [topic.url], persona: "Creator",
      generation: { origin: "model", provider: "groq", model: "mock-writer", fallbackUsed: false, validated: false, validator: "pending", researchSources: [topic.url] },
    };
  },
} as never;

class CountingLinkedIn {
  calls = 0;
  readonly platform = "linkedin" as const; readonly deliveryMode = "api" as const;
  async publish(input: any) { this.calls++; return { success: true, platform: "linkedin", publishedAt: new Date(), externalPostId: `urn:li:share:race_${this.calls}`, externalUrl: "https://www.linkedin.com/x", operationId: input.idempotencyKey }; }
  async verifyCredentials() { return { valid: true }; }
}

async function main() {
  await connectPg(); await purgeAuditTenants();
  installSimClock();
  mockJudge();
  const publisher = new CountingLinkedIn();
  registerPublisher("api:linkedin", publisher as never);
  const t = await createTenant("topic-race");
  try {
    await store.savePersona(t.workspaceId, { workspaceId: t.workspaceId, name: "race", bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
    await store.addInterest(t.workspaceId, "kubernetes");
    await store.setWorkspaceAutomationPreferences(t.workspaceId, {
      mode: "autonomous", autoPublishEnabled: true, publishingConsent: true,
      postingTime: "09:00", postingTimes: ["09:00", "11:00"], timezone: "UTC", postingFrequency: "daily",
      dailyDiscoveryEnabled: true, dailyDiscoveryTime: "00:00",
    });
    await store.syncScheduleSlots(t.workspaceId, { times: ["09:00", "11:00"], frequency: "daily", enabled: true });
    await connectLinkedIn(t, "race");
    await saveLLMCredential(t, "groq", "gsk_race_probe");
    await store.updateAgentState(t.workspaceId, { aiProviderBlocked: false, aiProviderBlockReason: undefined, aiProviderBlockUntil: undefined });

    const T0 = new Date("2027-03-22T08:30:00Z");
    await setSimNow(T0);
    const fp = fingerprintForKeywords(["kubernetes"]);
    const title = "kubernetes inference agentruntime raceprobe";
    const url = "https://example.org/raceprobe";
    const nowIso = new Date().toISOString();
    await store.createTrendingBatch({
      batchDate: istDateKey(), interestFingerprint: fp.fingerprint, ...TRENDING_DISCOVERY_DIMS,
      canonicalInterestIds: fp.interestIds, status: "ready",
      candidates: [{
        title, url, urlHash: generateUrlHash(url), titleHash: generateTitleHash(title), source: "HackerNews",
        snippet: longText, publishedAt: new Date(Date.now() - 3600_000).toISOString(), fetchedAt: nowIso,
        editorialScore: 80, scoreBreakdown: { technicalSignificance: 16, novelty: 15, practicalImpact: 15, personaAlignment: 16, sourceQuality: 12 },
        interestMatches: fp.interestIds, rationale: "Single-source match from HackerNews.", sources: ["HackerNews"],
        evidence: [{ source: "HackerNews", sourceKey: "HackerNews", providerId: "hn:raceprobe", url, canonicalUrl: url, sourcePublishedAt: new Date(Date.now() - 3600_000).toISOString(), retrievedAt: nowIso, activity: { kind: "points", value: 180, label: "points", qualifiesAsTrendSignal: true } }],
      }],
      sourceEvidence: { fetchedAt: nowIso, sources: [{ source: "HackerNews", ok: true, itemCount: 1 }], rawItemCount: 1, dedupedItemCount: 1, expiresAt: new Date(Date.now() + 6 * 3600_000).toISOString() },
      llmRankingCalls: 0, maxAttempts: 3, completedAt: new Date(),
    } as never);

    // Start discovery; it will block inside generate() at the barrier.
    const discoveryPromise = runAutonomousCycle(t.workspaceId, store, { dependencies: DEPS });
    await firstEntered;
    console.log("  discovery entered generate (barrier held)");

    // Simulate the advisory-lock bypass window (two workers both passed the
    // read-then-set isProcessing check): clear the advisory lock WITHOUT
    // advancing the DB clock past the generation-claim lease, so the claim
    // (300s) is still held by discovery when occurrence preparation starts.
    await sql(`update public.agent_state set is_processing=false where workspace_id=$1`, [t.workspaceId]);

    // Reserve the 11:00 occurrence (different slot) for the same topic the
    // discovery cycle just saved/judged, enqueue prep job, run dispatcher.
    const slots = await store.listScheduleSlots(t.workspaceId);
    const slot11 = slots.find((s: any) => s.localTime === "11:00") ?? slots[1];
    const occRes = await store.reserveSlotOccurrence({
      workspaceId: t.workspaceId, slotId: slot11._id, localDate: "2027-03-22",
      scheduledAt: new Date("2027-03-22T11:00:00Z"), expectedRevision: slot11.revision, origin: "autonomous",
    } as never);
    console.log("  occurrence reserved:", occRes.occurrenceId);
    await store.createAutomationJob({
      workspaceId: t.workspaceId, jobType: "autonomous_cycle", status: "queued", runAt: new Date(),
      payload: { triggeredBy: "probe", occurrenceId: occRes.occurrenceId, scheduledAt: "2027-03-22T11:00:00.000Z" },
    } as never);

    const batchPromise = processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
    // Give the occurrence path a real chance to reach generate().
    await new Promise((r) => setTimeout(r, 3000));
    const callsWhileBlocked = genCalls;
    console.log(`  generate calls while discovery blocked: ${callsWhileBlocked}`);
    releaseFirst();
    barrierArmed = false;
    const [disc, batch] = await Promise.allSettled([discoveryPromise, batchPromise]);
    console.log("  discovery:", JSON.stringify(disc.status === "fulfilled" ? disc.value : String(disc.reason)).slice(0, 240));
    console.log("  batch:", JSON.stringify(batch.status === "fulfilled" ? { claimed: (batch.value as any).claimedCount, completed: (batch.value as any).completedCount, failed: (batch.value as any).failedCount } : String(batch.reason)));

    // Drain any retry of the prep job (loser path) — must not generate again.
    await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(Date.now() + 60000), dependencies: DEPS });

    const pubs = await sql<any>(`select status, scheduled_at, occurrence_id from public.publications where workspace_id=$1 order by created_at`, [t.workspaceId]);
    console.log("  publications:", pubs.map((p: any) => `${p.status}@${p.scheduled_at} occ=${p.occurrence_id ?? "-"}`).join(" | "));
    console.log(`  total generate calls: ${genCalls}`);

    await check("EXACTLY ONE generation and ONE live publication across concurrent discovery+occurrence", async () => {
      assert.equal(genCalls, 1, `expected 1 generate call, got ${genCalls}`);
      const live = pubs.filter((p: any) => ["scheduled", "queued", "ready_to_publish", "publishing", "reconciling", "api_published", "published", "approved", "user_published"].includes(p.status));
      assert.equal(live.length, 1, `expected exactly 1 live publication, got ${live.length}: ${JSON.stringify(pubs)}`);
    });

    const evidence = (exp: string) => ({
      version: 1, qualified: true, confidence: "high", canonicalUrl: "https://example.org/claim",
      primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"],
      evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true },
      trendSignal: { detail: "t" }, gates: [], evidenceExpiresAt: exp, assessedAt: "2027-03-22T00:00:00.000Z",
    });
    const seedTopic = (label: string, score: number) =>
      store.saveTopic(t.workspaceId, {
        workspaceId: t.workspaceId, title: `Claim topic ${label}`, titleHash: `th-claim-${label}`, urlHash: `uh-claim-${label}`,
        source: "HackerNews", url: `https://example.org/claim-${label}`, snippet: longText, status: "ACCEPTED",
        discoveredAt: new Date("2027-03-22T00:00:00Z"), editorialScore: score,
        trendEvidence: evidence("2027-03-24T00:00:00.000Z"),
      } as never);
    const enqueueOccJob = async (slotTime: string, localDate: string, origin: string) => {
      const allSlots = await store.listScheduleSlots(t.workspaceId);
      const slotRow = allSlots.find((s: any) => s.localTime === slotTime) ?? allSlots[0];
      const r = await store.reserveSlotOccurrence({
        workspaceId: t.workspaceId, slotId: slotRow._id, localDate,
        scheduledAt: new Date(`${localDate}T${slotTime}:00Z`),
        expectedRevision: slotRow.revision, origin,
      } as never);
      await store.createAutomationJob({
        workspaceId: t.workspaceId, jobType: "autonomous_cycle", status: "queued", runAt: new Date(),
        payload: { triggeredBy: "claim-test", occurrenceId: r.occurrenceId, scheduledAt: new Date(`${localDate}T${slotTime}:00Z`).toISOString() },
      } as never);
      return r.occurrenceId as string;
    };

    await check("Provider failure releases claim; legitimate retry succeeds exactly once", async () => {
      const topic2 = await seedTopic("retry", 90);
      throwOnceFor.add(topic2._id!);
      await enqueueOccJob("11:00", "2027-03-23", "autonomous");
      const now1 = new Date();
      await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: now1, dependencies: DEPS });
      const claimAfterFail = await sql<any>(`select generation_claim_token tok from public.topics where id=$1`, [topic2._id]);
      assert.equal(claimAfterFail[0].tok, null, "claim must be released after provider failure");
      const retryAt = new Date(now1.getTime() + 120000);
      await setSimNow(retryAt);
      await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: retryAt, dependencies: DEPS });
      const pubs2 = await sql<any>(`
        select count(*)::int n from public.publications p
        join public.contents c on c.id=p.content_id
        join public.content_ideas i on i.id=c.idea_id
        where p.workspace_id=$1 and i.source_topic_id=$2 and p.status in ('scheduled','api_published','published','ready_to_publish')`, [t.workspaceId, topic2._id]);
      assert.equal(pubs2[0].n, 1, `retry must produce exactly one live publication, got ${pubs2[0].n}`);
    });

    await check("Expired claim recoverable; stale holder fenced; cross-workspace claim rejected", async () => {
      const topic3 = await seedTopic("stale", 95);
      const A = "claim-token-A";
      const B = "claim-token-B";
      assert.equal(await store.claimTopicForAutonomousGeneration(t.workspaceId, topic3._id!, A, 60), true, "A acquires");
      assert.equal(await store.claimTopicForAutonomousGeneration(t.workspaceId, topic3._id!, B, 60), false, "B blocked while A holds");
      assert.equal(await store.claimTopicForAutonomousGeneration("00000000-0000-0000-0000-0000000000aa", topic3._id!, B, 60), false, "other workspace cannot claim");
      await sql(`update public.topics set generation_claim_expires_at = now() - interval '1 minute' where id=$1`, [topic3._id]);
      assert.equal(await store.claimTopicForAutonomousGeneration(t.workspaceId, topic3._id!, B, 60), true, "B acquires after expiry (crash recovery)");
      assert.equal(await store.verifyTopicGenerationClaim(t.workspaceId, topic3._id!, A, 60), false, "stale holder A fenced");
      assert.equal(await store.verifyTopicGenerationClaim(t.workspaceId, topic3._id!, B, 60), true, "current holder B verifies/renews");
      assert.equal(await store.releaseTopicGenerationClaim(t.workspaceId, topic3._id!, A), false, "stale release is a no-op");
      assert.equal(await store.verifyTopicGenerationClaim(t.workspaceId, topic3._id!, B, 60), true, "B intact after stale release attempt");
      assert.equal(await store.releaseTopicGenerationClaim(t.workspaceId, topic3._id!, B), true, "B releases");
      const after = await sql<any>(`select generation_claim_token tok from public.topics where id=$1`, [topic3._id]);
      assert.equal(after[0].tok, null, "claim cleared after release");
      // Hand topic3 to the manual-reuse phase via closure variable on t object
      (t as any)._manualTopicId = topic3._id;
    });

    await check("Ordinary topic saves cannot overwrite claim; publication INSERT fenced atomically by trigger", async () => {
      const topic4 = await seedTopic("saveguard", 40);
      const TOK = "claim-saveguard-token";
      assert.equal(await store.claimTopicForAutonomousGeneration(t.workspaceId, topic4._id!, TOK, 300), true, "acquire claim");
      // Re-save a mapped topic carrying explicit null claim fields (ordinary save path)
      const mapped = await store.getTopicById(t.workspaceId, topic4._id!);
      await store.saveTopic(t.workspaceId, { ...mapped!, status: "QUEUED" as never, generationClaimToken: null, generationClaimedAt: null, generationClaimExpiresAt: null } as never);
      assert.equal(await store.verifyTopicGenerationClaim(t.workspaceId, topic4._id!, TOK, 300), true, "claim survives ordinary saveTopic");
      await store.updateTopic(t.workspaceId, topic4._id!, { status: "ACCEPTED" as never, generationClaimToken: null } as never);
      assert.equal(await store.verifyTopicGenerationClaim(t.workspaceId, topic4._id!, TOK, 300), true, "claim survives ordinary updateTopic");
      // Atomic fence at persistence (migration 0040 trigger)
      const idea4 = await store.createContentIdea(t.workspaceId, { workspaceId: t.workspaceId, title: topic4.title, sourceType: "autopilot", sourceTopicId: topic4._id } as never);
      const content4 = await store.createContent(t.workspaceId, { workspaceId: t.workspaceId, ideaId: idea4._id!, title: topic4.title, canonicalText: longText, status: "ready", metadata: {} } as never);
      const variant4 = await store.createContentVariant(t.workspaceId, { workspaceId: t.workspaceId, contentId: content4._id!, platform: "linkedin", format: "linkedin_post", title: topic4.title, text: longText, characterCount: longText.length, metadata: {} } as never);
      let fenced = false;
      try {
        await store.createPublication(t.workspaceId, {
          workspaceId: t.workspaceId, contentId: content4._id!, contentVariantId: variant4._id!, platform: "linkedin",
          deliveryMode: "api", status: "scheduled" as never, scheduledAt: new Date(), timezone: "UTC",
          metadata: { source: "autopilot", generationClaimToken: "wrong-token" },
        } as never);
      } catch { fenced = true; }
      assert.equal(fenced, true, "publication INSERT with stale/wrong claim token must be fenced by trigger");
      const okPub = await store.createPublication(t.workspaceId, {
        workspaceId: t.workspaceId, contentId: content4._id!, contentVariantId: variant4._id!, platform: "linkedin",
        deliveryMode: "api", status: "scheduled" as never, scheduledAt: new Date(), timezone: "UTC",
        metadata: { source: "autopilot", generationClaimToken: TOK },
      } as never);
      assert.ok(okPub._id, "publication INSERT with current claim token succeeds");
      assert.equal(await store.releaseTopicGenerationClaim(t.workspaceId, topic4._id!, TOK), true, "release after fence checks");
    });

    await check("Trigger FOR UPDATE lock blocks concurrent takeover until publication transaction commits", async () => {
      const topic5 = await seedTopic("lockhold", 30);
      const TOK5 = "claim-lockhold-token";
      assert.equal(await store.claimTopicForAutonomousGeneration(t.workspaceId, topic5._id!, TOK5, 300), true, "acquire claim");
      const idea5 = await store.createContentIdea(t.workspaceId, { workspaceId: t.workspaceId, title: topic5.title, sourceType: "autopilot", sourceTopicId: topic5._id } as never);
      const content5 = await store.createContent(t.workspaceId, { workspaceId: t.workspaceId, ideaId: idea5._id!, title: topic5.title, canonicalText: longText, status: "ready", metadata: {} } as never);
      const variant5 = await store.createContentVariant(t.workspaceId, { workspaceId: t.workspaceId, contentId: content5._id!, platform: "linkedin", format: "linkedin_post", title: topic5.title, text: longText, characterCount: longText.length, metadata: {} } as never);
      await sql(`begin`);
      try {
        await sql(
          `insert into public.publications (workspace_id, content_id, content_variant_id, platform, delivery_mode, status, scheduled_at, metadata)
           values ($1,$2,$3,'linkedin','api','scheduled', now(), $4::jsonb)`,
          [t.workspaceId, content5._id, variant5._id, JSON.stringify({ source: "autopilot", generationClaimToken: TOK5 })],
        );
        let settled = false;
        const takeover = store
          .claimTopicForAutonomousGeneration(t.workspaceId, topic5._id!, "claim-takeover-token", 300)
          .then((v) => { settled = true; return v; });
        await new Promise((r) => setTimeout(r, 1000));
        assert.equal(settled, false, "takeover claim must block on the topic row lock until publication commits");
        await sql(`commit`);
        assert.equal(await takeover, false, "after commit, takeover claim must fail (live publication now exists)");
      } catch (err) {
        await sql(`rollback`).catch(() => undefined);
        throw err;
      }
      assert.equal(await store.releaseTopicGenerationClaim(t.workspaceId, topic5._id!, TOK5), true, "owner release still works after commit");
    });

    await check("Successful job completion clears stale error text", async () => {
      const job = await store.createAutomationJob({
        workspaceId: t.workspaceId, jobType: "notification", status: "queued", runAt: new Date(), maxAttempts: 5, payload: {},
      } as never);
      const now = new Date();
      const [c1] = await store.claimAutomationJobs("w-stale", 1, t.workspaceId, ["notification"], now);
      await store.failAutomationJob(c1._id!, "transient boom", now, false, "w-stale", c1.claimToken!, now);
      const [c2] = await store.claimAutomationJobs("w-stale2", 1, t.workspaceId, ["notification"], now);
      await store.completeAutomationJob(c2._id!, "w-stale2", c2.claimToken!, now);
      const rows = await sql<any>(`select status,last_error,failed_at from public.automation_jobs where id=$1`, [job._id]);
      assert.equal(rows[0].status, "completed");
      assert.equal(rows[0].last_error, null, `stale last_error must clear on completion, got ${rows[0].last_error}`);
      assert.equal(rows[0].failed_at, null, "failed_at must clear on completion");
    });

    await check("User-authorized manual (user_selected) reuse still generates for already-published topic", async () => {
      const topic3Id = (t as any)._manualTopicId as string;
      // Seed a live publication for topic3 (as if manually published earlier).
      const idea = await store.createContentIdea(t.workspaceId, { workspaceId: t.workspaceId, title: "Claim topic stale", sourceType: "topic", sourceTopicId: topic3Id } as never);
      const content = await store.createContent(t.workspaceId, { workspaceId: t.workspaceId, ideaId: idea._id!, title: "Claim topic stale", canonicalText: longText, status: "ready", metadata: {} } as never);
      const variant = await store.createContentVariant(t.workspaceId, { workspaceId: t.workspaceId, contentId: content._id!, platform: "linkedin", format: "linkedin_post", title: "Claim topic stale", text: longText, characterCount: longText.length, metadata: {} } as never);
      await store.createPublication(t.workspaceId, {
        workspaceId: t.workspaceId, contentId: content._id!, contentVariantId: variant._id!, platform: "linkedin",
        deliveryMode: "api", status: "api_published" as never, scheduledAt: new Date("2027-03-22T09:00:00Z"), timezone: "UTC",
        externalPostId: "urn:li:share:manual-seed", metadata: { source: "manual" },
      } as never);
      const before = genCalls;
      await enqueueOccJob("09:00", "2027-03-23", "user_selected");
      const now2 = new Date();
      await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: now2, dependencies: DEPS });
      assert.ok(genCalls > before, `user_selected generation must run (calls ${before} -> ${genCalls})`);
      const pubs3 = await sql<any>(`
        select count(*)::int n from public.publications p
        join public.contents c on c.id=p.content_id
        join public.content_ideas i on i.id=c.idea_id
        where p.workspace_id=$1 and i.source_topic_id=$2`, [t.workspaceId, topic3Id]);
      assert.ok(pubs3[0].n >= 2, `manual reuse must create an additional publication row, got ${pubs3[0].n}`);
    });
  } finally {
    await cleanupTenants([t]);
    await clearSimNow().catch(() => undefined);
    restoreRealClock();
  }
  console.log("RACE PROBE RESULT", summary());
  await closePg(); process.exit(summary().failed ? 1 : 0);
}
main().catch(async (e) => { console.error("FATAL", e); await clearSimNow().catch(() => undefined); restoreRealClock(); await closePg().catch(() => undefined); process.exit(1); });
