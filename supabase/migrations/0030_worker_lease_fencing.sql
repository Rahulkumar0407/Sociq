-- ============================================================================
-- SOCIQ — 0030_worker_lease_fencing
-- Durable worker lease fencing (`claim_token` + monotonic `lease_version`),
-- atomic max_attempts enforcement in `claim_automation_jobs`, and
-- `heartbeat_automation_job` RPC.
--
-- MANUAL APPLY ONLY. Never run migrations automatically from an agent.
-- ============================================================================

alter table public.automation_jobs
  add column if not exists claim_token uuid,
  add column if not exists lease_version integer not null default 0;

create index if not exists idx_automation_jobs_claim_fencing
  on public.automation_jobs (id, status, locked_by, claim_token)
  where status = 'processing';

create or replace function public.claim_automation_jobs(
  p_worker_id text,
  p_batch_size integer default 10,
  p_workspace_id uuid default null,
  p_job_types text[] default null
)
returns setof public.automation_jobs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_stale_before timestamptz := v_now - interval '15 minutes';
begin
  -- Recover expired processing jobs that have exhausted max_attempts so they
  -- never remain permanently stranded in `processing`.
  update public.automation_jobs
  set
    status = 'dead_letter',
    failed_at = v_now,
    locked_at = null,
    locked_by = null,
    claim_token = null,
    last_error = coalesce(last_error, 'Exhausted max_attempts after lease expiry'),
    updated_at = v_now
  where status = 'processing'
    and (locked_at is null or locked_at < v_stale_before)
    and attempts >= coalesce(max_attempts, 5)
    and coalesce(last_error, '') not ilike '%AMBIGUOUS%'
    and (p_workspace_id is null or workspace_id = p_workspace_id)
    and (p_job_types is null or job_type = any(p_job_types));

  return query
  with candidate_jobs as (
    select id
    from public.automation_jobs
    where (
      (status = 'queued' and run_at <= v_now)
      or (status = 'processing'
          and (locked_at is null or locked_at < v_stale_before)
          and coalesce(last_error, '') not ilike '%AMBIGUOUS%')
    )
      and attempts < coalesce(max_attempts, 5)
      and (p_workspace_id is null or workspace_id = p_workspace_id)
      and (p_job_types is null or job_type = any(p_job_types))
    order by run_at asc
    limit greatest(1, least(coalesce(p_batch_size, 10), 100))
    for update skip locked
  )
  update public.automation_jobs j
  set
    status = 'processing',
    locked_at = v_now,
    locked_by = p_worker_id,
    claim_token = gen_random_uuid(),
    lease_version = coalesce(j.lease_version, 0) + 1,
    started_at = v_now,
    attempts = j.attempts + 1,
    updated_at = v_now
  from candidate_jobs c
  where j.id = c.id
  returning j.*;
end;
$$;

create or replace function public.heartbeat_automation_job(
  p_job_id uuid,
  p_worker_id text,
  p_claim_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  update public.automation_jobs
  set
    locked_at = now(),
    updated_at = now()
  where id = p_job_id
    and status = 'processing'
    and locked_by = p_worker_id
    and claim_token = p_claim_token
    and locked_at is not null
    and locked_at > now() - interval '15 minutes';

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.claim_automation_jobs(text, integer, uuid, text[]) from public, anon, authenticated;
grant execute on function public.claim_automation_jobs(text, integer, uuid, text[]) to service_role;

revoke all on function public.heartbeat_automation_job(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.heartbeat_automation_job(uuid, text, uuid) to service_role;
