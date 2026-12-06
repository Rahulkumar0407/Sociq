-- ============================================================================
-- AUDIT-ONLY database clock shim. NOT a migration; never applied outside the
-- disposable `sociq_audit` database created by scripts/audit-db.sh.
--
-- Why: the queue RPCs (claim_automation_jobs, heartbeat_automation_job,
-- reserve_idea_for_occurrence, claim_trending_batch(es), ...) decide "is this
-- job due / is this lease stale" with SQL now(). To replay several days in one
-- test run, the application clock is injected (global Date) AND this schema
-- lets the test inject the SAME instant into SQL now().
--
-- How: unqualified now() inside those functions resolves through their
-- `search_path`. pg_catalog is searched first only when it is NOT listed; the
-- shim lists it explicitly AFTER `audit_clock`, so audit_clock.now() wins.
-- The function BODIES (the real migration SQL) are untouched; only the
-- per-function search_path setting changes. While audit_clock.state.t is NULL
-- the shim returns the real pg_catalog.now(), i.e. identical behaviour.
-- ============================================================================
create schema if not exists audit_clock;
create table if not exists audit_clock.state (
  id int primary key default 1 check (id = 1),
  t  timestamptz
);
insert into audit_clock.state (id, t) values (1, null) on conflict (id) do nothing;

create or replace function audit_clock.now() returns timestamptz
language sql stable
as $$ select coalesce((select t from audit_clock.state where id = 1), pg_catalog.now()) $$;

grant usage on schema audit_clock to postgres, anon, authenticated, service_role, authenticator;
grant select on audit_clock.state to postgres, anon, authenticated, service_role, authenticator;
grant execute on function audit_clock.now() to postgres, anon, authenticated, service_role, authenticator;
grant update on audit_clock.state to postgres, service_role;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosrc ~* 'now\(\)'
      and p.proname <> 'set_updated_at'   -- table trigger: keep real wall clock
  loop
    execute format('alter function %s set search_path = audit_clock, public, pg_catalog, pg_temp', r.sig);
  end loop;
end $$;
