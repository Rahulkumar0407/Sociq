-- ============================================================================
-- 0022_agent_state_automation_preferences.sql
--
-- Adds automation-preference columns to agent_state.
-- Apply manually via Supabase SQL Editor.
--
-- Properties:
--   * Transactional and idempotent.
--   * Existing canonical preferences preserved.
--   * Historical preferences backfilled safely.
--   * Publishing consent fails closed.
--   * Allow-rejected-ideas defaults OFF.
--   * Integer overflow prevented.
--   * Timezone validation included.
-- ============================================================================

BEGIN;

-- 1. Add automation preference columns.

ALTER TABLE public.agent_state
  ADD COLUMN IF NOT EXISTS automation_mode text,
  ADD COLUMN IF NOT EXISTS automation_interval_minutes integer,
  ADD COLUMN IF NOT EXISTS daily_discovery_enabled boolean,
  ADD COLUMN IF NOT EXISTS daily_discovery_time text,
  ADD COLUMN IF NOT EXISTS auto_publish_enabled boolean,
  ADD COLUMN IF NOT EXISTS publishing_consent boolean,
  ADD COLUMN IF NOT EXISTS allow_rejected_ideas boolean,
  ADD COLUMN IF NOT EXISTS posting_time text,
  ADD COLUMN IF NOT EXISTS timezone text,
  ADD COLUMN IF NOT EXISTS posting_frequency text,
  ADD COLUMN IF NOT EXISTS next_automation_run_at timestamptz;

-- 2. Safely backfill historical automation preferences.

DO $$
DECLARE
  r RECORD;
  v jsonb;

  v_daily_discovery_enabled boolean;
  v_daily_discovery_time text;
  v_allow_rejected_ideas boolean;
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

    v := r.metadata::jsonb;

    -- Ignore metadata that is not a JSON object.

    IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN
      v := '{}'::jsonb;
    END IF;

    -- Daily discovery enabled.

    v_daily_discovery_enabled := CASE
      WHEN v->>'dailyDiscoveryEnabled' IN ('true', 'false')
        THEN (v->>'dailyDiscoveryEnabled')::boolean
      ELSE NULL
    END;

    -- Daily discovery time: valid HH:mm only.

    v_daily_discovery_time := CASE
      WHEN v->>'dailyDiscoveryTime'
           ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
        THEN v->>'dailyDiscoveryTime'
      ELSE NULL
    END;

    -- Allow rejected ideas.

    v_allow_rejected_ideas := CASE
      WHEN v->>'allowRejectedIdeas' IN ('true', 'false')
        THEN (v->>'allowRejectedIdeas')::boolean
      ELSE NULL
    END;

    -- Posting time: valid HH:mm only.

    v_posting_time := CASE
      WHEN v->>'postingTime'
           ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
        THEN v->>'postingTime'
      ELSE NULL
    END;

    -- Validate timezone against PostgreSQL timezone names.

    v_timezone := CASE
      WHEN v->>'timezone' IS NOT NULL
           AND length(v->>'timezone') > 0
           AND v->>'timezone' IN (
             SELECT name FROM pg_timezone_names
           )
        THEN v->>'timezone'
      ELSE NULL
    END;

    -- Validate posting frequency.

    v_posting_frequency := CASE
      WHEN v->>'postingFrequency' IN (
        'daily',
        'weekdays',
        'three_per_week'
      )
        THEN v->>'postingFrequency'
      ELSE NULL
    END;

    -- Preserve recognized historical automation mode.
    -- Do not implicitly promote workspaces to autonomous.

    v_automation_mode := CASE
      WHEN v->>'automationMode' IN (
        'autonomous',
        'manual'
      )
        THEN v->>'automationMode'
      ELSE NULL
    END;

    -- Safely validate automation interval.
    -- Nested CASE prevents integer overflow and unsafe casts.

    v_automation_interval := CASE
      WHEN v->>'automationIntervalMinutes'
           ~ '^[0-9]{1,4}$'
      THEN CASE
        WHEN (v->>'automationIntervalMinutes')::integer
             BETWEEN 1 AND 1440
          THEN (v->>'automationIntervalMinutes')::integer
        ELSE NULL
      END
      ELSE NULL
    END;

    -- Preserve existing canonical values.
    -- Historical publishing consent is deliberately not restored.

    UPDATE public.agent_state s
    SET

      automation_mode = COALESCE(
        s.automation_mode,
        v_automation_mode,
        'manual'
      ),

      automation_interval_minutes = COALESCE(
        s.automation_interval_minutes,
        v_automation_interval,
        30
      ),

      daily_discovery_enabled = COALESCE(
        s.daily_discovery_enabled,
        v_daily_discovery_enabled,
        true
      ),

      daily_discovery_time = COALESCE(
        s.daily_discovery_time,
        v_daily_discovery_time,
        '00:00'
      ),

      auto_publish_enabled = COALESCE(
        s.auto_publish_enabled,
        false
      ),

      publishing_consent = COALESCE(
        s.publishing_consent,
        false
      ),

      allow_rejected_ideas = COALESCE(
        s.allow_rejected_ideas,
        v_allow_rejected_ideas,
        false
      ),

      posting_time = COALESCE(
        s.posting_time,
        v_posting_time,
        '09:00'
      ),

      timezone = COALESCE(
        s.timezone,
        v_timezone,
        'Asia/Kolkata'
      ),

      posting_frequency = COALESCE(
        s.posting_frequency,
        v_posting_frequency,
        'daily'
      )

    WHERE s.workspace_id = r.workspace_id;

  END LOOP;

END $$;

-- 3. Set safe defaults for new rows and workspaces without
--    historical automation preferences.

ALTER TABLE public.agent_state
  ALTER COLUMN auto_publish_enabled SET DEFAULT false,
  ALTER COLUMN publishing_consent SET DEFAULT false,
  ALTER COLUMN allow_rejected_ideas SET DEFAULT false;

-- Fill remaining NULL safety preferences.

UPDATE public.agent_state
SET
  auto_publish_enabled = COALESCE(
    auto_publish_enabled,
    false
  ),
  publishing_consent = COALESCE(
    publishing_consent,
    false
  ),
  allow_rejected_ideas = COALESCE(
    allow_rejected_ideas,
    false
  )
WHERE auto_publish_enabled IS NULL
   OR publishing_consent IS NULL
   OR allow_rejected_ideas IS NULL;

COMMIT;

-- ============================================================================
-- END OF MIGRATION
-- ============================================================================