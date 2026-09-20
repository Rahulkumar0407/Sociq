-- ============================================================================
-- Migration 0008: Social Accounts & Channel Targets (Phase 4)
--
-- Adds public.social_accounts table for storing connected platform credentials
-- with encrypted tokens and multi-tenant Row-Level Security.
-- ============================================================================

-- 1. Create public.social_accounts table
create table if not exists public.social_accounts (
  id                      uuid primary key default gen_random_uuid(),
  workspace_id            uuid not null references public.workspaces(id) on delete cascade,
  platform                text not null check (platform in ('linkedin', 'x', 'instagram')),
  account_id              text not null,
  account_name            text not null,
  username                text,
  avatar_url              text,
  status                  text not null default 'connected' check (
    status in ('connected', 'disconnected', 'expired', 'error', 'attention_required')
  ),
  scopes                  text[],
  encrypted_access_token  text not null,
  encrypted_refresh_token text,
  token_expires_at        timestamptz,
  is_active               boolean not null default true,
  publishing_supported    boolean not null default true,
  metadata                jsonb,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint social_accounts_workspace_platform_account_unique unique (workspace_id, platform, account_id)
);

-- 2. Performance indexes
create index if not exists social_accounts_workspace_platform_idx
  on public.social_accounts (workspace_id, platform);

create index if not exists social_accounts_status_idx
  on public.social_accounts (status);

-- 3. Extend publications with external_url for canonical links
alter table public.publications
  add column if not exists external_url text;

-- 4. Row-Level Security for social_accounts
alter table public.social_accounts enable row level security;

-- Workspace members can view social accounts for their workspace
drop policy if exists social_accounts_select on public.social_accounts;
create policy social_accounts_select on public.social_accounts
  for select
  using (public.is_workspace_member(workspace_id));

-- Workspace admins/editors can manage social accounts for their workspace
drop policy if exists social_accounts_write on public.social_accounts;
create policy social_accounts_write on public.social_accounts
  for all
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

-- Service role bypasses RLS for background publish workers
