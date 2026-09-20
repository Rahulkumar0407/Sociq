-- ============================================================================
-- Migration 0006: Assisted Publishing & Publication State Machine (Phase 2)
--
-- Extends public.publications to support assisted social delivery mode,
-- configurable reminder offsets, ready timestamps, user publication tracking,
-- and updated lifecycle check constraints.
-- ============================================================================

-- 1. Add content_id reference if not present
alter table public.publications
  add column if not exists content_id uuid references public.contents(id) on delete cascade;

-- 2. Add platform column
alter table public.publications
  add column if not exists platform text check (
    platform is null or platform in ('linkedin', 'x', 'instagram', 'facebook', 'threads', 'generic')
  );

-- 3. Add delivery_mode column ('assisted' or 'api')
alter table public.publications
  add column if not exists delivery_mode text not null default 'assisted' check (
    delivery_mode in ('assisted', 'api')
  );

-- 4. Add lifecycle timestamp columns
alter table public.publications
  add column if not exists reminder_at timestamptz,
  add column if not exists ready_at timestamptz,
  add column if not exists user_published_at timestamptz,
  add column if not exists cancelled_at timestamptz;

-- 5. Drop old status check constraint and apply new lifecycle states
alter table public.publications
  drop constraint if exists publications_status_check;

alter table public.publications
  add constraint publications_status_check check (
    status in (
      'draft',
      'approved',
      'scheduled',
      'ready_to_publish',
      'user_published',
      'api_published',
      'missed',
      'cancelled',
      -- Legacy aliases for backwards-compatibility:
      'queued',
      'publishing',
      'published',
      'failed'
    )
  );

-- 6. Indexes for efficient reminder polling and workspace queries
create index if not exists publications_content_id_idx
  on public.publications (content_id);

create index if not exists publications_workspace_reminder_idx
  on public.publications (workspace_id, status, reminder_at);

create index if not exists publications_scheduled_reminder_idx
  on public.publications (status, reminder_at)
  where status = 'scheduled';
