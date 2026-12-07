-- ============================================================================
-- SOCIQ — 0036 autonomous idea reservation requires qualified trend evidence
-- ============================================================================
-- MANUAL APPLY ONLY — never auto-applied by application code. Apply by hand
-- (see the manual apply command in the task report) after prerequisites.
-- Prerequisites: migrations 0001-0035 applied (0028 in particular, whose
-- reserve_idea_for_occurrence body this file supersedes).
-- Deploy together with the matching application code change
-- (MemoryStore.reserveIdeaForOccurrence eligibility parity) — neither half
-- alone leaves autonomous and in-memory/dev reservation behaviour consistent.
-- Purpose: autonomous occurrences must only reserve topics whose
-- trend_evidence is qualified=true. Previously an old ACCEPTED topic with
-- trend_evidence=NULL and the highest editorial_score could be reserved for
-- an autonomous occurrence, which the publish bridge later declined (no
-- qualified evidence), stranding the occurrence. User-selected/manual
-- origins are unchanged and keep reserving any eligible topic.
-- ============================================================================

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
  v_origin text;
  v_scheduled_at timestamptz;
begin
  -- 1. Lock the occurrence row transactionally and validate ownership/lifecycle.
  select o.idea_id, o.status, o.slot_id, o.schedule_revision, o.origin, o.scheduled_at
    into v_existing, v_status, v_slot_id, v_occ_revision, v_origin, v_scheduled_at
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

  -- Reject stale or disabled schedule slots.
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

  -- 2. Return existing reserved idea if already present.
  if v_existing is not null then
    return v_existing;
  end if;

  -- 3. Select one eligible unreserved topic with row-level locking.
  select t.id into v_idea_id
  from public.topics t
  where t.workspace_id = p_workspace_id
    and t.status in ('EVALUATED', 'QUEUED', 'ACCEPTED')
    and (v_origin <> 'autonomous' or (t.trend_evidence->>'qualified') = 'true')
    -- Evidence must still be fresh at the occurrence's scheduled time, or
    -- publish-time eligibility terminally fails TREND_EVIDENCE_STALE after
    -- generation spend. FIFO (discovered_at asc) otherwise reserves the
    -- oldest qualified topic even when it expires before the slot.
    and (v_origin <> 'autonomous'
         or (t.trend_evidence->>'evidenceExpiresAt') is null
         or (t.trend_evidence->>'evidenceExpiresAt')::timestamptz > v_scheduled_at)
    and not exists (
      select 1
      from public.scheduled_slot_occurrences o
      where o.workspace_id = p_workspace_id
        and o.idea_id = t.id
    )
  order by t.editorial_score desc nulls last, t.discovered_at asc
  for update of t skip locked
  limit 1;

  if v_idea_id is null then
    return null;
  end if;

  -- 4. Persist atomically and return only the actually persisted idea_id.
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
