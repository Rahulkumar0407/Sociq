import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
import assert from "assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { calculateNextRetry, RETRY_DELAYS_SECONDS } from "@/lib/automation/queue";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { executeAutonomousCycleForWorkspace } from "@/lib/automation/runAutonomousCycle";
import type { IAutomationJob } from "@/lib/types";

async function main() {
  console.log("================================================================");
  console.log("🧪 SOCIQ Phase 3 — Supabase-Native Automation Engine Tests");
  console.log("================================================================\n");

  const store = new MemoryBackend();
  await store.init();
  (global as any).__sociqDbBackend = store;

  // Setup sample users & workspaces
  const userA = await store.createUser({
    email: `auto-user-a-${randomUUID().slice(0, 6)}@example.com`,
    name: "Automation User A",
  });
  const userB = await store.createUser({
    email: `auto-user-b-${randomUUID().slice(0, 6)}@example.com`,
    name: "Automation User B",
  });

  const wsA = await store.createWorkspace({
    name: "Automation Workspace A",
    slug: `auto-ws-a-${randomUUID().slice(0, 6)}`,
    ownerId: userA._id!,
  });
  const wsB = await store.createWorkspace({
    name: "Automation Workspace B",
    slug: `auto-ws-b-${randomUUID().slice(0, 6)}`,
    ownerId: userB._id!,
  });

  const workspaceIdA = wsA._id!;
  const workspaceIdB = wsB._id!;

  // ─── 1. Job Creation & Enqueuing ──────────────────────────
  console.log("1. Testing Automation Job Creation & Enqueuing...");

  const dueTime = new Date(Date.now() - 1000); // 1 sec in past (due now)
  const jobA = await store.createAutomationJob({
    workspaceId: workspaceIdA,
    jobType: "reminder",
    status: "queued",
    runAt: dueTime,
    maxAttempts: 5,
    payload: { sample: "test_data" },
  });

  assert(jobA._id, "Job created with _id");
  assert(jobA.status === "queued", "Job initialized in queued status");
  assert(jobA.attempts === 0, "Job initialized with 0 attempts");
  assert(jobA.maxAttempts === 5, "Job initialized with maxAttempts = 5");

  console.log("   ✅ Job Creation verified.\n");

  // ─── 2. Atomic Job Acquisition & Concurrency Protection ────
  console.log("2. Testing Atomic Job Acquisition & Concurrency Protection...");

  // Worker 1 claims due jobs
  const claimedWorker1 = await store.claimAutomationJobs("worker-1", 10);
  assert(claimedWorker1.length >= 1, "Worker 1 claimed due job");
  assert(claimedWorker1.some((j) => j._id === jobA._id), "Worker 1 claimed specific job A");

  const claimedJobA = claimedWorker1.find((j) => j._id === jobA._id)!;
  assert(claimedJobA.status === "processing", "Claimed job status is processing");
  assert(claimedJobA.lockedBy === "worker-1", "Claimed job locked by worker-1");
  assert(claimedJobA.attempts === 1, "Attempts incremented to 1");

  // Worker 2 attempts to claim concurrently -> must get 0 (already locked)
  const claimedWorker2 = await store.claimAutomationJobs("worker-2", 10);
  assert(
    !claimedWorker2.some((j) => j._id === jobA._id),
    "Worker 2 CANNOT claim job already claimed by worker 1 (Concurrency Lock Verified)",
  );

  console.log("   ✅ Atomic Job Acquisition & Concurrency Protection verified.\n");

  // ─── 3. Successful Job Completion ──────────────────────────
  console.log("3. Testing Job Completion Lifecycle...");

  const completedJob = await store.completeAutomationJob(jobA._id!, "worker-1", claimedJobA.claimToken!);
  assert(completedJob.status === "completed", "Job transitioned to completed");
  assert(completedJob.completedAt !== undefined, "completedAt timestamp set");
  assert(completedJob.lockedBy === undefined, "Lock released on completion");

  console.log("   ✅ Job Completion verified.\n");

  // ─── 4. Exponential Backoff Calculation & Retries ──────────
  console.log("4. Testing Exponential Backoff Calculation & Retries...");

  // Verify backoff ladder: 60s, 300s, 900s, 1800s, dead letter.
  //
  // `calculateNextRetry` applies FULL JITTER (50-100% of the base delay) so
  // concurrent failures do not retry in lockstep against rate limits. These
  // assertions therefore pin `jitterSeed: 1` (the 100% end of the range) to
  // get the base value. Without the seed this test asserted 60s against a
  // function that returns 30-60s, so it failed most runs.
  const r1 = calculateNextRetry(1, 5, new Date(1000000), 1);
  assert(r1.isDeadLetter === false, "Attempt 1 is not dead letter");
  assert(r1.delaySeconds === 60, "Attempt 1 retry delay is 60s (1 min)");

  const r2 = calculateNextRetry(2, 5, new Date(1000000), 1);
  assert(r2.delaySeconds === 300, "Attempt 2 retry delay is 300s (5 min)");

  const r3 = calculateNextRetry(3, 5, new Date(1000000), 1);
  assert(r3.delaySeconds === 900, "Attempt 3 retry delay is 900s (15 min)");

  const r4 = calculateNextRetry(4, 5, new Date(1000000), 1);
  assert(r4.delaySeconds === 1800, "Attempt 4 retry delay is 1800s (30 min)");

  // Jitter must actually shorten the delay (the 50% floor), which is the
  // property the ladder above pins the top of.
  const jittered = calculateNextRetry(1, 5, new Date(1000000), 0);
  assert(jittered.delaySeconds === 30, "Full jitter floors at 50% of the base delay");

  const r5 = calculateNextRetry(5, 5, new Date(1000000));
  assert(r5.isDeadLetter === true, "Attempt 5 (maxAttempts) transitions to dead letter");

  // Test failing a job in store
  const failingJob = await store.createAutomationJob({
    workspaceId: workspaceIdA,
    jobType: "notification",
    status: "queued",
    runAt: dueTime,
    maxAttempts: 3,
  });

  const claimedFailing1 = await store.claimAutomationJobs("worker-retry", 10, workspaceIdA);
  const failingLease1 = claimedFailing1.find((j) => j._id === failingJob._id)!;
  const nextRetryTime = new Date(Date.now() + 60 * 1000);
  const retried = await store.failAutomationJob(
    failingJob._id!,
    "Temporary API timeout",
    nextRetryTime,
    false,
    "worker-retry",
    failingLease1.claimToken!,
  );
  assert(retried.status === "queued", "Retried job status is queued");
  assert(retried.lastError === "Temporary API timeout", "Error message recorded");
  assert(retried.runAt.getTime() === nextRetryTime.getTime(), "Future runAt scheduled");

  console.log("   ✅ Exponential Backoff & Retry verified.\n");

  // ─── 5. Dead-Letter Queue State ────────────────────────────
  console.log("5. Testing Dead-Letter State...");

  const claimedFailing2 = await store.claimAutomationJobs("worker-dead", 10, workspaceIdA, undefined, nextRetryTime);
  const failingLease2 = claimedFailing2.find((j) => j._id === failingJob._id)!;
  const deadJob = await store.failAutomationJob(
    failingJob._id!,
    "Permanent unrecoverable error",
    undefined,
    true,
    "worker-dead",
    failingLease2.claimToken!,
  );
  assert(deadJob.status === "dead_letter", "Job status is dead_letter");
  assert(deadJob.lastError === "Permanent unrecoverable error", "Dead letter reason recorded");

  // Ensure dead letter jobs are NEVER returned by claimAutomationJobs
  const claimedDead = await store.claimAutomationJobs("worker-3", 10);
  assert(!claimedDead.some((j) => j._id === deadJob._id), "Dead letter jobs excluded from worker claims");

  console.log("   ✅ Dead-Letter state verified.\n");

  // ─── 6. Reminder Job Idempotency ───────────────────────────
  console.log("6. Testing Idempotent Publication Reminder Execution...");

  const variantA = await store.createContentVariant(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: randomUUID(),
    platform: "linkedin",
    format: "linkedin_post",
    text: "Autonomous AI engineering principles...",
  });

  const pub = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentVariantId: variantA._id!,
    platform: "linkedin",
    deliveryMode: "assisted",
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 10 * 60 * 1000),
    reminderAt: dueTime,
  });

  const reminderJob = await store.createAutomationJob({
    workspaceId: workspaceIdA,
    jobType: "reminder",
    publicationId: pub._id,
    status: "queued",
    runAt: dueTime,
  });

  // Run dispatcher pass 1
  const dispatchRes1 = await processAutomationBatch({ customStore: store });
  assert(dispatchRes1.completedCount >= 1, "Dispatcher processed reminder job");

  const pubAfter1 = await store.getPublicationById(workspaceIdA, pub._id!);
  assert(pubAfter1?.status === "ready_to_publish", "Publication transitioned to ready_to_publish");
  assert(pubAfter1?.readyAt !== undefined, "readyAt timestamp recorded");

  const activities1 = await store.getActivities(workspaceIdA);
  const readyActivities1 = activities1.filter((a) => a.event === "publication_ready" && a.postId === pub._id);
  assert(readyActivities1.length === 1, "Exactly 1 publication_ready activity emitted");

  // Run dispatcher pass 2 on same publication with a new job -> must be idempotent (no duplicate transitions or activities)
  const dupJob = await store.createAutomationJob({
    workspaceId: workspaceIdA,
    jobType: "reminder",
    publicationId: pub._id,
    status: "queued",
    runAt: dueTime,
  });

  const dispatchRes2 = await processAutomationBatch({ customStore: store });
  assert(dispatchRes2.completedCount >= 1, "Duplicate reminder job completed gracefully");

  const activities2 = await store.getActivities(workspaceIdA);
  const readyActivities2 = activities2.filter((a) => a.event === "publication_ready" && a.postId === pub._id);
  assert(readyActivities2.length === 1, "No duplicate activities created on idempotent re-execution");

  console.log("   ✅ Reminder Idempotency verified.\n");

  // ─── 7. Workspace Isolation ────────────────────────────────
  console.log("7. Testing Multi-Tenant Workspace Isolation...");

  const jobB = await store.createAutomationJob({
    workspaceId: workspaceIdB,
    jobType: "notification",
    status: "queued",
    runAt: dueTime,
  });

  // Scoped worker for Workspace A
  const claimedForA = await store.claimAutomationJobs("worker-a", 10, workspaceIdA);
  assert(!claimedForA.some((j) => j.workspaceId === workspaceIdB), "Workspace A worker cannot claim Workspace B jobs");

  const statsA = await store.getAutomationStats(workspaceIdA);
  const statsB = await store.getAutomationStats(workspaceIdB);
  assert(typeof statsA.queuedJobs === "number", "Workspace A stats accessible");
  assert(typeof statsB.queuedJobs === "number", "Workspace B stats accessible");

  console.log("   ✅ Workspace Isolation verified.\n");

  // ─── 8. Server-Authoritative AUTO vs MANUAL Mode ───────────
  console.log("8. Testing Server-Authoritative AUTO vs MANUAL Mode...");

  // Set Workspace B to MANUAL mode
  await store.setWorkspaceAutomationMode(workspaceIdB, "manual");
  const cycleResultManual = await executeAutonomousCycleForWorkspace(workspaceIdB, new Date(), store);
  assert(cycleResultManual.status === "skipped", "MANUAL mode skips autonomous cycle");
  assert(cycleResultManual.reason?.includes("MANUAL"), "Reason explains MANUAL mode");

  // Set Workspace A to AUTONOMOUS mode
  await store.setWorkspaceAutomationMode(workspaceIdA, "autonomous", 45);
  const stateA = await store.getAgentState(workspaceIdA);
  assert(stateA.automationMode === "autonomous", "AUTONOMOUS mode stored in database");
  assert(stateA.automationIntervalMinutes === 45, "Interval updated to 45 mins");

  console.log("   ✅ AUTO vs MANUAL Server-Authoritative Mode verified.\n");

  // ─── 9. Decoupled Notification Job Execution ───────────────
  console.log("9. Testing Decoupled Notification Job Execution & Isolation...");

  // Enqueue a decoupled notification job
  const notifJob = await store.createAutomationJob({
    workspaceId: workspaceIdA,
    jobType: "notification",
    publicationId: pub._id,
    status: "queued",
    runAt: dueTime,
    payload: { title: "New Publication Ready", platform: "linkedin" },
  });

  const notifDispatch = await processAutomationBatch({ customStore: store });
  assert(notifDispatch.completedCount >= 1, "Notification job processed and completed");

  const completedNotifJob = (await store.claimAutomationJobs("check", 10, workspaceIdA)).find(
    (j) => j._id === notifJob._id,
  );
  assert(!completedNotifJob, "Completed notification job is no longer queued or processing");

  const activitiesNotif = await store.getActivities(workspaceIdA);
  const sentActivity = activitiesNotif.find((a) => a.event === "notification_sent" && a.postId === pub._id);
  assert(sentActivity, "Decoupled notification_sent activity recorded successfully");

  console.log("   ✅ Decoupled Notification Job verified.\n");

  // ─── 10. Scheduling Cadence (next_automation_run_at) ───────
  console.log("10. Testing Scheduling Cadence (next_automation_run_at)...");

  // Set next_automation_run_at in the future for Workspace A
  const futureRunAt = new Date(Date.now() + 20 * 60 * 1000); // 20 mins in future
  await store.updateAgentState(workspaceIdA, {
    automationMode: "autonomous",
    nextAutomationRunAt: futureRunAt,
  });

  // Calling executeAutonomousCycleForWorkspace should be skipped because it is not due yet
  const prematureCycle = await executeAutonomousCycleForWorkspace(workspaceIdA, new Date(), store);
  assert(prematureCycle.status === "skipped", "Premature cycle skipped when next run is in the future");
  assert(prematureCycle.reason?.includes("not due"), "Skip reason identifies future schedule");

  // Verify nextAutomationRunAt is reflected in automation statistics
  const scheduledStats = await store.getAutomationStats(workspaceIdA);
  assert(scheduledStats.nextRunAt !== undefined, "nextRunAt timestamp tracked in stats");
  assert(
    new Date(scheduledStats.nextRunAt!).getTime() === futureRunAt.getTime(),
    "nextRunAt matches scheduled time",
  );

  console.log("   ✅ Scheduling Cadence verified.\n");



  console.log("================================================================");
  console.log("🎉 ALL PHASE 3 AUTOMATION ENGINE TESTS PASSED!");
  console.log("================================================================\n");
}

main().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
