-- ============================================================================
-- SOCIQ — 0043 due-work detection RPC (Phase 1, corrected in Phase 1.2)
--
-- MANUAL APPLY ONLY. Agents must never run migrations.
--
-- Purpose:
--   A single, read-only, lightweight existence check that Cloudflare can call
--   once per scheduler tick before dispatching anything to Vercel. Returns
--   boolean flags only. No claiming, no job creation, no mutation.
--
-- Security (Phase 1.2):
--   SECURITY DEFINER, search_path pinned to public, pg_temp. Fully qualified
--   object names. No dynamic SQL. Revoked from PUBLIC and authenticated.
--   Granted to anon (Cloudflare transport) and service_role.
--   Authorization via p_scheduler_secret compared to a value stored in a
--   private schema table (sociq_private.scheduler_secret) that is not
--   exposed via PostgREST. Missing/invalid secret or unprovisioned secret
--   fails closed (raises 'unauthorized').
--   No secret literals in this migration.
--   Returns no user/workspace-sensitive data.
--
-- Performance (Phase 1.2):
--   Timezone validation is trusted from write-time (migration 0022). The
--   expensive pg_timezone_names scan is removed from the hot path.
--
-- Conservative predicates:
--   Where exact detection is not possible in Phase 1 (preparation), the
--   predicate errs toward "due" to avoid skipping work. False positives cost
--   one Vercel call; false negatives lose work and are forbidden.
-- ============================================================================

-- Private schema for scheduler secrets (not exposed via PostgREST).
create schema if not exists sociq_private;

-- Secret storage table. Single row. No policies (service role / owner only).
create table if not exists sociq_private.scheduler_secret (
  secret text not null,
  updated_at timestamptz not null default now()
);

-- Revoke all access from public-facing roles.
revoke all on schema sociq_private from public, anon, authenticated;
revoke all on table sociq_private.scheduler_secret from public, anon, authenticated;

-- The function is SECURITY DEFINER owned by the migration owner (postgres),
-- which retains access. No grant needed for anon/authenticated on this table.

