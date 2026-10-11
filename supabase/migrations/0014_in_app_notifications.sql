-- ============================================================================
-- Sociq — 0014_in_app_notifications
-- Persistent in-app notifications with workspace tenancy, idempotency,
-- and Row Level Security.
-- ============================================================================

create table if not exists public.in_app_notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  title text not null,
  message text not null,
  publication_id uuid references public.publications(id) on delete set null,
  content_id uuid references public.contents(id) on delete set null,
  action_url text,
  is_read boolean not null default false,
  read_at timestamptz,
  idempotency_key text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Workspace-scoped querying and ordering
create index if not exists in_app_notifications_workspace_idx
  on public.in_app_notifications(workspace_id, created_at desc);

-- Fast unread count index
create index if not exists in_app_notifications_unread_idx
  on public.in_app_notifications(workspace_id, is_read)
  where is_read = false;

-- Idempotency deduplication per workspace
create unique index if not exists in_app_notifications_idempotency_idx
  on public.in_app_notifications(workspace_id, idempotency_key)
  where idempotency_key is not null;

-- ----------------------------------------------------------------------------
-- Row Level Security
-- Authenticated users can only read and update notifications belonging to
-- workspaces they are members of (and specifically to them if user_id is set).
-- ----------------------------------------------------------------------------
alter table public.in_app_notifications enable row level security;

drop policy if exists in_app_notifications_select on public.in_app_notifications;
create policy in_app_notifications_select on public.in_app_notifications
  for select to authenticated
  using (
    public.is_workspace_member(workspace_id)
    and (user_id is null or user_id = auth.uid())
  );

drop policy if exists in_app_notifications_update on public.in_app_notifications;
create policy in_app_notifications_update on public.in_app_notifications
  for update to authenticated
  using (
    public.is_workspace_member(workspace_id)
    and (user_id is null or user_id = auth.uid())
  )
  with check (
    public.is_workspace_member(workspace_id)
    and (user_id is null or user_id = auth.uid())
  );

drop policy if exists in_app_notifications_insert on public.in_app_notifications;
create policy in_app_notifications_insert on public.in_app_notifications
  for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id)
  );
