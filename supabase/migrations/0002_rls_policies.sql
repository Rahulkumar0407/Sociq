-- ============================================================================
-- Sociq — 0002_rls_policies
-- Row Level Security. Tenant isolation is enforced by Postgres, not just app
-- code. Authorization is derived from auth.uid() -> workspace_members -> row.
--
-- The service-role key (used only by server-side background jobs) bypasses RLS
-- by design; every server call still passes an explicit workspace_id.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Membership helper functions.
-- SECURITY DEFINER + a pinned search_path lets policies query membership
-- without triggering recursive RLS evaluation on workspace_members itself.
-- ----------------------------------------------------------------------------
create or replace function public.is_workspace_member(target_workspace uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = target_workspace
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.workspace_role(target_workspace uuid)
returns text
language sql
security definer
stable
set search_path = public
as $$
  select m.role
  from public.workspace_members m
  where m.workspace_id = target_workspace
    and m.user_id = auth.uid()
  limit 1;
$$;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.workspace_role(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.workspace_role(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Enable RLS on every user/workspace-owned table.
-- ----------------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.topics            enable row level security;
alter table public.posts             enable row level security;
alter table public.activities        enable row level security;
alter table public.agent_state       enable row level security;

-- ----------------------------------------------------------------------------
-- profiles: a user may read/update only their own profile.
-- ----------------------------------------------------------------------------
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid());

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ----------------------------------------------------------------------------
-- workspaces: members read; owners create; owners/admins update; owners delete.
-- ----------------------------------------------------------------------------
drop policy if exists workspaces_select_member on public.workspaces;
create policy workspaces_select_member on public.workspaces
  for select to authenticated
  using (public.is_workspace_member(id));

drop policy if exists workspaces_insert_owner on public.workspaces;
create policy workspaces_insert_owner on public.workspaces
  for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists workspaces_update_admin on public.workspaces;
create policy workspaces_update_admin on public.workspaces
  for update to authenticated
  using (public.workspace_role(id) in ('owner', 'admin'))
  with check (public.workspace_role(id) in ('owner', 'admin'));

drop policy if exists workspaces_delete_owner on public.workspaces;
create policy workspaces_delete_owner on public.workspaces
  for delete to authenticated
  using (owner_id = auth.uid());

-- ----------------------------------------------------------------------------
-- workspace_members: members read co-members; owners/admins manage members.
-- The very first (owner) membership is created server-side via the service
-- role, which bypasses RLS — this resolves the bootstrap chicken-and-egg.
-- ----------------------------------------------------------------------------
drop policy if exists workspace_members_select_member on public.workspace_members;
create policy workspace_members_select_member on public.workspace_members
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists workspace_members_insert_admin on public.workspace_members;
create policy workspace_members_insert_admin on public.workspace_members
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin'));

drop policy if exists workspace_members_update_admin on public.workspace_members;
create policy workspace_members_update_admin on public.workspace_members
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin'));

drop policy if exists workspace_members_delete_admin on public.workspace_members;
create policy workspace_members_delete_admin on public.workspace_members
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- ----------------------------------------------------------------------------
-- Content tables (topics / posts / activities):
--   SELECT  -> any member
--   INSERT  -> editor / admin / owner  (viewers are read-only)
--   UPDATE  -> editor / admin / owner
--   DELETE  -> admin / owner
-- ----------------------------------------------------------------------------

-- topics
drop policy if exists topics_select_member on public.topics;
create policy topics_select_member on public.topics
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists topics_insert_editor on public.topics;
create policy topics_insert_editor on public.topics
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists topics_update_editor on public.topics;
create policy topics_update_editor on public.topics
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists topics_delete_admin on public.topics;
create policy topics_delete_admin on public.topics
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- posts
drop policy if exists posts_select_member on public.posts;
create policy posts_select_member on public.posts
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists posts_insert_editor on public.posts;
create policy posts_insert_editor on public.posts
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists posts_update_editor on public.posts;
create policy posts_update_editor on public.posts
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists posts_delete_admin on public.posts;
create policy posts_delete_admin on public.posts
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- activities
drop policy if exists activities_select_member on public.activities;
create policy activities_select_member on public.activities
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists activities_insert_editor on public.activities;
create policy activities_insert_editor on public.activities
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists activities_update_editor on public.activities;
create policy activities_update_editor on public.activities
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists activities_delete_admin on public.activities;
create policy activities_delete_admin on public.activities
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- ----------------------------------------------------------------------------
-- agent_state: members read; owners/admins manage. The autonomous agent writes
-- via the service role (RLS bypass) and always passes an explicit workspace_id.
-- ----------------------------------------------------------------------------
drop policy if exists agent_state_select_member on public.agent_state;
create policy agent_state_select_member on public.agent_state
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists agent_state_insert_admin on public.agent_state;
create policy agent_state_insert_admin on public.agent_state
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin'));

drop policy if exists agent_state_update_admin on public.agent_state;
create policy agent_state_update_admin on public.agent_state
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin'));
