-- ============================================================================
-- SOCIQ — 0035 topic deduplication race fix (manual apply only)
--
-- Concurrent autonomous cycles (e.g. duplicate midnight sweeps, or a prep
-- cycle racing a discovery cycle for the same workspace) could both pass the
-- application-level duplicate check (lib/agent/memory.ts isDuplicateTopic)
-- and then both INSERT the same discovered topic. The hash indexes from
-- 0001_init_schema are NON-unique:
--   topics_workspace_url_hash_idx   on (workspace_id, url_hash)
--   topics_workspace_title_hash_idx on (workspace_id, title_hash)
-- so Postgres allowed one row per racing caller, producing duplicate
-- topics (and downstream duplicate generation/publications).
--
-- This migration makes (workspace_id, url_hash) unique at the database
-- level so the race collapses to a single row; SupabaseBackend.saveTopic
-- treats the resulting unique-violation (23505) as idempotent reuse and
-- returns the winning row.
--
-- MANUAL APPLY ONLY — do not apply automatically from app code.
--   Supabase CLI:  supabase migration up
--                  (or, if 0035 is past the CLI's applied set:
--                   supabase db push)
--   Dashboard:     paste this whole file into the SQL editor and run it
--                  once, as a single batch, with a database backup taken
--                  first.
--
-- Prerequisites / preflight (run before applying in production):
--   1. Migrations 0001..0034 applied (this file assumes the 0001 topics
--      table exists: id uuid PK, workspace_id uuid NOT NULL, url_hash text
--      NOT NULL, title_hash text NOT NULL, created_at timestamptz NOT NULL).
--   2. Take a backup / snapshot of public.topics.
--   3. Preview the rows step (a) will delete:
--        select workspace_id, url_hash, count(*)
--        from public.topics
--        where url_hash is not null and url_hash <> ''
--        group by workspace_id, url_hash
--        having count(*) > 1;
--   4. Note the FK impact of the deletes in step (a): rows referencing a
--      deleted duplicate are set to NULL by their ON DELETE SET NULL
--      actions — posts.topic_id (0001), content_ideas.source_topic_id
--      (0004), scheduled_slot_occurrences.idea_id (0023). Review those
--      tables if linkage to duplicate topics matters.
--   5. Deploy the matching application code (23505 idempotent reuse in
--      SupabaseBackend.saveTopic) together with this migration, or
--      immediately after it; pre-migration code will surface the
--      unique-violation as an error instead of reusing the existing row.
--
-- title_hash is deliberately NOT made unique and NOT deduped here:
-- generateTitleHash (lib/agent/deduplication.ts) is sha256 over the
-- title's lowercase alphanumeric-only normalization, with no URL or
-- source component. Genuinely distinct stories at distinct URLs can
-- legitimately share a normalized title (syndicated/wire copy with the
-- same headline, generic or paginated headlines, updated headlines, and
-- symbol-only/empty titles which all hash to sha256("")). Title-only
-- uniqueness would reject those distinct stories. The existing non-unique
-- topics_workspace_title_hash_idx (0001) is left unchanged, as is the
-- non-unique topics_workspace_url_hash_idx.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- (a) Delete duplicate topics, keeping the earliest row per
--     (workspace_id, url_hash). Ties on created_at break by id so the
--     keeper is deterministic. Empty-string url_hash rows are excluded
--     (generateUrlHash always returns a 64-char hex digest, so '' can only
--     come from manual/updateTopic writes and must not be collapsed).
-- ----------------------------------------------------------------------------
delete from public.topics as t
using (
  select
    id,
    row_number() over (
      partition by workspace_id, url_hash
      order by created_at asc, id asc
    ) as rn
  from public.topics
  where url_hash is not null
    and url_hash <> ''
) as ranked
where t.id = ranked.id
  and ranked.rn > 1;

-- ----------------------------------------------------------------------------
-- (b) Enforce one topic per (workspace_id, url_hash) at the database level.
--     Partial predicate mirrors step (a) so '' hashes stay unconstrained.
-- ----------------------------------------------------------------------------
create unique index if not exists topics_workspace_url_hash_uidx
  on public.topics (workspace_id, url_hash)
  where url_hash is not null
    and url_hash <> '';

-- (c) title_hash: NO unique index and NO title-only dedupe — see header.
--     Existing topics_workspace_title_hash_idx (0001) remains non-unique.
