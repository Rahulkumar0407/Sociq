-- ============================================================================
-- SOCIQ — 0040 atomic generation-claim fence at publication persistence
-- (manual apply only)
--
-- Follow-up to 0039 (topic generation claim). The application verifies
-- claim ownership before generation and again at the autopilot bridge,
-- but a verify-then-insert sequence is still two transactions: a claim
-- taken over (lease expiry) between the bridge verify and the
-- publications INSERT could let a stale owner commit a second
-- publication for the same topic. This trigger closes that window
-- ATOMICALLY at persistence time, in the same transaction as the insert:
--   * when the new publication's metadata carries generationClaimToken
--     (set only by autonomous bridge creations that hold a claim), the
--     trigger resolves the topic via publications.content_id ->
--     contents.idea_id -> content_ideas.source_topic_id (all
--     workspace-scoped to the publication's workspace) and requires
--     topics.generation_claim_token to EXACTLY match it (the lookup takes
--     FOR UPDATE OF t, holding the topic row lock until this transaction
--     commits, so a concurrent claim takeover cannot interleave between
--     verification and commit);
--   * mismatch (stolen, released, or never claimed) raises an exception
--     and the INSERT aborts — the stale owner cannot commit;
--   * publications without the token (manual/assisted/direct creations)
--     are untouched, preserving user-authorized reuse.
-- An expired-but-unstolen token still matches (verify semantics from
-- 0039: expiry only permits takeover; takeover replaces the token).
--
-- MANUAL APPLY ONLY after 0001-0039 are applied. Deploy with the matching
-- application code (bridge writes metadata.generationClaimToken).
-- ============================================================================

create or replace function public.enforce_topic_generation_claim()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token text := new.metadata->>'generationClaimToken';
  v_topic_token text;
begin
  if v_token is null or btrim(v_token) = '' then
    return new;
  end if;

  select t.generation_claim_token
    into v_topic_token
  from public.topics t
  join public.content_ideas ci on ci.source_topic_id = t.id
  join public.contents c on c.idea_id = ci.id
  where c.id = new.content_id
    and t.workspace_id = new.workspace_id
    and ci.workspace_id = new.workspace_id
    and c.workspace_id = new.workspace_id
  for update of t;

  if v_topic_token is distinct from v_token then
    raise exception 'generation claim fenced: topic claim token mismatch for publication in workspace %', new.workspace_id;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_topic_generation_claim() from public, anon, authenticated;
grant execute on function public.enforce_topic_generation_claim() to service_role;

drop trigger if exists publications_generation_claim_fence on public.publications;
create trigger publications_generation_claim_fence
  before insert on public.publications
  for each row execute function public.enforce_topic_generation_claim();
