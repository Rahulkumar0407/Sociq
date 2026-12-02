-- ============================================================================
-- 0022_agent_state_automation_preferences.sql
--
-- Adds automation-preference columns to agent_state that the application
-- (lib/db/supabaseBackend.ts) already expects, and backfills them from the
-- most recent `autopilot_preferences_updated` activity row per workspace.
--
-- !! NOT APPLIED AUTOMATICALLY. Apply manually via SQL editor, then verify.
-- !! An agent must never run this.
--
-- Properties:
--   * Idempotent (`if not exists` everywhere; safe to rerun).
--   * Transactional (single BEGIN/COMMIT).
--   * Existing canonical (non-null) values are NEVER overwritten.
--   * Historical activity preferences take precedence over defaults.
--   * Publishing consent fails closed (defaults to false; never restored from
--     malformed or missing data).
--   * Malformed historical metadata is ignored field-by-field (safe casts).
--   * No workspace is silently switched to autonomous mode: automation_mode
--     is left untouched when already set; null defaults to 'manual'.
-- ============================================================================

BEGIN;

-- 1. Add columns (nullable; existing rows remain valid).
ALTER TABLE public.agent_state
  ADD COLUMN IF NOT EXISTS automation_mode text,
  ADD COLUMN IF NOT EXISTS automation_interval_minutes integer,
  ADD COLUMN IF NOT EXISTS daily_discovery_enabled boolean,
  ADD COLUMN IF NOT EXISTS daily_discovery_time text,
  ADD COLUMN IF NOT EXISTS auto_publish_enabled boolean,
  ADD COLUMN IF NOT EXISTS publishing_consent boolean,
  ADD COLUMN IF NOT EXISTS posting_time text,
  ADD COLUMN IF NOT EXISTS timezone text,
  ADD COLUMN IF NOT EXISTS posting_frequency text,
  ADD COLUMN IF NOT EXISTS next_automation_run_at timestamptz;

-- 2. Backfill from the latest autopilot_preferences_updated activity per
--    workspace. Only NULL columns are filled; canonical values are preserved.
DO $$
DECLARE
  r RECORD;
  v_meta jsonb;
  v_daily_discovery_enabled boolean;
  v_daily_discovery_time text;
  v_auto_publish_enabled boolean;
  v_publishing_consent boolean;
  v_posting_time text;
  v_timezone text;
  v_posting_frequency text;
  v_automation_mode text;
  v_automation_interval integer;
