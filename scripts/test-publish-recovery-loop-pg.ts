/**
 * RED regression — publish-recovery loop + occurrence sync on disposable PG.
 *
 * Confirmed pre-fix mechanisms (traces R1a/R1b):
 *  - recoverDuePublications (dispatcher) adopts `scheduled|missed` due pubs
 *    with no active job; handlePublishJob's missed-guard (>15min late) parks
 *    the pub at `missed`+[MISSED_DEADLINE] and returns OK (job completed,
 *    no error) -> the sweep re-adopts it forever. Sweep 4b also recreates
 *    publish jobs for api `missed` rows.
 *  - The missed-guard and eligibility-failure paths never update the linked
 *    slot occurrence (it stays `scheduled` forever).
 *
 * These tests assert the POST-FIX contract. They were RED pre-fix for
 * L1/L4/L5 (L1 then ran 3 ticks; R4 extends it to 10) and GREEN post-fix.
 * L2/L3 are regression guards that must pass pre- and post-fix.
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-publish-recovery-loop-pg.ts
 */
import assert from "node:assert/strict";
import { check, cleanupTenants, closePg, connectLinkedIn, connectPg, createTenant, purgeAuditTenants, sql, store, summary, type Tenant } from "./lib/auditPg";
import { clearSimNow, installSimClock, restoreRealClock, setSimNow } from "./lib/simClock";
import { processAutomationBatch, recoverDuePublications } from "@/lib/automation/dispatcher";
import { registerPublisher } from "@/lib/publishing/registry";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";

class CountingPublisher {
  calls = 0;
  byPublication = new Map<string, number>();
  readonly platform = "linkedin" as const;
  readonly deliveryMode = "api" as const;
  async publish(input: any) {
    this.calls++;
    const id = String(input.publicationId ?? "");
    this.byPublication.set(id, (this.byPublication.get(id) ?? 0) + 1);
    return {
      success: true,
      platform: "linkedin",
      publishedAt: new Date(),
      externalPostId: `urn:li:share:recovery_${this.calls}`,
      externalUrl: "https://www.linkedin.com/x",
      operationId: input.idempotencyKey,
    };
  }
  async verifyCredentials() { return { valid: true }; }
  callsFor(publicationId: string): number { return this.byPublication.get(publicationId) ?? 0; }
}

const publisher = new CountingPublisher();
const tenants: Tenant[] = [];
let seq = 0;

function trendEvidenceFor(url: string) {
  return {
    version: 1, qualified: true, confidence: "high", canonicalUrl: url,
    primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"],
    evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true },
    trendSignal: { detail: "t" }, gates: [],
    evidenceExpiresAt: "2028-06-01T00:00:00.000Z", assessedAt: "2027-06-01T00:00:00.000Z",
  };
}

async function makeTenant(label: string) {
  const t = await createTenant(label);
  tenants.push(t);
  await store.savePersona(t.workspaceId, { workspaceId: t.workspaceId, name: label, bio: "Engineer", tone: "Direct", expertise: ["kubernetes"], writingStyle: "Clear", rules: [] } as never);
  await store.setWorkspaceAutomationPreferences(t.workspaceId, {
    mode: "autonomous", autoPublishEnabled: true, publishingConsent: true,
    postingTimes: ["09:00"], timezone: "UTC", postingFrequency: "daily",
  });
  await store.syncScheduleSlots(t.workspaceId, { times: ["09:00"], frequency: "daily", enabled: true });
  const account = await connectLinkedIn(t, label);
  const slots = await store.listScheduleSlots(t.workspaceId);
  const slot = slots[0];
  assert.ok(slot?._id, `${label} needs a schedule slot`);
  return { t, accountId: account._id!, slot };
}

interface SeedOpts {
  label: string;
  scheduledAt: Date;
  status: string;
  errorMessage?: string | null;
  metadataExtra?: Record<string, unknown>;
  /** "model" = eligible fixture; "deterministic" = terminal eligibility failure (L5). */
  generationOrigin?: "model" | "deterministic";
}

