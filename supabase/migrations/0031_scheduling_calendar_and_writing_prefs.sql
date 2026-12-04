-- ============================================================================
-- SOCIQ — 0031 scheduling, calendar occurrences, multi-slot sync, & writing prefs
-- ============================================================================

-- 1. Allow custom-time occurrences without a recurring slot_id, add metadata
--    columns for calendar/manual scheduling, and expand allowed statuses.
alter table public.scheduled_slot_occurrences
  alter column slot_id drop not null;

alter table public.scheduled_slot_occurrences
  add column if not exists timezone text,
  add column if not exists platform text not null default 'linkedin',
  add column if not exists title text,
  add column if not exists authorize_generation boolean not null default false,
  add column if not exists authorize_auto_publish boolean not null default false,
  add column if not exists error_message text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists writing_preferences_override jsonb;

alter table public.scheduled_slot_occurrences
  drop constraint if exists scheduled_slot_occurrences_status_check;

alter table public.scheduled_slot_occurrences
  add constraint scheduled_slot_occurrences_status_check
  check (status in (
    'planned',
    'preparing',
    'awaiting_approval',
    'scheduled',
    'publishing',
    'published',
    'needs_reconciliation',
    'needs_attention',
    'failed',
    'cancelled',
    'skipped',
    'missed'
  ));

-- Replace rigid (workspace_id, slot_id, local_date) unique constraint with a
-- partial unique index so cancelled/skipped occurrences remain in calendar
-- history while freeing the slot for re-reservation.
alter table public.scheduled_slot_occurrences
  drop constraint if exists scheduled_slot_occurrences_workspace_id_slot_id_local_date_key;

create unique index if not exists scheduled_slot_occurrences_active_slot_date_unique
  on public.scheduled_slot_occurrences (workspace_id, slot_id, local_date)
  where slot_id is not null and status not in ('cancelled', 'skipped');

-- Database-enforced timestamp uniqueness: no two active occurrences in the same
-- workspace may share the same scheduled_at, regardless of slot binding.
create unique index if not exists scheduled_slot_occurrences_active_time_unique
  on public.scheduled_slot_occurrences (workspace_id, scheduled_at)
  where status not in ('cancelled', 'skipped');

-- Free ideas when their occurrence is cancelled or skipped.
drop index if exists public.scheduled_slot_occurrences_workspace_idea_unique;

create unique index if not exists scheduled_slot_occurrences_workspace_idea_unique
  on public.scheduled_slot_occurrences (workspace_id, idea_id)
  where idea_id is not null and status not in ('cancelled', 'skipped');

