/**
 * Regression — evergreen fallback & trend-optional publishing on disposable PG.
 *
 * NEW POLICY under test (trend evidence OPTIONAL for publishing):
 *  - E1 autonomous evergreen: an autonomous workspace with persona expertise
 *    + saved interests and ZERO topics still gets an occurrence + preparation
 *    job from the sweep; preparation synthesizes an evergreen topic from
 *    persona expertise/interests (source Manual, EVALUATED-ish, NO fabricated
 *    trendEvidence), schedules exactly one api publication, and publishes it
 *    at the slot exactly once. A second slot must not re-publish the first
 *    slot's publication / duplicate a publication for the same topic.
 *  - E2 manual without evidence: an exact-text manual publication (user
 *    provenance, mirroring app/api/publications route shape) with no topic /
 *    trend evidence publishes exactly once at its scheduled time.
 *  - E3 manual with expired evidence: a topic-sourced publication whose
 *    linked topic carries qualified-but-expired trend evidence publishes
 *    exactly once (not TREND_EVIDENCE_STALE failed).
 *  - E4 (fabricated duration-claim safeguard at publish tick) is covered at
 *    eligibility level in test-trend-evidence-and-provenance.ts (test 15/19);
 *    not duplicated here.
 *
 * RED pre-fix expectations: E1 sweep skips job creation with zero qualified
 * topics (no occurrence job, no synthesized topic/pub); E3 fails
 * TREND_EVIDENCE_STALE at dispatch. E2 is a GREEN anchor pre+post (user
 * exact-text was already trend not_required).
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-evergreen-fallback-pg.ts
 */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { check, cleanupTenants, closePg, connectLinkedIn, connectPg, createTenant, purgeAuditTenants, saveLLMCredential, sql, store, summary, type Tenant } from "./lib/auditPg";
import { clearSimNow, installSimClock, restoreRealClock, setSimNow } from "./lib/simClock";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";
import { registerPublisher } from "@/lib/publishing/registry";
import { enqueuePublishJob } from "@/lib/automation/queue";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";

const PARAGRAPHS = [
  "Connection pools fail quietly when idle timeouts differ between the client library and the proxy in front of the database, so the first query after a quiet period pays for a reconnect that nobody planned for.",
  "Backpressure works only when every stage can say no. A queue that accepts everything simply moves the failure to memory, where it arrives later and with far less context about which producer caused it.",
  "Idempotency keys turn a retry from a risk into a routine. The server stores the outcome under the key, and a repeated request returns the stored outcome instead of repeating the side effect.",
  "A lease with a fencing token protects shared state better than a lock with a timeout, because the storage layer can reject a write from a holder whose token is older than the current one.",
  "Structured logs become useful when the same correlation identifier travels through every hop. Without it, a slow request is a pile of unrelated lines; with it, the slow hop is obvious in one query.",
];
let genSeq = 0;
function bodyFor(topicTitle: string): string {
  const h = createHash("sha256").update(topicTitle).digest();
  const n = ++genSeq;
  const opener = `${topicTitle.replace(/[^A-Za-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()} deserves a closer look from engineers who run production systems.`;
  const paras: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 40 && paras.length < 5; i++) {
    const p = PARAGRAPHS[(h[i % h.length] + n * 5 + i * 3) % PARAGRAPHS.length];
    if (!seen.has(p)) { seen.add(p); paras.push(p); }
  }
  return [opener, ...paras].join("\n\n");
}

