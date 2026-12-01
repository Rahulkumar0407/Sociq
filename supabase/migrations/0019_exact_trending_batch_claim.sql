-- Exact-key, lease-fenced claim for shared trending discovery.
--
-- !! NOT APPLIED AUTOMATICALLY. Apply manually after reviewing the migration
-- !! and verifying the target database. Never run migrations from an agent.
--
-- The date remains part of the stored row key for audit/retention. The service
-- may reuse a previous date's row while its source evidence remains fresh.

create or replace function public.claim_trending_batch(
  p_worker_id text,
  p_batch_date date,
  p_interest_fingerprint text,
  p_taxonomy_version integer,
  p_discovery_language text,
  p_discovery_region text,
  p_lease_seconds integer default 600
)
returns setof public.trending_batches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_lease_seconds integer := greatest(30, least(p_lease_seconds, 3600));
  v_id uuid;
  v_status text;
begin
  update public.trending_batches
  set
    status = 'failed',
    last_error = 'Lease expired after the final attempt.',
    next_attempt_at = null,
    locked_at = null,
    locked_by = null,
    lease_expires_at = null,
    updated_at = v_now
  where batch_date = p_batch_date
    and interest_fingerprint = p_interest_fingerprint
    and taxonomy_version = p_taxonomy_version
    and discovery_language = p_discovery_language
    and discovery_region = p_discovery_region
    and status = 'running'
    and attempt_count >= max_attempts
    and coalesce(lease_expires_at, locked_at + interval '10 minutes') <= v_now;

  select id, status
    into v_id, v_status
  from public.trending_batches
  where batch_date = p_batch_date
    and interest_fingerprint = p_interest_fingerprint
    and taxonomy_version = p_taxonomy_version
    and discovery_language = p_discovery_language
    and discovery_region = p_discovery_region
    and (
      status = 'pending'
      or (
        status = 'failed'
        and attempt_count < max_attempts
        and (next_attempt_at is null or next_attempt_at <= v_now)
      )
      or (
        status = 'running'
        and attempt_count < max_attempts
        and coalesce(lease_expires_at, locked_at + interval '10 minutes') <= v_now
      )
      or (
        status = 'ready'
        and coalesce(
          nullif(source_evidence->>'expiresAt', '')::timestamptz,
          '-infinity'::timestamptz
        ) <= v_now
      )
    )
  limit 1
  for update skip locked;

  if v_id is null then
    return;
  end if;

  return query
  update public.trending_batches
  set
    status = 'running',
    locked_at = v_now,
    locked_by = p_worker_id,
    lease_expires_at = v_now + make_interval(secs => v_lease_seconds),
    started_at = coalesce(started_at, v_now),
    attempt_count = case when v_status = 'ready' then 1 else attempt_count + 1 end,
    next_attempt_at = null,
    updated_at = v_now
  where id = v_id
  returning *;
end;
$$;

revoke all on function public.claim_trending_batch(
  text, date, text, integer, text, text, integer
) from public, anon, authenticated;
grant execute on function public.claim_trending_batch(
  text, date, text, integer, text, text, integer
) to service_role;

-- Manual verification after applying:
-- select proname, pg_get_function_arguments(oid)
-- from pg_proc where proname = 'claim_trending_batch';
