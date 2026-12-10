/**
 * PART D regression tests — one per defect that Parts A-C confirmed.
 * Every test calls REAL production code against the disposable local PostgreSQL
 * (migrations 0001-0034); only the LLM HTTP endpoint is mocked.
 *
 *   R1  shared-batch Hacker News story with >=100 points must qualify as a single-source trend
 *   R2  workspace without AI credentials must not generate a new dead-lettered job every sweep
 *   R3  slot occurrences are keyed by the workspace-LOCAL date (DST day, offset near UTC midnight)
 *   R4  the daily-discovery sweep must not consume an occurrence-bound preparation job
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-autonomous-reliability-regressions-pg.ts
 */
import assert from "node:assert/strict";
import { blockRawNetwork, blockedRawRequests, check, cleanupTenants, closePg, connectPg, createTenant, purgeAuditTenants, saveLLMCredential, sql, store, summary, type Tenant } from "./lib/auditPg";
import { clearSimNow, installSimClock, restoreRealClock, setSimNow } from "./lib/simClock";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";
import { sweepDueMidnightWorkspaces } from "@/lib/trending/service";
import { assessTrendCandidate, groupCandidateItems } from "@/lib/trending/evidence";
import { fingerprintForKeywords, istDateKey, TRENDING_DISCOVERY_DIMS } from "@/lib/trending/canonical";
import { generateTitleHash, generateUrlHash } from "@/lib/agent/deduplication";

const RealFetch = globalThis.fetch;
let groqCalls = 0;
function mockJudge() {
  const AUDIT = process.env.AUDIT_REST_URL!;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : (input as Request).url;
    if (url.startsWith(AUDIT)) return RealFetch(input as never, init);
    if (url.startsWith("https://api.groq.com/openai/v1/chat/completions")) {
      groqCalls++;
      const content = JSON.stringify({ technicalSignificance: 18, novelty: 16, practicalImpact: 16, personaAlignment: 17, sourceQuality: 16, totalScore: 83, decision: "ACCEPT", rationale: "ok" });
      return new Response(JSON.stringify({ id: "m", model: "openai/gpt-oss-120b", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }], usage: {} }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`BLOCKED external fetch: ${url}`);
  }) as typeof fetch;
}

async function seedHnBatch(interest: string, points: number, tag: string): Promise<{ url: string; title: string }> {
  const fp = fingerprintForKeywords([interest]);
  const title = `${interest} inference agent runtime ${tag}`;
  const url = `https://example.org/${tag}`;
  const nowIso = new Date().toISOString();
  await store.createTrendingBatch({
    batchDate: istDateKey(),
    interestFingerprint: fp.fingerprint,
    ...TRENDING_DISCOVERY_DIMS,
    canonicalInterestIds: fp.interestIds,
    status: "ready",
    candidates: [{
      title, url, urlHash: generateUrlHash(url), titleHash: generateTitleHash(title), source: "HackerNews",
      snippet: title, publishedAt: new Date(Date.now() - 3600_000).toISOString(), fetchedAt: nowIso,
      editorialScore: 80,
      scoreBreakdown: { technicalSignificance: 16, novelty: 15, practicalImpact: 15, personaAlignment: 16, sourceQuality: 12 },
      interestMatches: fp.interestIds, rationale: "Single-source match from HackerNews.", sources: ["HackerNews"],
      // exactly the shape lib/sources/hackernews.ts mapHackerNewsItem + buildSourceEvidence persist
      evidence: [{
        source: "HackerNews", sourceKey: "HackerNews", providerId: `hn:${tag}`, url, canonicalUrl: url,
        sourcePublishedAt: new Date(Date.now() - 3600_000).toISOString(), retrievedAt: nowIso,
        activity: { kind: "points", value: points, label: "Hacker News points at discovery", qualifiesAsTrendSignal: true },
      }],
    }],
    sourceEvidence: { fetchedAt: nowIso, sources: [{ source: "HackerNews", ok: true, itemCount: 1 }], rawItemCount: 1, dedupedItemCount: 1, expiresAt: new Date(Date.now() + 6 * 3600_000).toISOString() },
    llmRankingCalls: 0, maxAttempts: 3, completedAt: new Date(),
  } as never);
  return { url, title };
}

