alter table public.contents
  add column if not exists occurrence_id uuid references public.scheduled_slot_occurrences(id) on delete set null;

alter table public.publications
  add column if not exists occurrence_id uuid references public.scheduled_slot_occurrences(id) on delete set null;

create unique index if not exists contents_occurrence_unique
  on public.contents (occurrence_id) where occurrence_id is not null;

create unique index if not exists publications_occurrence_unique
  on public.publications (occurrence_id) where occurrence_id is not null;