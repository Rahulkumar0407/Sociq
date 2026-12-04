-- ============================================================================
-- SOCIQ — Guarded recovery for stuck publishing publication
-- Publication: 45cc1da5-9868-4a95-8ace-e51660841cd4
-- Job:         084cf4dc-2d92-424b-9957-35f4b3dbd8fc
-- APPROVAL-GATED.
-- ============================================================================
begin;

do $$
declare
  v_status text;
begin
  select status into v_status
  from public.publications
  where id = '45cc1da5-9868-4a95-8ace-e51660841cd4'::uuid
  for update;

  if v_status is null then raise exception 'Publication not found.'; end if;
  if v_status in ('published','api_published','user_published') then
    raise exception 'Already published; abort.';
  end if;
  if v_status not in ('publishing','scheduled','ready_to_publish','missed','draft') then
    raise exception 'Unexpected status %; abort.', v_status;
  end if;
end $$;

-- Revert stuck publishing publication to scheduled so it can be retried.
update public.publications
set status = 'scheduled',
    scheduled_at = coalesce(scheduled_at, now()),
    error_message = 'Recovered from stuck publishing state.',
    updated_at = now()
where id = '45cc1da5-9868-4a95-8ace-e51660841cd4'::uuid
  and status = 'publishing';

-- Neutralize the queued job's stale state (do not delete).
update public.automation_jobs
set locked_at = null,
    locked_by = null,
    claim_token = null,
    run_at = now(),
    updated_at = now()
where id = '084cf4dc-2d92-424b-9957-35f4b3dbd8fc'::uuid
  and status in ('queued','processing');

commit;