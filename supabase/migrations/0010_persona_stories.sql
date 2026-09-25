-- ============================================================================
-- Sociq — 0010_persona_stories
-- Personal Story Bank (LinkedIn Intelligence Phase 1).
--
-- USER-PROVIDED FACTS ONLY. This table stores memories the user explicitly
-- adds (receipts, shipped work, turning points, scars, positions, anecdotes).
-- Generation code must never invent numbers, achievements, companies,
-- clients, projects, or experiences — it may only reference rows from here.
--
-- MANUAL APPLY ONLY. Never auto-applied by application code. Apply with:
--   supabase db push
-- or run this file against the project database in the Supabase dashboard
-- SQL editor. Do NOT run migration commands from autonomous agent sessions.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. persona_stories — workspace-scoped personal memory rows.
-- ----------------------------------------------------------------------------
create table if not exists public.persona_stories (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  category      text not null
    check (category in ('RECEIPT', 'SHIPPED', 'TURNING_POINT', 'SCAR', 'POSITION', 'ANECDOTE')),
  title         text not null check (char_length(title) between 3 and 200),
  detail        text not null check (char_length(detail) between 3 and 2000),
  metrics       text check (metrics is null or char_length(metrics) <= 300),
  tags          text[] not null default '{}',
  is_public     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists persona_stories_workspace_idx
  on public.persona_stories (workspace_id, created_at desc);

create index if not exists persona_stories_workspace_category_idx
  on public.persona_stories (workspace_id, category);

-- ----------------------------------------------------------------------------
-- Triggers: auto-update updated_at on row updates.
-- ----------------------------------------------------------------------------
drop trigger if exists set_persona_stories_updated_at on public.persona_stories;
create trigger set_persona_stories_updated_at
  before update on public.persona_stories
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS) — workspace isolation, same pattern as
-- 0005_personas_and_interests.sql. No workspace may read another's memories.
-- ----------------------------------------------------------------------------
alter table public.persona_stories enable row level security;

drop policy if exists persona_stories_select_member on public.persona_stories;
create policy persona_stories_select_member on public.persona_stories
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists persona_stories_insert_editor on public.persona_stories;
create policy persona_stories_insert_editor on public.persona_stories
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists persona_stories_update_editor on public.persona_stories;
create policy persona_stories_update_editor on public.persona_stories
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists persona_stories_delete_editor on public.persona_stories;
create policy persona_stories_delete_editor on public.persona_stories
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));
