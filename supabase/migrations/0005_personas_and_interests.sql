-- ============================================================================
-- Sociq — 0005_personas_and_interests
-- Dynamic Persona & Workspace Interests Configuration.
--
-- Enables per-workspace customized brand personas, tone, voice constraints,
-- target audience, and niche interest keywords for the autonomous AI engine.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. personas — 1:1 active persona per workspace.
-- ----------------------------------------------------------------------------
create table if not exists public.personas (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade unique,
  name             text not null,
  bio              text,
  expertise        text[] not null default '{}',
  target_audience  text,
  tone             text not null default 'analytical',
  writing_style    text not null default 'editorial',
  system_prompt    text,
  rules            text[] not null default '{}',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists personas_workspace_idx
  on public.personas (workspace_id);

-- ----------------------------------------------------------------------------
-- 2. workspace_interests — topic/keyword radar targets per workspace.
-- ----------------------------------------------------------------------------
create table if not exists public.workspace_interests (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  keyword       text not null,
  source_type   text not null default 'all',
  created_at    timestamptz not null default now(),
  unique (workspace_id, keyword)
);

create index if not exists workspace_interests_workspace_idx
  on public.workspace_interests (workspace_id, created_at desc);

-- ----------------------------------------------------------------------------
-- Triggers: auto-update updated_at on persona updates.
-- ----------------------------------------------------------------------------
drop trigger if exists set_personas_updated_at on public.personas;
create trigger set_personas_updated_at
  before update on public.personas
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ----------------------------------------------------------------------------
alter table public.personas            enable row level security;
alter table public.workspace_interests enable row level security;

-- personas RLS policies
drop policy if exists personas_select_member on public.personas;
create policy personas_select_member on public.personas
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists personas_insert_editor on public.personas;
create policy personas_insert_editor on public.personas
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists personas_update_editor on public.personas;
create policy personas_update_editor on public.personas
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists personas_delete_admin on public.personas;
create policy personas_delete_admin on public.personas
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- workspace_interests RLS policies
drop policy if exists workspace_interests_select_member on public.workspace_interests;
create policy workspace_interests_select_member on public.workspace_interests
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists workspace_interests_insert_editor on public.workspace_interests;
create policy workspace_interests_insert_editor on public.workspace_interests
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists workspace_interests_update_editor on public.workspace_interests;
create policy workspace_interests_update_editor on public.workspace_interests
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists workspace_interests_delete_editor on public.workspace_interests;
create policy workspace_interests_delete_editor on public.workspace_interests
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));