BEGIN
  FOR r IN
    SELECT DISTINCT ON (a.workspace_id)
           a.workspace_id,
           a.metadata
      FROM public.activities a
     WHERE a.event = 'autopilot_preferences_updated'
       AND a.metadata IS NOT NULL
     ORDER BY a.workspace_id, a.event_at DESC
  LOOP
    v_meta := r.metadata::jsonb;

    -- Safe boolean cast.
    v_daily_discovery_enabled := CASE
      WHEN v_meta->>'dailyDiscoveryEnabled' IN ('true','false')
        THEN (v_meta->>'dailyDiscoveryEnabled')::boolean
      ELSE NULL
    END;

    -- Safe HH:mm time cast.
    v_daily_discovery_time := CASE
      WHEN v_meta->>'dailyDiscoveryTime' ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
        THEN v_meta->>'dailyDiscoveryTime'
      ELSE NULL
    END;

    v_auto_publish_enabled := CASE
      WHEN v_meta->>'autoPublishEnabled' IN ('true','false')
        THEN (v_meta->>'autoPublishEnabled')::boolean
      ELSE NULL
    END;

    -- Publishing consent fails closed: only true if explicitly recorded true.
    v_publishing_consent := CASE
      WHEN v_meta->>'publishingConsent' = 'true' THEN true
      WHEN v_meta->>'publishingConsent' = 'false' THEN false
      ELSE NULL
    END;

    v_posting_time := CASE
      WHEN v_meta->>'postingTime' ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
        THEN v_meta->>'postingTime'
      ELSE NULL
    END;

    v_timezone := CASE
      WHEN v_meta->>'timezone' IS NOT NULL
           AND length(v_meta->>'timezone') > 0
        THEN v_meta->>'timezone'
      ELSE NULL
    END;

    v_posting_frequency := CASE
      WHEN v_meta->>'postingFrequency' IN ('daily','weekdays','three_per_week')
        THEN v_meta->>'postingFrequency'
      ELSE NULL
    END;

    v_automation_mode := CASE
      WHEN v_meta->>'automationMode' IN ('autonomous','manual')
        THEN v_meta->>'automationMode'
      ELSE NULL
    END;

    v_automation_interval := CASE
      WHEN v_meta->>'automationIntervalMinutes' ~ '^[0-9]+$'
        THEN (v_meta->>'automationIntervalMinutes')::integer
      ELSE NULL
    END;

    -- Automation mode is NOT in activity metadata in current app versions;
    -- v_automation_mode will be NULL and coalesce leaves the canonical value
    -- (or 'manual' if null). This prevents silent promotion to autonomous.

    UPDATE public.agent_state s
       SET automation_mode = COALESCE(s.automation_mode, v_automation_mode, 'manual'),
           automation_interval_minutes = COALESCE(s.automation_interval_minutes, v_automation_interval, 30),
           daily_discovery_enabled = COALESCE(s.daily_discovery_enabled, v_daily_discovery_enabled, true),
           daily_discovery_time = COALESCE(s.daily_discovery_time, v_daily_discovery_time, '00:00'),
           auto_publish_enabled = COALESCE(s.auto_publish_enabled, v_auto_publish_enabled, false),
           publishing_consent = COALESCE(s.publishing_consent, v_publishing_consent, false),
           posting_time = COALESCE(s.posting_time, v_posting_time, '09:00'),
           timezone = COALESCE(s.timezone, v_timezone, 'Asia/Kolkata'),
           posting_frequency = COALESCE(s.posting_frequency, v_posting_frequency, 'daily')
     WHERE s.workspace_id = r.workspace_id;
  END LOOP;

  -- 3. Workspaces with no historical activity preferences keep safe defaults
  --    applied at read time by the application; no forced values here beyond
  --    the coalesce defaults above for any rows touched. Rows not touched
  --    (no activity) remain NULL and the app applies defaults.
END $$;

COMMIT;

-- ============================================================================
-- VERIFICATION (run after applying)
-- ============================================================================
-- a. Columns present:
-- SELECT column_name FROM information_schema.columns
--  WHERE table_name = 'agent_state'
--    AND column_name IN ('posting_time','timezone','posting_frequency','auto_publish_enabled','publishing_consent','daily_discovery_time','daily_discovery_enabled','automation_mode','automation_interval_minutes','next_automation_run_at');
--
-- b. Preferences preserved for target workspace:
-- SELECT posting_time, timezone, auto_publish_enabled, publishing_consent, daily_discovery_time, automation_mode
-- FROM agent_state WHERE workspace_id = 'ef90d627-dc3d-4725-a3a7-5b292fd0338c';
--
-- c. No null posting_time where activity exists (expect 0):
-- SELECT count(*) FROM agent_state s
--  WHERE s.posting_time IS NULL
--    AND EXISTS (SELECT 1 FROM activities a WHERE a.workspace_id = s.workspace_id AND a.event = 'autopilot_preferences_updated');
--
-- d. Publishing consent never true without explicit activity (spot check):
-- SELECT workspace_id, publishing_consent FROM agent_state
--  WHERE publishing_consent = true
--    AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.workspace_id = agent_state.workspace_id AND a.event = 'autopilot_preferences_updated' AND (a.metadata->>'publishingConsent')::text = 'true');
--
-- e. Rerun safety: re-running this migration must produce identical results.