/** idea -> content -> variant -> scheduled/missed api publication + linked occurrence. */
async function seedPublication(tenant: Awaited<ReturnType<typeof makeTenant>>, opts: SeedOpts) {
  seq++;
  const n = seq;
  const url = `https://example.org/recovery-${opts.label}-${n}`;
  const trendEvidence = trendEvidenceFor(url);
  const topic = await store.saveTopic(tenant.t.workspaceId, {
    workspaceId: tenant.t.workspaceId, title: `Recovery ${opts.label} ${n}`, titleHash: `th-rec-${opts.label}-${n}-${Date.now()}`,
    urlHash: `uh-rec-${opts.label}-${n}-${Date.now()}`, source: "HackerNews", url, status: "ACCEPTED",
    discoveredAt: new Date(), editorialScore: 80, trendEvidence,
  } as never);
  const idea = await store.createContentIdea(tenant.t.workspaceId, {
    workspaceId: tenant.t.workspaceId, title: `Recovery ${opts.label} ${n}`, sourceType: "autopilot", sourceTopicId: topic._id,
  } as never);
  const bodyText = `Lease fencing recovery probe ${opts.label} ${n} prevents duplicate publishing. Claim tokens fence stale owners at the commit point, and bounded retries record each completed step for later audit. Teams can review the recorded evidence after the fact. #LeaseFencing`;
  const textSha256 = sha256Text(bodyText);
  const provenance = opts.generationOrigin === "deterministic"
    ? buildGenerationProvenance({
        origin: "deterministic", provider: "mock", model: "mock", validated: false,
        textSha256, researchSources: [url],
      })
    : buildGenerationProvenance({
        origin: "model", provider: "groq", model: "mock", validated: true,
        validatedAt: new Date().toISOString(), textSha256, validator: "mock",
        researchSources: [url],
      });
  const content = await store.createContent(tenant.t.workspaceId, {
    workspaceId: tenant.t.workspaceId, ideaId: idea._id!, title: `Recovery ${opts.label} ${n}`,
    canonicalText: bodyText, status: "ready", metadata: { trendEvidence },
  } as never);
  const variant = await store.createContentVariant(tenant.t.workspaceId, {
    workspaceId: tenant.t.workspaceId, contentId: content._id!, platform: "linkedin", format: "linkedin_post",
    title: `Recovery ${opts.label} ${n}`, text: bodyText, characterCount: bodyText.length, metadata: {},
  } as never);
  await store.updateContent(tenant.t.workspaceId, content._id!, { metadata: { generation: provenance, trendEvidence } });

  const occRes = await store.reserveSlotOccurrence({
    workspaceId: tenant.t.workspaceId, slotId: tenant.slot._id, localDate: opts.scheduledAt.toISOString().slice(0, 10),
    scheduledAt: opts.scheduledAt, expectedRevision: tenant.slot.revision, origin: "autonomous",
  } as never);
  assert.ok(occRes.occurrenceId, "seed occurrence reservation must return an occurrenceId");

  const pub = await store.createPublication(tenant.t.workspaceId, {
    workspaceId: tenant.t.workspaceId, contentId: content._id!, contentVariantId: variant._id!, platform: "linkedin",
    deliveryMode: "api", status: opts.status, socialAccountId: tenant.accountId, scheduledAt: opts.scheduledAt, timezone: "UTC",
    occurrenceId: occRes.occurrenceId,
    errorMessage: opts.errorMessage ?? null,
    metadata: {
      source: "autopilot", automationAuthorized: true, content: bodyText,
      generation: provenance, trendEvidence, operationId: `op-recovery-${opts.label}-${n}`,
      ...(opts.metadataExtra ?? {}),
    },
  } as never);
  assert.ok(pub._id, "seed publication must have an id");
  await store.updateSlotOccurrence(tenant.t.workspaceId, occRes.occurrenceId, { publicationId: pub._id!, status: "scheduled" });
  return { pubId: pub._id!, occId: occRes.occurrenceId, topicId: topic._id! };
}