const DEPS = {
  research: async (topic: any) => {
    const fullText = bodyFor(String(topic.title ?? "engineering practice"));
    return { fullText, keyTakeaways: ["lease fencing"], codeSnippets: [], origin: "model", provider: "groq", model: "mock-research", extraction: { method: "readability", charCount: fullText.length } };
  },
  generate: async (topic: any, research: any) => ({
    title: topic.title, content: research.fullText, summary: topic.title,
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
    return { success: true, platform: "linkedin", publishedAt: new Date(), externalPostId: `urn:li:share:evergreen_${this.calls}`, externalUrl: "https://www.linkedin.com/x", operationId: input.idempotencyKey };
  }
  callsFor(publicationId: string): number { return this.byPublication.get(publicationId) ?? 0; }
  async verifyCredentials() { return { valid: true }; }
}

async function main() {
  await connectPg(); await purgeAuditTenants();
  installSimClock();
  const linkedIn = new CountingLinkedIn();
  registerPublisher("api:linkedin", linkedIn as never);
  const tenants: Tenant[] = [];
  try {
    /* ---------------------------------------------------------- E1 autonomous evergreen */
    {
      const t = await createTenant("evergreen-e1");
      tenants.push(t);
      await store.savePersona(t.workspaceId, {
        workspaceId: t.workspaceId, name: "evergreen-e1", bio: "Engineer writing about kubernetes and postgres internals.",
        tone: "Direct", expertise: ["kubernetes", "postgres internals"], writingStyle: "Clear", rules: [],
      } as never);
      await store.addInterest(t.workspaceId, "kubernetes");
      await store.addInterest(t.workspaceId, "postgres internals");
      await store.setWorkspaceAutomationPreferences(t.workspaceId, {
        mode: "autonomous", autoPublishEnabled: true, publishingConsent: true,
        postingTime: "09:00", postingTimes: ["09:00"], timezone: "UTC", postingFrequency: "daily",
        dailyDiscoveryEnabled: true, dailyDiscoveryTime: "00:00",
      });
      await store.syncScheduleSlots(t.workspaceId, { times: ["09:00"], frequency: "daily", enabled: true });
      await connectLinkedIn(t, "evergreen-e1");
      await saveLLMCredential(t, "groq", "gsk_evergreen_e1");

      const topicsBefore = await sql<any>(`select count(*)::int n from public.topics where workspace_id=$1`, [t.workspaceId]);
      await check("E1 precondition: workspace has ZERO topics before sweep", async () => {
        assert.equal(Number(topicsBefore[0].n), 0);
      });

      const slot1 = new Date("2027-03-22T09:00:00Z");
      await setSimNow(new Date("2027-03-22T08:30:00Z")); // slot - 30min (prep window)
      const sweep1 = await runPublicationPreparationSweep(store, new Date(), { workspaceId: t.workspaceId });
      console.log("  E1 sweep1:", JSON.stringify(sweep1));
      const occs1 = await sql<any>(`select id,status,idea_id,publication_id,scheduled_at from public.scheduled_slot_occurrences where workspace_id=$1 order by scheduled_at`, [t.workspaceId]);
      const occ1Id: string | null = occs1[0]?.id ?? null;
      const sweepJobs1 = occ1Id
        ? await sql<any>(`select id,status,payload->>'occurrenceId' occ_id from public.automation_jobs where workspace_id=$1 and job_type='autonomous_cycle' and payload->>'occurrenceId'=$2`, [t.workspaceId, occ1Id])
        : [];
      console.log(`  E1 AFTER sweep1: occs=${JSON.stringify(occs1)} sweepJobs=${JSON.stringify(sweepJobs1)}`);
      await check("E1 sweep with zero topics creates occurrence + preparation job (no stranded job-less occurrence)", async () => {
        assert.ok(sweep1.prepared >= 1, `sweep must prepare a job, got ${JSON.stringify(sweep1)}`);
        assert.equal(occs1.length, 1, `exactly one occurrence expected, got ${occs1.length}`);
        assert.equal(sweepJobs1.length, 1, `exactly one occurrence-bound preparation job expected, got ${sweepJobs1.length}`);
        assert.equal(sweepJobs1[0].status, "queued");
      });

      const batch1 = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  E1 prep batch:", JSON.stringify(batch1).slice(0, 400));
      const topics1 = await sql<any>(`select id,title,url_hash,title_hash,source,status,snippet,trend_evidence from public.topics where workspace_id=$1 order by discovered_at`, [t.workspaceId]);
      const pubs1 = occ1Id
        ? await sql<any>(`select id,status,delivery_mode,occurrence_id,scheduled_at,external_post_id,left(error_message,200) err from public.publications where workspace_id=$1 and occurrence_id=$2`, [t.workspaceId, occ1Id])
        : [];
      const pub1Id: string | null = pubs1[0]?.id ?? null;
      const pubJobs1 = pub1Id
        ? await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish' and publication_id=$2`, [t.workspaceId, pub1Id])
        : [{ n: -1 }];
      const occ1AfterPrep = occ1Id
        ? await sql<any>(`select status,idea_id,publication_id,left(error_message,200) err from public.scheduled_slot_occurrences where id=$1`, [occ1Id])
        : [];
      const contentTrend1 = await sql<any>(`select (metadata->'trendEvidence')::text meta_trend, (metadata->'generation'->>'origin') origin from public.contents where workspace_id=$1`, [t.workspaceId]);
      const synth = topics1[0];
      console.log(`  E1 AFTER prep batch: topics=${JSON.stringify(topics1.map((x: any) => ({ id: x.id, title: x.title, source: x.source, status: x.status, trend: x.trend_evidence })))} pubs=${JSON.stringify(pubs1)} occ=${JSON.stringify(occ1AfterPrep)} contentTrend=${JSON.stringify(contentTrend1)}`);
      await check("E1 evergreen synthesis: Manual topic from expertise/interests, EVALUATED-ish, NO fabricated trendEvidence", async () => {
        assert.ok(synth, "a synthesized topic must exist after prep");
        assert.equal(synth.source, "Manual", `synthesized topic source must be Manual, got ${synth.source}`);
        assert.ok(["EVALUATED", "QUEUED", "ACCEPTED"].includes(synth.status), `synthesized topic status must be EVALUATED-ish, got ${synth.status}`);
        assert.ok(
          synth.trend_evidence === null || synth.trend_evidence === undefined || synth.trend_evidence.qualified !== true,
          `synthesized topic must NOT carry fabricated qualified trendEvidence, got ${JSON.stringify(synth.trend_evidence)}`,
        );
        assert.ok(String(synth.title ?? "").trim().length > 0, "synthesized topic title must be non-empty");
        assert.match(String(synth.title), /kubernetes|postgres/i, `synthesized title must reference expertise/interest, got "${synth.title}"`);
        assert.ok(!/\d/.test(String(synth.title)), `synthesized title must contain no digits/stats, got "${synth.title}"`);
        if (synth.snippet) {
          assert.ok(!/\d+\s*(%|percent|points|stars|users|followers)/i.test(String(synth.snippet)), "synthesized snippet must contain no fabricated stats");
        }
        for (const row of contentTrend1) {
          assert.ok(row.meta_trend === null || !String(row.meta_trend).includes('"qualified":true'), `content metadata must not fabricate qualified trendEvidence, got ${row.meta_trend}`);
        }
      });
      await check("E1 after prep: exactly 1 api scheduled pub linked to occurrence, exactly 1 publish job, publisher 0 yet", async () => {
        assert.equal(pubs1.length, 1, `expected exactly 1 publication for occ1, got ${pubs1.length}: ${JSON.stringify(pubs1)}`);
        assert.equal(pubs1[0].delivery_mode, "api", `pub must be deliveryMode=api, got ${pubs1[0].delivery_mode}`);
        assert.equal(pubs1[0].status, "scheduled", `pub must be scheduled before slot, got ${pubs1[0].status} (err=${pubs1[0].err})`);
        assert.equal(Number(pubJobs1[0].n), 1, `expected exactly 1 publish job, got ${pubJobs1[0].n}`);
        assert.equal(pub1Id ? linkedIn.callsFor(pub1Id) : -1, 0, "publisher must not be called before the slot");
        assert.equal(occ1AfterPrep.length, 1);
        assert.equal(occ1AfterPrep[0].status, "scheduled", `occurrence must be scheduled, got ${occ1AfterPrep[0].status} (err=${occ1AfterPrep[0].err})`);
        assert.equal(occ1AfterPrep[0].publication_id, pub1Id, "occurrence must link to the scheduled publication");
      });

      // Advance to slot -> publish exactly once; second tick must not re-publish.
      await setSimNow(slot1);
      const batch1b = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  E1 publish batch (slot1):", JSON.stringify(batch1b).slice(0, 400));
      const pubs1After = pub1Id
        ? await sql<any>(`select id,status,external_post_id from public.publications where id=$1`, [pub1Id])
        : [];
      const occ1AfterPub = occ1Id
        ? await sql<any>(`select status,publication_id from public.scheduled_slot_occurrences where id=$1`, [occ1Id])
        : [];
      await check("E1 publishes at slot exactly once (api_published, occurrence published)", async () => {
        assert.ok(pub1Id, "precondition: pub1 must exist");
        assert.equal(pub1Id ? linkedIn.callsFor(pub1Id) : -1, 1, `publisher calls for pub1 must == 1, got ${pub1Id ? linkedIn.callsFor(pub1Id) : "n/a"}`);
        assert.equal(pubs1After[0]?.status, "api_published", `pub1 must be api_published, got ${pubs1After[0]?.status}`);
        assert.ok(pubs1After[0]?.external_post_id, "pub1 external post id required");
        assert.equal(occ1AfterPub[0]?.status, "published", `occ1 must be published, got ${occ1AfterPub[0]?.status}`);
      });
      const batch1c = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  E1 second tick batch:", JSON.stringify(batch1c).slice(0, 300));
      await check("E1 second tick at slot does not re-publish (still exactly 1 call / 1 publish job)", async () => {
        assert.ok(pub1Id, "precondition: pub1 must exist");
        assert.equal(linkedIn.callsFor(pub1Id!), 1, "publisher must still have exactly 1 call for pub1 after second tick");
        const jobs = await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish' and publication_id=$2`, [t.workspaceId, pub1Id!]);
        assert.equal(Number(jobs[0].n), 1, `still exactly 1 publish job for pub1, got ${jobs[0].n}`);
      });

      // Second slot (next day): must not duplicate pub1 / re-publish same topic.
      const slot2 = new Date("2027-03-23T09:00:00Z");
      await setSimNow(new Date("2027-03-23T08:30:00Z"));
      const sweep2 = await runPublicationPreparationSweep(store, new Date(), { workspaceId: t.workspaceId });
      console.log("  E1 sweep2:", JSON.stringify(sweep2));
      const batch2 = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  E1 prep batch2:", JSON.stringify(batch2).slice(0, 300));
      await setSimNow(slot2);
      const batch2b = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  E1 publish batch2:", JSON.stringify(batch2b).slice(0, 300));
      const manualTopics = await sql<any>(`select id,title,url_hash,title_hash,source from public.topics where workspace_id=$1 and source='Manual'`, [t.workspaceId]);
      const pubsForSynth1 = synth?._id ?? synth?.id
        ? await sql<any>(`select count(*)::int n from public.publications p join public.contents c on c.id=p.content_id join public.content_ideas i on i.id=c.idea_id where i.source_topic_id=$1 and p.workspace_id=$2`, [synth?._id ?? synth?.id, t.workspaceId])
        : [{ n: -1 }];
      const allPubsE1 = await sql<any>(`select id,status,occurrence_id from public.publications where workspace_id=$1`, [t.workspaceId]);
      console.log(`  E1 AFTER slot2: manualTopics=${JSON.stringify(manualTopics)} pubsForSynth1=${JSON.stringify(pubsForSynth1)} allPubs=${JSON.stringify(allPubsE1)}`);
      await check("E1 second slot: no duplicate publication for first synthesized topic; each pub published at most once; synthesized hashes unique per creation", async () => {
        assert.ok(pub1Id, "precondition: pub1 must exist");
        assert.equal(linkedIn.callsFor(pub1Id!), 1, "pub1 must never be published twice");
        assert.equal(Number(pubsForSynth1[0].n), 1, `exactly one publication may exist for the first synthesized topic, got ${pubsForSynth1[0].n}`);
        const urlHashes = manualTopics.map((x: any) => x.url_hash).filter(Boolean);
        const titleHashes = manualTopics.map((x: any) => x.title_hash).filter(Boolean);
        assert.equal(new Set(urlHashes).size, urlHashes.length, `synthesized url_hash must be unique per creation: ${JSON.stringify(urlHashes)}`);
        assert.equal(new Set(titleHashes).size, titleHashes.length, `synthesized title_hash must be unique per creation: ${JSON.stringify(titleHashes)}`);
        for (const p of allPubsE1) {
          assert.ok(linkedIn.callsFor(p.id) <= 1, `publication ${p.id} published more than once (${linkedIn.callsFor(p.id)})`);
        }
      });
    }

    /* ---------------------------------------------------------- E2 manual without evidence */
    {
      const t = await createTenant("evergreen-e2");
      tenants.push(t);
      await store.savePersona(t.workspaceId, { workspaceId: t.workspaceId, name: "evergreen-e2", bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
      await store.setWorkspaceAutomationPreferences(t.workspaceId, {
        mode: "manual", autoPublishEnabled: false, publishingConsent: false,
        postingTimes: ["09:00"], timezone: "UTC", postingFrequency: "daily",
      });
      const acc = await connectLinkedIn(t, "evergreen-e2");
      await saveLLMCredential(t, "groq", "gsk_evergreen_e2");

      await setSimNow(new Date("2027-03-22T10:00:00Z"));
      const scheduledAt = new Date("2027-03-22T12:00:00Z");
      const text = "Connection pools fail quietly when idle timeouts differ between the client library and the proxy, so the first query after a quiet period pays for a reconnect nobody planned for.";
      // Mirror app/api/publications/route.ts exact-text shape (origin "user").
      const userGeneration = buildGenerationProvenance({
        origin: "user", validated: false, validator: "user-authored", textSha256: sha256Text(text),
      });
      const content = await store.createContent(t.workspaceId, {
        workspaceId: t.workspaceId, title: "Manual connection pools note", canonicalText: text, status: "ready",
        metadata: { generation: userGeneration },
      } as never);
      const variant = await store.createContentVariant(t.workspaceId, {
        workspaceId: t.workspaceId, contentId: content._id!, platform: "linkedin", format: "linkedin_post",
        title: "Manual connection pools note", text, characterCount: text.length,
        metadata: { toneScore: 10, generation: userGeneration },
      } as never);
      const pub = await store.createPublication(t.workspaceId, {
        workspaceId: t.workspaceId, contentId: content._id!, contentVariantId: variant._id!, platform: "linkedin",
        deliveryMode: "api", status: "scheduled", scheduledAt, timezone: "UTC", socialAccountId: acc._id,
        metadata: { operationId: randomUUID(), source: "manual", title: "Manual connection pools note", customEditedText: text, textSha256: sha256Text(text) },
      } as never);
      await enqueuePublishJob(t.workspaceId, pub._id!, scheduledAt, store);
      console.log(`  E2 pub=${pub._id} scheduledAt=${scheduledAt.toISOString()}`);

      const earlyBatch = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  E2 early batch (before slot):", JSON.stringify(earlyBatch).slice(0, 300));
      await setSimNow(scheduledAt);
      const batch = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  E2 publish batch (at slot):", JSON.stringify(batch).slice(0, 300));
      const after = await sql<any>(`select id,status,delivery_mode,external_post_id,left(error_message,200) err from public.publications where id=$1`, [pub._id]);
      const allPubs = await sql<any>(`select count(*)::int n from public.publications where workspace_id=$1`, [t.workspaceId]);
      await check("E2 manual exact-text without evidence publishes exactly once at slot (single pub, no regeneration)", async () => {
        assert.equal(Number(allPubs[0].n), 1, "no regeneration: exactly one publication row");
        assert.equal(linkedIn.callsFor(pub._id!), 1, `publisher must be called exactly once, got ${linkedIn.callsFor(pub._id!)}`);
        assert.equal(after[0]?.status, "api_published", `pub must be api_published, got ${after[0]?.status} (err=${after[0]?.err})`);
        assert.ok(after[0]?.external_post_id, "external post id required");
      });
      await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      await check("E2 second tick does not re-publish", async () => {
        assert.equal(linkedIn.callsFor(pub._id!), 1, "publisher must still be exactly 1 after second tick");
      });
    }

    /* ---------------------------------------------------------- E3 manual with expired evidence */
    {
      const t = await createTenant("evergreen-e3");
      tenants.push(t);
      await store.savePersona(t.workspaceId, { workspaceId: t.workspaceId, name: "evergreen-e3", bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
      await store.setWorkspaceAutomationPreferences(t.workspaceId, {
        mode: "manual", autoPublishEnabled: false, publishingConsent: false,
        postingTimes: ["09:00"], timezone: "UTC", postingFrequency: "daily",
      });
      const acc = await connectLinkedIn(t, "evergreen-e3");
      await saveLLMCredential(t, "groq", "gsk_evergreen_e3");

      await setSimNow(new Date("2027-03-22T10:00:00Z"));
      const scheduledAt = new Date("2027-03-22T11:00:00Z");
      const text = "Speculative decoding uses a small draft model to propose tokens verified in parallel by a larger target model.";
      const topic = await store.saveTopic(t.workspaceId, {
        workspaceId: t.workspaceId, title: "Speculative Decoding", titleHash: `th-e3-${Date.now()}`, urlHash: `uh-e3-${Date.now()}`,
        source: "arXiv", url: "https://arxiv.org/abs/2211.17192", snippet: "Draft model proposes tokens verified by the target model.",
        status: "ACCEPTED", discoveredAt: new Date("2027-03-10T00:00:00Z"), editorialScore: 80,
        trendEvidence: {
          version: 1, qualified: true, confidence: "high", canonicalUrl: "https://arxiv.org/abs/2211.17192",
          primarySource: "arXiv", independentSourceCount: 2, corroboratingSources: ["arXiv", "HackerNews"], evidence: [],
          freshness: { status: "stale" }, relevance: { qualified: true }, trendSignal: { detail: "t" }, gates: [],
          evidenceExpiresAt: "2027-03-21T00:00:00.000Z", assessedAt: "2027-03-10T00:00:00.000Z",
        },
      } as never);
      const idea = await store.createContentIdea(t.workspaceId, {
        workspaceId: t.workspaceId, title: "Speculative decoding tradeoffs", sourceType: "topic", sourceTopicId: topic._id,
      } as never);
      const generation = buildGenerationProvenance({
        origin: "model", provider: "groq", model: "mock-writer", validated: true,
        validatedAt: new Date().toISOString(), validator: "final-validator", textSha256: sha256Text(text),
        researchSources: ["https://arxiv.org/abs/2211.17192"],
      });
      const qualityGate = { passed: true, issues: [] as string[] };
      const content = await store.createContent(t.workspaceId, {
        workspaceId: t.workspaceId, ideaId: idea._id!, title: "Speculative decoding tradeoffs", canonicalText: text,
        status: "ready", metadata: { generation, qualityGate },
      } as never);
      const variant = await store.createContentVariant(t.workspaceId, {
        workspaceId: t.workspaceId, contentId: content._id!, platform: "linkedin", format: "linkedin_post",
        title: "Speculative decoding tradeoffs", text, characterCount: text.length, metadata: { generation, qualityGate },
      } as never);
      const pub = await store.createPublication(t.workspaceId, {
        workspaceId: t.workspaceId, contentId: content._id!, contentVariantId: variant._id!, platform: "linkedin",
        deliveryMode: "api", status: "scheduled", scheduledAt, timezone: "UTC", socialAccountId: acc._id,
        metadata: { operationId: randomUUID(), source: "manual", content: text, generation },
      } as never);
      await enqueuePublishJob(t.workspaceId, pub._id!, scheduledAt, store);
      console.log(`  E3 pub=${pub._id} topic=${topic._id} scheduledAt=${scheduledAt.toISOString()}`);

      await setSimNow(scheduledAt);
      const batch = await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 5, now: new Date(), dependencies: DEPS });
      console.log("  E3 publish batch (at slot):", JSON.stringify(batch).slice(0, 300));
      const after = await sql<any>(`select id,status,external_post_id,left(error_message,300) err from public.publications where id=$1`, [pub._id]);
      await check("E3 topic-sourced pub with expired qualified evidence publishes once (not TREND_EVIDENCE_STALE failed)", async () => {
        assert.equal(linkedIn.callsFor(pub._id!), 1, `publisher must be called exactly once, got ${linkedIn.callsFor(pub._id!)}`);
        assert.equal(after[0]?.status, "api_published", `pub must be api_published, got ${after[0]?.status} (err=${after[0]?.err})`);
        assert.ok(!String(after[0]?.err ?? "").includes("TREND_EVIDENCE_STALE"), "must not fail TREND_EVIDENCE_STALE");
        assert.ok(after[0]?.external_post_id, "external post id required");
      });
    }
  } finally {
    await cleanupTenants(tenants);
    await clearSimNow().catch(() => undefined);
    restoreRealClock();
  }
  console.log("EVERGREEN FALLBACK RESULT", summary());
  await closePg(); process.exit(summary().failed ? 1 : 0);
}
main().catch(async (e) => { console.error("FATAL", e); await clearSimNow().catch(() => undefined); restoreRealClock(); await closePg().catch(() => undefined); process.exit(1); });
