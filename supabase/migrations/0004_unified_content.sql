-- ============================================================================
-- Sociq — 0004_unified_content
-- Unified Content Architecture: ContentIdea, Content, ContentVariant,
-- MediaAsset, Publication.
--
-- Serves both Sociq Studio (user-driven creation) and Sociq Autopilot
-- (autonomous topic-to-publish engine).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. content_ideas — Genesis of a communication idea.
-- ----------------------------------------------------------------------------
create table if not exists public.content_ideas (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  title            text not null,
  description      text,
  source_type      text not null check (source_type in ('user', 'autopilot', 'topic', 'import')),
  source_topic_id  uuid references public.topics (id) on delete set null,
  created_by       uuid references auth.users (id) on delete set null,
  metadata         jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists content_ideas_workspace_idx
  on public.content_ideas (workspace_id, created_at desc);
create index if not exists content_ideas_source_topic_idx
  on public.content_ideas (source_topic_id);

-- ----------------------------------------------------------------------------
-- 2. contents — Canonical content object.
-- ----------------------------------------------------------------------------
create table if not exists public.contents (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  idea_id         uuid references public.content_ideas (id) on delete set null,
  title           text,
  canonical_text  text,
  status          text not null default 'draft' check (
    status in ('draft', 'generating', 'ready', 'scheduled', 'publishing', 'published', 'failed', 'archived')
  ),
  created_by      uuid references auth.users (id) on delete set null,
  metadata        jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists contents_workspace_status_idx
  on public.contents (workspace_id, status, created_at desc);
create index if not exists contents_idea_id_idx
  on public.contents (idea_id);

-- ----------------------------------------------------------------------------
-- 3. content_variants — Platform-specific adaptations of a content piece.
-- ----------------------------------------------------------------------------
create table if not exists public.content_variants (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  content_id       uuid not null references public.contents (id) on delete cascade,
  platform         text not null check (platform in ('linkedin', 'x', 'instagram', 'facebook', 'threads', 'generic')),
  format           text not null default 'generic' check (
    format in ('linkedin_post', 'x_post', 'x_thread', 'instagram_caption', 'facebook_post', 'generic')
  ),
  title            text,
  text             text not null,
  character_count  integer not null default 0,
  metadata         jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists content_variants_content_platform_idx
  on public.content_variants (content_id, platform);
create index if not exists content_variants_workspace_idx
  on public.content_variants (workspace_id);

-- ----------------------------------------------------------------------------
-- 4. media_assets — Media files linked to content.
-- ----------------------------------------------------------------------------
create table if not exists public.media_assets (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  content_id    uuid references public.contents (id) on delete set null,
  type          text not null check (type in ('image', 'video', 'document')),
  provider      text not null default 'generated' check (
    provider in ('generated', 'supabase_storage', 'cloudinary', 'external')
  ),
  storage_path  text not null,
  public_url    text,
  mime_type     text not null default 'image/png',
  width         integer,
  height        integer,
  metadata      jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists media_assets_content_id_idx
  on public.media_assets (content_id);
create index if not exists media_assets_workspace_idx
  on public.media_assets (workspace_id);

-- ----------------------------------------------------------------------------
-- 5. publications — Specific publishing attempt / schedule for a variant.
-- ----------------------------------------------------------------------------
create table if not exists public.publications (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  content_variant_id  uuid not null references public.content_variants (id) on delete cascade,
  social_account_id   uuid, -- Placeholder foreign key for P2
  status              text not null default 'queued' check (
    status in ('queued', 'scheduled', 'publishing', 'published', 'failed', 'cancelled')
  ),
  scheduled_at        timestamptz,
  published_at        timestamptz,
  external_post_id    text,
  error_message       text,
  attempt_count       integer not null default 0,
  metadata            jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists publications_variant_idx
  on public.publications (content_variant_id);
create index if not exists publications_workspace_status_scheduled_idx
  on public.publications (workspace_id, status, scheduled_at);

-- ----------------------------------------------------------------------------
-- Triggers: auto-update updated_at on record changes.
-- ----------------------------------------------------------------------------
drop trigger if exists set_content_ideas_updated_at on public.content_ideas;
create trigger set_content_ideas_updated_at
  before update on public.content_ideas
  for each row execute function public.set_updated_at();

drop trigger if exists set_contents_updated_at on public.contents;
create trigger set_contents_updated_at
  before update on public.contents
  for each row execute function public.set_updated_at();

drop trigger if exists set_content_variants_updated_at on public.content_variants;
create trigger set_content_variants_updated_at
  before update on public.content_variants
  for each row execute function public.set_updated_at();

drop trigger if exists set_media_assets_updated_at on public.media_assets;
create trigger set_media_assets_updated_at
  before update on public.media_assets
  for each row execute function public.set_updated_at();

drop trigger if exists set_publications_updated_at on public.publications;
create trigger set_publications_updated_at
  before update on public.publications
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ----------------------------------------------------------------------------
alter table public.content_ideas     enable row level security;
alter table public.contents          enable row level security;
alter table public.content_variants  enable row level security;
alter table public.media_assets      enable row level security;
alter table public.publications      enable row level security;

-- content_ideas
drop policy if exists content_ideas_select_member on public.content_ideas;
create policy content_ideas_select_member on public.content_ideas
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists content_ideas_insert_editor on public.content_ideas;
create policy content_ideas_insert_editor on public.content_ideas
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists content_ideas_update_editor on public.content_ideas;
create policy content_ideas_update_editor on public.content_ideas
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists content_ideas_delete_admin on public.content_ideas;
create policy content_ideas_delete_admin on public.content_ideas
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- contents
drop policy if exists contents_select_member on public.contents;
create policy contents_select_member on public.contents
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists contents_insert_editor on public.contents;
create policy contents_insert_editor on public.contents
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists contents_update_editor on public.contents;
create policy contents_update_editor on public.contents
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists contents_delete_admin on public.contents;
create policy contents_delete_admin on public.contents
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- content_variants
drop policy if exists content_variants_select_member on public.content_variants;
create policy content_variants_select_member on public.content_variants
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists content_variants_insert_editor on public.content_variants;
create policy content_variants_insert_editor on public.content_variants
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists content_variants_update_editor on public.content_variants;
create policy content_variants_update_editor on public.content_variants
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists content_variants_delete_admin on public.content_variants;
create policy content_variants_delete_admin on public.content_variants
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- media_assets
drop policy if exists media_assets_select_member on public.media_assets;
create policy media_assets_select_member on public.media_assets
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists media_assets_insert_editor on public.media_assets;
create policy media_assets_insert_editor on public.media_assets
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists media_assets_update_editor on public.media_assets;
create policy media_assets_update_editor on public.media_assets
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists media_assets_delete_admin on public.media_assets;
create policy media_assets_delete_admin on public.media_assets
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));

-- publications
drop policy if exists publications_select_member on public.publications;
create policy publications_select_member on public.publications
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

drop policy if exists publications_insert_editor on public.publications;
create policy publications_insert_editor on public.publications
  for insert to authenticated
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists publications_update_editor on public.publications;
create policy publications_update_editor on public.publications
  for update to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'))
  with check (public.workspace_role(workspace_id) in ('owner', 'admin', 'editor'));

drop policy if exists publications_delete_admin on public.publications;
create policy publications_delete_admin on public.publications
  for delete to authenticated
  using (public.workspace_role(workspace_id) in ('owner', 'admin'));
