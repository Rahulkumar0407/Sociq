-- ============================================================================
-- Sociq — 0016_email_deliveries
-- Durable transactional-email delivery ledger.
--
-- Prepared for manual application. Agents MUST NOT run this migration.
--
-- Purpose:
--   * one durable idempotency boundary per notification (primary key is the
--     application-computed idempotency key, not a random id);
--   * retry bookkeeping for provider failures;
--   * service-role-only recipient data with NO user-facing policies.
-- ============================================================================

create table if not exists public.email_deliveries (
  idempotency_key text primary key,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  event_type text not null,
  recipient_email text not null,
  recipient_name text,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text,
  provider_message_id text,
  next_retry_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Retry sweep: due failures and abandoned pending claims.
create index if not exists email_deliveries_retry_idx
  on public.email_deliveries(status, next_retry_at);

-- Workspace audit/history reads (service-role only).
create index if not exists email_deliveries_workspace_idx
  on public.email_deliveries(workspace_id, created_at desc);

-- ----------------------------------------------------------------------------
-- Row Level Security
--
-- RLS is enabled with NO policies on purpose. Only the service role (which
-- bypasses RLS) may read or write this table. Users must never be able to read
-- another recipient's address, payload or delivery errors.
-- ----------------------------------------------------------------------------
alter table public.email_deliveries enable row level security;

comment on table public.email_deliveries is
  'Service-role-only transactional email ledger. RLS is enabled with no policies: users must never read other recipients'' addresses, payloads or errors.';
