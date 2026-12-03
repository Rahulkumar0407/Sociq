-- ============================================================================
-- SOCIQ — 0032 durable OAuth state nonces for replay-safe serverless callbacks
-- ============================================================================

create table if not exists public.oauth_state_nonces (
  nonce uuid primary key,
  user_id uuid not null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null check (platform in ('linkedin', 'instagram', 'x')),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_oauth_state_nonces_expires
  on public.oauth_state_nonces (expires_at)
  where consumed_at is null;

alter table public.oauth_state_nonces enable row level security;
revoke all on public.oauth_state_nonces from public, anon, authenticated;
grant select, insert, update, delete on public.oauth_state_nonces to service_role;

create or replace function public.consume_oauth_state_nonce(
  p_nonce uuid,
  p_user_id uuid,
  p_workspace_id uuid,
  p_platform text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_consumed uuid;
begin
  -- Opportunistically prune expired nonces
  delete from public.oauth_state_nonces
  where expires_at < now() - interval '1 hour';

  update public.oauth_state_nonces
  set consumed_at = now()
  where nonce = p_nonce
    and user_id = p_user_id
    and workspace_id = p_workspace_id
    and platform = p_platform
    and consumed_at is null
    and expires_at > now()
  returning nonce into v_consumed;

  return v_consumed is not null;
end;
$$;

revoke all on function public.consume_oauth_state_nonce(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.consume_oauth_state_nonce(uuid, uuid, uuid, text) to service_role;
