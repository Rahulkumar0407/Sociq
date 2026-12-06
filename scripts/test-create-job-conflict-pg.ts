/**
 * PART A — createAutomationJob conflict path, against REAL PostgreSQL.
 *
 * Production path under test (lib/db/supabaseBackend.ts createAutomationJob):
 *   INSERT -> on 23505 (active-job unique index) SELECT the active job
 *   -> if payload.publishNowClaimToken: guarded UPDATE ... WHERE id=? AND
 *      workspace_id=? AND status IN ('queued','failed').
 *
 * Question: can that UPDATE ever reset a job that is processing, dead-lettered
 * (exhausted), completed, or whose outcome is ambiguous?
 *
 * Nothing here re-implements production logic: jobs are driven into each state
 * with the real claimAutomationJobs / failAutomationJob / completeAutomationJob.
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-create-job-conflict-pg.ts
 */
import assert from "node:assert/strict";
import { admin, check, cleanupTenants, closePg, connectPg, createTenant, createVariantFixture, sql, store, summary, type Tenant } from "./lib/auditPg";
import { SupabaseBackend } from "@/lib/db/supabaseBackend";

type JobRow = {
  id: string;
  status: string;
  attempts: number;
  max_attempts: number;
  run_at: string;
  locked_at: string | null;
  locked_by: string | null;
  claim_token: string | null;
  failed_at: string | null;
  completed_at: string | null;
  last_error: string | null;
  payload: Record<string, unknown> | null;
};

async function row(id: string): Promise<JobRow> {
  const r = await sql<JobRow>(
    `select id,status,attempts,max_attempts,run_at,locked_at,locked_by,claim_token,failed_at,completed_at,last_error,payload from public.automation_jobs where id=$1`,
    [id],
  );
  return r[0];
}
const FROZEN: (keyof JobRow)[] = ["status", "attempts", "run_at", "locked_at", "locked_by", "claim_token", "failed_at", "completed_at", "last_error", "payload"];
function assertFrozen(before: JobRow, after: JobRow, label: string) {
  for (const k of FROZEN) {
    assert.deepEqual(after[k], before[k], `${label}: column ${k} changed (${JSON.stringify(before[k])} -> ${JSON.stringify(after[k])})`);
  }
}

let t: Tenant;
let seq = 0;
async function newPublication(): Promise<string> {
  seq++;
  const fx = await createVariantFixture(t, `Conflict-path fixture ${seq}`);
  const pub = await store.createPublication(t.workspaceId, {
    workspaceId: t.workspaceId,
    contentId: fx.contentId,
    contentVariantId: fx.variantId,
    platform: "linkedin",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 3600_000),
    timezone: "UTC",
    metadata: { source: "audit", seq },
  } as never);
  return pub._id!;
}

/** queued publish job for a fresh publication, via the real createAutomationJob. */
async function seedJob(): Promise<{ pubId: string; jobId: string }> {
  const pubId = await newPublication();
  const job = await store.createAutomationJob({
    workspaceId: t.workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: pubId,
    runAt: new Date(Date.now() - 1000),
    maxAttempts: 5,
    payload: {},
  });
  return { pubId, jobId: job._id! };
}
async function claim(pubId: string, worker: string) {
  // the concrete backend accepts (publicationId, immediate); the StorageBackend interface lists 5 params
  const claimed = await (store as SupabaseBackend).claimAutomationJobs(worker, 5, t.workspaceId, ["publish"], new Date(), pubId, true);
  assert.equal(claimed.length, 1, "setup: expected to claim exactly one job");
  return claimed[0];
}
const publishNow = (pubId: string, token: string) =>
  store.createAutomationJob({
    workspaceId: t.workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: pubId,
    runAt: new Date(),
    maxAttempts: 5,
    payload: { publishNowClaimToken: token },
  });

