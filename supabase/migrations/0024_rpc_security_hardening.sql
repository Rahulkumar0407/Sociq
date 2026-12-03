-- ============================================================================
-- SOCIQ — 0024 RPC security hardening (manual review required)
-- ============================================================================

-- Remove obsolete 3-arg claim_automation_jobs overload from 0007.
drop function if exists public.claim_automation_jobs(text, integer, uuid);

-- Pin search_path and harden SECURITY DEFINER functions.
alter function public.is_workspace_member(uuid) set search_path = public, pg_temp;
alter function public.workspace_role(uuid) set search_path = public, pg_temp;
alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.claim_automation_jobs(text, integer, uuid, text[]) set search_path = public, pg_temp;
alter function public.claim_trending_batch(text, text, integer) set search_path = public, pg_temp;
alter function public.claim_trending_batches(text, integer) set search_path = public, pg_temp;

-- Revoke worker-only RPC execution from public/browser roles.
revoke execute on function public.claim_automation_jobs(text, integer, uuid, text[]) from public, anon, authenticated;
revoke execute on function public.claim_trending_batch(text, text, integer) from public, anon, authenticated;
revoke execute on function public.claim_trending_batches(text, integer) from public, anon, authenticated;

-- Grant worker-only RPC execution to service_role.
grant execute on function public.claim_automation_jobs(text, integer, uuid, text[]) to service_role;
grant execute on function public.claim_trending_batch(text, text, integer) to service_role;
grant execute on function public.claim_trending_batches(text, integer) to service_role;

-- Preserve RLS membership helpers for authenticated users.
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.workspace_role(uuid) to authenticated;

-- Revoke direct browser mutations on server-owned tables.
revoke insert, update, delete on public.publications from anon, authenticated;
revoke insert, update, delete on public.automation_jobs from anon, authenticated;
revoke insert, update, delete on public.agent_state from anon, authenticated;
revoke insert, update, delete on public.social_accounts from anon, authenticated;
revoke insert, update, delete on public.contents from anon, authenticated;
revoke insert, update, delete on public.content_variants from anon, authenticated;
revoke insert, update, delete on public.content_ideas from anon, authenticated;
revoke insert, update, delete on public.activities from anon, authenticated;
revoke insert, update, delete on public.user_llm_credentials from anon, authenticated;
revoke insert, update, delete on public.email_deliveries from anon, authenticated;
revoke insert, update, delete on public.workspace_members from anon, authenticated;

-- Keep read access controlled by RLS where needed.
grant select on public.publications to authenticated;
grant select on public.automation_jobs to authenticated;
grant select on public.agent_state to authenticated;
grant select on public.social_accounts to authenticated;
grant select on public.contents to authenticated;
grant select on public.content_variants to authenticated;
grant select on public.content_ideas to authenticated;
grant select on public.activities to authenticated;