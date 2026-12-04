-- ============================================================================
-- SOCIQ — 0033 claim automation jobs by publication
-- Adds optional p_publication_id filter to claim_automation_jobs so a
-- publication-specific dispatch (publish-now) can claim only the requested job.
-- Drops the obsolete 4-arg overload to avoid ambiguous signatures.
-- MANUAL APPLY ONLY.
-- ============================================================================

drop function if exists public.claim_automation_jobs(text, integer, uuid, text[]);

create or replace function public.claim_automation_jobs(
  p_worker_id text,
  p_batch_size integer default 10,
  p_workspace_id uuid default null,
  p_job_types text[] default null,
  p_publication_id uuid default null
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
  -- Recover expired processing jobs that have exhausted max_attempts.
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
    and (p_workspace_id is null or workspace_id = p_workspace_id)
    and (p_job_types is null or job_type = any(p_job_types))
    and (p_publication_id is null or publication_id = p_publication_id);

  return query
  with candidate_jobs as (
    select id
    from public.automation_jobs
    where (
      (status = 'queued' and (run_at <= v_now or p_publication_id is not null))
      or (status = 'processing' and (locked_at is null or locked_at < v_stale_before)
          and coalesce(last_error, '') not ilike '%AMBIGUOUS%')
    )
      and attempts < coalesce(max_attempts, 5)
      and (p_workspace_id is null or workspace_id = p_workspace_id)
      and (p_job_types is null or job_type = any(p_job_types))
      and (p_publication_id is null or publication_id = p_publication_id)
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

revoke all on function public.claim_automation_jobs(text, integer, uuid, text[], uuid) from public, anon, authenticated;
grant execute on function public.claim_automation_jobs(text, integer, uuid, text[], uuid) to service_role;