-- Keep reserve_scheduled_slot_occurrence aligned with the partial unique index.
create or replace function public.reserve_scheduled_slot_occurrence(
  p_workspace_id uuid,
  p_slot_id uuid,
  p_local_date date,
  p_scheduled_at timestamptz,
  p_expected_revision integer,
  p_origin text default 'autonomous'
)
returns table (
  occurrence_id uuid,
  scheduled_at timestamptz,
  created boolean,
  conflict boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slot_revision integer;
  v_slot_workspace uuid;
  v_slot_enabled boolean;
  v_existing_id uuid;
  v_existing_scheduled timestamptz;
  v_new_id uuid;
begin
  select workspace_id, revision, enabled
    into v_slot_workspace, v_slot_revision, v_slot_enabled
  from public.publishing_schedule_slots
  where id = p_slot_id;

  if v_slot_workspace is null then
    raise exception 'slot not found';
  end if;
  if v_slot_workspace <> p_workspace_id then
    raise exception 'slot workspace mismatch';
  end if;
  if not v_slot_enabled then
    raise exception 'slot disabled';
  end if;
  if v_slot_revision <> p_expected_revision then
    raise exception 'stale schedule revision';
  end if;

  begin
    insert into public.scheduled_slot_occurrences as o (
      workspace_id, slot_id, local_date, scheduled_at, origin, status, idempotency_key, schedule_revision
    ) values (
      p_workspace_id, p_slot_id, p_local_date, p_scheduled_at, p_origin, 'planned',
      gen_random_uuid()::text, p_expected_revision
    )
    on conflict (workspace_id, slot_id, local_date)
      where slot_id is not null and status not in ('cancelled', 'skipped')
      do nothing
    returning o.id, o.scheduled_at into v_new_id, v_existing_scheduled;
  exception when unique_violation then
    v_new_id := null;
    v_existing_scheduled := null;
  end;

  if v_new_id is not null then
    return query select v_new_id, v_existing_scheduled, true, false;
    return;
  end if;

  select o.id, o.scheduled_at into v_existing_id, v_existing_scheduled
  from public.scheduled_slot_occurrences o
  where o.workspace_id = p_workspace_id
    and o.status not in ('cancelled', 'skipped')
    and (
      (o.slot_id = p_slot_id and o.local_date = p_local_date)
      or o.scheduled_at = p_scheduled_at
    )
  for update
  limit 1;

  return query select v_existing_id, v_existing_scheduled, false, true;
end;
$$;

revoke all on function public.reserve_scheduled_slot_occurrence(uuid, uuid, date, timestamptz, integer, text) from public, anon, authenticated;
grant execute on function public.reserve_scheduled_slot_occurrence(uuid, uuid, date, timestamptz, integer, text) to service_role;

-- 2. Scope non-occurrence autonomous_cycle uniqueness so multiple
--    occurrence-bound preparation jobs can be queued concurrently.
drop index if exists public.automation_jobs_active_cycle_idx;

create unique index if not exists automation_jobs_active_cycle_idx
  on public.automation_jobs (workspace_id, job_type)
  where status in ('queued', 'processing')
    and job_type = 'autonomous_cycle'
    and (payload->>'occurrenceId') is null;

-- 3. Update reserve_idea_for_occurrence to ignore cancelled/skipped occurrences.
create or replace function public.reserve_idea_for_occurrence(
  p_workspace_id uuid,
  p_occurrence_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_idea_id uuid;
  v_persisted_id uuid;
  v_existing uuid;
  v_status text;
  v_slot_id uuid;
  v_occ_revision integer;
  v_slot_revision integer;
  v_slot_enabled boolean;
begin
  select o.idea_id, o.status, o.slot_id, o.schedule_revision
    into v_existing, v_status, v_slot_id, v_occ_revision
  from public.scheduled_slot_occurrences o
  where o.id = p_occurrence_id
    and o.workspace_id = p_workspace_id
  for update;

  if not found then
    raise exception 'occurrence not found for workspace';
  end if;

  if v_status in ('cancelled', 'skipped', 'failed', 'published') then
    raise exception 'occurrence % is not reservable in status %', p_occurrence_id, v_status;
  end if;

  if v_slot_id is not null then
    select s.revision, s.enabled
      into v_slot_revision, v_slot_enabled
    from public.publishing_schedule_slots s
    where s.id = v_slot_id
      and s.workspace_id = p_workspace_id;

    if not found or not v_slot_enabled then
      raise exception 'schedule slot % is missing or disabled', v_slot_id;
    end if;

    if v_slot_revision <> v_occ_revision then
      raise exception 'stale occurrence revision % (current slot revision %)', v_occ_revision, v_slot_revision;
    end if;
  end if;

  if v_existing is not null then
    return v_existing;
  end if;

  select t.id into v_idea_id
  from public.topics t
  where t.workspace_id = p_workspace_id
    and t.status in ('EVALUATED', 'QUEUED', 'ACCEPTED')
    and not exists (
      select 1
      from public.scheduled_slot_occurrences o
      where o.workspace_id = p_workspace_id
        and o.idea_id = t.id
        and o.status not in ('cancelled', 'skipped')
    )
  order by t.editorial_score desc nulls last, t.discovered_at asc
  for update of t skip locked
  limit 1;

  if v_idea_id is null then
    return null;
  end if;

  update public.scheduled_slot_occurrences
  set idea_id = v_idea_id,
      updated_at = now()
  where id = p_occurrence_id
    and workspace_id = p_workspace_id
    and idea_id is null
  returning idea_id into v_persisted_id;

  if v_persisted_id is null then
    select idea_id into v_persisted_id
    from public.scheduled_slot_occurrences
    where id = p_occurrence_id
      and workspace_id = p_workspace_id;
  end if;

  return v_persisted_id;
end;
$$;

revoke all on function public.reserve_idea_for_occurrence(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_idea_for_occurrence(uuid, uuid) to service_role;

-- 4. Atomic topic-to-slot/custom-time reservation RPC.
create or replace function public.reserve_topic_for_schedule(
  p_workspace_id uuid,
  p_topic_id uuid,
  p_slot_id uuid,
  p_local_date date,
  p_scheduled_at timestamptz,
  p_timezone text,
  p_authorize_generation boolean default false,
  p_authorize_auto_publish boolean default false,
  p_replace_existing boolean default false,
  p_platform text default 'linkedin',
  p_writing_preferences_override jsonb default null
)
returns table (
  occurrence_id uuid,
  scheduled_at timestamptz,
  status text,
  conflict boolean,
  conflict_code text,
  existing_occurrence_id uuid,
  existing_status text,
  existing_origin text,
  existing_idea_id uuid,
  existing_publication_id uuid,
  existing_scheduled_at timestamptz,
  replaced_occurrence_id uuid,
  replaced_publication_id uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_topic_title text;
  v_topic_status text;
  v_slot_revision integer := 1;
  v_slot_enabled boolean := true;
  v_lead_minutes integer := 30;
  v_existing_idea_occ uuid;
  v_occ_id uuid;
  v_occ_status text;
  v_occ_origin text;
  v_occ_idea_id uuid;
  v_occ_pub_id uuid;
  v_occ_scheduled timestamptz;
  v_pub_status text;
  v_new_id uuid;
  v_new_status text;
  v_replaced_occ_id uuid;
  v_replaced_pub_id uuid;
  v_now timestamptz := now();
begin
  -- 1. Lock and verify topic belongs to workspace.
  select t.title, t.status
    into v_topic_title, v_topic_status
  from public.topics t
  where t.id = p_topic_id
    and t.workspace_id = p_workspace_id
  for update;

  if not found then
    raise exception 'TOPIC_NOT_FOUND';
  end if;

  if v_topic_status in ('REJECTED', 'DISMISSED', 'PUBLISHED') then
    raise exception 'TOPIC_NOT_SCHEDULABLE:%', v_topic_status;
  end if;

  -- 2. Reject if this topic is already reserved by an active occurrence.
  select o.id
    into v_existing_idea_occ
  from public.scheduled_slot_occurrences o
  where o.workspace_id = p_workspace_id
    and o.idea_id = p_topic_id
    and o.status not in ('cancelled', 'skipped')
  limit 1;

  if v_existing_idea_occ is not null then
    return query select
      null::uuid, null::timestamptz, null::text,
      true, 'IDEA_ALREADY_RESERVED'::text,
      v_existing_idea_occ, null::text, null::text, p_topic_id, null::uuid, null::timestamptz,
      null::uuid, null::uuid;
    return;
  end if;

  -- 3. Validate slot if slotId provided.
  if p_slot_id is not null then
    select s.revision, s.enabled, s.preparation_lead_minutes
      into v_slot_revision, v_slot_enabled, v_lead_minutes
    from public.publishing_schedule_slots s
    where s.id = p_slot_id
      and s.workspace_id = p_workspace_id;

    if not found then
      raise exception 'SLOT_NOT_FOUND';
    end if;

    if not v_slot_enabled then
      raise exception 'SLOT_DISABLED';
    end if;
  end if;

  -- Occupied-time policy: any active occurrence at the same timestamp (whether
  -- bound to a configured slot or a custom time) collides. Prevent collisions
  -- between custom and configured-slot occurrences at the same scheduled_at.
  select o.id, o.status, o.origin, o.idea_id, o.publication_id, o.scheduled_at
    into v_occ_id, v_occ_status, v_occ_origin, v_occ_idea_id, v_occ_pub_id, v_occ_scheduled
  from public.scheduled_slot_occurrences o
  where o.workspace_id = p_workspace_id
    and o.status not in ('cancelled', 'skipped')
    and (
      (p_slot_id is not null and o.slot_id = p_slot_id and o.local_date = p_local_date)
      or o.scheduled_at = p_scheduled_at
    )
  for update
  limit 1;

  -- 4. Handle slot occupation & replaceExisting.
  if v_occ_id is not null then
    if v_occ_pub_id is not null then
      select p.status into v_pub_status
      from public.publications p
      where p.id = v_occ_pub_id and p.workspace_id = p_workspace_id
      for update;
    end if;

    if v_occ_status in ('publishing', 'needs_reconciliation', 'published')
       or v_pub_status in ('publishing', 'reconciling', 'published', 'api_published', 'user_published') then
      return query select
        null::uuid, null::timestamptz, null::text,
        true, 'PUBLISH_IN_PROGRESS'::text,
        v_occ_id, v_occ_status, v_occ_origin, v_occ_idea_id, v_occ_pub_id, v_occ_scheduled,
        null::uuid, null::uuid;
      return;
    end if;

    if not p_replace_existing then
      return query select
        null::uuid, null::timestamptz, null::text,
        true, 'SLOT_OCCUPIED'::text,
        v_occ_id, v_occ_status, v_occ_origin, v_occ_idea_id, v_occ_pub_id, v_occ_scheduled,
        null::uuid, null::uuid;
      return;
    end if;
  end if;

  -- 5. Replacement mutations + new occurrence insert in one subtransaction so an
  --    unsuccessful insert rolls back all cancellation effects.
  begin
    if v_occ_id is not null and p_replace_existing then
      -- Cancel replaced occurrence and its queued jobs/publication.
      update public.scheduled_slot_occurrences
      set status = 'cancelled',
          cancelled_at = v_now,
          updated_at = v_now
      where id = v_occ_id
        and workspace_id = p_workspace_id;

      v_replaced_occ_id := v_occ_id;
      v_replaced_pub_id := v_occ_pub_id;

      update public.automation_jobs j
      set status = 'dead_letter',
          last_error = 'Replaced by user manual schedule.',
          locked_at = null,
          locked_by = null,
          claim_token = null,
          failed_at = v_now,
          updated_at = v_now
      where j.workspace_id = p_workspace_id
        and j.status in ('queued', 'processing')
        and (
          (j.payload->>'occurrenceId') = v_occ_id::text
          or (v_occ_pub_id is not null and j.publication_id = v_occ_pub_id)
        );

      if v_occ_pub_id is not null then
        update public.publications p
        set status = 'cancelled',
            cancelled_at = v_now,
            updated_at = v_now
        where p.id = v_occ_pub_id
          and p.workspace_id = p_workspace_id
          and p.status not in ('publishing', 'reconciling', 'published', 'api_published', 'user_published', 'cancelled');
      end if;
    end if;

    -- Insert the new occurrence.
    v_new_status := case when p_authorize_generation then 'preparing' else 'planned' end;

    insert into public.scheduled_slot_occurrences (
    workspace_id,
    slot_id,
    local_date,
    scheduled_at,
    preparation_at,
    timezone,
    platform,
    title,
    idea_id,
    origin,
    status,
    authorize_generation,
    authorize_auto_publish,
    writing_preferences_override,
    idempotency_key,
    schedule_revision
  ) values (
    p_workspace_id,
    p_slot_id,
    p_local_date,
    p_scheduled_at,
    p_scheduled_at - (coalesce(v_lead_minutes, 30) * interval '1 minute'),
    p_timezone,
    coalesce(p_platform, 'linkedin'),
    v_topic_title,
    p_topic_id,
    'user_selected',
    v_new_status,
    p_authorize_generation,
    p_authorize_auto_publish,
    p_writing_preferences_override,
    gen_random_uuid()::text,
    v_slot_revision
  )
  returning id into v_new_id;
  exception when unique_violation then
    v_new_id := null;
  end;

  if v_new_id is null then
    -- Timestamp collision (unique index) — resolve as conflict.
    select o.id, o.status, o.origin, o.idea_id, o.publication_id, o.scheduled_at
      into v_occ_id, v_occ_status, v_occ_origin, v_occ_idea_id, v_occ_pub_id, v_occ_scheduled
    from public.scheduled_slot_occurrences o
    where o.workspace_id = p_workspace_id
      and o.scheduled_at = p_scheduled_at
      and o.status not in ('cancelled', 'skipped')
    limit 1;

    if v_occ_pub_id is not null then
      select p.status into v_pub_status from public.publications p where p.id = v_occ_pub_id and p.workspace_id = p_workspace_id;
    end if;

    if v_occ_status in ('publishing', 'needs_reconciliation', 'published')
       or v_pub_status in ('publishing', 'reconciling', 'published', 'api_published', 'user_published') then
      return query select
        null::uuid, null::timestamptz, null::text,
        true, 'PUBLISH_IN_PROGRESS'::text,
        v_occ_id, v_occ_status, v_occ_origin, v_occ_idea_id, v_occ_pub_id, v_occ_scheduled,
        null::uuid, null::uuid;
      return;
    end if;

    return query select
      null::uuid, null::timestamptz, null::text,
      true, 'SLOT_OCCUPIED'::text,
      v_occ_id, v_occ_status, v_occ_origin, v_occ_idea_id, v_occ_pub_id, v_occ_scheduled,
      null::uuid, null::uuid;
    return;
  end if;

  -- 6. Mark topic as QUEUED when transitioning from discovery/evaluation.
  if v_topic_status in ('DISCOVERED', 'EVALUATED', 'ACCEPTED') then
    update public.topics
    set status = 'QUEUED'
    where id = p_topic_id
      and workspace_id = p_workspace_id;
  end if;

  return query select
    v_new_id, p_scheduled_at, v_new_status,
    false, null::text,
    null::uuid, null::text, null::text, null::uuid, null::uuid, null::timestamptz,
    v_replaced_occ_id, v_replaced_pub_id;
end;
$$;

revoke all on function public.reserve_topic_for_schedule(uuid, uuid, uuid, date, timestamptz, text, boolean, boolean, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_topic_for_schedule(uuid, uuid, uuid, date, timestamptz, text, boolean, boolean, boolean, text, jsonb) to service_role;

-- 5. Atomic multi-slot settings sync + revision bump + stale job invalidation.
create or replace function public.sync_publishing_schedule_slots(
  p_workspace_id uuid,
  p_local_times text[],
  p_frequency text default 'daily',
  p_enabled boolean default true,
  p_preparation_lead_minutes integer default 30
)
returns setof public.publishing_schedule_slots
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_t text;
  v_now timestamptz := now();
begin
  if p_frequency not in ('daily', 'weekdays', 'three_per_week') then
    raise exception 'Invalid frequency: %', p_frequency;
  end if;

  if p_local_times is null or array_length(p_local_times, 1) is null or array_length(p_local_times, 1) < 1 or array_length(p_local_times, 1) > 5 then
    raise exception 'p_local_times must contain 1 to 5 times';
  end if;

  foreach v_t in array p_local_times loop
    if v_t !~ '^(?:[01]\d|2[0-3]):[0-5]\d$' then
      raise exception 'Invalid HH:mm time: %', v_t;
    end if;

    insert into public.publishing_schedule_slots as s (
      workspace_id, local_time, enabled, frequency, preparation_lead_minutes, revision, created_at, updated_at
    ) values (
      p_workspace_id, v_t, p_enabled, p_frequency, p_preparation_lead_minutes, 1, v_now, v_now
    )
    on conflict (workspace_id, local_time) do update
      set enabled = excluded.enabled,
          frequency = excluded.frequency,
          preparation_lead_minutes = excluded.preparation_lead_minutes,
          revision = case
            when s.enabled is distinct from excluded.enabled
              or s.frequency is distinct from excluded.frequency
              or s.preparation_lead_minutes is distinct from excluded.preparation_lead_minutes
            then s.revision + 1
            else s.revision
          end,
          updated_at = case
            when s.enabled is distinct from excluded.enabled
              or s.frequency is distinct from excluded.frequency
              or s.preparation_lead_minutes is distinct from excluded.preparation_lead_minutes
            then v_now
            else s.updated_at
          end;
  end loop;

  -- Disable removed slots (preserving historical occurrences) and bump revision
  -- only when the slot is actually being disabled now.
  update public.publishing_schedule_slots
  set enabled = false,
      revision = revision + 1,
      updated_at = v_now
  where workspace_id = p_workspace_id
    and not (local_time = any(p_local_times))
    and enabled = true;

  -- Invalidate stale queued autonomous_cycle jobs whose occurrence belongs to
  -- a disabled slot or an older slot revision, without deleting user content.
  update public.automation_jobs j
  set status = 'dead_letter',
      last_error = 'Invalidated by schedule settings update.',
      locked_at = null,
      locked_by = null,
      claim_token = null,
      failed_at = v_now,
      updated_at = v_now
  where j.workspace_id = p_workspace_id
    and j.job_type = 'autonomous_cycle'
    and j.status = 'queued'
    and (j.payload->>'occurrenceId') is not null
    and exists (
      select 1
      from public.scheduled_slot_occurrences o
      join public.publishing_schedule_slots s on s.id = o.slot_id
      where o.id::text = (j.payload->>'occurrenceId')
        and o.workspace_id = p_workspace_id
        and o.origin = 'autonomous'
        and o.status in ('planned', 'preparing')
        and (s.enabled = false or o.schedule_revision < s.revision)
    );

  -- Cancel invalidated preparation occurrences so they do not leave unusable
  -- active occurrences blocking slots, while preserving history.
  update public.scheduled_slot_occurrences o
  set status = 'cancelled',
      cancelled_at = v_now,
      updated_at = v_now
  where o.workspace_id = p_workspace_id
    and o.origin = 'autonomous'
    and o.status in ('planned', 'preparing')
    and exists (
      select 1 from public.publishing_schedule_slots s
      where s.id = o.slot_id
        and s.workspace_id = p_workspace_id
        and (s.enabled = false or o.schedule_revision < s.revision)
    );

  return query
  select *
  from public.publishing_schedule_slots
  where workspace_id = p_workspace_id
  order by local_time asc;
end;
$$;

revoke all on function public.sync_publishing_schedule_slots(uuid, text[], text, boolean, integer) from public, anon, authenticated;
grant execute on function public.sync_publishing_schedule_slots(uuid, text[], text, boolean, integer) to service_role;
