-- ============================================================================
-- SOCIQ — 0029 idempotent content & publication persistence per occurrence
-- ============================================================================

-- Ensure composite unique key exists on scheduled_slot_occurrences(workspace_id, id)
-- so contents and publications can enforce tenant-safe occurrence FKs.
create unique index if not exists scheduled_slot_occurrences_workspace_id_idx
  on public.scheduled_slot_occurrences (workspace_id, id);

alter table public.contents
  add column if not exists occurrence_id uuid references public.scheduled_slot_occurrences(id) on delete set null;

alter table public.publications
  add column if not exists occurrence_id uuid references public.scheduled_slot_occurrences(id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'contents_occurrence_workspace_match'
      and conrelid = 'public.contents'::regclass
  ) then
    alter table public.contents
      add constraint contents_occurrence_workspace_match
      foreign key (workspace_id, occurrence_id)
      references public.scheduled_slot_occurrences(workspace_id, id)
      deferrable initially deferred;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'publications_occurrence_workspace_match'
      and conrelid = 'public.publications'::regclass
  ) then
    alter table public.publications
      add constraint publications_occurrence_workspace_match
      foreign key (workspace_id, occurrence_id)
      references public.scheduled_slot_occurrences(workspace_id, id)
      deferrable initially deferred;
  end if;
end $$;

create unique index if not exists contents_occurrence_unique
  on public.contents (occurrence_id) where occurrence_id is not null;

create unique index if not exists publications_occurrence_unique
  on public.publications (occurrence_id) where occurrence_id is not null;
