-- ============================================================================
-- Migration 0007: Supabase-Native Automation Engine (Phase 3)
--
-- Adds public.automation_jobs queue, atomic locking stored procedure,
-- and server-backed automation mode / interval configuration on agent_state.
-- ============================================================================

-- 1. Create public.automation_jobs table
create table if not exists public.automation_jobs (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces(id) on delete cascade,
  job_type        text not null check (
    job_type in ('reminder', 'autonomous_cycle', 'notification', 'publish')
  ),
  status          text not null default 'queued' check (
    status in ('queued', 'processing', 'completed', 'failed', 'dead_letter')
  ),
  publication_id  uuid references public.publications(id) on delete cascade,
  run_at          timestamptz not null default now(),
  attempts        integer not null default 0,
  max_attempts    integer not null default 5,
  locked_at       timestamptz,
  locked_by       text,
  started_at      timestamptz,
  completed_at    timestamptz,
  failed_at       timestamptz,
  last_error      text,
  payload         jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- 2. Performance indexes on automation_jobs
create index if not exists automation_jobs_status_run_at_idx
  on public.automation_jobs (status, run_at)
  where status = 'queued';

create index if not exists automation_jobs_workspace_status_idx
  on public.automation_jobs (workspace_id, status);

create index if not exists automation_jobs_publication_id_idx
  on public.automation_jobs (publication_id);

-- Idempotency indexes: prevent duplicate active reminder/cycle jobs
create unique index if not exists automation_jobs_active_reminder_idx
  on public.automation_jobs (publication_id, job_type)
  where status in ('queued', 'processing');

create unique index if not exists automation_jobs_active_cycle_idx
  on public.automation_jobs (workspace_id, job_type)
  where status in ('queued', 'processing') and job_type = 'autonomous_cycle';

-- 3. Extend agent_state with server-authoritative automation settings
alter table public.agent_state
  add column if not exists automation_mode text not null default 'autonomous' check (
    automation_mode in ('autonomous', 'manual')
  ),
  add column if not exists automation_interval_minutes integer not null default 30,
  add column if not exists next_automation_run_at timestamptz;

-- 4. Atomic job claiming stored procedure with FOR UPDATE SKIP LOCKED and stale-lock recovery
create or replace function public.claim_automation_jobs(
  p_worker_id text,
  p_batch_size integer default 10,
  p_workspace_id uuid default null
)
returns setof public.automation_jobs
language plpgsql
security definer
as $$
declare
  v_now timestamptz := now();
begin
  return query
  with due_jobs as (
    select id
    from public.automation_jobs
    where (
      (status = 'queued' and run_at <= v_now)
      or (status = 'processing' and locked_at < v_now - interval '10 minutes')
    )
      and (p_workspace_id is null or workspace_id = p_workspace_id)
    order by run_at asc
    limit p_batch_size
    for update skip locked
  )
  update public.automation_jobs j
  set
    status = 'processing',
    locked_at = v_now,
    locked_by = p_worker_id,
    started_at = v_now,
    attempts = j.attempts + 1,
    updated_at = v_now
  from due_jobs
  where j.id = due_jobs.id
  returning j.*;
end;
$$;

-- 5. Row-Level Security for automation_jobs
alter table public.automation_jobs enable row level security;

-- Workspace members can view automation jobs for their workspace
drop policy if exists automation_jobs_select on public.automation_jobs;
create policy automation_jobs_select on public.automation_jobs
  for select
  using (public.is_workspace_member(workspace_id));

-- Workspace admins/editors can manage automation jobs for their workspace
drop policy if exists automation_jobs_write on public.automation_jobs;
create policy automation_jobs_write on public.automation_jobs
  for all
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

-- Service role bypasses RLS for Edge Functions and background workers

-- ============================================================================
-- 6. Supabase Cron Configuration (pg_cron + pg_net)
-- Run in Supabase SQL editor to schedule the process-automation Edge Function:
--
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
--
-- select cron.schedule(
--   'process-automation-every-15-mins',
--   '*/15 * * * *',
--   $$
--   select net.http_post(
--     url := 'https://<project-ref>.supabase.co/functions/v1/process-automation',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer ' || current_setting('app.settings.cron_secret', true)
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
-- ============================================================================

