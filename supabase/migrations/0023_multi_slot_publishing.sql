-- ============================================================================
-- SOCIQ — 0023 multi-slot publishing
-- Durable multi-slot schedule model (backward-compatible).
-- ============================================================================

create table if not exists public.publishing_schedule_slots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  local_time text not null check (local_time ~ '^(?:[01]\d|2[0-3]):[0-5]\d$'),
  enabled boolean not null default true,
  frequency text not null default 'daily' check (frequency in ('daily','weekdays','three_per_week')),
  preparation_lead_minutes integer not null default 30 check (preparation_lead_minutes between 0 and 240),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, local_time),
  unique (workspace_id, id)
);

-- Ensure composite unique key exists if publishing_schedule_slots predates this edit.
create unique index if not exists publishing_schedule_slots_workspace_id_idx
  on public.publishing_schedule_slots (workspace_id, id);

create table if not exists public.scheduled_slot_occurrences (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  slot_id uuid not null references public.publishing_schedule_slots(id) on delete cascade,
  local_date date not null,
  scheduled_at timestamptz not null,
  preparation_at timestamptz,
  -- Canonical reserved entity is public.topics(id), matching reserve_idea_for_occurrence (0028)
  -- and MemoryBackend.reserveIdeaForOccurrence.
  idea_id uuid references public.topics(id) on delete set null,
  publication_id uuid references public.publications(id) on delete set null,
  origin text not null default 'autonomous' check (origin in ('autonomous','user_selected','manual')),
  status text not null default 'planned' check (status in ('planned','preparing','awaiting_approval','scheduled','publishing','published','needs_attention','failed','cancelled','skipped')),
  idempotency_key text not null,
  schedule_revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, slot_id, local_date)
);

-- Prevent concurrent occurrences in the same workspace from reserving the same topic.
create unique index if not exists scheduled_slot_occurrences_workspace_idea_unique
  on public.scheduled_slot_occurrences (workspace_id, idea_id)
  where idea_id is not null;

-- Tenant-safe composite FK: slot must belong to same workspace as occurrence.
-- PostgreSQL does not support ADD CONSTRAINT IF NOT EXISTS; guard via pg_constraint.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'slot_workspace_match'
      and conrelid = 'public.scheduled_slot_occurrences'::regclass
  ) then
    alter table public.scheduled_slot_occurrences
      add constraint slot_workspace_match
      foreign key (workspace_id, slot_id)
      references public.publishing_schedule_slots(workspace_id, id)
      deferrable initially deferred;
  end if;
end $$;

alter table public.publishing_schedule_slots enable row level security;
alter table public.scheduled_slot_occurrences enable row level security;
revoke all on public.publishing_schedule_slots from anon, authenticated;
revoke all on public.scheduled_slot_occurrences from anon, authenticated;

-- Extend agent_state for multi-slot and writing preferences.
alter table public.agent_state
  add column if not exists posting_times text[],
  add column if not exists writing_preferences jsonb;

-- Safe preflight: fail closed without deleting or mutating legacy duplicates if
-- conflicting active autopilot publications exist for the same (workspace_id, scheduled_at).
do $$
declare
  v_conflict_count integer;
begin
  select count(*) into v_conflict_count
  from (
    select workspace_id, scheduled_at
    from public.publications
    where metadata->>'source' = 'autopilot'
      and status in ('scheduled','queued','ready_to_publish')
      and scheduled_at is not null
    group by workspace_id, scheduled_at
    having count(*) > 1
  ) dup;

  if v_conflict_count > 0 then
    raise exception
      'Migration 0023 blocked: % conflicting active autopilot publication group(s) found in public.publications. Review and resolve duplicates manually before creating publications_autopilot_slot_unique.',
      v_conflict_count;
  end if;
end $$;

-- Prevent duplicate autonomous publications for the same workspace slot/time.
create unique index if not exists publications_autopilot_slot_unique
  on public.publications (workspace_id, scheduled_at)
  where (metadata->>'source' = 'autopilot' and status in ('scheduled','queued','ready_to_publish'));

-- Backward-compatible seed: convert existing valid single posting_time into one slot.
-- Skips malformed legacy posting_time strings rather than failing the HH:MM CHECK constraint.
insert into public.publishing_schedule_slots (workspace_id, local_time, enabled, preparation_lead_minutes)
select a.workspace_id, a.posting_time, (a.automation_mode = 'autonomous'), 30
from public.agent_state a
where a.posting_time is not null
  and a.posting_time ~ '^(?:[01]\d|2[0-3]):[0-5]\d$'
on conflict (workspace_id, local_time) do nothing;
