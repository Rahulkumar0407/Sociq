-- ============================================================================
-- SOCIQ — 0046 publish due eligibility (Phase 8.1)
--
-- MANUAL APPLY ONLY. Agents must never run migrations.
--
-- Purpose:
--   Fix false-positive publishDue dispatch: terminal MISSED_DEADLINE publications
--   (status='missed' with metadata.lastErrorCode='MISSED_DEADLINE' or an error
--   message prefixed '[MISSED_DEADLINE]') were counted by sociq_due_work, so
--   publishDue stayed true forever and Vercel was invoked every minute even
--   when no actionable work existed.
--
--   Align the RPC publication eligibility predicate with the actual executor:
--     - /api/cron/publish -> processAutomationBatch -> recoverDuePublications
--     - isPublicationRecoveryEligible() returns false for MISSED_DEADLINE.
--     - terminalizeExpiredScheduledPublication() only acts on 'scheduled' rows.
--   Therefore a missed publication is actionable ONLY when it is genuinely
--   recoverable (i.e. not marked MISSED_DEADLINE).
--
--   Scheduled publications (including expired ones awaiting terminalization)
--   remain eligible so the sweep can process/terminalize them.
--   Missing metadata and NULL values are handled via COALESCE (fail-open for
--   genuinely recoverable rows, fail-closed for terminal ones).
--
-- Security: unchanged — SECURITY DEFINER, pinned search_path, secret
-- validation, grants, revoke all preserved. No schema/table changes.
-- ============================================================================

create or replace function public.sociq_due_work(
  p_now timestamptz default now(),
  p_workspace_id uuid default null,
  p_scheduler_secret text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_expected text;
  v_publish boolean := false;
  v_notifications boolean := false;
  v_preparation boolean := false;
  v_discovery boolean := false;
begin
  select s.secret into v_expected
  from sociq_private.scheduler_secret s
  limit 1;

  if v_expected is null
     or p_scheduler_secret is null
     or p_scheduler_secret <> v_expected then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  -- publishDue: due publish jobs OR recoverable expired leases.
  select true into v_publish
  from public.automation_jobs j
  where (p_workspace_id is null or j.workspace_id = p_workspace_id)
    and j.job_type = 'publish'
    and (
      (j.status = 'queued' and j.run_at <= v_now)
      or (j.status = 'processing' and j.locked_at is not null
          and j.locked_at < v_now - interval '15 minutes')
    )
  limit 1;

  -- publishDue: actionable publications (scheduled, or genuinely recoverable
  -- missed). Terminal MISSED_DEADLINE missed publications are excluded so
  -- they no longer cause perpetual false-positive dispatch.
  if not coalesce(v_publish, false) then
    select true into v_publish
    from public.publications p
    where (p_workspace_id is null or p.workspace_id = p_workspace_id)
      and p.scheduled_at is not null
      and p.scheduled_at <= v_now
      and (
        p.status = 'scheduled'
        or (
          p.status = 'missed'
          and coalesce(p.metadata->>'lastErrorCode', '') <> 'MISSED_DEADLINE'
          and coalesce(p.error_message, '') not like '[MISSED_DEADLINE]%'
        )
      )
    limit 1;
  end if;

  -- notificationsDue: due notification jobs OR due email delivery retries.
  select true into v_notifications
  from public.automation_jobs j
  where (p_workspace_id is null or j.workspace_id = p_workspace_id)
    and j.job_type = 'notification'
    and (
      (j.status = 'queued' and j.run_at <= v_now)
      or (j.status = 'processing' and j.locked_at is not null
          and j.locked_at < v_now - interval '15 minutes')
    )
  limit 1;

  if not coalesce(v_notifications, false) then
    select true into v_notifications
    from public.email_deliveries e
    where (p_workspace_id is null or e.workspace_id = p_workspace_id)
      and (
        (e.status = 'failed' and e.next_retry_at is not null
         and e.next_retry_at <= v_now)
        or (e.status = 'pending' and e.created_at < v_now - interval '10 minutes')
      )
    limit 1;
  end if;

  -- preparationDue: precise, indexed (migration 0044).
  select true into v_preparation
  from public.agent_state a
  where (p_workspace_id is null or a.workspace_id = p_workspace_id)
    and a.automation_mode = 'autonomous'
    and coalesce(a.auto_publish_enabled, false) = true
    and coalesce(a.publishing_consent, false) = true
    and not (
      coalesce(a.ai_provider_blocked, false) = true
      and a.ai_provider_block_until is not null
      and a.ai_provider_block_until > v_now
    )
    and exists (
      select 1 from public.publishing_schedule_slots s
      where s.workspace_id = a.workspace_id and s.enabled = true
    )
    and (
      a.next_preparation_at is null
      or a.next_preparation_revision is distinct from a.preparation_revision
      or a.next_preparation_at <= v_now
      or a.next_preparation_at < v_now - interval '2 hours'
      or a.next_preparation_at > v_now + interval '25 hours'
    )
  limit 1;

  -- discoveryDue (migration 0043, timezone trusted at write-time).
  select true into v_discovery
  from public.agent_state a
  where (p_workspace_id is null or a.workspace_id = p_workspace_id)
    and coalesce(a.daily_discovery_enabled, true) = true
    and not (
      coalesce(a.ai_provider_blocked, false) = true
      and a.ai_provider_block_reason = 'AI_PROVIDER_REQUIRED'
    )
    and (
      a.last_discovery_at is null
      or (v_now at time zone coalesce(a.timezone, 'Asia/Kolkata'))::date
         <> (a.last_discovery_at at time zone coalesce(a.timezone, 'Asia/Kolkata'))::date
    )
    and (v_now at time zone coalesce(a.timezone, 'Asia/Kolkata'))::time
        >= coalesce(a.daily_discovery_time, '00:00')::time
    and not exists (
      select 1
      from public.automation_jobs j
      where j.workspace_id = a.workspace_id
        and j.job_type = 'autonomous_cycle'
        and j.status = 'dead_letter'
        and jsonb_typeof(j.payload->'occurrenceId') is distinct from 'string'
        and coalesce(j.last_error, '') not ilike '%AI_PROVIDER_REQUIRED%'
        and coalesce(j.last_error, '') not ilike '%Add a Groq or Gemini%'
        and coalesce(j.completed_at, j.failed_at, j.updated_at) is not null
        and (coalesce(j.completed_at, j.failed_at, j.updated_at)
             at time zone coalesce(a.timezone, 'Asia/Kolkata'))::date
            = (v_now at time zone coalesce(a.timezone, 'Asia/Kolkata'))::date
    )
  limit 1;

  return jsonb_build_object(
    'publishDue', coalesce(v_publish, false),
    'notificationsDue', coalesce(v_notifications, false),
    'preparationDue', coalesce(v_preparation, false),
    'discoveryDue', coalesce(v_discovery, false)
  );
end;
$$;

revoke all on function public.sociq_due_work(timestamptz, uuid, text) from public, anon, authenticated;
grant execute on function public.sociq_due_work(timestamptz, uuid, text) to anon, service_role;

comment on function public.sociq_due_work(timestamptz, uuid, text) is
  'Phase 8.1 due-work detection RPC. Read-only. Returns boolean flags only. Secret-gated via sociq_private.scheduler_secret. Excludes terminal MISSED_DEADLINE publications from publishDue.';