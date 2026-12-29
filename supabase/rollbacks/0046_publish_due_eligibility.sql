CREATE OR REPLACE FUNCTION public.sociq_due_work(p_now timestamp with time zone DEFAULT now(), p_workspace_id uuid DEFAULT NULL::uuid, p_scheduler_secret text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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

  -- publishDue (unchanged)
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

  if not coalesce(v_publish, false) then
    select true into v_publish
    from public.publications p
    where (p_workspace_id is null or p.workspace_id = p_workspace_id)
      and p.status in ('scheduled', 'missed')
      and p.scheduled_at is not null
      and p.scheduled_at <= v_now
    limit 1;
  end if;

  -- notificationsDue (unchanged)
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

  -- preparationDue:
  --  (a) a scheduling-due workspace that does NOT already have an active
  --      occurrence-bound preparation job needs enqueueing; OR
  --  (b) a due active occurrence-bound preparation job needs the dispatcher
  --      to claim/run it (queued due or processing expired lease).
  -- Clean computed NULL (no preparation needed) is NOT due.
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
      a.next_preparation_revision is distinct from a.preparation_revision
      or (a.next_preparation_at is not null and a.next_preparation_at <= v_now)
      or (a.next_preparation_at is null and a.next_preparation_computed_at is null)
      or (a.next_preparation_at > v_now + interval '25 hours' and a.next_preparation_computed_at is null)
    )
    and not exists (
      select 1 from public.automation_jobs j
      where j.workspace_id = a.workspace_id
        and j.job_type = 'autonomous_cycle'
        and j.status in ('queued', 'processing')
        and jsonb_typeof(j.payload->'occurrenceId') = 'string'
    )
  limit 1;

  if not coalesce(v_preparation, false) then
    select true into v_preparation
    from public.automation_jobs j
    where (p_workspace_id is null or j.workspace_id = p_workspace_id)
      and j.job_type = 'autonomous_cycle'
      and jsonb_typeof(j.payload->'occurrenceId') = 'string'
      and (
        (j.status = 'queued' and j.run_at <= v_now)
        or (j.status = 'processing' and j.locked_at is not null
            and j.locked_at < v_now - interval '15 minutes')
      )
    limit 1;
  end if;

  -- discoveryDue (unchanged)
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
$function$
