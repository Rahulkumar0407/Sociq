-- ============================================================================
-- SOCIQ — 0045 preparation reconciliation + fairness (P4 / P4b / P11)
--
-- MANUAL APPLY ONLY. Agents must never run migrations.
--
-- Why a new migration (not editing 0044): 0044 may already be applied in an
-- environment; deployed migrations are never rewritten. This migration is
-- additive and depends only on 0043 + 0044.
--
-- Fixes:
--   P4  dirty revision mismatch: persisted value is marked computed only when
--       a CAS write succeeds; invalidation clears the marker. The RPC never
--       classifies a clean computed NULL as due, and revision mismatch is
--       always due until reconciled.
--   P4b far-future >25h: the 25h safety threshold now applies only to
--       UNCOMPUTED values. A legitimately computed weekday/three-per-week
--       Monday timestamp (>25h on Friday) is not reclassified as dirty.
--   P11 backlog starvation: due-workspace selection excludes workspaces that
--       already have an active occurrence-bound preparation job. The RPC
--       preparationDue still fires for due active preparation jobs so the
--       dispatcher can drain them (including expired-lease recovery).
-- ============================================================================

alter table public.agent_state
  add column if not exists next_preparation_computed_at timestamptz;

comment on column public.agent_state.next_preparation_computed_at is
  'Set by sociq_persist_preparation after a successful CAS write; cleared by invalidation/scheduling mutation. NULL marks an uncomputed value for reconciliation.';

