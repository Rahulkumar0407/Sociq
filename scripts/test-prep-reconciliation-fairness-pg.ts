/**
 * P4 / P4b / P11 regression suite — isolated local PostgreSQL (sociq_audit).
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-prep-reconciliation-fairness-pg.ts
 *
 * Covers:
 *   P4  dirty revision reconciliation, RPC false after, concurrent mutation
 *       not overwritten, stale CAS rejected.
 *   P4b Friday→Monday weekday, three-per-week weekend, timezones, DST,
 *       exactly 25h, beyond 25h, clean future stays ineligible.
 *   P11 60/100 backlog with 20 sweeps, overlapping sweeps, active jobs,
 *       expired leases, failed-job retries, no starvation, no duplicate jobs.
 */
import "./lib/auditEnv";
import {
  store, pg, connectPg, closePg, sql, createTenant, purgeAuditTenants, check, summary,
} from "./lib/auditPg";
import { installSimClock, restoreRealClock, setSimNow, clearSimNow } from "./lib/simClock";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";
import { refreshNextPreparationAt } from "@/lib/automation/preparationSchedule";
import { computeNextPostingSlot } from "@/lib/agent/pipeline";

const SECRET = "local-audit-secret";

async function ensureSecret() {
  await sql(`delete from sociq_private.scheduler_secret`);
  await sql(`insert into sociq_private.scheduler_secret (secret) values ($1)`, [SECRET]);
}
async function dueWork(now: Date, workspaceId: string | null = null): Promise<any> {
  const rows = await sql<any>(`select public.sociq_due_work($1, $2, $3) as d`, [now, workspaceId, SECRET]);
  return rows[0].d;
}
async function state(ws: string) {
  const r = await sql<any>(`select automation_mode, auto_publish_enabled, publishing_consent,
    next_preparation_at, preparation_revision, next_preparation_revision, next_preparation_computed_at,
    ai_provider_blocked, ai_provider_block_until, posting_time, posting_frequency, timezone
    from public.agent_state where workspace_id=$1`, [ws]);
  return r[0];
}
async function resetWs(ws: string, extra: Record<string, any> = {}) {
  await sql(`update public.agent_state set
    automation_mode='autonomous', auto_publish_enabled=true, publishing_consent=true,
    daily_discovery_enabled=false, last_discovery_at=now(), daily_discovery_time='00:00',
    timezone='Asia/Kolkata', posting_time='09:00', posting_frequency='daily', posting_times=null,
    next_preparation_at=now() + interval '1 hour', preparation_revision=0,
    next_preparation_revision=0, next_preparation_computed_at=null,
    ai_provider_blocked=false, ai_provider_block_reason=null, ai_provider_block_until=null,
    is_processing=false, next_automation_run_at=null
    where workspace_id=$1`, [ws]);
  await sql(`delete from public.publishing_schedule_slots where workspace_id=$1`, [ws]);
  await sql(`delete from public.automation_jobs where workspace_id=$1`, [ws]);
  await sql(`delete from public.publications where workspace_id=$1`, [ws]);
  await sql(`delete from public.scheduled_slot_occurrences where workspace_id=$1`, [ws]);
  await sql(`insert into public.publishing_schedule_slots (workspace_id, local_time, enabled)
             values ($1, '09:00', true)`, [ws]);
  for (const [k, v] of Object.entries(extra)) {
    await sql(`update public.agent_state set ${k} = $2 where workspace_id=$1`, [ws, v]);
  }
}
async function selection(now: Date, limit = 500): Promise<string[]> {
  const rows = await sql<any>(`select workspace_id from public.sociq_due_preparation_workspaces($1, $2)`, [now, limit]);
  return rows.map((r: any) => r.workspace_id);
}
async function simFriday(date: Date) {
  installSimClock();
  await setSimNow(date);
}

