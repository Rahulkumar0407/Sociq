alter table public.agent_state
  add column if not exists ai_provider_blocked boolean not null default false,
  add column if not exists ai_provider_block_reason text,
  add column if not exists ai_provider_block_until timestamptz;