async function newWs(label: string, interest: string, opts: { creds: boolean; tz?: string; slots?: string[]; consent?: boolean } = { creds: true }): Promise<Tenant> {
  const t = await createTenant(label);
  await store.savePersona(t.workspaceId, { workspaceId: t.workspaceId, name: label, bio: "Engineer", tone: "Direct", expertise: [interest], writingStyle: "Clear", rules: [] } as never);
  await store.addInterest(t.workspaceId, interest);
  const slots = opts.slots ?? ["09:00"];
  await store.setWorkspaceAutomationPreferences(t.workspaceId, {
    mode: "autonomous", autoPublishEnabled: true, publishingConsent: opts.consent ?? true,
    postingTime: slots[0], postingTimes: slots, timezone: opts.tz ?? "UTC", postingFrequency: "daily",
    dailyDiscoveryEnabled: true, dailyDiscoveryTime: "00:00",
  });
  await store.syncScheduleSlots(t.workspaceId, { times: slots, frequency: "daily", enabled: true });
  if (opts.creds) await saveLLMCredential(t, "groq", `gsk_reg_${label}_${t.workspaceId.slice(0, 6)}`);
  return t;
}

async function seedQualifiedTopic(t: Tenant, label: string): Promise<void> {
  await store.saveTopic(t.workspaceId, {
    workspaceId: t.workspaceId, title: `Qualified ${label}`, titleHash: `th-q-${label}`,
    urlHash: `uh-q-${label}`, source: "HackerNews", url: `https://example.org/q-${label}`,
    status: "EVALUATED", discoveredAt: new Date(), editorialScore: 50,
    trendEvidence: { version: 1, qualified: true, evidenceExpiresAt: "2027-12-31T00:00:00.000Z" } as never,
  } as never);
}

