-- ============================================================================
-- 0013_contents_needs_review.sql
--
-- Provider Resilience V2.1 P0 — release safety.
--
-- The final publishability gate persists blocked generations with
-- `contents.status = 'needs-review'` (see lib/content/generator.ts), but the
-- original 0004 check constraint only allows
-- ('draft','generating','ready','scheduled','publishing','published',
--  'failed','archived'). On a database without this migration the blocked
-- write fails with `contents_status_check` violation and the block is
-- recorded as a generic generation failure instead of a review-required
-- draft with its blocking reason.
--
-- !! NOT APPLIED AUTOMATICALLY. An agent must never run this. Apply it
-- !! manually with `supabase db push` or the SQL editor, then verify with
-- !! `npx tsx scripts/verify-blocked-content-safety.ts`.
--
-- Idempotent: safe to re-run.
-- ============================================================================

alter table public.contents
  drop constraint if exists contents_status_check;

alter table public.contents
  add constraint contents_status_check check (
    status in (
      'draft',
      'generating',
      'ready',
      'needs-review',
      'scheduled',
      'publishing',
      'published',
      'failed',
      'archived'
    )
  );

-- ----------------------------------------------------------------------------
-- VERIFICATION (run after applying; expect 1 row, 'needs-review' allowed)
-- ----------------------------------------------------------------------------
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conname = 'contents_status_check';
