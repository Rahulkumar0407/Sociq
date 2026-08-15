-- ============================================================================
-- Sociq — 0003_user_provisioning
-- Idempotent, atomic user provisioning at the database layer.
--
-- When Supabase Auth inserts a new auth.users row, this trigger creates:
--   1. the profile
--   2. a default workspace ("<Name>'s Workspace" or "Personal Workspace")
--   3. an owner membership
--   4. the workspace's agent_state row
--
-- Idempotency is guaranteed by primary keys and unique constraints
-- (profiles.id, workspaces.slug, workspace_members(workspace_id,user_id),
-- agent_state.workspace_id) combined with ON CONFLICT DO NOTHING.
--
-- NOTE: The application also performs the same provisioning idempotently via
-- the service-role client (see lib/auth/provisioning.ts) so the platform works
-- even if this trigger has not been installed. Because the app checks for an
-- existing membership first, the two mechanisms never create duplicates.
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
  label        text;
  ws_slug      text;
  ws_id        uuid;
  existing_ws  uuid;
begin
  display_name := nullif(trim(coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    ''
  )), '');

  -- 1. profile
  insert into public.profiles (id, email, name, avatar_url)
  values (
    new.id,
    new.email,
    display_name,
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;

  -- If the user already owns a workspace, do nothing further (idempotent).
  select id into existing_ws
  from public.workspaces
  where owner_id = new.id
  limit 1;
  if existing_ws is not null then
    return new;
  end if;

  -- 2. default workspace (deterministic slug keyed to the user id)
  label := regexp_replace(
    lower(coalesce(display_name, split_part(new.email, '@', 1), 'personal')),
    '[^a-z0-9]+', '-', 'g'
  );
  label := trim(both '-' from label);
  if label = '' then
    label := 'personal';
  end if;
  ws_slug := label || '-workspace-' || substring(new.id::text, 1, 8);

  insert into public.workspaces (name, slug, owner_id)
  values (
    case when display_name is not null
      then display_name || '''s Workspace'
      else 'Personal Workspace'
    end,
    ws_slug,
    new.id
  )
  on conflict (slug) do nothing
  returning id into ws_id;

  if ws_id is null then
    select id into ws_id from public.workspaces where slug = ws_slug;
  end if;

  -- 3. owner membership
  insert into public.workspace_members (workspace_id, user_id, role)
  values (ws_id, new.id, 'owner')
  on conflict (workspace_id, user_id) do nothing;

  -- 4. agent state for the workspace
  insert into public.agent_state (workspace_id, agent_name)
  values (ws_id, 'Byte')
  on conflict (workspace_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
