# Sociq — Supabase schema & migrations

Supabase is the authoritative database **and** authentication system for Sociq.
This directory holds version-controlled SQL migrations that any developer can
apply to recreate the schema from scratch.

## Files (apply in order)

| Order | File | Purpose |
|------|------|---------|
| 1 | `migrations/0001_init_schema.sql` | Tables, indexes, `updated_at` triggers |
| 2 | `migrations/0002_rls_policies.sql` | Row Level Security + membership helpers + policies |
| 3 | `migrations/0003_user_provisioning.sql` | `handle_new_user()` trigger on `auth.users` (optional but recommended) |

## Applying migrations

Pick one:

**Supabase CLI (recommended)**
```bash
supabase link --project-ref <your-project-ref>
supabase db push        # applies everything in supabase/migrations
```

**SQL editor**
Open the Supabase dashboard → SQL editor and paste each file **in order**
(0001 → 0002 → 0003), running each.

**Verify**
```bash
npm run db:verify       # checks all 7 tables exist via the service role
```

> DDL cannot be applied through the app or the REST/service key — it requires
> the CLI, the SQL editor, or a direct Postgres connection. The application
> falls back to an in-memory store (or set `SOCIQ_STORAGE=memory`) until the
> tables exist, so local dev/build never breaks.

## Schema overview

- `profiles` — 1:1 with `auth.users` (`profiles.id → auth.users.id`). Never
  duplicates auth identity.
- `workspaces` — a tenant, owned by an auth user; `slug` is unique.
- `workspace_members` — `(workspace_id, user_id)` unique; `role ∈
  {owner, admin, editor, viewer}`.
- `topics`, `posts`, `activities` — workspace-scoped domain data (mirror the
  existing `ITopic` / `IPost` / `IActivity` types).
- `agent_state` — **workspace-owned** (unique `workspace_id`). Each workspace
  has its own autonomous processing lock, run timestamps and counters.

## RLS policy matrix

Authorization is derived from `auth.uid() → workspace_members → row`. The
service-role key (server-only, background jobs) bypasses RLS by design and
always passes an explicit `workspace_id`.

| Table | SELECT | INSERT | UPDATE | DELETE |
|-------|--------|--------|--------|--------|
| `profiles` | own (`id = auth.uid()`) | own | own | — (cascade) |
| `workspaces` | any member | owner (self as `owner_id`) | owner/admin | owner |
| `workspace_members` | any member | owner/admin | owner/admin | owner/admin |
| `topics` | any member | editor/admin/owner | editor/admin/owner | admin/owner |
| `posts` | any member | editor/admin/owner | editor/admin/owner | admin/owner |
| `activities` | any member | editor/admin/owner | editor/admin/owner | admin/owner |
| `agent_state` | any member | owner/admin | owner/admin | — |

`viewer` is read-only. The bootstrap owner membership is created server-side via
the service role (RLS bypass), resolving the chicken-and-egg of the first insert.

## Testing RLS

```bash
npm run test:rls
```
Requires `SUPABASE_SERVICE_ROLE_KEY` and the migrations applied. It creates real
auth users, signs in with the publishable key, and asserts RLS isolation and the
role model. It **skips honestly** (no faked pass) when the project/schema is not
available.