async function publishJobCount(workspaceId: string, pubId: string): Promise<number> {
  const rows = await sql<any>(`select count(*)::int n from public.automation_jobs where workspace_id=$1 and job_type='publish' and publication_id=$2`, [workspaceId, pubId]);
  return Number(rows[0].n);
}
async function pubRow(pubId: string) {
  const rows = await sql<any>(
    `select id,status,delivery_mode,scheduled_at,error_message,external_post_id,metadata from public.publications where id=$1`, [pubId]);
  return rows[0];
}
async function occRow(occId: string) {
  const rows = await sql<any>(
    `select id,status,publication_id,error_message,scheduled_at from public.scheduled_slot_occurrences where id=$1`, [occId]);
  return rows[0];
}

async function tick(workspaceId: string, at: Date) {
  await setSimNow(at);
  return processAutomationBatch({ customStore: store, workspaceId, batchSize: 10, now: new Date(at.getTime()) });
}

async function main() {
  await connectPg();
  await purgeAuditTenants();
  installSimClock();
  registerPublisher("api:linkedin", publisher as never);
  try {
    /* ---------------------------------------------------------- L1 loop repro */
    {
      const T0 = new Date("2027-06-01T09:00:00Z");
      await setSimNow(new Date("2027-06-01T08:00:00Z"));
      const tenant = await makeTenant("recovery-l1");
      const { pubId, occId } = await seedPublication(tenant, {
        label: "l1", scheduledAt: T0, status: "missed",
        errorMessage: "[MISSED_DEADLINE] Publication slot expired before dispatch.",
        metadataExtra: { lastErrorCode: "MISSED_DEADLINE", lastErrorMessage: "Publication slot expired before dispatch." },
      });
      console.log(`  L1 seed pub=${pubId} occ=${occId} scheduledAt=${T0.toISOString()}`);
      const before = publisher.callsFor(pubId);
      const counts: number[] = [];
      for (let i = 0; i < 10; i++) {
        const at = new Date(T0.getTime() + 2 * 3600_000 + i * 60_000);
        const res = await tick(tenant.t.workspaceId, at);
        const c = await publishJobCount(tenant.t.workspaceId, pubId);
        counts.push(c);
        console.log(`  L1 tick${i + 1} at=${at.toISOString()} recovered=${res.recoveredCount} publishJobs=${c} publisherCalls=${publisher.callsFor(pubId)}`);
      }
      const pub = await pubRow(pubId);
      console.log(`  L1 final pub=${JSON.stringify(pub)}`);
      await check("L1 missed-deadline pub is NOT re-adopted: zero publish jobs across 10 ticks, still missed, publisher never called", async () => {
        assert.deepEqual(counts, Array.from({ length: 10 }, () => 0), `expected ZERO publish jobs created for pub across all 10 ticks, got per-tick cumulative counts ${JSON.stringify(counts)}`);
        assert.equal(pub.status, "missed", `pub must stay missed, got ${pub.status}`);
        assert.equal(publisher.callsFor(pubId), before, `publisher calls for pub must stay ${before}, got ${publisher.callsFor(pubId)}`);
        assert.equal(publisher.callsFor(pubId), 0, "publisher must never be called for the missed-deadline pub");
      });
    }

    /* ---------------------------------------------- L2 legitimate recovery guard */
    {
      const now0 = new Date("2027-06-01T10:00:00Z");
      const scheduledAt = new Date(now0.getTime() - 5 * 60_000);
      await setSimNow(new Date("2027-06-01T09:30:00Z"));
      const tenant = await makeTenant("recovery-l2");
      const { pubId, occId } = await seedPublication(tenant, {
        label: "l2", scheduledAt, status: "missed",
        errorMessage: "[ENQUEUE_FAILED] Publish job enqueue failed after publication creation.",
        metadataExtra: { lastErrorCode: "ENQUEUE_FAILED", lastErrorMessage: "Publish job enqueue failed after publication creation." },
      });
      console.log(`  L2 seed pub=${pubId} occ=${occId} scheduledAt=${scheduledAt.toISOString()}`);
      const r1 = await tick(tenant.t.workspaceId, now0);
      const afterTick1 = await publishJobCount(tenant.t.workspaceId, pubId);
      console.log(`  L2 tick1 recovered=${r1.recoveredCount} publishJobs=${afterTick1} publisherCalls=${publisher.callsFor(pubId)}`);
      const r2 = await tick(tenant.t.workspaceId, new Date(now0.getTime() + 60_000));
      console.log(`  L2 tick2 completed=${r2.completedCount} publishJobs=${await publishJobCount(tenant.t.workspaceId, pubId)} publisherCalls=${publisher.callsFor(pubId)} pub=${JSON.stringify(await pubRow(pubId))}`);
      const r3 = await tick(tenant.t.workspaceId, new Date(now0.getTime() + 2 * 60_000));
      const totalJobs = await publishJobCount(tenant.t.workspaceId, pubId);
      const pub = await pubRow(pubId);
      console.log(`  L2 tick3 recovered=${r3.recoveredCount} totalPublishJobs=${totalJobs} pub=${JSON.stringify(pub)}`);
      await check("L2 legitimate missed (ENQUEUE_FAILED, within grace) recovery: exactly 1 job ever, publisher once, pub published, no further jobs", async () => {
        assert.equal(totalJobs, 1, `expected exactly 1 publish job ever for pub, got ${totalJobs}`);
        assert.equal(publisher.callsFor(pubId), 1, `publisher must be called exactly once for pub, got ${publisher.callsFor(pubId)}`);
        assert.ok(["published", "api_published"].includes(pub.status), `pub must be published/api_published, got ${pub.status} (error=${pub.error_message})`);
        assert.ok(pub.external_post_id, `pub must carry an external post id, got ${pub.external_post_id}`);
      });
    }

    /* ------------------------------------------------------- L3 concurrent recovery */
    {
      const now0 = new Date("2027-06-01T11:00:00Z");
      const scheduledAt = new Date(now0.getTime() - 60_000);
      await setSimNow(new Date("2027-06-01T10:30:00Z"));
      const tenant = await makeTenant("recovery-l3");
      const { pubId } = await seedPublication(tenant, {
        label: "l3", scheduledAt, status: "scheduled",
      });
      await setSimNow(now0);
      console.log(`  L3 seed pub=${pubId} scheduledAt=${scheduledAt.toISOString()} now=${now0.toISOString()}`);
      const results = await Promise.all([
        recoverDuePublications(store, "worker-l3-a", tenant.t.workspaceId, new Date(now0.getTime())),
        recoverDuePublications(store, "worker-l3-b", tenant.t.workspaceId, new Date(now0.getTime())),
      ]);
      const totalJobs = await publishJobCount(tenant.t.workspaceId, pubId);
      console.log(`  L3 concurrent recover results=${JSON.stringify(results)} totalPublishJobs=${totalJobs}`);
      await check("L3 concurrent recoverDuePublications creates exactly 1 publish job total", async () => {
        assert.equal(totalJobs, 1, `expected exactly 1 publish job total, got ${totalJobs} (results=${JSON.stringify(results)})`);
      });
    }

    /* ------------------------------------------- L4 missed-guard occurrence sync */
    {
      const now0 = new Date("2027-06-01T12:00:00Z");
      const scheduledAt = new Date(now0.getTime() - 30 * 60_000);
      await setSimNow(new Date("2027-06-01T11:00:00Z"));
      const tenant = await makeTenant("recovery-l4");
      const { pubId, occId } = await seedPublication(tenant, {
        label: "l4", scheduledAt, status: "scheduled",
      });
      console.log(`  L4 seed pub=${pubId} occ=${occId} scheduledAt=${scheduledAt.toISOString()}`);
      await tick(tenant.t.workspaceId, now0);
      const jobsAfterTick1 = await publishJobCount(tenant.t.workspaceId, pubId);
      console.log(`  L4 tick1 publishJobs=${jobsAfterTick1} pub=${JSON.stringify(await pubRow(pubId))} occ=${JSON.stringify(await occRow(occId))}`);
      await tick(tenant.t.workspaceId, new Date(now0.getTime() + 60_000));
      const jobsAfterTick2 = await publishJobCount(tenant.t.workspaceId, pubId);
      const pub = await pubRow(pubId);
      const occ = await occRow(occId);
      console.log(`  L4 tick2 publishJobs=${jobsAfterTick2} publisherCalls=${publisher.callsFor(pubId)} pub=${JSON.stringify(pub)} occ=${JSON.stringify(occ)}`);
      await check("L4 missed-guard syncs occurrence to missed [MISSED_DEADLINE], pub missed, publisher 0, tick2 creates no new publish job", async () => {
        assert.equal(pub.status, "missed", `pub must be missed, got ${pub.status}`);
        assert.match(String(pub.error_message ?? ""), /\[MISSED_DEADLINE\]/, `pub error must carry [MISSED_DEADLINE], got ${pub.error_message}`);
        assert.equal(publisher.callsFor(pubId), 0, `publisher must never be called, got ${publisher.callsFor(pubId)}`);
        assert.equal(occ.status, "missed", `occurrence must sync to missed, got ${occ.status} (error=${occ.error_message})`);
        assert.match(String(occ.error_message ?? ""), /\[MISSED_DEADLINE\]/, `occurrence error must contain [MISSED_DEADLINE], got ${occ.error_message}`);
        assert.equal(jobsAfterTick2, jobsAfterTick1, `tick2 must create no new publish job (afterTick1=${jobsAfterTick1}, afterTick2=${jobsAfterTick2})`);
      });
    }

    /* ------------------------------------- L5 eligibility-failure occurrence sync */
    {
      const now0 = new Date("2027-06-01T13:00:00Z");
      const scheduledAt = new Date(now0.getTime() - 60_000);
      await setSimNow(new Date("2027-06-01T12:30:00Z"));
      const tenant = await makeTenant("recovery-l5");
      const { pubId, occId } = await seedPublication(tenant, {
        label: "l5", scheduledAt, status: "scheduled", generationOrigin: "deterministic",
      });
      console.log(`  L5 seed pub=${pubId} occ=${occId} scheduledAt=${scheduledAt.toISOString()} (deterministic generation -> terminal eligibility failure)`);
      // Tick1: recovery sweep adopts the due pub. Tick2: publish job executes
      // and the eligibility gate terminally fails it (publisher never called).
      await tick(tenant.t.workspaceId, now0);
      console.log(`  L5 tick1 publishJobs=${await publishJobCount(tenant.t.workspaceId, pubId)} pub=${JSON.stringify(await pubRow(pubId))}`);
      await tick(tenant.t.workspaceId, new Date(now0.getTime() + 60_000));
      const pub = await pubRow(pubId);
      const occ = await occRow(occId);
      console.log(`  L5 tick2 publisherCalls=${publisher.callsFor(pubId)} pub=${JSON.stringify(pub)} occ=${JSON.stringify(occ)}`);
      await check("L5 eligibility failure syncs occurrence to failed with error verbatim equal to pub error, pub failed, publisher 0", async () => {
        assert.equal(pub.status, "failed", `pub must be failed, got ${pub.status} (error=${pub.error_message})`);
        assert.equal(publisher.callsFor(pubId), 0, `publisher must never be called, got ${publisher.callsFor(pubId)}`);
        assert.equal(occ.status, "failed", `occurrence must sync to failed, got ${occ.status} (error=${occ.error_message})`);
        assert.ok(pub.error_message, "pub must carry the terminal eligibility error");
        assert.equal(occ.error_message, pub.error_message, `occurrence.error_message must equal pub.error_message verbatim (occ=${occ.error_message} pub=${pub.error_message})`);
      });
    }
  } finally {
    await cleanupTenants(tenants);
    await clearSimNow().catch(() => undefined);
    restoreRealClock();
  }
  console.log("PUBLISH RECOVERY LOOP RESULT", summary());
  await closePg();
  process.exit(summary().failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error("FATAL", e);
  await clearSimNow().catch(() => undefined);
  restoreRealClock();
  await closePg().catch(() => undefined);
  process.exit(1);
});
