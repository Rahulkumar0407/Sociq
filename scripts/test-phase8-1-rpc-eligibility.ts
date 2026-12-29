// @ts-nocheck
// scripts/test-phase8-1-rpc-eligibility.ts
//
// Real local PostgreSQL integration test for the Phase 8.1 fix to
// sociq_due_work (migration 0046). Connects directly to the local Supabase
// Postgres (127.0.0.1:54322) so multiple statements can run in one transaction.
//
// Prerequisites: local Supabase stack running (`supabase start`), migration 0046
// applied (`supabase db push`).
//
// Run: npx tsx scripts/test-phase8-1-rpc-eligibility.ts
import { Client } from "pg";

const DB = {
  host: "127.0.0.1",
  port: 54322,
  user: "postgres",
  password: "postgres",
  database: "postgres",
};

const WORKSPACE_ID = "27672428-4137-4f2e-9a22-f9ff06bf69db";
const CONTENT_ID = "11111111-1111-1111-1111-111111111111";
const VARIANT_ID = "22222222-2222-2222-2222-222222222222";
const SECRET = "test-secret-value-12345";

type RpcResult = {
  publishDue: boolean;
  notificationsDue: boolean;
  preparationDue: boolean;
  discoveryDue: boolean;
};

async function rpc(client: Client): Promise<RpcResult> {
  const r = await client.query(
    "SELECT public.sociq_due_work(now(), $1::uuid, $2::text) AS r",
    [WORKSPACE_ID, SECRET],
  );
  return r.rows[0].r as RpcResult;
}

async function setup(client: Client) {
  await client.query(
    "INSERT INTO contents (id, workspace_id, status) VALUES ($1::uuid, $2::uuid, 'draft') ON CONFLICT (id) DO NOTHING",
    [CONTENT_ID, WORKSPACE_ID],
  );
  await client.query(
    "INSERT INTO content_variants (id, workspace_id, content_id, platform, format, text, character_count) VALUES ($1::uuid, $2::uuid, $3::uuid, 'linkedin', 'linkedin_post', 'test', 4) ON CONFLICT (id) DO NOTHING",
    [VARIANT_ID, WORKSPACE_ID, CONTENT_ID],
  );
}

async function cleanup(client: Client) {
  await client.query("DELETE FROM publications WHERE workspace_id = $1::uuid", [WORKSPACE_ID]);
  await client.query("DELETE FROM automation_jobs WHERE workspace_id = $1::uuid AND id = '99999999-9999-9999-9999-999999999999'::uuid", [WORKSPACE_ID]);
}

let passed = 0;
let failed = 0;
function assert(name: string, cond: boolean, detail?: string) {
  if (cond) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    failed++;
    console.log(`  [FAIL] ${name}${detail ? " — " + detail : ""}`);
  }
}