create or replace function public.sociq_due_work(
  p_now timestamptz default now(),
  p_workspace_id uuid default null,
  p_scheduler_secret text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_expected text;
  v_publish boolean := false;
  v_notifications boolean := false;
  v_preparation boolean := false;
  v_discovery boolean := false;
begin
  -- Load expected secret from private storage (fail closed if unprovisioned).
  select s.secret into v_expected
  from sociq_private.scheduler_secret s
  limit 1;

  -- Authorization before any workload query (fail closed).
  if v_expected is null
     or p_scheduler_secret is null
     or p_scheduler_secret <> v_expected then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  -- -------------------------------------------------------------------------
  -- publishDue: due publish jobs OR recoverable expired leases OR due
  -- publications missing an automation job (recovery adoption).
  -- -------------------------------------------------------------------------
  select true into v_publish
  from public.automation_jobs j
  where (p_workspace_id is null or j.workspace_id = p_workspace_id)
    and j.job_type = 'publish'
    and (
      (j.status = 'queued' and j.run_at <= v_now)
      or (j.status = 'processing' and j.locked_at is not null
          and j.locked_at < v_now - interval '15 minutes')
    )
  limit 1;

  if not coalesce(v_publish, false) then
    select true into v_publish
    from public.publications p
    where (p_workspace_id is null or p.workspace_id = p_workspace_id)
      and p.status in ('scheduled', 'missed')
      and p.scheduled_at is not null
      and p.scheduled_at <= v_now
    limit 1;
  end if;

  -- -------------------------------------------------------------------------
  -- notificationsDue: due notification jobs OR due email delivery retries.
  -- -------------------------------------------------------------------------
  select true into v_notifications
  from public.automation_jobs j
  where (p_workspace_id is null or j.workspace_id = p_workspace_id)
    and j.job_type = 'notification'
    and (
      (j.status = 'queued' and j.run_at <= v_now)
      or (j.status = 'processing' and j.locked_at is not null
          and j.locked_at < v_now - interval '15 minutes')
    )
  limit 1;

  if not coalesce(v_notifications, false) then
    select true into v_notifications
    from public.email_deliveries e
    where (p_workspace_id is null or e.workspace_id = p_workspace_id)
      and (
        (e.status = 'failed' and e.next_retry_at is not null
         and e.next_retry_at <= v_now)
        or (e.status = 'pending' and e.created_at < v_now - interval '10 minutes')
      )
    limit 1;
  end if;

  -- -------------------------------------------------------------------------
  -- preparationDue (Phase 1 conservative): an autonomous workspace with
  -- publishing consent and a non-expired AI block that has at least one
  -- enabled schedule slot. Exact slot-time computation deferred to Phase 2.
  -- -------------------------------------------------------------------------
  -- Phase 1.2 preparation predicate (coarse). Replaced by 0044 with
  -- next_preparation_at-based precise detection.
  select true into v_preparation
  from public.agent_state a
  join public.publishing_schedule_slots s on s.workspace_id = a.workspace_id
  where (p_workspace_id is null or a.workspace_id = p_workspace_id)
    and a.automation_mode = 'autonomous'
    and coalesce(a.auto_publish_enabled, false) = true
    and coalesce(a.publishing_consent, false) = true
    and not (
      coalesce(a.ai_provider_blocked, false) = true
      and a.ai_provider_block_until is not null
      and a.ai_provider_block_until > v_now
    )
    and s.enabled = true
  limit 1;

  -- -------------------------------------------------------------------------
  -- discoveryDue: a workspace eligible for its daily discovery run.
  -- Timezone trusted from write-time validation (migration 0022).
  -- -------------------------------------------------------------------------
  select true into v_discovery
  from public.agent_state a
  where (p_workspace_id is null or a.workspace_id = p_workspace_id)
    and coalesce(a.daily_discovery_enabled, true) = true
    and not (
      coalesce(a.ai_provider_blocked, false) = true
      and a.ai_provider_block_reason = 'AI_PROVIDER_REQUIRED'
    )
    and (
      a.last_discovery_at is null
      or (v_now at time zone coalesce(a.timezone, 'Asia/Kolkata'))::date
         <> (a.last_discovery_at at time zone coalesce(a.timezone, 'Asia/Kolkata'))::date
    )
    and (v_now at time zone coalesce(a.timezone, 'Asia/Kolkata'))::time
        >= coalesce(a.daily_discovery_time, '00:00')::time
    and not exists (
      select 1
      from public.automation_jobs j
      where j.workspace_id = a.workspace_id
        and j.job_type = 'autonomous_cycle'
        and j.status = 'dead_letter'
        and jsonb_typeof(j.payload->'occurrenceId') is distinct from 'string'
        and coalesce(j.last_error, '') not ilike '%AI_PROVIDER_REQUIRED%'
        and coalesce(j.last_error, '') not ilike '%Add a Groq or Gemini%'
        and coalesce(j.completed_at, j.failed_at, j.updated_at) is not null
        and (coalesce(j.completed_at, j.failed_at, j.updated_at)
             at time zone coalesce(a.timezone, 'Asia/Kolkata'))::date
            = (v_now at time zone coalesce(a.timezone, 'Asia/Kolkata'))::date
    )
  limit 1;

  return jsonb_build_object(
    'publishDue', coalesce(v_publish, false),
    'notificationsDue', coalesce(v_notifications, false),
    'preparationDue', coalesce(v_preparation, false),
    'discoveryDue', coalesce(v_discovery, false)
  );
end;
$$;

-- Revoke all, then grant only to authorized roles.
revoke all on function public.sociq_due_work(timestamptz, uuid, text) from public, anon, authenticated;
grant execute on function public.sociq_due_work(timestamptz, uuid, text) to anon, service_role;

comment on function public.sociq_due_work(timestamptz, uuid, text) is
  'Phase 1 due-work detection RPC. Read-only. Returns boolean flags only. Secret-gated via sociq_private.scheduler_secret. No claiming or mutation.';