-- ---------------------------------------------------------------------------
-- Persist CAS: successful write marks the value as computed.
-- ---------------------------------------------------------------------------
create or replace function public.sociq_persist_preparation(
  p_workspace_id uuid,
  p_value timestamptz,
  p_expected_revision integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_updated integer;
begin
  update public.agent_state
  set next_preparation_at = p_value,
      next_preparation_revision = p_expected_revision,
      next_preparation_computed_at = now(),
      updated_at = now()
  where workspace_id = p_workspace_id
    and preparation_revision = p_expected_revision;
  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.sociq_persist_preparation(uuid, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.sociq_persist_preparation(uuid, timestamptz, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Invalidation: clears computed marker in the same atomic statement.
-- ---------------------------------------------------------------------------
create or replace function public.sociq_invalidate_preparation(
  p_workspace_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_new_revision integer;
begin
  update public.agent_state
  set preparation_revision = preparation_revision + 1,
      next_preparation_at = null,
      next_preparation_revision = null,
      next_preparation_computed_at = null,
      updated_at = now()
  where workspace_id = p_workspace_id
  returning preparation_revision into v_new_revision;

  if v_new_revision is null then
    insert into public.agent_state (workspace_id, agent_name, preparation_revision, next_preparation_at, next_preparation_revision, next_preparation_computed_at)
    values (p_workspace_id, 'Byte', 1, null, null, null)
    on conflict (workspace_id) do update
      set preparation_revision = agent_state.preparation_revision + 1,
          next_preparation_at = null,
          next_preparation_revision = null,
          next_preparation_computed_at = null,
          updated_at = now()
    returning preparation_revision into v_new_revision;
  end if;

  return coalesce(v_new_revision, 0);
end;
$$;

revoke all on function public.sociq_invalidate_preparation(uuid) from public, anon, authenticated;
grant execute on function public.sociq_invalidate_preparation(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Atomic scheduling mutation + invalidation clears computed marker.
-- ---------------------------------------------------------------------------
create or replace function public.sociq_update_agent_state_scheduling(
  p_workspace_id uuid,
  p_automation_mode text default null,
  p_auto_publish_enabled boolean default null,
  p_publishing_consent boolean default null,
  p_ai_provider_blocked boolean default null,
  p_ai_provider_block_reason text default null,
  p_ai_provider_block_until timestamptz default null,
  p_timezone text default null,
  p_posting_time text default null,
  p_posting_frequency text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.agent_state
  set
    automation_mode = coalesce(p_automation_mode, automation_mode),
    auto_publish_enabled = coalesce(p_auto_publish_enabled, auto_publish_enabled),
    publishing_consent = coalesce(p_publishing_consent, publishing_consent),
    ai_provider_blocked = coalesce(p_ai_provider_blocked, ai_provider_blocked),
    ai_provider_block_reason = case when p_ai_provider_block_reason is not null then p_ai_provider_block_reason else ai_provider_block_reason end,
    ai_provider_block_until = case when p_ai_provider_block_until is not null then p_ai_provider_block_until else ai_provider_block_until end,
    timezone = coalesce(p_timezone, timezone),
    posting_time = coalesce(p_posting_time, posting_time),
    posting_frequency = coalesce(p_posting_frequency, posting_frequency),
    preparation_revision = preparation_revision + 1,
    next_preparation_at = null,
    next_preparation_revision = null,
    next_preparation_computed_at = null,
    updated_at = now()
  where workspace_id = p_workspace_id;

  if not found then
    insert into public.agent_state (workspace_id, agent_name, automation_mode, auto_publish_enabled, publishing_consent, preparation_revision, next_preparation_at, next_preparation_revision, next_preparation_computed_at)
    values (p_workspace_id, 'Byte', coalesce(p_automation_mode, 'manual'), coalesce(p_auto_publish_enabled, false), coalesce(p_publishing_consent, false), 1, null, null, null)
    on conflict (workspace_id) do update
      set preparation_revision = agent_state.preparation_revision + 1,
          next_preparation_at = null,
          next_preparation_revision = null,
          next_preparation_computed_at = null,
          updated_at = now();
  end if;
end;
$$;

revoke all on function public.sociq_update_agent_state_scheduling(uuid, text, boolean, boolean, boolean, text, timestamptz, text, text, text) from public, anon, authenticated;
grant execute on function public.sociq_update_agent_state_scheduling(uuid, text, boolean, boolean, boolean, text, timestamptz, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Due-work RPC (replaces 0044 definition; same signature/security).
-- ---------------------------------------------------------------------------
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
  select s.secret into v_expected
  from sociq_private.scheduler_secret s
  limit 1;

  if v_expected is null
     or p_scheduler_secret is null
     or p_scheduler_secret <> v_expected then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  -- publishDue (unchanged)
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

  -- notificationsDue (unchanged)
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

  -- preparationDue:
  --  (a) a scheduling-due workspace that does NOT already have an active
  --      occurrence-bound preparation job needs enqueueing; OR
  --  (b) a due active occurrence-bound preparation job needs the dispatcher
  --      to claim/run it (queued due or processing expired lease).
  -- Clean computed NULL (no preparation needed) is NOT due.
  select true into v_preparation
  from public.agent_state a
  where (p_workspace_id is null or a.workspace_id = p_workspace_id)
    and a.automation_mode = 'autonomous'
    and coalesce(a.auto_publish_enabled, false) = true
    and coalesce(a.publishing_consent, false) = true
    and not (
      coalesce(a.ai_provider_blocked, false) = true
      and a.ai_provider_block_until is not null
      and a.ai_provider_block_until > v_now
    )
    and exists (
      select 1 from public.publishing_schedule_slots s
      where s.workspace_id = a.workspace_id and s.enabled = true
    )
    and (
      a.next_preparation_revision is distinct from a.preparation_revision
      or (a.next_preparation_at is not null and a.next_preparation_at <= v_now)
      or (a.next_preparation_at is null and a.next_preparation_computed_at is null)
      or (a.next_preparation_at > v_now + interval '25 hours' and a.next_preparation_computed_at is null)
    )
    and not exists (
      select 1 from public.automation_jobs j
      where j.workspace_id = a.workspace_id
        and j.job_type = 'autonomous_cycle'
        and j.status in ('queued', 'processing')
        and jsonb_typeof(j.payload->'occurrenceId') = 'string'
    )
  limit 1;

  if not coalesce(v_preparation, false) then
    select true into v_preparation
    from public.automation_jobs j
    where (p_workspace_id is null or j.workspace_id = p_workspace_id)
      and j.job_type = 'autonomous_cycle'
      and jsonb_typeof(j.payload->'occurrenceId') = 'string'
      and (
        (j.status = 'queued' and j.run_at <= v_now)
        or (j.status = 'processing' and j.locked_at is not null
            and j.locked_at < v_now - interval '15 minutes')
      )
    limit 1;
  end if;

  -- discoveryDue (unchanged)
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

revoke all on function public.sociq_due_work(timestamptz, uuid, text) from public, anon, authenticated;
grant execute on function public.sociq_due_work(timestamptz, uuid, text) to anon, service_role;

-- ---------------------------------------------------------------------------
-- Bounded due-preparation selection (fairness): exclude workspaces that
-- already have an active occurrence-bound preparation job. Bounded LIMIT
-- prevents unbounded scans. Selection predicate matches sociq_due_work (a).
-- ---------------------------------------------------------------------------
create or replace function public.sociq_due_preparation_workspaces(
  p_now timestamptz default now(),
  p_limit integer default 50
)
returns table (workspace_id uuid)
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  select a.workspace_id
  from public.agent_state a
  where a.automation_mode = 'autonomous'
    and coalesce(a.auto_publish_enabled, false) = true
    and coalesce(a.publishing_consent, false) = true
    and not (
      coalesce(a.ai_provider_blocked, false) = true
      and a.ai_provider_block_until is not null
      and a.ai_provider_block_until > p_now
    )
    and exists (
      select 1 from public.publishing_schedule_slots s
      where s.workspace_id = a.workspace_id and s.enabled = true
    )
    and (
      a.next_preparation_revision is distinct from a.preparation_revision
      or (a.next_preparation_at is not null and a.next_preparation_at <= p_now)
      or (a.next_preparation_at is null and a.next_preparation_computed_at is null)
      or (a.next_preparation_at > p_now + interval '25 hours' and a.next_preparation_computed_at is null)
    )
    and not exists (
      select 1 from public.automation_jobs j
      where j.workspace_id = a.workspace_id
        and j.job_type = 'autonomous_cycle'
        and j.status in ('queued', 'processing')
        and jsonb_typeof(j.payload->'occurrenceId') = 'string'
    )
  order by a.next_preparation_at asc nulls first, a.workspace_id asc
  limit greatest(1, least(p_limit, 500));
$$;

revoke all on function public.sociq_due_preparation_workspaces(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.sociq_due_preparation_workspaces(timestamptz, integer) to service_role;

-- Ensure migration fails loudly if the prerequisite columns are missing.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'agent_state'
      and column_name = 'next_preparation_computed_at'
  ) then
    raise exception '0045 prerequisite failed: next_preparation_computed_at missing';
  end if;
end $$;
