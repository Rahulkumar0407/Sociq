-- ============================================================================
-- SOCIQ — Guarded recovery for stuck publishing publication
-- Publication: 45cc1da5-9868-4a95-8ace-e51660841cd4
-- Job:         084cf4dc-2d92-424b-9957-35f4b3dbd8fc
-- State: publication=publishing, job=completed (attempts=1), no external_post_id
-- APPROVAL-GATED.
-- ============================================================================
begin;

do $$
declare
  v_status text;
  v_ext text;
begin
  select status, external_post_id into v_status, v_ext
  from public.publications
  where id = '45cc1da5-9868-4a95-8ace-e51660841cd4'::uuid
  for update;

  if v_status is null then raise exception 'Publication not found.'; end if;
  if v_ext is not null then raise exception 'Already has external_post_id; abort.'; end if;
  if v_status not in ('publishing','scheduled','ready_to_publish','missed','draft') then
    raise exception 'Unexpected status %; abort.', v_status;
  end if;
end $$;

-- Revert stuck publishing publication to scheduled.
update public.publications
set status = 'scheduled',
    scheduled_at = coalesce(scheduled_at, now()),
    error_message = 'Recovered from stuck publishing state (premature handler return).',
    updated_at = now()
where id = '45cc1da5-9868-4a95-8ace-e51660841cd4'::uuid
  and status = 'publishing';

-- Reset the completed job to queued so it can be re-dispatched.
update public.automation_jobs
set status = 'queued',
    run_at = now(),
    attempts = 0,
    locked_at = null,
    locked_by = null,
    claim_token = null,
    failed_at = null,
    completed_at = null,
    last_error = 'Reset for re-dispatch after premature handler return.',
    updated_at = now()
where id = '084cf4dc-2d92-424b-9957-35f4b3dbd8fc'::uuid
  and status = 'completed';

commit;