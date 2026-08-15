-- ============================================================================
-- Sociq — 0001_init_schema
-- Core multi-tenant schema. Supabase Auth (auth.users) remains authoritative
-- for identity; these tables hold application/domain data keyed by auth.uid().
--
-- Apply with the Supabase CLI (`supabase db push`) or paste into the SQL editor.
-- ============================================================================

-- gen_random_uuid() is built-in on Supabase (Postgres >= 13). pgcrypto is a
-- harmless no-op if already present.
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- profiles — 1:1 with auth.users. Do NOT duplicate auth identity here.
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  name        text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index if not exists profiles_email_key
  on public.profiles (lower(email));

-- ----------------------------------------------------------------------------
-- workspaces — a tenant. Owned by an auth user.
-- ----------------------------------------------------------------------------
create table if not exists public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  owner_id    uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists workspaces_owner_id_idx on public.workspaces (owner_id);

-- ----------------------------------------------------------------------------
-- workspace_members — membership + role within a workspace.
-- ----------------------------------------------------------------------------
create table if not exists public.workspace_members (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index if not exists workspace_members_user_id_idx
  on public.workspace_members (user_id);
create index if not exists workspace_members_workspace_id_idx
  on public.workspace_members (workspace_id);

-- ----------------------------------------------------------------------------
-- topics — discovered/evaluated items. Mirrors the existing ITopic domain type.
-- ----------------------------------------------------------------------------
create table if not exists public.topics (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete cascade,
  title             text not null,
  url               text not null,
  url_hash          text not null,
  title_hash        text not null,
  source            text not null,
  snippet           text,
  discovered_at     timestamptz not null default now(),
  status            text not null,
  editorial_score   double precision,
  score_breakdown   jsonb,
  rejection_reason  text,
  acceptance_reason text,
  published_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Supports the existing query patterns (status filter + recency ordering, and
-- duplicate lookups by url/title hash — always workspace-scoped).
create index if not exists topics_workspace_status_discovered_idx
  on public.topics (workspace_id, status, discovered_at desc);
create index if not exists topics_workspace_url_hash_idx
  on public.topics (workspace_id, url_hash);
create index if not exists topics_workspace_title_hash_idx
  on public.topics (workspace_id, title_hash);

-- ----------------------------------------------------------------------------
-- posts — published editorial content. Mirrors the existing IPost domain type.
-- ----------------------------------------------------------------------------
create table if not exists public.posts (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  topic_id         uuid references public.topics (id) on delete set null,
  title            text not null,
  content          text not null,
  summary          text not null,
  why_selected     text not null,
  why_now          text not null,
  sources          text[] not null default '{}',
  editorial_score  double precision not null,
  score_breakdown  jsonb not null,
  persona          text not null default 'Byte',
  key_takeaways    text[] not null default '{}',
  published_at     timestamptz not null default now(),
  created_at       timestamptz not null default now()
);

create index if not exists posts_workspace_published_idx
  on public.posts (workspace_id, published_at desc);
create index if not exists posts_topic_id_idx on public.posts (topic_id);

-- ----------------------------------------------------------------------------
-- activities — autonomous engine event log. Mirrors the existing IActivity type.
-- The domain field `timestamp` is stored as `event_at` (avoids the SQL keyword).
-- ----------------------------------------------------------------------------
create table if not exists public.activities (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  event_at      timestamptz not null default now(),
  event         text not null,
  topic_title   text,
  topic_url     text,
  score         double precision,
  reason        text,
  post_id       uuid,
  metadata      jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists activities_workspace_event_at_idx
  on public.activities (workspace_id, event_at desc);

-- ----------------------------------------------------------------------------
-- agent_state — DECISION: workspace-owned.
--
-- The autonomous agent's processing lock, run timestamps and counters describe
-- a *single workspace's* autonomous operation. Sociq will make autopilot
-- configurable per workspace, so this state is scoped to workspace_id (unique).
-- Each workspace runs independently; the per-workspace `is_processing` +
-- `updated_at` provide a stale-lock guard scoped to that tenant. No global
-- infrastructure lock is required because workspaces do not share a run.
-- ----------------------------------------------------------------------------
create table if not exists public.agent_state (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null unique references public.workspaces (id) on delete cascade,
  agent_name           text not null default 'Byte',
  is_processing        boolean not null default false,
  last_run_at          timestamptz,
  last_discovery_at    timestamptz,
  last_publication_at  timestamptz,
  topics_discovered    integer not null default 0,
  topics_rejected      integer not null default 0,
  topics_queued        integer not null default 0,
  posts_published      integer not null default 0,
  duplicates_avoided   integer not null default 0,
  updated_at           timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- updated_at maintenance trigger (shared).
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists set_workspaces_updated_at on public.workspaces;
create trigger set_workspaces_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();

drop trigger if exists set_workspace_members_updated_at on public.workspace_members;
create trigger set_workspace_members_updated_at
  before update on public.workspace_members
  for each row execute function public.set_updated_at();

drop trigger if exists set_topics_updated_at on public.topics;
create trigger set_topics_updated_at
  before update on public.topics
  for each row execute function public.set_updated_at();
