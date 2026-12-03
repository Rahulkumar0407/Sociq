-- ============================================================================
-- SOCIQ — 0026 atomic slot occurrence reservation
-- ============================================================================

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
  -- Validate slot ownership and revision.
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

  -- Try insert; on conflict return existing.
  insert into public.scheduled_slot_occurrences as o (
    workspace_id, slot_id, local_date, scheduled_at, origin, status, idempotency_key, schedule_revision
  ) values (
    p_workspace_id, p_slot_id, p_local_date, p_scheduled_at, p_origin, 'planned',
    gen_random_uuid()::text, p_expected_revision
  )
  on conflict (workspace_id, slot_id, local_date) do nothing
  returning o.id, o.scheduled_at into v_new_id, v_existing_scheduled;

  if v_new_id is not null then
    return query select v_new_id, v_existing_scheduled, true, false;
    return;
  end if;

  select o.id, o.scheduled_at into v_existing_id, v_existing_scheduled
  from public.scheduled_slot_occurrences o
  where o.workspace_id = p_workspace_id and o.slot_id = p_slot_id and o.local_date = p_local_date;

  return query select v_existing_id, v_existing_scheduled, false, true;
end;
$$;

revoke execute on function public.reserve_scheduled_slot_occurrence(uuid, uuid, date, timestamptz, integer, text) from public, anon, authenticated;
grant execute on function public.reserve_scheduled_slot_occurrence(uuid, uuid, date, timestamptz, integer, text) to service_role;