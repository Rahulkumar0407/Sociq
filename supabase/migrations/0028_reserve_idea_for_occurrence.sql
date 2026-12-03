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
  v_existing uuid;
begin
  -- Reuse existing reservation.
  select idea_id into v_existing
  from public.scheduled_slot_occurrences
  where id = p_occurrence_id and workspace_id = p_workspace_id;
  if v_existing is not null then
    return v_existing;
  end if;

  -- Pick one eligible idea not already reserved.
  select t.id into v_idea_id
  from public.topics t
  where t.workspace_id = p_workspace_id
    and t.status in ('EVALUATED','QUEUED','ACCEPTED')
    and not exists (
      select 1 from public.scheduled_slot_occurrences o
      where o.workspace_id = p_workspace_id and o.idea_id = t.id
    )
  order by t.editorial_score desc nulls last, t.discovered_at asc
  for update skip locked
  limit 1;

  if v_idea_id is null then
    return null;
  end if;

  update public.scheduled_slot_occurrences
  set idea_id = v_idea_id, updated_at = now()
  where id = p_occurrence_id and workspace_id = p_workspace_id and idea_id is null;

  return v_idea_id;
end;
$$;

revoke execute on function public.reserve_idea_for_occurrence(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_idea_for_occurrence(uuid, uuid) to service_role;