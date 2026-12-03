create unique index if not exists automation_jobs_active_occurrence_idx
  on public.automation_jobs (workspace_id, (payload->>'occurrenceId'))
  where (job_type = 'autonomous_cycle' and status in ('queued','processing') and payload->>'occurrenceId' is not null);