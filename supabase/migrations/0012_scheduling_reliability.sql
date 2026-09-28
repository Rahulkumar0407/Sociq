-- ============================================================================
-- 0012_scheduling_reliability.sql
--
-- P0 scheduling reliability. Supports the code changes in this pass:
--   - lib/publication/timezone.ts        (unambiguous absolute scheduling)
--   - lib/publication/idempotency.ts     (reconciliation)
--   - lib/automation/dispatcher.ts        (compare-and-set, recovery sweep)
--   - app/api/cron/publish/route.ts      (the worker trigger)
--
-- !! NOT APPLIED AUTOMATICALLY. An agent must never run this. Apply it
-- !! manually with `supabase db push` or the SQL editor, then verify.
--
-- The whole file is written to be IDEMPOTENT (`if not exists` everywhere)
-- because migration 0011 may or may not have been applied in a given
-- environment, and 0011's columns are prerequisites for part of this file.
-- Re-running is safe.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Timezone intent
--
-- `scheduled_at` was already `timestamptz`, so the stored instant was always
-- correct. What was missing is the USER'S INTENT: a naive local datetime was
-- parsed in the *server's* zone, so the same request produced a different
-- absolute instant depending on where the app ran. This column records which
-- IANA zone the wall-clock reading was expressed in, so the entry can be
-- audited and re-displayed, and so a naive value is never reinterpreted.
-- ----------------------------------------------------------------------------
alter table public.publications
  add column if not exists timezone text;

comment on column public.publications.timezone is
  'IANA zone the schedule was entered in (e.g. Europe/London), or UTC. scheduled_at remains the canonical absolute instant.';

-- ----------------------------------------------------------------------------
-- 2. Observability columns from 0011
--
-- Re-declared with `if not exists` so this file is self-sufficient whether or
-- not 0011 ran. The application writes these only when they are present (it
-- probes the schema), so a database without them degrades to the `metadata`
-- JSONB copy rather than erroring.
-- ----------------------------------------------------------------------------
alter table public.publications
  add column if not exists operation_id text,
  add column if not exists started_at timestamptz,
  add column if not exists next_retry_at timestamptz,
  add column if not exists last_error_code text,
  add column if not exists last_error_message text,
  add column if not exists publish_latency_ms integer,
  add column if not exists external_post_urn text,
  add column if not exists permalink text;

-- ----------------------------------------------------------------------------
-- 3. BACKFILL operation_id
--
-- Until now the application wrote the operation id ONLY into `metadata`
-- (JSONB) and never into the `operation_id` column. The unique index below is
-- `WHERE operation_id is not null`, so on a column that was NULL for every row
-- it was filtered out by its own predicate and ENFORCED NOTHING. Backfilling
-- from the JSONB copy activates it for existing rows.
--
-- Deterministic: rows without an operation id get one derived from their own
-- primary key, which is stable and unique by construction.
-- ----------------------------------------------------------------------------
update public.publications
   set operation_id = coalesce(
         nullif(btrim(metadata ->> 'operationId'), ''),
         'pub_' || id::text
       )
 where operation_id is null
   and metadata is not null;

update public.publications
   set operation_id = 'pub_' || id::text
 where operation_id is null;

-- The unique operation guard. With the backfill above this now actually bites:
-- the same logical operation cannot be recorded twice in a workspace.
create unique index if not exists publications_workspace_operation_unique
  on public.publications (workspace_id, operation_id)
  where operation_id is not null;

