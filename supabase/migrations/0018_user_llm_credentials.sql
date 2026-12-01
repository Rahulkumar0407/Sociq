-- Per-user, per-workspace LLM provider credentials.
-- The application stores only AES-GCM ciphertext in encrypted_api_key.

create table if not exists public.user_llm_credentials (
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  provider text not null check (provider in ('groq', 'gemini')),
  encrypted_api_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, workspace_id, provider)
);

create index if not exists user_llm_credentials_workspace_idx
  on public.user_llm_credentials (workspace_id, provider);

drop trigger if exists set_user_llm_credentials_updated_at
  on public.user_llm_credentials;
create trigger set_user_llm_credentials_updated_at
  before update on public.user_llm_credentials
  for each row execute function public.set_updated_at();

alter table public.user_llm_credentials enable row level security;

grant select, insert, update, delete
  on public.user_llm_credentials to authenticated;
grant all on public.user_llm_credentials to service_role;
revoke all on public.user_llm_credentials from anon;

drop policy if exists user_llm_credentials_select_own
  on public.user_llm_credentials;
create policy user_llm_credentials_select_own on public.user_llm_credentials
  for select to authenticated
  using (
    user_id = auth.uid()
    and public.is_workspace_member(workspace_id)
  );

drop policy if exists user_llm_credentials_insert_own
  on public.user_llm_credentials;
create policy user_llm_credentials_insert_own on public.user_llm_credentials
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.workspace_role(workspace_id) in ('owner', 'admin', 'editor')
  );

drop policy if exists user_llm_credentials_update_own
  on public.user_llm_credentials;
create policy user_llm_credentials_update_own on public.user_llm_credentials
  for update to authenticated
  using (
    user_id = auth.uid()
    and public.workspace_role(workspace_id) in ('owner', 'admin', 'editor')
  )
  with check (
    user_id = auth.uid()
    and public.workspace_role(workspace_id) in ('owner', 'admin', 'editor')
  );

drop policy if exists user_llm_credentials_delete_own
  on public.user_llm_credentials;
create policy user_llm_credentials_delete_own on public.user_llm_credentials
  for delete to authenticated
  using (
    user_id = auth.uid()
    and public.workspace_role(workspace_id) in ('owner', 'admin', 'editor')
  );

comment on table public.user_llm_credentials is
  'AES-GCM encrypted per-user provider credentials scoped to a workspace; plaintext is never persisted.';
