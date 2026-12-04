-- ============================================================================
-- SOCIQ — Guarded recovery for ineligible Hermes Agent publication
-- Publication: 32453a9e-0876-48d4-8f59-dbb1887520cb
-- Job:         11903f4b-c37a-44bf-981a-62b90b2e8e11
-- Workspace:   ef90d627-dc3d-4725-a3a7-5b292fd0338c
--
-- Cancels the publication and neutralizes its queued publishing job while
-- preserving content, ideas, topics and history. Does NOT delete records.
-- APPROVAL-GATED: run only after explicit operator authorization.
-- ============================================================================
begin;

-- Guard: only proceed if publication is still scheduled/queued and ineligible.
do $$
declare
  v_pub_status text;
  v_trend text;
begin
  select p.status into v_pub_status
  from public.publications p
  where p.id = '32453a9e-0876-48d4-8f59-dbb1887520cb'::uuid
  for update;

  if v_pub_status is null then
    raise exception 'Publication not found.';
  end if;
  if v_pub_status in ('published','api_published','user_published','cancelled') then
    raise exception 'Publication already terminal/cancelled; aborting.';
  end if;

  select t.trend_evidence::text into v_trend
  from public.publications p
  join public.content_variants cv on cv.id = p.content_variant_id
  join public.contents c on c.id = cv.content_id
  join public.content_ideas ci on ci.id = c.idea_id
  join public.topics t on t.id = ci.source_topic_id
  where p.id = '32453a9e-0876-48d4-8f59-dbb1887520cb'::uuid;

  if v_trend is not null then
    raise exception 'Trend evidence present; publication may be eligible. Abort.';
  end if;
end $$;

-- Cancel the publication (preserve row and content).
update public.publications
set status = 'cancelled',
    cancelled_at = now(),
    updated_at = now(),
    error_message = 'Cancelled: missing trend evidence (ineligible for autonomous publish).'
where id = '32453a9e-0876-48d4-8f59-dbb1887520cb'::uuid
  and status not in ('published','api_published','user_published','cancelled');

-- Neutralize the queued publishing job (dead_letter, no execution).
update public.automation_jobs
set status = 'dead_letter',
    last_error = 'Neutralized: associated publication cancelled (missing trend evidence).',
    locked_at = null,
    locked_by = null,
    claim_token = null,
    failed_at = now(),
    updated_at = now()
where id = '11903f4b-c37a-44bf-981a-62b90b2e8e11'::uuid
  and status in ('queued','processing');

commit;