async function main() {
  await connectPg();
  await purgeAuditTenants();
  blockRawNetwork();
  installSimClock();
  mockJudge();
  const tenants: Tenant[] = [];
  const RUN = Math.random().toString(36).slice(2, 7);
  const I1 = `kubernetes${RUN}`, I2 = `terraform${RUN}`, I3 = `graphql${RUN}`;
  console.log("PART D regressions (disposable local PostgreSQL, migrations 0001-0034)");

  /* ------------------------------------------------------------------ R1 */
  await check("R1 shared-batch HN story with 180 points qualifies as single-source trend (and 40 points does not)", async () => {
    const T = new Date("2027-03-12T10:00:00Z");
    await setSimNow(T);
    const t = await newWs("r1-hn", I1, { creds: true });
    tenants.push(t);
    // two independent items so both thresholds are exercised through the real pipeline
    await seedHnBatch(I1, 180, "hot");
    const res = await runAutonomousCycle(t.workspaceId, store, { discoveryOnly: true });
    assert.equal(res.success, true, `cycle failed: ${res.message}`);
    const rows = await sql<{ title: string; q: boolean | null; reason: string | null }>(
      `select title, (trend_evidence->>'qualified')::boolean q, rejection_reason reason from public.topics where workspace_id=$1`, [t.workspaceId]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].q, true, `HN story with 180 points was NOT qualified: ${rows[0].reason}`);

    const t2 = await newWs("r1-hn-low", I2, { creds: true });
    tenants.push(t2);
    await seedHnBatch(I2, 40, "cold");
    await runAutonomousCycle(t2.workspaceId, store, { discoveryOnly: true });
    const low = await sql<{ q: boolean | null }>(`select (trend_evidence->>'qualified')::boolean q from public.topics where workspace_id=$1`, [t2.workspaceId]);
    assert.equal(low[0]?.q, false, "a 40-point HN story must remain unqualified (threshold preserved)");
  });

  /* ------------------------------------------------------------------ R2 */
  await check("R2 no-AI-credentials workspace: <=1 discovery job in an hour of 1-minute sweeps; recovers after credentials are saved", async () => {
    const T = new Date("2027-03-12T10:00:00Z");
    const t = await newWs("r2-noai", I3, { creds: false });
    tenants.push(t);
    const llmBefore = groqCalls;
    const run = (now: Date) => sweepDueMidnightWorkspaces({ store, now, maxWorkspaces: 3, runWorkspaceCycle: (id) => runAutonomousCycle(id, store) });
    for (let m = 0; m < 60; m++) {
      const now = new Date(T.getTime() + m * 60_000);
      await setSimNow(now);
      await run(now);
    }
    const jobs = await sql<{ status: string }>(`select status from public.automation_jobs where workspace_id=$1 and job_type='autonomous_cycle'`, [t.workspaceId]);
    assert.ok(jobs.length <= 1, `${jobs.length} autonomous_cycle jobs created in 60 minutes (all ${[...new Set(jobs.map((j) => j.status))].join("/")}) — one new dead-lettered job per sweep`);
    const st = await sql<{ blocked: boolean; reason: string | null }>(`select ai_provider_blocked blocked, ai_provider_block_reason reason from public.agent_state where workspace_id=$1`, [t.workspaceId]);
    assert.equal(st[0].blocked, true, "workspace must be flagged ai_provider_blocked so the user sees why automation is paused");
    assert.equal(groqCalls - llmBefore, 0, "no LLM call may be made without credentials");

    // recovery: identical to PUT /api/settings/llm-credentials (save key, clear the durable blocker)
    await saveLLMCredential(t, "groq", `gsk_reg_r2_${t.workspaceId.slice(0, 6)}`);
    await store.setWorkspaceAutomationPreferences(t.workspaceId, { aiProviderBlocked: false, aiProviderBlockReason: undefined, aiProviderBlockUntil: null });
    await seedHnBatch(I3, 150, "r2-recover");
    const later = new Date(T.getTime() + 61 * 60_000);
    await setSimNow(later);
    await run(later);
    const after = await sql<{ status: string; last_discovery_at: string | null }>(
      `select (select status from public.automation_jobs where workspace_id=$1 and job_type='autonomous_cycle' order by created_at desc limit 1) status,
              (select last_discovery_at from public.agent_state where workspace_id=$1) last_discovery_at`, [t.workspaceId]);
    assert.ok(after[0].last_discovery_at, "discovery must resume right after credentials are saved (lastDiscoveryAt advanced)");
    assert.equal(after[0].status, "completed");
  });

  /* ------------------------------------------------------------------ R3 */
  await check("R3 DST day: 19:30 America/New_York slots on 2027-03-13 (EST) and 2027-03-14 (EDT) get two distinct occurrences with local dates", async () => {
    const t = await newWs("r3-dst", "kubernetes", { creds: true, tz: "America/New_York", slots: ["19:30"] });
    tenants.push(t);
    await seedQualifiedTopic(t, "r3");
    const sweep = (now: Date) => runPublicationPreparationSweep(store, now, { workspaceId: t.workspaceId, credentialCheck: async () => undefined });
    await sweep(new Date("2027-03-14T00:05:00Z")); // prepares 2027-03-14T00:30Z  (= 03-13 19:30 EST)
    await sweep(new Date("2027-03-14T23:05:00Z")); // prepares 2027-03-14T23:30Z  (= 03-14 19:30 EDT)
    const occ = await sql<{ scheduled_at: Date; local_date: string }>(
      `select scheduled_at, to_char(local_date,'YYYY-MM-DD') local_date from public.scheduled_slot_occurrences where workspace_id=$1 order by scheduled_at`, [t.workspaceId]);
    assert.deepEqual(occ.map((o) => o.scheduled_at.toISOString()), ["2027-03-14T00:30:00.000Z", "2027-03-14T23:30:00.000Z"], "both local days must have an occurrence");
    assert.deepEqual(occ.map((o) => o.local_date), ["2027-03-13", "2027-03-14"], "local_date must be the workspace-local calendar date");
    const jobs = await sql<{ n: string }>(`select count(*) n from public.automation_jobs where workspace_id=$1 and job_type='autonomous_cycle' and payload->>'occurrenceId' is not null`, [t.workspaceId]);
    assert.equal(Number(jobs[0].n), 2, "one preparation job per occurrence");
  });

  /* ------------------------------------------------------------------ R4 */
  await check("R4 discovery sweep leaves a due occurrence-bound preparation job untouched", async () => {
    const T = new Date("2027-03-12T08:40:00Z");
    await setSimNow(T);
    const t = await newWs("r4-claim", "kubernetes", { creds: true, tz: "UTC", slots: ["09:00"] });
    tenants.push(t);
    await seedQualifiedTopic(t, "r4");
    await runPublicationPreparationSweep(store, T, { workspaceId: t.workspaceId, credentialCheck: async () => undefined });
    const before = await sql<{ id: string; status: string; attempts: number }>(`select id, status, attempts from public.automation_jobs where workspace_id=$1 and payload->>'occurrenceId' is not null`, [t.workspaceId]);
    assert.equal(before.length, 1, "setup: expected exactly one preparation job");
    assert.equal(before[0].status, "queued");
    let cycles = 0;
    await sweepDueMidnightWorkspaces({
      store, now: T, maxWorkspaces: 3, workspaceId: t.workspaceId,
      runWorkspaceCycle: async () => { cycles++; return { success: true, status: "completed" }; },
    });
    const prep = await sql<{ status: string; attempts: number }>(`select status, attempts from public.automation_jobs where id=$1`, [before[0].id]);
    assert.equal(prep[0].status, "queued", `the preparation job was ${prep[0].status} by the discovery sweep (discovery cycles run: ${cycles}); its occurrence will never be prepared`);
    assert.equal(prep[0].attempts, 0, "a discovery sweep must not burn preparation attempts");
  });

  /* ------------------------------------------------------------------ R5 */
  // Requires migration 0035 (topics_workspace_url_hash_uidx). audit-db.sh
  // applies every file in supabase/migrations/, so it is present in the
  // disposable DB. Without it, saveTopic has no 23505 to catch and this
  // check would (correctly) fail with duplicate rows.
  await check("R5 concurrent saveTopic for same url_hash collapses to one row / one id (migration 0035)", async () => {
    const t = await newWs("r5-topic", "rust", { creds: true, tz: "UTC", slots: ["09:00"] });
    tenants.push(t);
    const mk = () => store.saveTopic(t.workspaceId, {
      workspaceId: t.workspaceId, title: "Same Story", titleHash: "th-r5", urlHash: "uh-r5-same",
      source: "HackerNews", url: "https://example.org/r5-same", status: "DISCOVERED", discoveredAt: new Date(),
    } as never);
    const res = await Promise.allSettled(Array.from({ length: 8 }, mk));
    const ids = new Set(res.filter((r) => r.status === "fulfilled").map((r: any) => r.value._id));
    assert.equal(res.filter((r) => r.status === "rejected").length, 0, "no concurrent save may reject");
    assert.equal(ids.size, 1, "every caller receives the winning topic id");
    const rows = await sql<{ n: string }>(`select count(*) n from public.topics where workspace_id=$1 and url_hash='uh-r5-same'`, [t.workspaceId]);
    assert.equal(Number(rows[0].n), 1, "exactly one topic row");
  });

  /* ------------------------------------------------------------------ R6 */
  // Evidence fixes (empty-inventory investigation):
  //  a) HN popularity must be found anywhere in the fresh set, not only on
  //     freshEvidence[0] (activity-less record first hid a 496-point record).
  //  b) Generic "RSS" key + "RSS:<publisher>" for the SAME item must count
  //     as ONE independent source, not corroboration.
  await check("R6a HN popularity found beyond freshEvidence[0]; R6b generic+named RSS same item counts once", async () => {
    const now = new Date("2027-03-22T08:30:00Z");
    const hn = (activity: any, providerId: string) => ({
      title: "kubernetes inference agentruntime", url: "https://example.org/k8s-runtime",
      source: "HackerNews", snippet: "kubernetes inference agentruntime news",
      publishedAt: new Date(now.getTime() - 3600_000), providerId, sourceKey: "HackerNews",
      retrievedAt: now, activity,
    });
    const g1 = groupCandidateItems([
      hn(undefined, "hn:1"),
      hn({ kind: "points", value: 496, label: "points", qualifiesAsTrendSignal: true }, "hn:2"),
    ] as never, now)[0];
    const a1 = assessTrendCandidate(g1, ["kubernetes"], now);
    assert.equal(a1.qualified, true, `496-pt HN record must qualify despite activity-less first record (gates=${JSON.stringify(a1.gates)})`);
    assert.equal(a1.trendSignal.kind, "source_popularity");

    const rss = (sourceKey: string, publisher: string) => ({
      title: "kubernetes inference agentruntime", url: "https://example.org/k8s-runtime",
      source: "RSS", snippet: "kubernetes inference agentruntime news", publisher,
      publishedAt: new Date(now.getTime() - 3600_000), sourceKey, retrievedAt: now,
    });
    const g2 = groupCandidateItems([
      rss("RSS", "PyTorch Blog"),
      rss("RSS:PyTorch Blog", "PyTorch Blog"),
    ] as never, now)[0];
    const a2 = assessTrendCandidate(g2, ["kubernetes"], now);
    assert.equal(a2.independentSourceCount, 1, `same RSS item must count once (got ${a2.independentSourceCount}: ${a2.corroboratingSources})`);
    assert.equal(a2.qualified, false, "single RSS item without popularity must not qualify via phantom corroboration");
  });

  /* ------------------------------------------------------------------ R8 */
  // Unavailable (building) batch must not stamp lastDiscoveryAt via the
  // midnight sweep, and must not complete the discovery job.
  await check("R8 unavailable batch: sweep does not stamp lastDiscoveryAt and does not complete the job", async () => {
    const T = new Date("2027-03-23T00:05:00Z");
    await setSimNow(T);
    const interest = `stamp${RUN}`;
    const t = await newWs("r8-stamp", interest, { creds: true, tz: "UTC", slots: ["09:00"] });
    tenants.push(t);
    const prior = new Date("2027-03-21T00:05:00Z");
    await store.updateAgentState(t.workspaceId, { lastDiscoveryAt: prior });
    const fp = fingerprintForKeywords([interest]);
    await store.createTrendingBatch({
      batchDate: istDateKey(T), interestFingerprint: fp.fingerprint, ...TRENDING_DISCOVERY_DIMS,
      canonicalInterestIds: fp.interestIds, status: "running", lockedBy: "other-worker",
      lockedAt: T, leaseExpiresAt: new Date(T.getTime() + 300_000), candidates: [],
      sourceEvidence: { fetchedAt: T.toISOString(), sources: [], rawItemCount: 0, dedupedItemCount: 0 },
      llmRankingCalls: 0, maxAttempts: 3,
    } as never);
    await sweepDueMidnightWorkspaces({
      store, now: T, maxWorkspaces: 3, workspaceId: t.workspaceId,
      runWorkspaceCycle: (wsId: string) => runAutonomousCycle(wsId, store),
    });
    const st = await store.getAgentState(t.workspaceId);
    assert.equal(st.lastDiscoveryAt?.toISOString(), prior.toISOString(), "lastDiscoveryAt must not advance on unavailable batch");
    const jobs = await sql<{ status: string }>(`select status from public.automation_jobs where workspace_id=$1 and job_type='autonomous_cycle'`, [t.workspaceId]);
    assert.ok(jobs.every((j: any) => j.status !== "completed"), `discovery job must not complete on unavailable batch (got ${JSON.stringify(jobs)})`);
  });

  /* ------------------------------------------------------------------ R9 */
  // NEW POLICY (trend evidence OPTIONAL): with zero qualified topics but
  // fallback inventory present (one EVALUATED unqualified topic), the prep
  // sweep MUST still create the occurrence + preparation job — no stranded
  // job-less occurrence. (Pre-fix the sweep skipped job creation when no
  // qualified+fresh topic existed.)
  await check("R9 prep sweep with zero qualified but fallback EVALUATED inventory creates occurrence + job (not skipped)", async () => {
    const T = new Date("2027-03-24T08:45:00Z"); // 09:00 UTC slot - 15m
    await setSimNow(T);
    const t = await newWs("r9-churn", `churn${RUN}`, { creds: true, tz: "UTC", slots: ["09:00"] });
    tenants.push(t);
    await store.saveTopic(t.workspaceId, {
      workspaceId: t.workspaceId, title: `Unqualified fallback ${RUN}`, titleHash: `th-r9-${RUN}`, urlHash: `uh-r9-${RUN}`,
      source: "HackerNews", url: `https://example.org/r9-fallback-${RUN}`, status: "EVALUATED",
      discoveredAt: new Date("2027-03-20T00:00:00Z"), editorialScore: 42,
      trendEvidence: {
        version: 1, qualified: false, confidence: "none", canonicalUrl: `https://example.org/r9-fallback-${RUN}`,
        primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"], evidence: [],
        freshness: { status: "stale" }, relevance: { qualified: false }, trendSignal: { detail: "t" }, gates: [],
        evidenceExpiresAt: "2027-03-21T00:00:00.000Z", assessedAt: "2027-03-20T00:00:00.000Z",
      },
    } as never);
    const result = await runPublicationPreparationSweep(store, T, { workspaceId: t.workspaceId });
    const jobs = await sql<{ n: string }>(`select count(*) n from public.automation_jobs where workspace_id=$1 and job_type='autonomous_cycle' and payload->>'occurrenceId' is not null`, [t.workspaceId]);
    const occs = await sql<{ n: string }>(`select count(*) n from public.scheduled_slot_occurrences where workspace_id=$1`, [t.workspaceId]);
    assert.ok(Number(occs[0].n) >= 1, `occurrence must exist (sweep=${JSON.stringify(result)}, occs=${occs[0].n})`);
    assert.equal(Number(jobs[0].n), 1, `exactly one occurrence-bound preparation job must be created for fallback inventory (sweep=${JSON.stringify(result)}, jobs=${jobs[0].n})`);
  });

  /* ------------------------------------------------------------------ R10 */
  // Reservation preference (trend evidence OPTIONAL): qualified+fresh is
  // preferred FIRST (over higher-score malformed/expired/missing-expiry
  // candidates); when NO qualified+fresh candidate exists, ANY
  // EVALUATED/QUEUED/ACCEPTED non-live-published unreserved topic is
  // reservable (reservation returns one instead of skipping). The pure
  // helper sociq_autonomous_evidence_fresh matrix is unchanged;
  // user_selected remains exempt.
  await check("R10 reservation prefers qualified-fresh over higher-score unqualified; fallback-only inventory still reservable; user_selected exempt", async () => {
    const t = await newWs("r10-expiry", `expiry${RUN}`, { creds: false, tz: "UTC", slots: ["09:00"] });
    tenants.push(t);
    const slot = (await store.listScheduleSlots(t.workspaceId))[0];
    const mk = (label: string, score: number, trendEvidence: any) =>
      store.saveTopic(t.workspaceId, {
        workspaceId: t.workspaceId, title: `Topic ${label}`, titleHash: `th-r10-${label}`, urlHash: `uh-r10-${label}`,
        source: "HackerNews", url: `https://example.org/r10-${label}`, status: "EVALUATED",
        discoveredAt: new Date("2027-03-19T00:00:00Z"), editorialScore: score, trendEvidence,
      } as never);
    await mk("malformed", 100, { version: 1, qualified: true, evidenceExpiresAt: "not-a-date" });
    await mk("oor", 95, { version: 1, qualified: true, evidenceExpiresAt: "2027-13-45T99:99:99Z" });
    await mk("expired", 90, { version: 1, qualified: true, evidenceExpiresAt: "2027-03-19T00:00:00.000Z" });
    await mk("missing", 80, { version: 1, qualified: true });
    const valid = await mk("valid", 10, { version: 1, qualified: true, evidenceExpiresAt: "2027-03-21T00:00:00.000Z" });
    const r = await store.reserveSlotOccurrence({
      workspaceId: t.workspaceId, slotId: slot._id, localDate: "2027-03-20",
      scheduledAt: new Date("2027-03-20T09:00:00Z"), expectedRevision: slot.revision, origin: "autonomous",
    } as never);
    assert.equal(await store.reserveIdeaForOccurrence(t.workspaceId, r.occurrenceId), valid._id, "autonomous must prefer qualified+fresh valid over higher-score malformed/expired/missing candidates");
    const helper = await sql<any>(`select
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"garbage"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) bad,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"2027-13-45T99:99:99Z"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) oor,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":123}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) wrongtype,
      public.sociq_autonomous_evidence_fresh(null,'2027-03-20T09:00:00Z'::timestamptz) nul,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"infinity"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) inf_pos,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"-infinity"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) inf_neg,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"now"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) rel_now,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"tomorrow"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) rel_tom,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"2027-03-21T00:00:00"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) naive_ts,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"2027-03-21"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) date_only,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"2027-03-21T00:00:00+05:30"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) valid_offset,
      public.sociq_autonomous_evidence_fresh('{"qualified":true,"evidenceExpiresAt":"2027-03-21T00:00:00Z"}'::jsonb,'2027-03-20T09:00:00Z'::timestamptz) valid_utc`);
    assert.deepEqual(
      [
        helper[0].bad, helper[0].oor, helper[0].wrongtype, helper[0].nul,
        helper[0].inf_pos, helper[0].inf_neg, helper[0].rel_now, helper[0].rel_tom,
        helper[0].naive_ts, helper[0].date_only, helper[0].valid_offset, helper[0].valid_utc,
      ],
      [false, false, false, false, false, false, false, false, false, false, true, true],
      "helper accepts only finite timezone-explicit ISO-8601 timestamps",
    );
    const { parseFiniteIsoEvidenceExpiryMs } = await import("../lib/trending/evidence");
    assert.equal(parseFiniteIsoEvidenceExpiryMs("infinity"), null);
    assert.equal(parseFiniteIsoEvidenceExpiryMs("-infinity"), null);
    assert.equal(parseFiniteIsoEvidenceExpiryMs("now"), null);
    assert.equal(parseFiniteIsoEvidenceExpiryMs("tomorrow"), null);
    assert.equal(parseFiniteIsoEvidenceExpiryMs("2027-03-21T00:00:00"), null);
    assert.equal(parseFiniteIsoEvidenceExpiryMs("2027-03-21"), null);
    assert.ok(parseFiniteIsoEvidenceExpiryMs("2027-03-21T00:00:00+05:30") !== null);
    assert.ok(parseFiniteIsoEvidenceExpiryMs("2027-03-21T00:00:00Z") !== null);
    const r2 = await store.reserveSlotOccurrence({
      workspaceId: t.workspaceId, slotId: slot._id, localDate: "2027-03-21",
      scheduledAt: new Date("2027-03-21T09:00:00Z"), expectedRevision: slot.revision, origin: "user_selected",
    } as never);
    const picked = await store.reserveIdeaForOccurrence(t.workspaceId, r2.occurrenceId);
    assert.ok(picked && picked !== valid._id, "user_selected exempt from expiry eligibility");

    // Fallback-only inventory (fresh tenant): expired-qualified, missing-expiry,
    // unqualified and no-evidence candidates only — autonomous reservation must
    // return one of them (no longer skips / returns null).
    const t2 = await newWs("r10-fallback", `fallback${RUN}`, { creds: false, tz: "UTC", slots: ["09:00"] });
    tenants.push(t2);
    const slot2 = (await store.listScheduleSlots(t2.workspaceId))[0];
    const mk2 = (label: string, score: number, trendEvidence: any) =>
      store.saveTopic(t2.workspaceId, {
        workspaceId: t2.workspaceId, title: `Fallback Topic ${label}`, titleHash: `th-r10f-${label}`, urlHash: `uh-r10f-${label}`,
        source: "HackerNews", url: `https://example.org/r10f-${label}`, status: "EVALUATED",
        discoveredAt: new Date("2027-03-19T00:00:00Z"), editorialScore: score,
        ...(trendEvidence ? { trendEvidence } : {}),
      } as never);
    const fbExpired = await mk2("expired", 90, { version: 1, qualified: true, evidenceExpiresAt: "2027-03-19T00:00:00.000Z", gates: [], evidence: [], assessedAt: "2027-03-18T00:00:00.000Z" });
    const fbMissing = await mk2("missing", 80, { version: 1, qualified: true, gates: [], evidence: [], assessedAt: "2027-03-18T00:00:00.000Z" });
    const fbUnqualified = await mk2("unqualified", 70, { version: 1, qualified: false, evidenceExpiresAt: "2027-03-25T00:00:00.000Z", gates: [], evidence: [], assessedAt: "2027-03-18T00:00:00.000Z" });
    const fbNoEvidence = await mk2("noevidence", 60, undefined);
    const r3 = await store.reserveSlotOccurrence({
      workspaceId: t2.workspaceId, slotId: slot2._id, localDate: "2027-03-20",
      scheduledAt: new Date("2027-03-20T09:00:00Z"), expectedRevision: slot2.revision, origin: "autonomous",
    } as never);
    const fbPicked = await store.reserveIdeaForOccurrence(t2.workspaceId, r3.occurrenceId);
    assert.ok(fbPicked, "autonomous reservation with only unqualified/expired/missing-expiry candidates must return a topic (fallback), not null/skip");
    assert.ok(
      [fbExpired._id, fbMissing._id, fbUnqualified._id, fbNoEvidence._id].includes(fbPicked),
      `fallback reservation must pick one of the seeded fallback topics, got ${fbPicked}`,
    );
  });

  /* ------------------------------------------------------------------ R12 */
  // Bounded exhaustion: a discovery job dead-lettered today must not spawn
  // replacement chains on every subsequent sweep the same local date.
  await check("R12 discovery dead-letter today blocks replacement jobs for the rest of the local date", async () => {
    const T = new Date("2027-03-25T00:05:00Z");
    await setSimNow(T);
    const t = await newWs("r12-chain", `chain${RUN}`, { creds: true, tz: "UTC", slots: ["09:00"] });
    tenants.push(t);
    await store.updateAgentState(t.workspaceId, { lastDiscoveryAt: new Date("2027-03-24T00:05:00Z"), aiProviderBlocked: false, aiProviderBlockReason: undefined });
    const dead = await store.createAutomationJob({
      workspaceId: t.workspaceId, jobType: "autonomous_cycle", status: "queued", runAt: T, maxAttempts: 3, payload: {},
    } as never);
    await sql(`update public.automation_jobs set status='dead_letter', completed_at=$1, failed_at=$1, attempts=3 where id=$2`, [T.toISOString(), dead._id]);
    let cycles = 0;
    for (let i = 0; i < 3; i++) {
      await sweepDueMidnightWorkspaces({
        store, now: new Date(T.getTime() + i * 60000), maxWorkspaces: 3, workspaceId: t.workspaceId,
        runWorkspaceCycle: async () => { cycles++; return { success: true, status: "completed" }; },
      });
    }
    assert.equal(cycles, 0, "no cycle may run after today's discovery job dead-lettered");
    const jobs = await sql<{ n: string }>(`select count(*) n from public.automation_jobs where workspace_id=$1`, [t.workspaceId]);
    assert.equal(Number(jobs[0].n), 1, `no replacement jobs may be created, got ${jobs[0].n}`);
  });

  /* ------------------------------------------------------------------ R11 */
  // Migration 0038: a topic already published via the discovery
  // (non-occurrence) cycle must never be reserved again autonomously;
  // user_selected reuse remains allowed.
  await check("R11 0038 exclusivity: topic with live publication skipped autonomously, allowed user_selected", async () => {
    const t = await newWs("r11-excl", `excl${RUN}`, { creds: false, tz: "UTC", slots: ["09:00"] });
    tenants.push(t);
    const slot = (await store.listScheduleSlots(t.workspaceId))[0];
    const liveEvidence: any = { version: 1, qualified: true, evidenceExpiresAt: "2027-03-21T00:00:00.000Z" };
    const already = await store.saveTopic(t.workspaceId, {
      workspaceId: t.workspaceId, title: "Already published topic", titleHash: `th-r11a-${RUN}`, urlHash: `uh-r11a-${RUN}`,
      source: "HackerNews", url: `https://example.org/r11-a`, status: "ACCEPTED",
      discoveredAt: new Date("2027-03-18T00:00:00Z"), editorialScore: 100, trendEvidence: liveEvidence,
    } as never);
    const fresh = await store.saveTopic(t.workspaceId, {
      workspaceId: t.workspaceId, title: "Fresh qualified topic", titleHash: `th-r11b-${RUN}`, urlHash: `uh-r11b-${RUN}`,
      source: "HackerNews", url: `https://example.org/r11-b`, status: "ACCEPTED",
      discoveredAt: new Date("2027-03-19T00:00:00Z"), editorialScore: 10, trendEvidence: liveEvidence,
    } as never);
    // Live publication derived from `already` (discovery-cycle style: ideas->content->publication, no occurrence)
    const idea = await store.createContentIdea(t.workspaceId, { workspaceId: t.workspaceId, title: already.title, sourceType: "autopilot", sourceTopicId: already._id } as never);
    const content = await store.createContent(t.workspaceId, { workspaceId: t.workspaceId, ideaId: idea._id!, title: already.title, canonicalText: "already published body", status: "ready", metadata: {} } as never);
    const variant = await store.createContentVariant(t.workspaceId, { workspaceId: t.workspaceId, contentId: content._id!, platform: "linkedin", format: "linkedin_post", title: already.title, text: "already published body", characterCount: 24, metadata: {} } as never);
    await store.createPublication(t.workspaceId, {
      workspaceId: t.workspaceId, contentId: content._id!, contentVariantId: variant._id!, platform: "linkedin",
      deliveryMode: "api", status: "api_published" as never, scheduledAt: new Date("2027-03-19T09:00:00Z"),
      timezone: "UTC", externalPostId: "urn:li:share:r11", metadata: { source: "autopilot" },
    } as never);
    const r = await store.reserveSlotOccurrence({
      workspaceId: t.workspaceId, slotId: slot._id, localDate: "2027-03-20",
      scheduledAt: new Date("2027-03-20T09:00:00Z"), expectedRevision: slot.revision, origin: "autonomous",
    } as never);
    assert.equal(await store.reserveIdeaForOccurrence(t.workspaceId, r.occurrenceId), fresh._id, "autonomous must skip already-published topic");
    const r2 = await store.reserveSlotOccurrence({
      workspaceId: t.workspaceId, slotId: slot._id, localDate: "2027-03-21",
      scheduledAt: new Date("2027-03-21T09:00:00Z"), expectedRevision: slot.revision, origin: "user_selected",
    } as never);
    assert.equal(await store.reserveIdeaForOccurrence(t.workspaceId, r2.occurrenceId), already._id, "user_selected may legitimately reuse the topic");
  });

  console.log(`  (raw http(s) requests blocked as mock provider outage: ${blockedRawRequests.length})`);
  await cleanupTenants(tenants);
  await clearSimNow();
  restoreRealClock();
  globalThis.fetch = RealFetch;
  const { passed, failed } = summary();
  console.log(`\nREGRESSIONS RESULT: ${passed} passed, ${failed} failed`);
  await closePg();
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error("FATAL:", e);
  try { await clearSimNow(); } catch { /* */ }
  restoreRealClock();
  await closePg().catch(() => undefined);
  process.exit(1);
});
