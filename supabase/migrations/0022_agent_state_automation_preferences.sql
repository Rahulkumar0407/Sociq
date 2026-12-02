-- ============================================================================
-- 0022_agent_state_automation_preferences.sql
--
-- Adds the automation-preference columns to agent_state that the application
-- (lib/db/supabaseBackend.ts setWorkspaceAutomationPreferences /
-- getAgentState / hydrateFallbackPreferences) already expects.
--
-- !! NOT APPLIED AUTOMATICALLY. Apply manually with `supabase db push` or the
-- !! SQL editor, then verify. An agent must never run this.
--
-- Idempotent (`if not exists` everywhere) so re-running is safe.
-- Existing preferences persisted in `activities` metadata (fallback path) are
-- backfilled into the new columns WITHOUT overwriting any non-null value
-- already present. Publishing consent and auto-publish flags are preserved.
-- ============================================================================

-- 1. Add columns (all nullable so existing rows are valid).
alter table public.agent_state
  add column if not exists automation_mode text,
  add column if not exists automation_interval_minutes integer,
  add column if not exists daily_discovery_enabled boolean,
  add column if not exists daily_discovery_time text,
  add column if not exists auto_publish_enabled boolean,
  add column if not exists publishing_consent boolean,
  add column if not exists posting_time text,
  add column if not exists timezone text,
  add column if not exists posting_frequency text,
  add column if not exists next_automation_run_at timestamptz;

-- 2. Backfill from the most recent autopilot_preferences_updated activity per
--    workspace. Only fill NULL columns; never overwrite a value already stored.
do $$
declare
  r record;
begin
  for r in
    select distinct on (a.workspace_id)
           a.workspace_id,
           a.metadata
      from public.activities a
     where a.event = 'autopilot_preferences_updated'
       and a.metadata is not null
     order by a.workspace_id, a.event_at desc
  loop
    update public.agent_state s
       set automation_mode = coalesce(s.automation_mode, 'autonomous'),
           automation_interval_minutes = coalesce(s.automation_interval_minutes, 30),
           daily_discovery_enabled = coalesce(s.daily_discovery_enabled, (r.metadata->>'dailyDiscoveryEnabled')::boolean, true),
           daily_discovery_time = coalesce(s.daily_discovery_time, r.metadata->>'dailyDiscoveryTime', '00:00'),
           auto_publish_enabled = coalesce(s.auto_publish_enabled, (r.metadata->>'autoPublishEnabled')::boolean, false),
           publishing_consent = coalesce(s.publishing_consent, (r.metadata->>'publishingConsent')::boolean, false),
           posting_time = coalesce(s.posting_time, r.metadata->>'postingTime', '09:00'),
           timezone = coalesce(s.timezone, r.metadata->>'timezone', 'Asia/Kolkata'),
           posting_frequency = coalesce(s.posting_frequency, r.metadata->>'postingFrequency', 'daily')
     where s.workspace_id = r.workspace_id;
  end loop;
end $$;

-- 3. Defaults for rows with no preference activity (kept nullable at DB level
--    so the application can distinguish "unset" from "explicitly default").
--    No forced default on the column; the app applies '09:00' / 'Asia/Kolkata'
--    at read time, preserving existing behavior.

-- 4. Verification (run manually after applying):
-- a. columns present:
-- select column_name from information_schema.columns
--  where table_name = 'agent_state'
--    and column_name in ('posting_time','timezone','posting_frequency','auto_publish_enabled','publishing_consent','daily_discovery_time','daily_discovery_enabled');
-- b. no null preferences where an activity exists (expect 0):
-- select count(*) from public.agent_state s
--  where s.posting_time is null
--    and exists (select 1 from public.activities a where a.workspace_id = s.workspace_id and a.event = 'autopilot_preferences_updated');
-- c. publishing consent preserved (spot check):
-- select workspace_id, auto_publish_enabled, publishing_consent, posting_time, timezone from public.agent_state where workspace_id = 'ef90d627-dc3d-4725-a3a7-5b292fd0338c';
