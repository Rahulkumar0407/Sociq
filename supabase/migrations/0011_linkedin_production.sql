-- ============================================================================
-- Migration 0011: LinkedIn production publishing fields
--
-- Adds first-class columns for idempotent, observable LinkedIn publishing.
-- Application code treats `metadata` as the forward-compatible store until
-- this migration is applied manually (NEVER auto-applied by agents).
--
-- Manual apply: supabase db push  (run by a human, never by the agent)
-- ============================================================================

-- 1. Publication operation + observability columns
alter table public.publications
  add column if not exists operation_id text,
  add column if not exists started_at timestamptz,
  add column if not exists next_retry_at timestamptz,
  add column if not exists last_error_code text,
  add column if not exists last_error_message text,
  add column if not exists publish_latency_ms integer,
  add column if not exists model_used text,
  add column if not exists external_post_urn text,
  add column if not exists permalink text;

-- 2. Unique operation guard: the same logical post can never be recorded twice
create unique index if not exists publications_workspace_operation_unique
  on public.publications (workspace_id, operation_id)
  where operation_id is not null;

-- 3. Retry polling index
create index if not exists publications_workspace_next_retry_idx
  on public.publications (workspace_id, status, next_retry_at);

-- 4. Extend the lifecycle check to include the reconciling state
alter table public.publications
  drop constraint if exists publications_status_check;

alter table public.publications
  add constraint publications_status_check check (
    status in (
      'draft',
      'approved',
      'scheduled',
      'ready_to_publish',
      'user_published',
      'api_published',
      'missed',
      'cancelled',
      'reconciling',
      -- Legacy aliases for backwards-compatibility:
      'queued',
      'publishing',
      'published',
      'failed'
    )
  );

-- 5. Social account author identity is stored in metadata.authorUrn
-- (no schema change required; documented here for operators).
-- Example: {"authorUrn": "urn:li:person:<sub>", ...}
