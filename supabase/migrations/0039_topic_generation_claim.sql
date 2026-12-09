-- ============================================================================
-- SOCIQ — 0039 atomic autonomous topic generation claim (manual apply only)
--
-- Follow-up to 0038 (autonomous topic exclusivity at reservation). 0038
-- stopped a NEW autonomous reservation once a LIVE publication already
-- existed, but two autonomous paths could still race the SAME topic at
-- the same moment, before either had created a publication:
--   * the discovery (non-occurrence) cycle, and
--   * an occurrence preparation cycle for a different slot,
-- both passed every pre-generation check, generated, and published the
-- same topic twice.
--
-- This migration adds a short-lived, token-fenced generation claim on
-- `topics` itself. Autonomous generation paths acquire the claim BEFORE
-- any research/generation work (via short RPC calls — no transaction is
-- held during AI calls) and release it on every exit:
--   * claim_topic_for_autonomous_generation locks the workspace-scoped
--     topic row FOR UPDATE and wins only when the topic is not
--     DISMISSED, has no LIVE publication (same join/statuses as 0038:
--     content_ideas.source_topic_id = topic, all workspace-scoped,
--     statuses scheduled/queued/ready_to_publish/publishing/
--     reconciling/api_published/published/approved/user_published),
--     and has no unexpired claim held by a different token. It then
--     stamps token/claimed_at/expiry (lease clamped to 30..900s).
--     A same-token re-claim renews. This function is autonomous-only;
--     manual / user_selected generation paths never call it, so an
--     explicit user choice to reuse a topic stays allowed.
--   * verify_topic_generation_claim renews the expiry only when the
--     stored token still matches — an expired-but-unstolen token
--     renews, a stolen (replaced) token is fenced out.
--   * release_topic_generation_claim clears the three claim fields
--     only when the stored token matches.
--
-- MANUAL APPLY ONLY after 0001-0038 are applied (0038 is untouched by
-- this migration and remains a prerequisite). Deploy the matching
-- application code (StorageBackend claim methods + pipeline
-- acquire/release/fence) together with this migration; until it is
-- applied the claim RPCs are unavailable and autonomous generation
-- fails closed in the application layer.
-- ============================================================================

alter table public.topics
  add column if not exists generation_claim_token text,
  add column if not exists generation_claimed_at timestamptz,
  add column if not exists generation_claim_expires_at timestamptz;

create or replace function public.claim_topic_for_autonomous_generation(
  p_workspace_id uuid,
  p_topic_id uuid,
  p_claim_token text,
  p_lease_seconds int default 300
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_claim_token text;
  v_claim_expires_at timestamptz;
  v_lease_seconds int;
begin
  if p_claim_token is null or btrim(p_claim_token) = '' then
    return false;
  end if;

  v_lease_seconds := least(900, greatest(30, coalesce(p_lease_seconds, 300)));

  select t.status, t.generation_claim_token, t.generation_claim_expires_at
    into v_status, v_claim_token, v_claim_expires_at
  from public.topics t
  where t.id = p_topic_id
    and t.workspace_id = p_workspace_id
  for update;

  if not found then
    return false;
  end if;

  if v_status = 'DISMISSED' then
    return false;
  end if;

  if exists (
    select 1
    from public.content_ideas ci
    join public.contents c on c.idea_id = ci.id
    join public.publications p on p.content_id = c.id
    where ci.source_topic_id = p_topic_id
      and ci.workspace_id = p_workspace_id
      and c.workspace_id = p_workspace_id
      and p.workspace_id = p_workspace_id
      and p.status in ('scheduled', 'queued', 'ready_to_publish', 'publishing', 'reconciling', 'api_published', 'published', 'approved', 'user_published')
  ) then
    return false;
  end if;

  if v_claim_token is not null
     and v_claim_expires_at is not null
     and v_claim_expires_at > now()
     and v_claim_token <> p_claim_token then
    return false;
  end if;

  update public.topics
  set generation_claim_token = p_claim_token,
      generation_claimed_at = now(),
      generation_claim_expires_at = now() + (v_lease_seconds * interval '1 second')
  where id = p_topic_id
    and workspace_id = p_workspace_id;

  return true;
end;
$$;

revoke all on function public.claim_topic_for_autonomous_generation(uuid, uuid, text, int) from public, anon, authenticated;
grant execute on function public.claim_topic_for_autonomous_generation(uuid, uuid, text, int) to service_role;

create or replace function public.release_topic_generation_claim(
  p_workspace_id uuid,
  p_topic_id uuid,
  p_claim_token text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.topics
  set generation_claim_token = null,
      generation_claimed_at = null,
      generation_claim_expires_at = null
  where id = p_topic_id
    and workspace_id = p_workspace_id
    and generation_claim_token = p_claim_token;

  return found;
end;
$$;

revoke all on function public.release_topic_generation_claim(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.release_topic_generation_claim(uuid, uuid, text) to service_role;

create or replace function public.verify_topic_generation_claim(
  p_workspace_id uuid,
  p_topic_id uuid,
  p_claim_token text,
  p_lease_seconds int default 300
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lease_seconds int;
begin
  v_lease_seconds := least(900, greatest(30, coalesce(p_lease_seconds, 300)));

  update public.topics
  set generation_claim_expires_at = now() + (v_lease_seconds * interval '1 second')
  where id = p_topic_id
    and workspace_id = p_workspace_id
    and generation_claim_token = p_claim_token;

  return found;
end;
$$;

revoke all on function public.verify_topic_generation_claim(uuid, uuid, text, int) from public, anon, authenticated;
grant execute on function public.verify_topic_generation_claim(uuid, uuid, text, int) to service_role;