-- ----------------------------------------------------------------------------
-- 4. ONE ACTIVE PUBLICATION PER (variant, account)
--
-- Duplicate-submission protection at the database level. A double-click, a
-- retried request, or two open tabs previously created two `scheduled`
-- publications for the same post and account; each got its own job, so the
-- post could go out twice. The API now rejects the duplicate with 409, and
-- this index makes the guarantee hold even under a concurrent race that both
-- requests pass validation.
--
-- Terminal states are excluded so a post can be legitimately republished
-- later (e.g. after `failed` or `cancelled`).
-- ----------------------------------------------------------------------------
create unique index if not exists publications_active_variant_account_unique
  on public.publications (content_variant_id, coalesce(social_account_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status in ('scheduled', 'publishing', 'reconciling', 'ready_to_publish', 'missed');

-- ----------------------------------------------------------------------------
-- 5. Due-publication sweep index
--
-- The recovery path asks: "API publications whose scheduled_at has passed and
-- which have no active job". Without this the query is a sequential scan of
-- every publication in the workspace, on every worker tick.
-- ----------------------------------------------------------------------------
create index if not exists publications_due_publish_idx
  on public.publications (status, scheduled_at)
  where delivery_mode = 'api' and status in ('scheduled', 'missed');

-- Retried-publication polling.
create index if not exists publications_workspace_next_retry_idx
  on public.publications (workspace_id, status, next_retry_at);

-- ----------------------------------------------------------------------------
-- 6. `missed` must be a legal status
--
-- `missed` is now the state a publication is PARKED in when its enqueue failed
-- or a schedule came due with no worker running. It is non-terminal precisely
-- so the recovery sweep can adopt it. If an older constraint predates `missed`,
-- widen it.
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from pg_constraint
     where conname = 'publications_status_check'
       and pg_get_constraintdef(oid) not like '%missed%'
  ) then
    alter table public.publications drop constraint if exists publications_status_check;
    alter table public.publications
      add constraint publications_status_check check (
        status in (
          'draft', 'approved', 'scheduled', 'ready_to_publish',
          'user_published', 'api_published', 'missed', 'cancelled',
          'reconciling',
          -- Legacy aliases kept for backwards compatibility:
          'queued', 'publishing', 'published', 'failed'
        )
      );
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 7. Type-filtered atomic claim
--
-- The problem this solves: the Supabase Edge Function claimed jobs with
-- `claim_automation_jobs` and had NO `publish` branch, so a claimed publish job
-- fell through to "mark completed" WITHOUT EVER PUBLISHING — a silent black
-- hole for scheduled posts. The clean fix is to let a caller state which job
-- types it can service, so a dispatcher that cannot publish never claims a
-- publish job.
--
-- Also raises the stale-lease re-claim window from 10 to 15 minutes. The
-- LinkedIn publish call is now hard-bounded at 30s, so a 10-minute lease could
-- only be hit by a genuinely dead worker; 15 minutes gives more headroom
-- against a false reclaim (which is what duplicates a post).
--
-- `STALE_JOB_LOCK_MS` in lib/db/backend.ts must be kept in step with the
-- interval below.
-- ----------------------------------------------------------------------------
create or replace function public.claim_automation_jobs(
  p_worker_id text,
  p_batch_size integer default 10,
  p_workspace_id uuid default null,
  p_job_types text[] default null
)
returns setof public.automation_jobs
language plpgsql
security definer
as $$
declare
  v_now timestamptz := now();
begin
  return query
  with due_jobs as (
    select id
    from public.automation_jobs
    where (
        (status = 'queued' and run_at <= v_now)
        or (status = 'processing' and locked_at < v_now - interval '15 minutes')
      )
      and (p_workspace_id is null or workspace_id = p_workspace_id)
      and (p_job_types is null or job_type = any(p_job_types))
    order by run_at asc
    limit p_batch_size
    -- Row locks held for the whole statement: two concurrent callers can never
    -- select the same row, so exactly one worker claims a given job.
    for update skip locked
  )
  update public.automation_jobs j
  set
    status = 'processing',
    locked_at = v_now,
    locked_by = p_worker_id,
    started_at = v_now,
    attempts = j.attempts + 1,
    updated_at = v_now
  from due_jobs
  where j.id = due_jobs.id
  returning j.*;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. VERIFICATION
--
-- Run these after applying. Expected results are in the scheduling report.
-- ----------------------------------------------------------------------------
-- -- a. operation_id is populated (expect 0):
-- select count(*) from public.publications where operation_id is null;
--
-- -- b. the two unique indexes exist and are valid (expect true / true):
-- select indexname, indexdef from pg_indexes
--  where indexname in ('publications_workspace_operation_unique',
--                       'publications_active_variant_account_unique');
--
-- -- c. the claim RPC accepts the new parameter (expect a row, not an error):
-- select * from public.claim_automation_jobs('verify-probe', 1, null, array['publish']);
--
-- -- d. timezone column present (expect true):
-- select exists (select 1 from information_schema.columns
--                 where table_name = 'publications' and column_name = 'timezone');
