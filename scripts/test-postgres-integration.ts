/**
 * Executable Local PostgreSQL / Supabase Integration Test Harness (18 Scenarios)
 *
 * SAFETY: Refuses to connect to production or any non-local/unapproved remote URL.
 * Requires a running local Supabase / PostgreSQL REST instance:
 *   LOCAL_SUPABASE_URL=http://127.0.0.1:54321
 *   LOCAL_SUPABASE_ANON_KEY=<local-anon-key>
 *   LOCAL_SUPABASE_SERVICE_ROLE_KEY=<local-service-role-key>
 *   npx tsx scripts/test-postgres-integration.ts
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SupabaseBackend } from "@/lib/db/supabaseBackend";
import { needsReconciliation } from "@/lib/publication/idempotency";

function assertLocalUrlOnly(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Refusing invalid LOCAL_SUPABASE_URL: ${rawUrl}`);
  }
  const host = parsed.hostname.toLowerCase();
  const allowedHosts = new Set(["127.0.0.1", "localhost", "0.0.0.0", "host.docker.internal"]);
  if (!allowedHosts.has(host) || host.includes("supabase.co") || host.includes("sociq.live")) {
    throw new Error(
      `SAFETY BLOCK: Refusing to run integration tests against non-local host '${host}'. Only localhost/127.0.0.1 is permitted.`,
    );
  }
  return parsed;
}

async function main() {
  const url = process.env.LOCAL_SUPABASE_URL;
  const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY;
  const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceKey) {
    console.error(
      "BLOCKED: Local PostgreSQL/Supabase environment not configured. Set LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, and LOCAL_SUPABASE_SERVICE_ROLE_KEY (localhost only).",
    );
    process.exit(2);
  }

  assertLocalUrlOnly(url);

  const serviceClient = createClient(url, serviceKey, { auth: { persistSession: false } });
  const anonClient = createClient(url, anonKey, { auth: { persistSession: false } });
  const backendA = new SupabaseBackend(serviceClient);
  const backendB = new SupabaseBackend(serviceClient);

  const suffix = crypto.randomUUID().slice(0, 8);
  const emailA = `pg-int-a-${suffix}@example.com`;
  const emailB = `pg-int-b-${suffix}@example.com`;
  const password = `TestPass!${suffix}`;

  // Create isolated synthetic users & workspaces
  const { data: userAData, error: errUA } = await serviceClient.auth.admin.createUser({
    email: emailA,
    password,
    email_confirm: true,
  });
  if (errUA || !userAData.user) throw errUA || new Error("Failed to create synthetic user A");

  const { data: userBData, error: errUB } = await serviceClient.auth.admin.createUser({
    email: emailB,
    password,
    email_confirm: true,
  });
  if (errUB || !userBData.user) throw errUB || new Error("Failed to create synthetic user B");

  const wsA = await backendA.createWorkspace({
    name: `PG Int WS A ${suffix}`,
    slug: `pg-int-a-${suffix}`,
    ownerId: userAData.user.id,
  });
  await backendA.createMembership({ workspaceId: wsA._id!, userId: userAData.user.id, role: "owner" });

  const wsB = await backendB.createWorkspace({
    name: `PG Int WS B ${suffix}`,
    slug: `pg-int-b-${suffix}`,
    ownerId: userBData.user.id,
  });
  await backendB.createMembership({ workspaceId: wsB._id!, userId: userBData.user.id, role: "owner" });

  // Authenticated client for user A
  const authClientA = createClient(url, anonKey, { auth: { persistSession: false } });
  const { error: signInErr } = await authClientA.auth.signInWithPassword({ email: emailA, password });
  if (signInErr) throw signInErr;

  // Seed slots & topics
  const slots = await backendA.ensureScheduleSlots(wsA._id!, ["09:00", "13:00"]);
  const topic1 = await backendA.saveTopic(wsA._id!, {
    workspaceId: wsA._id!,
    title: `Topic 1 ${suffix}`,
    url: `https://example.com/1-${suffix}`,
    urlHash: crypto.createHash("sha256").update(`1-${suffix}`).digest("hex"),
    titleHash: crypto.createHash("sha256").update(`t1-${suffix}`).digest("hex"),
    source: "RSS",
    discoveredAt: new Date(),
    status: "EVALUATED",
    editorialScore: 95,
  });
  const topic2 = await backendA.saveTopic(wsA._id!, {
    workspaceId: wsA._id!,
    title: `Topic 2 ${suffix}`,
    url: `https://example.com/2-${suffix}`,
    urlHash: crypto.createHash("sha256").update(`2-${suffix}`).digest("hex"),
    titleHash: crypto.createHash("sha256").update(`t2-${suffix}`).digest("hex"),
    source: "RSS",
    discoveredAt: new Date(),
    status: "EVALUATED",
    editorialScore: 90,
  });
  assert.ok(topic1._id && topic2._id);

  // 1. Concurrent occurrence reservation
  const localDate = "2026-12-03";
  const scheduledAt = new Date("2026-12-03T03:30:00.000Z");
  const [occ1a, occ1b] = await Promise.all([
    backendA.reserveSlotOccurrence({
      workspaceId: wsA._id!,
      slotId: slots[0]._id!,
      localDate,
      scheduledAt,
      expectedRevision: slots[0].revision,
    }),
    backendB.reserveSlotOccurrence({
      workspaceId: wsA._id!,
      slotId: slots[0]._id!,
      localDate,
      scheduledAt,
      expectedRevision: slots[0].revision,
    }),
  ]);
  assert.equal(occ1a.occurrenceId, occ1b.occurrenceId, "1. Concurrent occurrence reservation must converge");
  assert.equal(Number(occ1a.created) + Number(occ1b.created), 1, "1. Exactly one reservation creates");

  // 2. Concurrent idea reservation
  const [ideaA, ideaB] = await Promise.all([
    backendA.reserveIdeaForOccurrence(wsA._id!, occ1a.occurrenceId),
    backendB.reserveIdeaForOccurrence(wsA._id!, occ1a.occurrenceId),
  ]);
  assert.ok(ideaA && ideaA === ideaB, "2. Concurrent idea reservation must return the same topic");

  // 3. Concurrent content creation
  const [c1, c2] = await Promise.all([
    backendA.createContent(wsA._id!, {
      workspaceId: wsA._id!,
      occurrenceId: occ1a.occurrenceId,
      title: "Concurrent Content",
      canonicalText: "Body",
      status: "ready",
    }),
    backendB.createContent(wsA._id!, {
      workspaceId: wsA._id!,
      occurrenceId: occ1a.occurrenceId,
      title: "Concurrent Content 2",
      canonicalText: "Body 2",
      status: "ready",
    }),
  ]);
  assert.equal(c1._id, c2._id, "3. Concurrent content creation must be idempotent per occurrence");

  const variant = await backendA.createContentVariant(wsA._id!, {
    workspaceId: wsA._id!,
    contentId: c1._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text: "Body",
    characterCount: 4,
  });

  // 4. Concurrent publication creation
  const [p1, p2] = await Promise.all([
    backendA.createPublication(wsA._id!, {
      workspaceId: wsA._id!,
      occurrenceId: occ1a.occurrenceId,
      contentId: c1._id!,
      contentVariantId: variant._id!,
      platform: "linkedin",
      deliveryMode: "api",
      status: "scheduled",
      scheduledAt,
    }),
    backendB.createPublication(wsA._id!, {
      workspaceId: wsA._id!,
      occurrenceId: occ1a.occurrenceId,
      contentId: c1._id!,
      contentVariantId: variant._id!,
      platform: "linkedin",
      deliveryMode: "api",
      status: "scheduled",
      scheduledAt,
    }),
  ]);
  assert.equal(p1._id, p2._id, "4. Concurrent publication creation must be idempotent per occurrence");

  // 5. Concurrent job enqueue
  const [j1, j2] = await Promise.all([
    backendA.createAutomationJob({
      workspaceId: wsA._id!,
      jobType: "autonomous_cycle",
      status: "queued",
      runAt: new Date(),
      payload: { occurrenceId: occ1a.occurrenceId },
    }),
    backendB.createAutomationJob({
      workspaceId: wsA._id!,
      jobType: "autonomous_cycle",
      status: "queued",
      runAt: new Date(),
      payload: { occurrenceId: occ1a.occurrenceId },
    }),
  ]);
  assert.equal(j1._id, j2._id, "5. Concurrent job enqueue must deduplicate by occurrenceId");

  // 6. Concurrent worker claims
  const [claim1, claim2] = await Promise.all([
    backendA.claimAutomationJobs("pg-worker-1", 10, wsA._id!, ["autonomous_cycle"]),
    backendB.claimAutomationJobs("pg-worker-2", 10, wsA._id!, ["autonomous_cycle"]),
  ]);
  assert.equal(claim1.length + claim2.length, 1, "6. Only one worker may claim a job");
  const activeLease = claim1[0] || claim2[0];
  assert.ok(activeLease.claimToken, "6. Claim must return claimToken");

  // 7. Stale lease rejection
  await assert.rejects(
    () => backendA.completeAutomationJob(activeLease._id!, activeLease.lockedBy!, crypto.randomUUID()),
    /lease fenced/i,
    "7. Stale claimToken must be rejected",
  );

  // 8. Missing claim token rejection
  await assert.rejects(
    () => backendA.completeAutomationJob(activeLease._id!, activeLease.lockedBy!, ""),
    /required/i,
    "8. Missing claimToken must be rejected",
  );

  // 9. Retry exhaustion
  await backendA.failAutomationJob(activeLease._id!, "err", undefined, true, activeLease.lockedBy!, activeLease.claimToken!);
  const afterExhaust = await backendA.claimAutomationJobs("pg-worker-3", 10, wsA._id!, ["autonomous_cycle"]);
  assert.equal(afterExhaust.length, 0, "9. Dead-lettered job cannot be re-claimed");

  // 10. Unresolved publication attempt protection
  const pubWithInFlight = await backendA.updatePublication(wsA._id!, p1._id!, {
    status: "publishing",
    metadata: { externalTransmissionStartedAt: new Date().toISOString() },
  });
  assert.equal(needsReconciliation(pubWithInFlight), true, "10. Unresolved in-flight publishing triggers reconciliation");

  // 11. Cross-workspace access rejection (RLS)
  const { data: crossRows } = await authClientA.from("publications").select("id").eq("workspace_id", wsB._id!);
  assert.equal((crossRows || []).length, 0, "11. Authenticated user A must not read workspace B publications");

  // 12. Anonymous RPC execution rejection
  const { error: anonRpcErr } = await anonClient.rpc("claim_automation_jobs", { p_worker_id: "anon" });
  assert.ok(anonRpcErr, "12. Anonymous worker RPC execution must be rejected");

  // 13. Authenticated worker RPC execution rejection
  const { error: authRpcErr } = await authClientA.rpc("claim_automation_jobs", { p_worker_id: "auth-user" });
  assert.ok(authRpcErr, "13. Authenticated user worker RPC execution must be rejected");

  // 14. Authorized service-role execution
  const { error: svcRpcErr } = await serviceClient.rpc("claim_automation_jobs", {
    p_worker_id: "svc-worker",
    p_batch_size: 1,
    p_workspace_id: wsA._id!,
  });
  assert.equal(svcRpcErr, null, "14. Service-role worker RPC execution must succeed");

  // 15. Required authenticated RLS helper execution
  const { data: ownRows, error: ownErr } = await authClientA
    .from("publications")
    .select("id")
    .eq("workspace_id", wsA._id!);
  assert.equal(ownErr, null, "15. Authenticated workspace member RLS helper query must succeed");
  assert.ok((ownRows || []).length >= 1, "15. Authenticated member can read own workspace publication");

  // 16. Credential blocker persistence & recovery
  const blockedUntil = new Date(Date.now() + 60 * 60 * 1000);
  await backendA.updateAgentState(wsA._id!, {
    aiProviderBlocked: true,
    aiProviderBlockReason: "Missing key",
    aiProviderBlockUntil: blockedUntil,
  });
  const blockedState = await backendA.getAgentState(wsA._id!);
  assert.equal(blockedState.aiProviderBlocked, true, "16. Blocker persisted");
  await backendA.updateAgentState(wsA._id!, { aiProviderBlocked: false, aiProviderBlockReason: undefined, aiProviderBlockUntil: undefined });

  // 17. Legacy duplicate autopilot publications rejected by unique index
  const dupAt = new Date("2026-12-04T03:30:00.000Z");
  await serviceClient.from("publications").insert({
    workspace_id: wsA._id!,
    content_id: c1._id!,
    content_variant_id: variant._id!,
    platform: "linkedin",
    delivery_mode: "api",
    status: "scheduled",
    scheduled_at: dupAt.toISOString(),
    metadata: { source: "autopilot" },
  });
  const { error: dupErr } = await serviceClient.from("publications").insert({
    workspace_id: wsA._id!,
    content_id: c1._id!,
    content_variant_id: variant._id!,
    platform: "linkedin",
    delivery_mode: "api",
    status: "scheduled",
    scheduled_at: dupAt.toISOString(),
    metadata: { source: "autopilot" },
  });
  assert.ok(dupErr, "17. Duplicate active autopilot publication for same slot/time must be rejected by DB index");

  // 18. Cancellation & schedule revision protection
  await assert.rejects(
    () =>
      backendA.reserveSlotOccurrence({
        workspaceId: wsA._id!,
        slotId: slots[1]._id!,
        localDate,
        scheduledAt,
        expectedRevision: slots[1].revision + 99,
      }),
    /stale schedule revision/i,
    "18. Stale schedule revision must be rejected",
  );

  console.log(JSON.stringify({ ok: true, postgresScenariosPassed: 18 }, null, 2));
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
