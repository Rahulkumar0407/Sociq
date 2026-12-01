-- ============================================================================
-- Sociq — 0015_shared_trending_cache
-- System-wide shared trending topic cache, keyed by canonical interest
-- combination + discovery dimensions + IST batch date. The service can reuse
-- an earlier date's row while its source evidence remains within its TTL.
--
-- !! NOT APPLIED AUTOMATICALLY. An agent must never run this. Apply it
-- !! manually with `supabase db push` or the SQL editor, then verify with the
-- !! queries in section 6.
--
-- Written idempotently (`if not exists` everywhere) because migration 0014
-- may or may not be applied in a given environment.
--
-- DESIGN NOTES
-- ------------
-- * There is deliberately NO workspace_id / user_id column. A batch is shared,
--   so a tenant column would make the logical key meaningless and would invite
--   a future change that quietly re-splits the cache per tenant.
-- * The stored row key is (batch_date, interest_fingerprint, taxonomy_version,
--   discovery_language, discovery_region) and is enforced by a UNIQUE index.
--   `createTrendingBatch` relies on that constraint to converge concurrent
--   cold-cache requests onto one row.
-- * Shared ranking uses platform discovery credentials, Groq then Gemini,
--   exactly once per built batch. `llm_ranking_calls` records the cost boundary.
--   Ranking is evidence-only; user-specific writing uses separate credentials.
-- * Discovery is persona-free. Personalisation happens afterwards, per
--   workspace, on the existing workspace-owned `topics` rows.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Table
-- ----------------------------------------------------------------------------
create table if not exists public.trending_batches (
  id                     uuid primary key default gen_random_uuid(),

  -- IST calendar date the batch belongs to ("YYYY-MM-DD").
  batch_date             date not null,

  -- sha256 over the sorted canonical interest ids + discovery dimensions.
  -- Never contains a user id, name, email or any other personal field.
  interest_fingerprint   text not null,

  -- Canonical, sorted, de-duplicated interest ids (e.g. {ai-llms, open-source}).
  canonical_interest_ids text[] not null default '{}',

  -- Bumped when canonicalisation changes meaning, to invalidate old batches.
  taxonomy_version       integer not null default 1,

  -- Dimensions that genuinely change which sources are queried. Constant today
  -- (all sources are English/global) but carried in the key so a future
  -- locale-aware source set changes the key instead of serving the wrong batch.
  discovery_language     text not null default 'en',
  discovery_region       text not null default 'global',

  status                 text not null default 'pending'
                         check (status in ('pending','running','ready','failed')),

  -- Ranked candidates with scores and the public evidence behind them.
  candidates             jsonb not null default '[]'::jsonb,

  -- Per-source fetch outcome, item counts, dedupe counts, source timestamps
  -- and failure classes. No URLs, prompts or credentials.
  source_evidence        jsonb not null default '{}'::jsonb,

  -- Number of shared ranking model calls. Persisted for cost auditing.
  llm_ranking_calls      integer not null default 0,

  attempt_count          integer not null default 0,
  max_attempts           integer not null default 3,
  last_error             text,
  -- Backoff gate for retrying a failed batch. NULL means "due now".
  next_attempt_at        timestamptz,

  -- Lease for the worker currently building this batch.
  locked_at              timestamptz,
  locked_by              text,
  lease_expires_at       timestamptz,

  started_at             timestamptz,
  completed_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Logical key constraint
--
-- This is the single most important object in this migration: it is what makes
-- "refresh once per distinct combination per IST date" true even when two
-- workspaces with identical interests are processed at the same instant.
-- ----------------------------------------------------------------------------
create unique index if not exists trending_batches_logical_key_unique
  on public.trending_batches (
    batch_date,
    interest_fingerprint,
    taxonomy_version,
    discovery_language,
    discovery_region
  );

-- Claim/refresh path: due work for one date, ordered by date.
create index if not exists trending_batches_due_idx
  on public.trending_batches (status, batch_date, next_attempt_at)
  where status in ('pending', 'failed');

-- Stale-fallback lookups ("most recent ready batch before today").
create index if not exists trending_batches_ready_lookup_idx
  on public.trending_batches (
    interest_fingerprint,
    taxonomy_version,
    discovery_language,
    discovery_region,
    batch_date desc
  )
  where status = 'ready';

-- Retention sweep.
create index if not exists trending_batches_retention_idx
  on public.trending_batches (batch_date);

-- ----------------------------------------------------------------------------
-- 3. updated_at maintenance (mirrors the existing topics/agent_state triggers)
-- ----------------------------------------------------------------------------
drop trigger if exists set_trending_batches_updated_at on public.trending_batches;
create trigger set_trending_batches_updated_at
  before update on public.trending_batches
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Row Level Security
--
-- The table is shared and holds no personal data, so ANY authenticated user may
-- read a READY batch — the data is public source URLs, titles and scores.
--
-- Writes are service-role only, which means scheduled refreshes go through the
-- privileged client and normal users cannot poison the cache for everyone else.
-- No insert/update/delete policy is created for authenticated users, so those
-- operations are denied by RLS.
-- ----------------------------------------------------------------------------
alter table public.trending_batches enable row level security;

drop policy if exists trending_batches_select_ready on public.trending_batches;
create policy trending_batches_select_ready on public.trending_batches
  for select to authenticated
  using (status = 'ready');

-- ----------------------------------------------------------------------------
-- 5. Atomic claim
--
-- Same shape as `claim_automation_jobs` (0012 §7): a single UPDATE ... RETURNING
-- whose CTE holds row locks for the whole statement, so two concurrent workers
-- can never select the same batch.
--
-- General scheduled-queue due predicate:
--   * pending                          -> never attempted yet
--   * failed and attempts remain and backoff has elapsed
--   * running with a stale lease       -> a crashed worker's abandoned batch
--
-- On-demand cold-cache requests use the exact-key claim added in migration
-- 0019, including expired-ready rows and lease fencing.
--
-- STALE_AFTER: keep in step with STALE_TRENDING_BATCH_LOCK_MS in
-- lib/db/backend.ts. A batch does one bounded discovery + ranking pass, so ten
-- minutes is generous; a false reclaim is what duplicates work.
-- ----------------------------------------------------------------------------
create or replace function public.claim_trending_batches(
  p_worker_id text,
  p_batch_size integer default 5,
  p_batch_date date default null,
  p_stale_after_seconds integer default 600
)
returns setof public.trending_batches
language plpgsql
security definer
as $$
declare
  v_now timestamptz := now();
  v_stale_before timestamptz := now() - make_interval(secs => p_stale_after_seconds);
begin
  return query
  with due_batches as (
    select id
    from public.trending_batches
    where (
          (status = 'pending')
          or (
            status = 'failed'
            and attempt_count < max_attempts
            and (next_attempt_at is null or next_attempt_at <= v_now)
          )
          or (
            status = 'running'
            and locked_at is not null
            and locked_at < v_stale_before
          )
        )
      and (p_batch_date is null or batch_date = p_batch_date)
    order by batch_date asc
    limit greatest(1, least(p_batch_size, 50))
    -- Row locks held for the whole statement: two concurrent callers can never
    -- select the same row, so exactly one worker claims a given batch.
    for update skip locked
  )
  update public.trending_batches b
  set
    status = 'running',
    locked_at = v_now,
    locked_by = p_worker_id,
    lease_expires_at = v_now + make_interval(secs => p_stale_after_seconds),
    started_at = coalesce(b.started_at, v_now),
    attempt_count = b.attempt_count + 1,
    next_attempt_at = null,
    updated_at = v_now
  from due_batches
  where b.id = due_batches.id
  returning b.*;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. VERIFICATION
--
-- Run these after applying.
-- ----------------------------------------------------------------------------
-- -- a. The logical key is enforced (expect exactly one row):
-- select indexname from pg_indexes where indexname = 'trending_batches_logical_key_unique';
--
-- -- b. The claim RPC accepts its parameters (expect 0 rows on a clean system):
-- select * from public.claim_trending_batches('verify-probe', 1, null, 600);
--
-- -- c. The RPC signature matches the client (expect the 4 named params):
-- select proname, pg_get_function_arguments(oid)
--   from pg_proc where proname = 'claim_trending_batches';
--
-- -- d. Inserts cannot be made by an authenticated user (expect a row):
-- select policyname, cmd from pg_policies where tablename = 'trending_batches';
--
-- -- e. No personal fields leaked into the shared table (expect 0 rows):
-- select column_name from information_schema.columns
--  where table_name = 'trending_batches'
--    and column_name in ('workspace_id','user_id','persona','owner_id');
--
-- -- f. A completed batch is never regenerated — insert one, run the claim RPC,
-- --    and confirm a 'ready' row is not returned.