async function main() {
  const client = new Client(DB);
  await client.connect();
  await setup(client);

  // Scenario 1: empty queue -> all flags false
  {
    const r = await rpc(client);
    assert("empty queue: publishDue=false", r.publishDue === false, JSON.stringify(r));
  }

  // Scenario 2: terminal MISSED_DEADLINE missed pub -> publishDue=false
  await client.query(
    "INSERT INTO publications (id, workspace_id, content_variant_id, platform, status, scheduled_at, delivery_mode, attempt_count, metadata, error_message) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'linkedin', 'missed', now() - interval '1 hour', 'api', 0, '{\"lastErrorCode\":\"MISSED_DEADLINE\"}'::jsonb, '[MISSED_DEADLINE] Publication slot expired before dispatch.')",
    [WORKSPACE_ID, VARIANT_ID],
  );
  {
    const r = await rpc(client);
    assert("terminal missed (metadata): publishDue=false", r.publishDue === false, JSON.stringify(r));
  }
  await cleanup(client);
  await setup(client);

  // Scenario 3: terminal missed with NULL metadata but MISSED_DEADLINE message -> publishDue=false
  await client.query(
    "INSERT INTO publications (id, workspace_id, content_variant_id, platform, status, scheduled_at, delivery_mode, attempt_count, metadata, error_message) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'linkedin', 'missed', now() - interval '1 hour', 'api', 0, NULL, '[MISSED_DEADLINE] Publication slot expired before dispatch.')",
    [WORKSPACE_ID, VARIANT_ID],
  );
  {
    const r = await rpc(client);
    assert("terminal missed (null metadata): publishDue=false", r.publishDue === false, JSON.stringify(r));
  }
  await cleanup(client);
  await setup(client);

  // Scenario 4: eligible scheduled publication -> publishDue=true
  await client.query(
    "INSERT INTO publications (id, workspace_id, content_variant_id, platform, status, scheduled_at, delivery_mode, attempt_count) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'linkedin', 'scheduled', now() - interval '1 hour', 'api', 0)",
    [WORKSPACE_ID, VARIANT_ID],
  );
  {
    const r = await rpc(client);
    assert("eligible scheduled: publishDue=true", r.publishDue === true, JSON.stringify(r));
  }
  await cleanup(client);
  await setup(client);

  // Scenario 5: recoverable missed publication -> publishDue=true
  await client.query(
    "INSERT INTO publications (id, workspace_id, content_variant_id, platform, status, scheduled_at, delivery_mode, attempt_count, error_message) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'linkedin', 'missed', now() - interval '1 hour', 'api', 0, 'some retryable failure')",
    [WORKSPACE_ID, VARIANT_ID],
  );
  {
    const r = await rpc(client);
    assert("recoverable missed: publishDue=true", r.publishDue === true, JSON.stringify(r));
  }
  await cleanup(client);
  await setup(client);

  // Scenario 6: future scheduled publication -> publishDue=false
  await client.query(
    "INSERT INTO publications (id, workspace_id, content_variant_id, platform, status, scheduled_at, delivery_mode, attempt_count) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'linkedin', 'scheduled', now() + interval '1 hour', 'api', 0)",
    [WORKSPACE_ID, VARIANT_ID],
  );
  {
    const r = await rpc(client);
    assert("future scheduled: publishDue=false", r.publishDue === false, JSON.stringify(r));
  }
  await cleanup(client);
  await setup(client);

  // Scenario 7: queued publish job -> publishDue=true
  const jobId = "99999999-9999-9999-9999-999999999999";
  await client.query(
    "INSERT INTO automation_jobs (id, workspace_id, job_type, status, run_at, attempts, max_attempts) VALUES ($1::uuid, $2::uuid, 'publish', 'queued', now() - interval '1 minute', 0, 5)",
    [jobId, WORKSPACE_ID],
  );
  {
    const r = await rpc(client);
    assert("queued publish job: publishDue=true", r.publishDue === true, JSON.stringify(r));
  }
  await client.query("DELETE FROM automation_jobs WHERE id = $1::uuid", [jobId]);

  // Scenario 8: mixed terminal + actionable -> publishDue=true
  await client.query(
    "INSERT INTO publications (id, workspace_id, content_variant_id, platform, status, scheduled_at, delivery_mode, attempt_count, metadata, error_message) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'linkedin', 'missed', now() - interval '1 hour', 'api', 0, '{\"lastErrorCode\":\"MISSED_DEADLINE\"}'::jsonb, '[MISSED_DEADLINE] Publication slot expired before dispatch.')",
    [WORKSPACE_ID, VARIANT_ID],
  );
  // actionable via queued job instead (variant uniqueness)
  await client.query(
    "INSERT INTO automation_jobs (id, workspace_id, job_type, status, run_at, attempts, max_attempts) VALUES ($1::uuid, $2::uuid, 'publish', 'queued', now() - interval '1 minute', 0, 5)",
    [jobId, WORKSPACE_ID],
  );
  {
    const r = await rpc(client);
    assert("mixed (terminal pub + queued job): publishDue=true", r.publishDue === true, JSON.stringify(r));
  }
  await client.query("DELETE FROM automation_jobs WHERE id = $1::uuid", [jobId]);
  await cleanup(client);

  await client.end();
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});