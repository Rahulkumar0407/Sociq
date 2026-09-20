-- ============================================================================
-- Migration 0009: LinkedIn Integration & Persona Hardening
--
-- Ensures public.personas has linkedin_profile_url for reference context,
-- and verifies public.social_accounts indices and constraints.
-- ============================================================================

-- 1. Ensure linkedin_profile_url exists on public.personas for background voice context
alter table public.personas
  add column if not exists linkedin_profile_url text;

-- 2. Ensure social_accounts indexes exist for fast workspace lookup
create index if not exists social_accounts_workspace_platform_active_idx
  on public.social_accounts (workspace_id, platform, is_active);