async function main() {
  await connectPg();
  t = await createTenant("conflict");
  const tenants = [t];
  console.log(`PART A — createAutomationJob conflict path (workspace ${t.workspaceId})`);

  // ---- positive control: the reset DOES work on a plain queued job ----------------
  await check("control: queued job is reused and made immediately eligible (Publish Now path still works)", async () => {
    const { pubId, jobId } = await seedJob();
    await sql(`update public.automation_jobs set run_at = now() + interval '2 hours', attempts = 2 where id=$1`, [jobId]);
    const out = await publishNow(pubId, "tok-control");
    assert.equal(out._id, jobId, "must reuse the existing job (no second row)");
    const after = await row(jobId);
    assert.equal(after.status, "queued");
    assert.equal(after.attempts, 0);
    assert.ok(new Date(after.run_at).getTime() <= Date.now() + 1000, "run_at pulled forward");
    assert.equal((after.payload as Record<string, unknown>).publishNowClaimToken, "tok-control");
    const n = await sql<{ c: string }>(`select count(*) c from public.automation_jobs where publication_id=$1`, [pubId]);
    assert.equal(Number(n[0].c), 1);
  });

  // ---- processing -------------------------------------------------------------------
  await check("processing job is NOT reset (id returned, row byte-identical)", async () => {
    const { pubId, jobId } = await seedJob();
    const leased = await claim(pubId, "worker-A");
    const before = await row(jobId);
    assert.equal(before.status, "processing");
    const out = await publishNow(pubId, "tok-proc");
    assert.equal(out._id, jobId, "must return the in-flight job, not create/reset another");
    assertFrozen(before, await row(jobId), "processing");
    assert.equal((await row(jobId)).claim_token, leased.claimToken, "lease token must survive");
  });

  // ---- exhausted (processing, lease expired, attempts == max) -----------------------
  await check("exhausted stale-lease processing job is NOT reset", async () => {
    const { pubId, jobId } = await seedJob();
    await claim(pubId, "worker-B");
    await sql(`update public.automation_jobs set attempts = max_attempts, locked_at = now() - interval '30 minutes' where id=$1`, [jobId]);
    const before = await row(jobId);
    const out = await publishNow(pubId, "tok-exh");
    assert.equal(out._id, jobId);
    assertFrozen(before, await row(jobId), "exhausted-processing");
  });

  // ---- dead_letter -------------------------------------------------------------------
  await check("dead_letter job is NOT resurrected (row unchanged; a distinct new job is created)", async () => {
    const { pubId, jobId } = await seedJob();
    const leased = await claim(pubId, "worker-C");
    await store.failAutomationJob(jobId, "terminal", undefined, true, leased.lockedBy!, leased.claimToken!);
    const before = await row(jobId);
    assert.equal(before.status, "dead_letter");
    const out = await publishNow(pubId, "tok-dead");
    assert.notEqual(out._id, jobId, "a dead-lettered job must never be reused");
    assertFrozen(before, await row(jobId), "dead_letter");
    assert.equal((await row(out._id!)).status, "queued");
  });

  // ---- completed ----------------------------------------------------------------------
  await check("completed job is NOT reopened (row unchanged; a distinct new job is created)", async () => {
    const { pubId, jobId } = await seedJob();
    const leased = await claim(pubId, "worker-D");
    await store.completeAutomationJob(jobId, leased.lockedBy!, leased.claimToken!);
    const before = await row(jobId);
    assert.equal(before.status, "completed");
    const out = await publishNow(pubId, "tok-done");
    assert.notEqual(out._id, jobId);
    assertFrozen(before, await row(jobId), "completed");
  });

  // ---- ambiguous outcome, in-flight form ------------------------------------------------
  await check("ambiguous-outcome processing job (last_error AMBIGUOUS_*) is NOT reset", async () => {
    const { pubId, jobId } = await seedJob();
    await claim(pubId, "worker-E");
    await sql(`update public.automation_jobs set last_error='[AMBIGUOUS_PUBLISH] Reconciliation required' where id=$1`, [jobId]);
    const before = await row(jobId);
    const out = await publishNow(pubId, "tok-amb");
    assert.equal(out._id, jobId);
    assertFrozen(before, await row(jobId), "ambiguous-processing");
  });

  // ---- concurrency: two simultaneous calls against a processing job ----------------------
  await check("CONCURRENT x2 against a processing job: both return it, nothing changes, no extra rows", async () => {
    const { pubId, jobId } = await seedJob();
    await claim(pubId, "worker-F");
    const before = await row(jobId);
    const [a, b] = await Promise.all([publishNow(pubId, "tok-1"), publishNow(pubId, "tok-2")]);
    assert.equal(a._id, jobId);
    assert.equal(b._id, jobId);
    assertFrozen(before, await row(jobId), "concurrent-processing");
    const n = await sql<{ c: string }>(`select count(*) c from public.automation_jobs where publication_id=$1`, [pubId]);
    assert.equal(Number(n[0].c), 1, "no duplicate job rows");
  });

  await check("CONCURRENT x8 against a processing job (separate backend instances)", async () => {
    const { pubId, jobId } = await seedJob();
    await claim(pubId, "worker-G");
    const before = await row(jobId);
    const backends = Array.from({ length: 8 }, () => new SupabaseBackend(admin));
    const outs = await Promise.all(
      backends.map((b, i) =>
        b.createAutomationJob({
          workspaceId: t.workspaceId, jobType: "publish", status: "queued", publicationId: pubId,
          runAt: new Date(), maxAttempts: 5, payload: { publishNowClaimToken: `tok-${i}` },
        }),
      ),
    );
    assert.ok(outs.every((o) => o._id === jobId));
    assertFrozen(before, await row(jobId), "concurrent-x8-processing");
  });

  // ---- concurrency: createAutomationJob vs worker claim on the SAME queued job -----------
  await check("RACE: Publish Now reset vs worker claim (25 rounds) never leaves a half-reset lease", async () => {
    for (let i = 0; i < 25; i++) {
      const { pubId, jobId } = await seedJob();
      await sql(`update public.automation_jobs set attempts = 3 where id=$1`, [jobId]);
      await Promise.all([
        (store as SupabaseBackend).claimAutomationJobs(`race-${i}`, 5, t.workspaceId, ["publish"], new Date(), pubId, true).catch(() => []),
        publishNow(pubId, `tok-race-${i}`),
      ]);
      const r = await row(jobId);
      if (r.status === "processing") {
        assert.ok(r.locked_by && r.claim_token, `round ${i}: processing job must hold a lease (locked_by/claim_token)`);
        assert.ok(r.attempts >= 1, `round ${i}: claimed job must have attempts>=1, got ${r.attempts}`);
      } else {
        assert.equal(r.status, "queued", `round ${i}: unexpected status ${r.status}`);
        assert.equal(r.locked_by, null, `round ${i}: queued job must not carry a lock`);
        assert.equal(r.claim_token, null, `round ${i}: queued job must not carry a claim token`);
      }
      const n = await sql<{ c: string }>(`select count(*) c from public.automation_jobs where publication_id=$1 and status in ('queued','processing')`, [pubId]);
      assert.ok(Number(n[0].c) <= 1, `round ${i}: more than one active job for a publication`);
    }
  });

  // ---- informational: queued job whose last_error is AMBIGUOUS (real failAutomationJob path) --
  await check("INFO ambiguous job re-queued by failAutomationJob: reset is allowed at job level; publication gate stops a re-send", async () => {
    const { pubId, jobId } = await seedJob();
    const leased = await claim(pubId, "worker-H");
    await store.failAutomationJob(jobId, "[AMBIGUOUS_PUBLISH] Reconciliation required", new Date(Date.now() + 600_000), false, leased.lockedBy!, leased.claimToken!);
    const before = await row(jobId);
    assert.equal(before.status, "queued");
    const out = await publishNow(pubId, "tok-amb-q");
    const after = await row(jobId);
    console.log(`        observed: id reused=${out._id === jobId} status=${after.status} attempts ${before.attempts}->${after.attempts} run_at pulled forward=${new Date(after.run_at) < new Date(before.run_at)} last_error kept=${after.last_error === before.last_error}`);
    // The protection for this state lives one layer up (Publish Now route refuses publishing/reconciling
    // publications with HTTP 409 before it ever calls createAutomationJob; handlePublishJob re-runs the
    // reconciliation gate before any provider call). Both are asserted in the lifecycle E2E / existing tests.
  });

  await cleanupTenants(tenants);
  const { passed, failed } = summary();
  console.log(`\nPART A RESULT: ${passed} passed, ${failed} failed`);
  await closePg();
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error("FATAL:", e);
  await closePg().catch(() => undefined);
  process.exit(1);
});
