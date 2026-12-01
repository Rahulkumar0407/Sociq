-- ============================================================================
-- SOCIQ — 0020_persona_voice_profiles
-- Workspace-scoped voice profiles and explicitly approved writing examples.
--
-- MANUAL APPLY ONLY. This file is intentionally not applied by application
-- code or automation. Verify the target Supabase project before applying.
-- ============================================================================

create table if not exists public.persona_voice_profiles (
  workspace_id       uuid primary key references public.personas (workspace_id) on delete cascade,
  profile            jsonb not null,
  source_example_ids uuid[] not null,
  version            integer not null default 1 check (version = 1),
  generated_at       timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.persona_voice_examples (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.personas (workspace_id) on delete cascade,
  original_text     text not null check (char_length(original_text) between 40 and 5000),
  topic             text not null check (char_length(topic) between 2 and 200),
  angle             text not null check (char_length(angle) between 2 and 200),
  category          text not null check (char_length(category) between 2 and 80),
  approval_status   text not null default 'pending'
    check (approval_status in ('pending', 'approved')),
  source            text not null default 'user_submitted'
    check (source = 'user_submitted'),
  source_reference  text check (source_reference is null or char_length(source_reference) <= 500),
  approved_at       timestamptz,
  approved_by       uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (
    (approval_status = 'pending' and approved_at is null and approved_by is null)
    or (approval_status = 'approved' and approved_at is not null)
  )
);

create index if not exists persona_voice_examples_workspace_created_idx
  on public.persona_voice_examples (workspace_id, created_at desc);

create index if not exists persona_voice_examples_workspace_approved_idx
  on public.persona_voice_examples (workspace_id, approval_status, created_at desc);

drop trigger if exists set_persona_voice_examples_updated_at
  on public.persona_voice_examples;
create trigger set_persona_voice_examples_updated_at
  before update on public.persona_voice_examples
  for each row execute function public.set_updated_at();

drop trigger if exists set_persona_voice_profiles_updated_at
  on public.persona_voice_profiles;
create trigger set_persona_voice_profiles_updated_at
  before update on public.persona_voice_profiles
  for each row execute function public.set_updated_at();

create or replace function public.enforce_persona_voice_example_approval_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  approved_count integer;
begin
  if new.approval_status = 'approved'
    and (tg_op = 'INSERT' or old.approval_status <> 'approved') then
    perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text, 0));
    select count(*)
      into approved_count
      from public.persona_voice_examples
      where workspace_id = new.workspace_id
        and approval_status = 'approved'
        and id is distinct from new.id;
    if approved_count >= 5 then
      raise exception 'A persona can have at most 5 approved voice examples.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_persona_voice_example_approval_limit
  on public.persona_voice_examples;
create trigger enforce_persona_voice_example_approval_limit
  before insert or update of approval_status on public.persona_voice_examples
  for each row execute function public.enforce_persona_voice_example_approval_limit();

create or replace function public.invalidate_persona_voice_profile_for_example_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.approval_status = 'approved' then
      delete from public.persona_voice_profiles where workspace_id = old.workspace_id;
    end if;
    return old;
  end if;

  if old.approval_status = 'approved' or new.approval_status = 'approved' then
    delete from public.persona_voice_profiles where workspace_id = new.workspace_id;
  end if;
  return new;
end;
$$;

drop trigger if exists invalidate_persona_voice_profile_for_example_change
  on public.persona_voice_examples;
create trigger invalidate_persona_voice_profile_for_example_change
  after update or delete on public.persona_voice_examples
  for each row execute function public.invalidate_persona_voice_profile_for_example_change();

alter table public.persona_voice_profiles enable row level security;
alter table public.persona_voice_examples enable row level security;

drop policy if exists persona_voice_profiles_select_member on public.persona_voice_profiles;
create policy persona_voice_profiles_select_member on public.persona_voice_profiles
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists persona_voice_profiles_insert_editor on public.persona_voice_profiles;
create policy persona_voice_profiles_insert_editor on public.persona_voice_profiles
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists persona_voice_profiles_update_editor on public.persona_voice_profiles;
create policy persona_voice_profiles_update_editor on public.persona_voice_profiles
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists persona_voice_profiles_delete_editor on public.persona_voice_profiles;
create policy persona_voice_profiles_delete_editor on public.persona_voice_profiles
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists persona_voice_examples_select_member on public.persona_voice_examples;
create policy persona_voice_examples_select_member on public.persona_voice_examples
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists persona_voice_examples_insert_editor on public.persona_voice_examples;
create policy persona_voice_examples_insert_editor on public.persona_voice_examples
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists persona_voice_examples_update_editor on public.persona_voice_examples;
create policy persona_voice_examples_update_editor on public.persona_voice_examples
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists persona_voice_examples_delete_editor on public.persona_voice_examples;
create policy persona_voice_examples_delete_editor on public.persona_voice_examples
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));
