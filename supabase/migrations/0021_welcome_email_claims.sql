-- ============================================================================
-- Sociq — 0021_welcome_email_claims
-- Durable, tenant-scoped first-welcome state and exactly-once claim.
--
-- Why: migration 0003 provisions profiles from the auth.users insert trigger,
-- so `isNewUser` in lib/auth/provisioning.ts is false on the first real
-- callback. Eligibility therefore uses auth.users.created_at vs a fixed
-- rollout cutoff; the durable row below freezes that decision and makes the
-- welcome send exactly-once across instances, callbacks and restarts.
--
-- Numbering note: 0015-0020 are reserved for separate in-flight work that is
-- intentionally NOT part of this email release; gaps are harmless to Supabase.
-- ============================================================================

create table if not exists public.email_welcome_claims (
  -- One durable decision per auth user; same id as auth.users.id / profiles.id.
  user_id uuid primary key references public.profiles(id) on delete cascade,
  -- Tenant scope for every read/write in application code.
  workspace_id uuid not null references public.workspaces(id) on delete cascade,

  -- Stable provider idempotency key (UUID) sent to Brevo
  idempotency_key uuid not null,

  -- pending: provider submission claimed / retryable failure
  -- sent: provider accepted (HTTP 201); NOT proof of inbox delivery
  -- exhausted: bounded retry attempts used up
  -- not_eligible: legacy account; frozen so later callbacks cannot flip it
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'exhausted', 'not_eligible')),

  -- Frozen first-evaluation decision. Never re-evaluate a legacy account.
  eligible boolean not null default false,
  rollout_cutoff timestamptz,
  evaluated_at timestamptz not null default now(),

  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  -- Doubles as the short in-flight claim lease and as retry backoff deadline.
  next_retry_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Retry worker / diagnostics: only rows actually awaiting a retry.
create index if not exists email_welcome_claims_retry_idx
  on public.email_welcome_claims (next_retry_at)
  where status = 'pending';

-- Workspace-scoped administration/diagnostics.
create index if not exists email_welcome_claims_workspace_idx
  on public.email_welcome_claims (workspace_id, created_at desc);

-- ----------------------------------------------------------------------------
-- Security. RLS enabled with NO policies: anon/authenticated are denied every
-- operation. The application reaches this table only through the privileged
-- service-role client (lib/supabase/service.ts via lib/db/connect.ts), which
-- bypasses RLS; application code still supplies an explicit workspace_id.
-- ----------------------------------------------------------------------------
alter table public.email_welcome_claims enable row level security;
revoke all on public.email_welcome_claims from anon, authenticated;

-- Rollout: apply BEFORE enabling EMAIL_DELIVERY_ENABLED in a multi-instance
-- deployment. In production a missing/inaccessible table is a hard failure:
-- SupabaseBackend throws and no welcome email is sent.
