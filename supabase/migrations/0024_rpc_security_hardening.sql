-- ============================================================================
-- SOCIQ — 0024 RPC security hardening
-- Uses exact deployed signatures from migrations 0001–0022.
-- ============================================================================

-- Remove obsolete 3-arg claim_automation_jobs overload from 0007.
drop function if exists public.claim_automation_jobs(text, integer, uuid);

-- Pin search_path on all SECURITY DEFINER and trigger functions from 0001–0020.
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.is_workspace_member(uuid) set search_path = public, pg_temp;
alter function public.workspace_role(uuid) set search_path = public, pg_temp;
alter function public.handle_new_user() set search_path = public, pg_temp;
alter function public.claim_automation_jobs(text, integer, uuid, text[]) set search_path = public, pg_temp;
alter function public.claim_trending_batch(text, date, text, integer, text, text, integer) set search_path = public, pg_temp;
alter function public.claim_trending_batches(text, integer, date, integer) set search_path = public, pg_temp;
alter function public.enforce_persona_voice_example_approval_limit() set search_path = public, pg_temp;
alter function public.invalidate_persona_voice_profile_for_example_change() set search_path = public, pg_temp;

-- Revoke worker-only RPC execution from public/browser roles.
revoke all on function public.claim_automation_jobs(text, integer, uuid, text[]) from public, anon, authenticated;
revoke all on function public.claim_trending_batch(text, date, text, integer, text, text, integer) from public, anon, authenticated;
revoke all on function public.claim_trending_batches(text, integer, date, integer) from public, anon, authenticated;

-- Grant worker-only RPC execution to service_role.
grant execute on function public.claim_automation_jobs(text, integer, uuid, text[]) to service_role;
grant execute on function public.claim_trending_batch(text, date, text, integer, text, text, integer) to service_role;
grant execute on function public.claim_trending_batches(text, integer, date, integer) to service_role;

-- Preserve RLS membership helpers for authenticated users.
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.workspace_role(uuid) to authenticated;

-- Revoke direct browser mutations on server-owned tables (all mutations flow
-- through server-side Next.js API routes using service_role).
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

-- Keep read access controlled by RLS where needed (never expose user_llm_credentials
-- or email_deliveries to direct browser SELECT).
grant select on public.publications to authenticated;
grant select on public.automation_jobs to authenticated;
grant select on public.agent_state to authenticated;
grant select on public.social_accounts to authenticated;
grant select on public.contents to authenticated;
grant select on public.content_variants to authenticated;
grant select on public.content_ideas to authenticated;
grant select on public.activities to authenticated;

-- Explicitly revoke browser SELECT on credential and email-delivery tables.
-- (INSERT/UPDATE/DELETE already revoked above; SELECT must also be denied so
--  anon/authenticated/public effective privileges are zero.)
revoke all on public.user_llm_credentials from public, anon, authenticated;
revoke all on public.email_deliveries from public, anon, authenticated;

-- Preserve authorized server-side credential management via service_role.
grant all on public.user_llm_credentials to service_role;
grant all on public.email_deliveries to service_role;