async function main() {
  await connectPg();
  await ensureSecret();
  await purgeAuditTenants();
  await sql(`delete from public.trending_batches`);
  const t = await createTenant("prep");
  const ws = t.workspaceId;

  // ======================= P4 =======================
  await check("P4.1 dirty revision mismatch reconciled; RPC becomes false", async () => {
    await clearSimNow();
    await resetWs(ws, { next_preparation_revision: 999 });
    const now = new Date();
    const before = await dueWork(now);
    if (before.preparationDue !== true) throw new Error(`expected due true got ${JSON.stringify(before)}`);
    const res = await runPublicationPreparationSweep(store, now, { credentialCheck: async () => {} });
    const st = await state(ws);
    const after = await dueWork(now);
    if (st.next_preparation_revision !== st.preparation_revision) throw new Error("revision mismatch not reconciled");
    if (!st.next_preparation_computed_at) throw new Error("computed marker not set");
    if (after.preparationDue !== false) throw new Error(`expected due false after reconcile got ${JSON.stringify(after)}`);
    if (res.prepared !== 0) throw new Error(`expected prepared 0, got ${res.prepared}`);
  });

  await check("P4.2 concurrent scheduling mutation during reconciliation cannot be overwritten", async () => {
    await clearSimNow();
    await resetWs(ws, { next_preparation_revision: 888 });
    const now = new Date();
    let calls = 0;
    const proxy = new Proxy(store as any, {
      get(target, prop) {
        if (prop === "getAgentState") {
          return async (id: string) => {
            calls++;
            if (calls === 3) {
              await sql(`select public.sociq_update_agent_state_scheduling($1, 'autonomous', true, true, false, null, null, 'UTC', '11:00', 'daily')`, [id]);
            }
            return target.getAgentState(id);
          };
        }
        const v = target[prop];
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    await refreshNextPreparationAt(ws, now, proxy);
    const st = await state(ws);
    if (st.timezone !== "UTC" || st.posting_time !== "11:00") throw new Error("concurrent mutation was lost");
    if (st.next_preparation_at !== null) throw new Error("stale recomputation overwrote mutation (next_preparation_at set)");
    if (st.next_preparation_computed_at !== null) throw new Error("computed marker survived mutation");
  });

  await check("P4.3 stale CAS rejected after revision change", async () => {
    await clearSimNow();
    await resetWs(ws);
    const expected = 0;
    const ok1 = await store.persistPreparationCAS(ws, new Date(Date.now() + 3600_000), expected);
    if (ok1 !== true) throw new Error("fresh CAS should succeed");
    await sql(`select public.sociq_invalidate_preparation($1)`, [ws]);
    const before = await state(ws);
    const stale = await store.persistPreparationCAS(ws, new Date(Date.now() + 7200_000), expected);
    const after = await state(ws);
    if (stale !== false) throw new Error("stale CAS was accepted");
    if (String(before.next_preparation_at) !== String(after.next_preparation_at)) throw new Error("stale CAS changed value");
  });

  // ======================= P4b =======================
  const fridayKolkata = new Date("2026-12-25T17:00:00.000Z"); // Fri 22:30 IST
  await check("P4b.1 Friday→Monday weekday schedule preserved and clean after reconcile", async () => {
    await simFriday(fridayKolkata);
    await resetWs(ws, {
      timezone: "Asia/Kolkata", posting_time: "09:00", posting_frequency: "weekdays",
      next_preparation_at: new Date(fridayKolkata.getTime() + 30 * 3600_000),
      next_preparation_revision: 0, next_preparation_computed_at: null,
    });
    await sql(`update public.publishing_schedule_slots set local_time='09:00' where workspace_id=$1`, [ws]);
    const d0 = await dueWork(fridayKolkata);
    if (d0.preparationDue !== true) throw new Error(`expected far-future uncomputed due=true got ${JSON.stringify(d0)}`);
    const res = await runPublicationPreparationSweep(store, fridayKolkata, { credentialCheck: async () => {} });
    const st = await state(ws);
    const expectedSlot = computeNextPostingSlot(fridayKolkata, "09:00", "Asia/Kolkata", "weekdays");
    const expectedPrep = new Date(expectedSlot.getTime() - 30 * 60_000);
    if (new Date(st.next_preparation_at).toISOString() !== expectedPrep.toISOString()) {
      throw new Error(`expected Monday prep ${expectedPrep.toISOString()} got ${st.next_preparation_at}`);
    }
    if (expectedPrep.getTime() <= fridayKolkata.getTime() + 25 * 3600_000) {
      throw new Error("fixture must be >25h (Friday→Monday)");
    }
    if (!st.next_preparation_computed_at) throw new Error("far-future reconcile did not set computed marker");
    const d1 = await dueWork(fridayKolkata);
    if (d1.preparationDue !== false) throw new Error(`recomputed >25h value must not be reclassified dirty: ${JSON.stringify(d1)}`);
    // clean future remains ineligible on next sweep
    const beforeJobs = (await sql<any>(`select count(*)::int c from public.automation_jobs where workspace_id=$1`, [ws]))[0].c;
    const res2 = await runPublicationPreparationSweep(store, fridayKolkata, { credentialCheck: async () => {} });
    const afterJobs = (await sql<any>(`select count(*)::int c from public.automation_jobs where workspace_id=$1`, [ws]))[0].c;
    if (afterJobs !== beforeJobs) throw new Error("clean future workspace dispatched on next sweep");
    if (res2.prepared !== 0) throw new Error("clean future prepared work");
  });

  await check("P4b.2 three-per-week weekend schedule preserved (America/New_York)", async () => {
    const fridayNy = new Date("2026-12-25T17:00:00.000Z"); // Fri 12:00 EST
    await simFriday(fridayNy);
    await resetWs(ws, {
      timezone: "America/New_York", posting_time: "09:00", posting_frequency: "three_per_week",
      next_preparation_at: new Date(fridayNy.getTime() + 40 * 3600_000),
      next_preparation_revision: 0, next_preparation_computed_at: null,
    });
    await sql(`update public.publishing_schedule_slots set local_time='09:00' where workspace_id=$1`, [ws]);
    const d0 = await dueWork(fridayNy);
    if (d0.preparationDue !== true) throw new Error("expected due true");
    await runPublicationPreparationSweep(store, fridayNy, { credentialCheck: async () => {} });
    const st = await state(ws);
    const expectedSlot = computeNextPostingSlot(fridayNy, "09:00", "America/New_York", "three_per_week");
    const expectedPrep = new Date(expectedSlot.getTime() - 30 * 60_000);
    if (new Date(st.next_preparation_at).toISOString() !== expectedPrep.toISOString()) {
      throw new Error(`expected ${expectedPrep.toISOString()} got ${st.next_preparation_at}`);
    }
    if ((await dueWork(fridayNy)).preparationDue !== false) throw new Error("expected clean after reconcile");
  });

  await check("P4b.3 different timezones (UTC, Pacific/Auckland) reconcile and stay clean", async () => {
    for (const [tz, start] of [
      ["UTC", new Date("2026-12-25T12:00:00.000Z")],
      ["Pacific/Auckland", new Date("2026-12-24T23:00:00.000Z")],
    ] as const) {
      await simFriday(start);
      await resetWs(ws, {
        timezone: tz, posting_time: "09:00", posting_frequency: "weekdays",
        next_preparation_at: new Date(start.getTime() + 30 * 3600_000),
        next_preparation_revision: 0, next_preparation_computed_at: null,
      });
      await sql(`update public.publishing_schedule_slots set local_time='09:00' where workspace_id=$1`, [ws]);
      await runPublicationPreparationSweep(store, start, { credentialCheck: async () => {} });
      const d = await dueWork(start);
      const st = await state(ws);
      if (d.preparationDue !== false) throw new Error(`${tz}: still due after reconcile`);
      const expected = new Date(computeNextPostingSlot(start, "09:00", tz, "weekdays").getTime() - 30 * 60_000).toISOString();
      if (new Date(st.next_preparation_at).toISOString() !== expected) throw new Error(`${tz}: wrong expected prep`);
    }
  });

  await check("P4b.4 DST boundary (America/New_York 2027-03-12 → Monday 2027-03-15)", async () => {
    const friday = new Date("2027-03-12T17:00:00.000Z"); // Fri 12:00 EST
    await simFriday(friday);
    await resetWs(ws, {
      timezone: "America/New_York", posting_time: "09:00", posting_frequency: "weekdays",
      next_preparation_at: new Date(friday.getTime() + 36 * 3600_000),
      next_preparation_revision: 0, next_preparation_computed_at: null,
    });
    await sql(`update public.publishing_schedule_slots set local_time='09:00' where workspace_id=$1`, [ws]);
    await runPublicationPreparationSweep(store, friday, { credentialCheck: async () => {} });
    const st = await state(ws);
    const expectedSlot = computeNextPostingSlot(friday, "09:00", "America/New_York", "weekdays");
    const expectedPrep = new Date(expectedSlot.getTime() - 30 * 60_000);
    if (new Date(st.next_preparation_at).toISOString() !== expectedPrep.toISOString()) {
      throw new Error(`DST expected ${expectedPrep.toISOString()} got ${st.next_preparation_at}`);
    }
    if ((await dueWork(friday)).preparationDue !== false) throw new Error("DST recompute still due");
  });

  await check("P4b.5 exactly 25h is clean; beyond 25h uncomputed reconciles", async () => {
    await clearSimNow();
    const now = new Date();
    await resetWs(ws, {
      next_preparation_at: new Date(now.getTime() + 25 * 3600_000),
      next_preparation_revision: 0, next_preparation_computed_at: null,
    });
    const exact = await dueWork(now);
    if (exact.preparationDue !== false) throw new Error(`exactly 25h must not be due: ${JSON.stringify(exact)}`);
    if ((await selection(now)).includes(ws)) throw new Error("exactly 25h selected");
    await sql(`update public.agent_state set next_preparation_at = $2 where workspace_id=$1`, [ws, new Date(now.getTime() + 25 * 3600_000 + 2000)]);
    const beyond = await dueWork(now);
    if (beyond.preparationDue !== true) throw new Error("beyond 25h uncomputed must be due");
    await runPublicationPreparationSweep(store, now, { credentialCheck: async () => {} });
    if ((await dueWork(now)).preparationDue !== false) throw new Error("not clean after beyond-25h reconcile");
  });

  await check("P4b.6 clean computed future does not dispatch; computed NULL is clean", async () => {
    await clearSimNow();
    const now = new Date();
    await resetWs(ws, {
      next_preparation_at: new Date(now.getTime() + 3600_000),
      preparation_revision: 0, next_preparation_revision: 0,
      next_preparation_computed_at: new Date().toISOString(),
    });
    if ((await dueWork(now)).preparationDue !== false) throw new Error("clean future due");
    if ((await selection(now)).includes(ws)) throw new Error("clean future selected");
    const before = (await sql<any>(`select count(*)::int c from public.automation_jobs where workspace_id=$1`, [ws]))[0].c;
    await runPublicationPreparationSweep(store, now, { credentialCheck: async () => {} });
    const after = (await sql<any>(`select count(*)::int c from public.automation_jobs where workspace_id=$1`, [ws]))[0].c;
    if (after !== before) throw new Error("clean future created jobs");
    // computed NULL with matching revision = no preparation needed
    await resetWs(ws, {
      next_preparation_at: null, preparation_revision: 0, next_preparation_revision: 0,
      next_preparation_computed_at: new Date().toISOString(),
    });
    if ((await dueWork(now)).preparationDue !== false) throw new Error("clean computed NULL must not be due");
  });

  await check("P4b.7 concurrent schedule mutation during far-future reconciliation", async () => {
    const friday = new Date("2026-12-25T12:00:00.000Z"); // Fri 12:00 UTC
    await simFriday(friday);
    await resetWs(ws, {
      timezone: "UTC", posting_time: "09:00", posting_frequency: "weekdays",
      next_preparation_at: new Date(friday.getTime() + 40 * 3600_000),
      preparation_revision: 0, next_preparation_revision: 0, next_preparation_computed_at: null,
    });
    let calls = 0;
    const proxy = new Proxy(store as any, {
      get(target, prop) {
        if (prop === "getAgentState") {
          return async (id: string) => {
            calls++;
            if (calls === 3) {
              await sql(`select public.sociq_update_agent_state_scheduling($1, 'autonomous', true, true, false, null, null, 'UTC', '11:30', 'daily')`, [id]);
            }
            return target.getAgentState(id);
          };
        }
        const v = target[prop];
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    await refreshNextPreparationAt(ws, friday, proxy);
    const st = await state(ws);
    if (st.posting_time !== "11:30" || st.timezone !== "UTC") throw new Error("concurrent mutation lost");
    if (st.next_preparation_at !== null) throw new Error("stale far-future recompute overwrote mutation");
    if ((await dueWork(friday)).preparationDue !== true) throw new Error("mutated dirty state must stay due");
    // next sweep reconciles to the new schedule
    await runPublicationPreparationSweep(store, friday, { credentialCheck: async () => {} });
    if ((await dueWork(friday)).preparationDue !== false) throw new Error("new schedule not reconciled clean");
  });

  // ======================= P11 =======================
  const backlogNow = new Date("2026-12-27T09:00:00.000Z"); // Sunday 14:30 IST
  const slotTime = "14:45"; // within 30-min prep window

  async function seedBacklog(prefix: string, count: number, ownerId: string) {
    await simFriday(backlogNow);
    await sql(`delete from public.workspaces where slug like '${prefix}-%'`);
    const rows = await sql<any>(`
      with ins as (
        insert into public.workspaces (name, slug, owner_id)
        select '${prefix}-'||g, '${prefix}-'||g, $1 from generate_series(1,$2) g returning id
      )
      insert into public.agent_state (workspace_id, automation_mode, auto_publish_enabled, publishing_consent,
        daily_discovery_enabled, last_discovery_at, daily_discovery_time, timezone, posting_time, posting_frequency,
        next_preparation_at, preparation_revision, next_preparation_revision, next_preparation_computed_at)
      select id, 'autonomous', true, true, false, now(), '00:00', 'Asia/Kolkata', '${slotTime}', 'daily',
        $3::timestamptz, 0, 0, null from ins
      returning workspace_id`, [ownerId, count, backlogNow.toISOString()]);
    await sql(`insert into public.publishing_schedule_slots (workspace_id, local_time, enabled)
      select workspace_id, '${slotTime}', true from public.agent_state
      where workspace_id in (select id from public.workspaces where slug like '${prefix}-%')`);
    // one content fixture per workspace (for publication on simulated job completion)
    await sql(`insert into public.content_ideas (workspace_id, title, source_type)
      select id, 'backlog idea', 'autopilot' from public.workspaces where slug like '${prefix}-%'`);
    await sql(`insert into public.contents (workspace_id, idea_id, status, title, canonical_text)
      select ci.workspace_id, ci.id, 'ready', 'backlog', 'backlog text' from public.content_ideas ci
      join public.workspaces w on w.id=ci.workspace_id where w.slug like '${prefix}-%' and ci.source_type='autopilot'`);
    await sql(`insert into public.content_variants (workspace_id, content_id, platform, format, text, character_count)
      select c.workspace_id, c.id, 'linkedin', 'linkedin_post', 'backlog text', 13 from public.contents c
      join public.workspaces w on w.id=c.workspace_id where w.slug like '${prefix}-%'`);
    return rows.map((r: any) => r.workspace_id as string);
  }

  async function completeJobWithPublication(job: any, now: Date) {
    const payload = (job.payload ?? {}) as any;
    const occurrenceId = typeof payload.occurrenceId === "string" ? payload.occurrenceId : null;
    if (!occurrenceId) throw new Error("expected occurrence-bound prep job");
    const occ = (await sql<any>(`select id, workspace_id, scheduled_at from public.scheduled_slot_occurrences where id=$1`, [occurrenceId]))[0];
    if (!occ) throw new Error(`occurrence missing for job ${job._id}`);
    const variant = (await sql<any>(`select id from public.content_variants where workspace_id=$1 and platform='linkedin' limit 1`, [occ.workspace_id]))[0];
    if (!variant) throw new Error(`variant missing for workspace ${occ.workspace_id}`);
    await sql(`insert into public.publications (workspace_id, content_variant_id, platform, delivery_mode, status, scheduled_at, occurrence_id, metadata)
      values ($1, $2, 'linkedin', 'assisted', 'scheduled', $3, $4, '{"source":"autopilot"}'::jsonb)
      on conflict do nothing`, [occ.workspace_id, variant.id, occ.scheduled_at, occ.id]);
    await sql(`update public.scheduled_slot_occurrences set status='scheduled' where id=$1 and status in ('planned','preparing')`, [occ.id]);
    await store.completeAutomationJob(job._id, job.lockedBy!, job.claimToken!, now);
  }

  async function runBacklogScenario(label: string, count: number) {
    const prefix = `backlog-${label}`;
    const ids = await seedBacklog(prefix, count, t.userId);
    let claimedTotal = 0;
    let completedTotal = 0;
    let maxActive = 0;
    let prepDueDuringWork = false;
    for (let iteration = 0; iteration < 20; iteration++) {
      const now = new Date();
      if (iteration === 0) {
        // overlapping sweeps: both start from the same due snapshot
        await Promise.all([
          runPublicationPreparationSweep(store, now, { credentialCheck: async () => {} }),
          runPublicationPreparationSweep(store, now, { credentialCheck: async () => {} }),
        ]);
      } else {
        await runPublicationPreparationSweep(store, now, { credentialCheck: async () => {} });
      }
      const active = (await sql<any>(`select count(*)::int c from public.automation_jobs j
        join public.workspaces w on w.id=j.workspace_id
        where w.slug like '${prefix}-%' and j.job_type='autonomous_cycle' and j.status in ('queued','processing')`))[0].c;
      if (active > maxActive) maxActive = active;
      if (active > 0 && (await dueWork(now)).preparationDue === true) prepDueDuringWork = true;
      const claimed = await store.claimAutomationJobs(`sim-${label}-${iteration}`, 10, undefined, ["autonomous_cycle"], now);
      claimedTotal += claimed.length;
      for (const job of claimed) {
        await completeJobWithPublication(job, now);
        completedTotal++;
      }
    }
    const counts = (await sql<any>(`select
      (select count(*)::int from public.workspaces where slug like '${prefix}-%') ws,
      (select count(*)::int from public.automation_jobs j join public.workspaces w on w.id=j.workspace_id where w.slug like '${prefix}-%' and j.job_type='autonomous_cycle') jobs,
      (select count(*)::int from public.automation_jobs j join public.workspaces w on w.id=j.workspace_id where w.slug like '${prefix}-%' and j.job_type='autonomous_cycle' and j.status='completed') completed,
      (select count(*)::int from public.publications p join public.workspaces w on w.id=p.workspace_id where w.slug like '${prefix}-%') pubs,
      (select count(*)::int from public.scheduled_slot_occurrences o join public.workspaces w on w.id=o.workspace_id where w.slug like '${prefix}-%') occurrences`))[0];
    const starved = (await sql<any>(`select count(*)::int c from public.workspaces w
      where w.slug like '${prefix}-%' and not exists (
        select 1 from public.automation_jobs j where j.workspace_id=w.id and j.job_type='autonomous_cycle' and j.status='completed'
      )`))[0].c;
    const duplicateJobs = (await sql<any>(`select count(*)::int c from (
      select j.workspace_id, j.payload->>'occurrenceId' occ, count(*) n
      from public.automation_jobs j join public.workspaces w on w.id=j.workspace_id
      where w.slug like '${prefix}-%' and j.job_type='autonomous_cycle'
      group by 1,2 having count(*) > 1) x`))[0].c;
    const remainingDue = (await selection(new Date())).filter((id) => ids.includes(id)).length;
    const rpcAtEnd = await dueWork(new Date());
    console.log(`        ${label}: ws=${counts.ws} jobs=${counts.jobs} completed=${counts.completed} pubs=${counts.pubs} occurrences=${counts.occurrences} claimed=${claimedTotal} completedBySim=${completedTotal} maxActive=${maxActive} starved=${starved} duplicateOccurrenceJobs=${duplicateJobs} remainingDue=${remainingDue} rpcAtEnd=${JSON.stringify(rpcAtEnd)} prepDueDuringWork=${prepDueDuringWork}`);
    if (counts.ws !== count) throw new Error("workspace count mismatch");
    if (counts.jobs !== count) throw new Error(`expected ${count} jobs got ${counts.jobs}`);
    if (counts.completed !== count) throw new Error(`expected ${count} completed got ${counts.completed}`);
    if (counts.pubs !== count) throw new Error(`expected ${count} publications got ${counts.pubs}`);
    if (counts.occurrences !== count) throw new Error(`expected ${count} occurrences got ${counts.occurrences}`);
    if (starved !== 0) throw new Error(`starvation count ${starved}`);
    if (duplicateJobs !== 0) throw new Error(`duplicate occurrence jobs ${duplicateJobs}`);
    if (remainingDue !== 0) throw new Error(`remaining due ${remainingDue}`);
    if (rpcAtEnd.preparationDue !== false) throw new Error(`RPC still due at end: ${JSON.stringify(rpcAtEnd)}`);
    await sql(`delete from public.workspaces where slug like '${prefix}-%'`);
  }

  await check("P11.1 60 due workspaces: 20 sweeps, overlapping start, no starvation/duplicates", async () => {
    await runBacklogScenario("60", 60);
  });

  await check("P11.2 100 due workspaces: 20 sweeps, no starvation/duplicates", async () => {
    await runBacklogScenario("100", 100);
  });

  await sql(`delete from public.workspaces where slug like 'backlog-%'`);
  await check("P11.3 active job excluded from new selection; RPC triggers dispatcher; expired lease reclaimable", async () => {
    await clearSimNow();
    await resetWs(ws, { next_preparation_at: new Date(Date.now() - 60_000), next_preparation_revision: 0, next_preparation_computed_at: null });
    const now = new Date();
    const occ = await sql<any>(`insert into public.scheduled_slot_occurrences (workspace_id, slot_id, local_date, scheduled_at, status, origin, idempotency_key)
      select $1::uuid, s.id, (now() at time zone 'Asia/Kolkata')::date, now(), 'planned', 'autonomous', 'p11-occ-'||$1::text
      from public.publishing_schedule_slots s where s.workspace_id=$1::uuid limit 1 returning id`, [ws]);
    const occId = occ[0].id;
    await sql(`insert into public.automation_jobs (workspace_id, job_type, status, run_at, payload)
      values ($1, 'autonomous_cycle', 'queued', $2, jsonb_build_object('occurrenceId', $3::text))`, [ws, now, occId]);
    if ((await selection(now)).includes(ws)) throw new Error("active job workspace selected for new preparation");
    if ((await dueWork(now, ws)).preparationDue !== true) throw new Error("active due prep job must keep RPC preparationDue true");
    await runPublicationPreparationSweep(store, now, { credentialCheck: async () => {} });
    const jobCount = (await sql<any>(`select count(*)::int c from public.automation_jobs where workspace_id=$1 and job_type='autonomous_cycle'`, [ws]))[0].c;
    if (jobCount !== 1) throw new Error(`duplicate job created: ${jobCount}`);
    // expired lease: still excluded from selection, RPC true, and claimable
    await sql(`update public.automation_jobs set status='processing', locked_at=$2, locked_by='dead', claim_token=gen_random_uuid() where workspace_id=$1 and status='queued'`, [ws, new Date(now.getTime() - 20 * 60_000)]);
    if ((await selection(now)).includes(ws)) throw new Error("expired-lease workspace selected for new job");
    if ((await dueWork(now, ws)).preparationDue !== true) throw new Error("expired lease should trigger dispatcher via RPC");
    const claimed = await store.claimAutomationJobs("p11-recover", 5, ws, ["autonomous_cycle"], now);
    if (claimed.length !== 1) throw new Error(`expected expired lease reclaimed, got ${claimed.length}`);
  });

  await check("P11.4 failed job retry remains active/excluded; becomes claimable at retry time", async () => {
    await clearSimNow();
    await resetWs(ws, { next_preparation_at: new Date(Date.now() - 60_000), next_preparation_revision: 0, next_preparation_computed_at: null });
    const now = new Date();
    const occ = await sql<any>(`insert into public.scheduled_slot_occurrences (workspace_id, slot_id, local_date, scheduled_at, status, origin, idempotency_key)
      select $1::uuid, s.id, (now() at time zone 'Asia/Kolkata')::date, now(), 'planned', 'autonomous', 'p11-retry-'||$1::text
      from public.publishing_schedule_slots s where s.workspace_id=$1::uuid limit 1 returning id`, [ws]);
    await sql(`insert into public.automation_jobs (workspace_id, job_type, status, run_at, payload)
      values ($1, 'autonomous_cycle', 'queued', $2, jsonb_build_object('occurrenceId', $3::text))`, [ws, now, occ[0].id]);
    const claimed = await store.claimAutomationJobs("p11-fail", 1, ws, ["autonomous_cycle"], now);
    if (claimed.length !== 1) throw new Error("expected claim");
    const job = claimed[0];
    const retryAt = new Date(now.getTime() + 5 * 60_000);
    await store.failAutomationJob(job._id!, "retryable failure", retryAt, false, "p11-fail", job.claimToken!, now);
    if ((await selection(now)).includes(ws)) throw new Error("retry job workspace selected for duplicate");
    if ((await dueWork(now, ws)).preparationDue !== false) throw new Error("future retry must not be due yet");
    if ((await dueWork(retryAt, ws)).preparationDue !== true) throw new Error("retry time must be due");
    await setSimNow(retryAt);
    const again = await store.claimAutomationJobs("p11-retry", 1, ws, ["autonomous_cycle"], retryAt);
    await clearSimNow();
    if (again.length !== 1) throw new Error(`expected retry claim, got ${again.length}`);
  });

  await check("P11.5 completed preparation with publication reconciles clean (no duplicate job)", async () => {
    await clearSimNow();
    // create fixture publication for existing scheduled slot and run sweep
    await resetWs(ws, { next_preparation_at: new Date(Date.now() - 60_000), next_preparation_revision: 0, next_preparation_computed_at: null });
    await sql(`update public.publishing_schedule_slots set local_time = to_char((now() at time zone 'Asia/Kolkata') + interval '15 minutes','HH24:MI') where workspace_id=$1`, [ws]);
    await sql(`update public.agent_state set posting_time = (select local_time from public.publishing_schedule_slots where workspace_id=$1 limit 1) where workspace_id=$1`, [ws]);
    const now = new Date();
    const slot = (await sql<any>(`select local_time from public.publishing_schedule_slots where workspace_id=$1 limit 1`, [ws]))[0].local_time;
    const slotAt = computeNextPostingSlot(now, slot, "Asia/Kolkata", "daily");
    const occ = await sql<any>(`insert into public.scheduled_slot_occurrences (workspace_id, slot_id, local_date, scheduled_at, status, origin, idempotency_key)
      select $1::uuid, s.id, (now() at time zone 'Asia/Kolkata')::date, $2, 'scheduled', 'autonomous', 'p11-done-'||$1::text
      from public.publishing_schedule_slots s where s.workspace_id=$1::uuid limit 1 returning id`, [ws, slotAt]);
    await sql(`insert into public.content_ideas (workspace_id, title, source_type) values ($1,'done idea','autopilot')`, [ws]);
    const idea = (await sql<any>(`select id from public.content_ideas where workspace_id=$1 and source_type='autopilot' limit 1`, [ws]))[0];
    await sql(`insert into public.contents (workspace_id, idea_id, status, title, canonical_text) values ($1,$2,'ready','done','done')`, [ws, idea.id]);
    const content = (await sql<any>(`select id from public.contents where workspace_id=$1 and title='done' limit 1`, [ws]))[0];
    await sql(`insert into public.content_variants (workspace_id, content_id, platform, format, text, character_count) values ($1,$2,'linkedin','linkedin_post','done',4)`, [ws, content.id]);
    const variant = (await sql<any>(`select id from public.content_variants where workspace_id=$1 and platform='linkedin' limit 1`, [ws]))[0];
    await sql(`insert into public.publications (workspace_id, content_variant_id, platform, delivery_mode, status, scheduled_at, occurrence_id, metadata)
      values ($1,$2,'linkedin','assisted','scheduled',$3,$4,'{"source":"autopilot"}'::jsonb)`, [ws, variant.id, slotAt, occ[0].id]);
    const res = await runPublicationPreparationSweep(store, now, { credentialCheck: async () => {} });
    const st = await state(ws);
    const jobs = (await sql<any>(`select count(*)::int c from public.automation_jobs where workspace_id=$1 and job_type='autonomous_cycle'`, [ws]))[0].c;
    console.log(`        completed-publication sweep=${JSON.stringify(res)} nextPrep=${st.next_preparation_at} computed=${st.next_preparation_computed_at} jobs=${jobs} due=${JSON.stringify(await dueWork(now, ws))}`);
    if (jobs !== 0) throw new Error("duplicate preparation job created for already-completed publication");
    if ((await dueWork(now, ws)).preparationDue !== false) throw new Error("clean reconciled workspace still due");
  });

  await clearSimNow();
  restoreRealClock();
  await purgeAuditTenants();
  await closePg();
  const s = summary();
  console.log(`REGRESSION_RESULT passed=${s.passed} failed=${s.failed}`);
  if (s.failed > 0) process.exitCode = 1;
}

main().catch(async (e) => { console.error("FATAL", e); try { await closePg(); } catch {} process.exit(1); });
