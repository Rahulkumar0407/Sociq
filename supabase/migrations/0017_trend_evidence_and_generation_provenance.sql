-- ============================================================================
-- Sociq — 0017_trend_evidence_and_generation_provenance
--
-- Two nullable JSONB columns, nothing else:
--
--   topics.trend_evidence
--     The evidence-backed acceptance record for a discovered candidate:
--     per-source timestamps, activity signals, freshness, relevance and the
--     pass/fail result of every trend gate. Written by
--     lib/trending/evidence.ts at selection time.
--
--   posts.generation_provenance
--     Which path wrote a post (model / deterministic / user / unknown), the
--     provider+model when a model served, and whether that exact text passed
--     validation (with its SHA-256). Written by the agent pipeline.
--
-- !! NOT APPLIED AUTOMATICALLY. An agent must never run this. Apply it
-- !! manually with `supabase db push` or the SQL editor.
--
-- The application probes for these columns at runtime and omits them when
-- absent (see SupabaseBackend.supportsTrendEvidenceColumn /
-- supportsGenerationProvenanceColumn), so deploying this code before applying
-- the migration does not break discovery or post writes; the evidence is then
-- recorded only in activity metadata.
--
-- No RLS policy changes: the columns inherit the existing table policies.
-- No backfill: historical rows stay NULL, which the application reads as
-- "unknown" origin — never retroactively relabelled as model-generated.
--
-- Idempotent (`if not exists`) because migration 0016 may or may not be
-- applied in a given environment.
-- ============================================================================

alter table public.topics
  add column if not exists trend_evidence jsonb;

alter table public.posts
  add column if not exists generation_provenance jsonb;

comment on column public.topics.trend_evidence is
  'Evidence-backed trend acceptance: per-source timestamps/activity, freshness, relevance, per-gate pass/fail. NULL for legacy/undiscovered rows.';

comment on column public.posts.generation_provenance is
  'Generation origin (model|deterministic|user|user-edit|unknown), provider/model, and final-validation result with text SHA-256. NULL for legacy rows (read as unknown).';
