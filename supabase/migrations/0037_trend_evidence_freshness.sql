-- ============================================================================
-- SOCIQ — 0037 trend evidence freshness at reservation (manual apply only)
--
-- Follow-up to 0036 (qualified-evidence reservation). Adds the expiry half
-- of the autonomous reservation contract:
--   * autonomous occurrences may only reserve topics whose recorded
--     trend evidence is qualified AND still fresh at the occurrence's
--     scheduled time (evidenceExpiresAt > scheduled_at);
--   * missing, null, malformed, out-of-range or already-expired
--     evidenceExpiresAt values FAIL CLOSED (topic ineligible, no
--     exception, no bypass) via the sociq_autonomous_evidence_fresh
--     helper performing a guarded cast;
--   * user_selected / manual occurrences are unchanged (exempt);
--   * workspace isolation, RPC permissions (service_role only), atomic
--     row locking and FIFO ordering are preserved from 0028/0036.
--
-- Publish-time eligibility terminally fails TREND_EVIDENCE_STALE when
-- evidence expires before the slot; without this rule reservation
-- (FIFO oldest-first) could pick a topic that expires before a late
-- slot and burn generation spend on a doomed publication.
--
-- MANUAL APPLY ONLY after 0001-0036 are applied. Deploy the matching
-- application code (fail-closed expiry in pipeline/prep-sweep/memory
-- reservation) together with this migration.
-- ============================================================================

-- Fail-closed expiry check: returns true only for qualified evidence with
-- a parseable evidenceExpiresAt strictly after p_at. Any malformed value
-- (non-timestamp text, out-of-range components, wrong JSON type) returns
-- false instead of raising, so reservation can never crash or be bypassed
-- by a corrupt expiry field.
create or replace function public.sociq_autonomous_evidence_fresh(
  p_evidence jsonb,
  p_at timestamptz
)
returns boolean
language plpgsql
stable
as $$
declare
  v_raw text;
  v_expiry timestamptz;
begin
  if p_evidence is null or (p_evidence->>'qualified') is distinct from 'true' then
    return false;
  end if;
  if jsonb_typeof(p_evidence->'evidenceExpiresAt') <> 'string' then
    return false;
  end if;
  v_raw := btrim(p_evidence->>'evidenceExpiresAt');
  if v_raw is null or v_raw = '' then
    return false;
  end if;
  -- Require explicit ISO-8601 date + time + timezone (Z or +-HH[:MM]);
  -- rejects infinity/-infinity, relative strings (now/today/tomorrow), and naive timestamps.
  if v_raw !~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}(:?\d{2})?)$' then
    return false;
  end if;
  begin
    v_expiry := v_raw::timestamptz;
  exception when others then
    return false;
  end;
  return v_expiry is not null
    and p_at is not null
    and isfinite(v_expiry)
    and isfinite(p_at)
    and v_expiry > p_at;
end;
$$;

revoke all on function public.sociq_autonomous_evidence_fresh(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.sociq_autonomous_evidence_fresh(jsonb, timestamptz) to service_role;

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
    and (v_origin <> 'autonomous' or public.sociq_autonomous_evidence_fresh(t.trend_evidence, v_scheduled_at))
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
