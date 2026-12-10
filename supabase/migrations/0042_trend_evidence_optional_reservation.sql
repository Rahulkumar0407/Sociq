-- ============================================================================
-- SOCIQ — 0042 reserve_idea_for_occurrence: trend evidence is preference only
-- (manual apply only)
--
-- Supersedes 0041's public.reserve_idea_for_occurrence(uuid,uuid). Base body
-- is 0041 EXACTLY (row locking, not-found and terminal-status guards
-- including 'missed', slot validation including the NULL-slot user_selected
-- gate, existing-idea return, atomic persist, service_role-only grants),
-- with ONLY the autonomous selection changed (see below).
--
-- Policy: trend evidence is a preference/diagnostic signal for ordering,
-- never an eligibility requirement for reservation. A topic without
-- qualified/fresh trend evidence may still be reserved (fallback
-- inventory); qualified-and-fresh topics are merely preferred. The
-- freshness helper public.sociq_autonomous_evidence_fresh is retained and
-- reused only in ORDER BY to place qualified-fresh topics first.
-- Live-publication exclusivity (the not-exists live-publication conjunct)
-- and the not-exists-other-occurrence conjunct are unchanged.
--
-- Selection changes vs 0041 (only):
--   WHERE: the
--     public.sociq_autonomous_evidence_fresh(t.trend_evidence,
--     v_scheduled_at) conjunct is deleted from the autonomous branch.
--   ORDER BY: qualified-fresh tier first via
--     (case when public.sociq_autonomous_evidence_fresh(
--       t.trend_evidence, v_scheduled_at) then 0 else 1 end) asc,
--     then t.editorial_score desc nulls last, t.discovered_at asc.
--
-- MANUAL APPLY ONLY after 0001-0041 are applied. Do not apply via any
-- automated migration command; apply deliberately to the target database.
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

  if v_status in ('cancelled', 'skipped', 'failed', 'published', 'missed') then
    raise exception 'occurrence % is not reservable in status %', p_occurrence_id, v_status;
  end if;

  -- Reject stale or disabled schedule slots. Slot validation runs for EVERY
  -- slot-bound occurrence (slot_id NOT NULL) before the existing-idea return
  -- below, for every origin — it is never bypassed (0038 position). A NULL
  -- slot_id is permitted only for legitimate user-selected custom-time
  -- occurrences carrying an already-assigned, workspace-scoped idea.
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
  else
    if not (
      v_origin = 'user_selected'
      and v_existing is not null
      and exists (
        select 1
        from public.topics t
        where t.id = v_existing
          and t.workspace_id = p_workspace_id
      )
    ) then
      raise exception 'null schedule slot is not permitted for origin %', coalesce(v_origin, '(null)');
    end if;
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
    and (v_origin <> 'autonomous' or (not exists (select 1 from public.content_ideas ci join public.contents c on c.idea_id = ci.id join public.publications p on p.content_id = c.id where ci.source_topic_id = t.id and ci.workspace_id = t.workspace_id and c.workspace_id = t.workspace_id and p.workspace_id = t.workspace_id and p.status in ('scheduled', 'queued', 'ready_to_publish', 'publishing', 'reconciling', 'api_published', 'published', 'approved', 'user_published'))))
    and not exists (
      select 1
      from public.scheduled_slot_occurrences o
      where o.workspace_id = p_workspace_id
        and o.idea_id = t.id
    )
  order by (case when public.sociq_autonomous_evidence_fresh(t.trend_evidence, v_scheduled_at) then 0 else 1 end) asc, t.editorial_score desc nulls last, t.discovered_at asc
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
