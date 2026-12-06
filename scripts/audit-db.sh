#!/usr/bin/env bash
# Disposable LOCAL audit database for the autonomous-pipeline reliability tests.
#
#   scripts/audit-db.sh up     create database `sociq_audit` inside the LOCAL
#                              supabase_db_sociq container, replay migrations
#                              0001..latest from supabase/migrations/ into it, and
#                              start a second PostgREST (port 54421) on top of it.
#   scripts/audit-db.sh down   remove the PostgREST container and drop the database.
#   scripts/audit-db.sh env    print the env vars the tests expect.
#
# SAFETY: only talks to the local docker container `supabase_db_sociq`
# (127.0.0.1:54322). Never touches the remote project, never runs
# `supabase db push` or `prisma migrate`. The shared dev database (`postgres`)
# is only READ (pg_dump of the auth/storage schemas); all writes go to
# `sociq_audit`, which is dropped by `down`.
set -euo pipefail

DB_CONTAINER="${AUDIT_DB_CONTAINER:-supabase_db_sociq}"
REST_CONTAINER="sociq_audit_rest"
GW_CONTAINER="sociq_audit_gw"
NETWORK="${AUDIT_DOCKER_NETWORK:-supabase_network_sociq}"
DB_NAME="sociq_audit"
REST_PORT="${AUDIT_REST_PORT:-54421}"
MIGRATIONS_DIR="$(cd "$(dirname "$0")/.." && pwd)/supabase/migrations"

admin_psql() { docker exec -i "$DB_CONTAINER" psql -U supabase_admin -v ON_ERROR_STOP=1 -q "$@"; }

jwt_secret() {
  docker inspect supabase_rest_sociq --format '{{range .Config.Env}}{{println .}}{{end}}' \
    | sed -n 's/^PGRST_JWT_SECRET=//p'
}

# The local stack's PGRST_JWT_SECRET is a JWKS; the HS256 signing secret is the
# base64url-decoded "k" of its symmetric ("oct") key.
signing_secret() {
  jwt_secret | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const k=JSON.parse(d).keys.find(k=>k.kty==="oct").k;process.stdout.write(Buffer.from(k,"base64url").toString())})'
}

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
service_role_jwt() {
  local secret header payload sig exp
  secret="$(signing_secret)"
  exp=$(( $(date +%s) + 7200 ))  # short-lived: 2h, local audit use only
  header='{"alg":"HS256","typ":"JWT"}'
  payload="{\"role\":\"service_role\",\"iss\":\"sociq-audit\",\"exp\":${exp}}"
  header="$(printf '%s' "$header" | b64url)"
  payload="$(printf '%s' "$payload" | b64url)"
  sig="$(printf '%s' "$header.$payload" | openssl dgst -sha256 -hmac "$secret" -binary | b64url)"
  printf '%s.%s.%s' "$header" "$payload" "$sig"
}

up() {
  docker ps --format '{{.Names}}' | grep -qx "$DB_CONTAINER" || { echo "local container $DB_CONTAINER is not running" >&2; exit 2; }
  down_quiet
  admin_psql -d postgres -c "create database $DB_NAME owner postgres"
  admin_psql -d "$DB_NAME" <<'SQL'
create schema if not exists extensions;
create extension if not exists "uuid-ossp" schema extensions;
create extension if not exists pgcrypto schema extensions;
grant usage on schema extensions to postgres, anon, authenticated, service_role, authenticator;
SQL
  # auth + storage shells (schema only, read-only dump of the dev DB).
  docker exec "$DB_CONTAINER" pg_dump -U supabase_admin -d postgres --schema-only --no-owner --no-privileges -n auth -n storage \
    | docker exec -i "$DB_CONTAINER" psql -U supabase_admin -d "$DB_NAME" -q >/dev/null 2>&1 || true
  admin_psql -d "$DB_NAME" <<'SQL'
grant usage on schema auth, storage to postgres, anon, authenticated, service_role, authenticator;
grant all on all tables in schema auth to postgres;
grant all on all tables in schema storage to postgres;
grant all on all sequences in schema auth to postgres;
grant all on all sequences in schema storage to postgres;
grant execute on all functions in schema auth to postgres, anon, authenticated, service_role;
grant usage on schema public to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to postgres, anon, authenticated, service_role;
SQL
  for f in $(ls "$MIGRATIONS_DIR"/*.sql | sort); do
    if ! docker exec -i "$DB_CONTAINER" psql -U postgres -d "$DB_NAME" -v ON_ERROR_STOP=1 -1 -q < "$f" >/tmp/audit-db-migrate.log 2>&1; then
      echo "migration FAILED: $(basename "$f")" >&2; tail -5 /tmp/audit-db-migrate.log >&2; exit 1
    fi
    echo "applied $(basename "$f")"
  done
  # Audit-only SQL clock shim (see scripts/audit-clock.sql): lets tests replay days.
  docker exec -i "$DB_CONTAINER" psql -U postgres -d "$DB_NAME" -v ON_ERROR_STOP=1 -q < "$(cd "$(dirname "$0")" && pwd)/audit-clock.sql"
  echo "applied audit-clock.sql (disposable DB only)"
  docker run -d --name "$REST_CONTAINER" --network "$NETWORK" \
    -e PGRST_DB_URI="postgresql://authenticator:postgres@${DB_CONTAINER}:5432/${DB_NAME}" \
    -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon -e PGRST_DB_EXTRA_SEARCH_PATH=public,extensions \
    -e PGRST_DB_MAX_ROWS=1000 -e PGRST_JWT_SECRET="$(jwt_secret)" \
    public.ecr.aws/supabase/postgrest:v14.5 >/dev/null
  # supabase-js addresses <url>/rest/v1/*; this tiny gateway plays Kong's role.
  docker run -d --name "$GW_CONTAINER" --network "$NETWORK" -p "127.0.0.1:${REST_PORT}:8000" \
    -v "$(cd "$(dirname "$0")" && pwd)/audit-gw.js:/app/gw.js:ro" -e TARGET_HOST="$REST_CONTAINER" \
    node:22-bookworm-slim node /app/gw.js >/dev/null
  for _ in $(seq 1 30); do
    curl -fs -o /dev/null "http://127.0.0.1:${REST_PORT}/rest/v1/" -H "apikey: x" && break || sleep 1
  done
  echo "audit database ready: http://127.0.0.1:${REST_PORT}  (db: ${DB_NAME})"
}

down_quiet() {
  docker rm -f "$GW_CONTAINER" "$REST_CONTAINER" >/dev/null 2>&1 || true
  admin_psql -d postgres -c "drop database if exists $DB_NAME with (force)" >/dev/null 2>&1 || true
}
down() { down_quiet; echo "audit database removed"; }

print_env() {
  echo "export AUDIT_REST_URL=http://127.0.0.1:${REST_PORT}"
  echo "export AUDIT_SERVICE_ROLE_KEY=$(service_role_jwt)"
  echo "export AUDIT_PG_URL=postgresql://postgres:postgres@127.0.0.1:54322/${DB_NAME}"
}

case "${1:-}" in
  up) up ;;
  down) down ;;
  env) print_env ;;
  *) echo "usage: $0 up|down|env" >&2; exit 2 ;;
esac
