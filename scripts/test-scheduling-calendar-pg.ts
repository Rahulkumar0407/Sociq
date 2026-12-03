import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { SupabaseBackend } from "../lib/db/supabaseBackend";
import { enqueuePublishJob } from "../lib/automation/queue";

const url = process.env.LOCAL_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey || !url.includes("127.0.0.1")) {
  console.error("BLOCKED: Local PostgreSQL/Supabase environment not configured (localhost only).");
  process.exit(2);
}

async function main() {
  const admin = createClient(url!, serviceKey!);
  const store = new SupabaseBackend(admin as any);
  await store.init();

  const { data: authData, error: authErr } = await admin.auth.admin.createUser({
    email: `sched-pg-${Date.now()}@local.test`,
    password: "Password123!",
    email_confirm: true,
  });
  if (authErr || !authData.user) throw authErr ?? new Error("Failed to create test user");
  const userId = authData.user.id;
  const ws = await store.createWorkspace({
    name: "PG Sched Test WS",
    slug: `pg-sched-${Date.now()}`,
    ownerId: userId,
  });
  const wsId = ws._id!;

  // Seed 2 enabled slots
  const slots = await store.ensureScheduleSlots(wsId, ["09:00", "14:00"]);
  assert.equal(slots.length, 2);

  // Seed 2 topics
  const t1 = await store.saveTopic(wsId, {
    workspaceId: wsId,
    title: "Topic One for Concurrent Slot",
    titleHash: `hash-1-${Date.now()}`,
    urlHash: `url-1-${Date.now()}`,
    source: "HackerNews",
    url: "https://example.com/1",
    status: "DISCOVERED",
    discoveredAt: new Date(),
  });
  const t2 = await store.saveTopic(wsId, {
    workspaceId: wsId,
    title: "Topic Two for Replacement",
    titleHash: `hash-2-${Date.now()}`,
    urlHash: `url-2-${Date.now()}`,
    source: "HackerNews",
    url: "https://example.com/2",
    status: "DISCOVERED",
    discoveredAt: new Date(),
  });

  const localDate = "2027-06-15";
  const scheduledAt = new Date("2027-06-15T03:30:00.000Z");

  // 1. Concurrent reserveTopicForSchedule on same (slotId, localDate)
  const [r1, r2] = await Promise.all([
    store.reserveTopicForSchedule({
      workspaceId: wsId,
      topicId: t1._id!,
      slotId: slots[0]._id!,
      localDate,
      scheduledAt,
      timezone: "Asia/Kolkata",
      authorizeGeneration: true,
      authorizeAutoPublish: true,
      replaceExisting: false,
      platform: "linkedin",
    }),
    store.reserveTopicForSchedule({
      workspaceId: wsId,
      topicId: t2._id!,
      slotId: slots[0]._id!,
      localDate,
      scheduledAt,
      timezone: "Asia/Kolkata",
      authorizeGeneration: true,
      authorizeAutoPublish: true,
      replaceExisting: false,
      platform: "linkedin",
    }),
  ]);
  const winners = [r1, r2].filter((r) => !r.conflict);
  const losers = [r1, r2].filter((r) => r.conflict);
  assert.equal(winners.length, 1, "Exactly one concurrent reservation must win");
  assert.equal(losers.length, 1, "Exactly one concurrent reservation must conflict");
  console.log("  PASS  1. Concurrent slot reservations are atomic (1 winner, 1 conflict)");

  // 2. Custom schedule (slotId: null) does not collide with slot-bound occurrence
  const t3 = await store.saveTopic(wsId, {
    workspaceId: wsId,
    title: "Topic Three for Custom Schedule",
    titleHash: `hash-3-${Date.now()}`,
    urlHash: `url-3-${Date.now()}`,
    source: "HackerNews",
    url: "https://example.com/3",
    status: "DISCOVERED",
    discoveredAt: new Date(),
  });
  const customRes = await store.reserveTopicForSchedule({
    workspaceId: wsId,
    topicId: t3._id!,
    slotId: null,
    localDate,
    scheduledAt: new Date("2027-06-15T11:30:00.000Z"),
    timezone: "Asia/Kolkata",
    authorizeGeneration: true,
    authorizeAutoPublish: false,
    replaceExisting: false,
    platform: "linkedin",
  });
  assert.equal(customRes.conflict, false);
  assert.ok(customRes.occurrenceId);
  console.log("  PASS  2. Custom schedule (slotId=null) coexists without slot collision");

  // 3. Replacement (replaceExisting=true) cancels old occurrence & preserves existing content
  const t4 = await store.saveTopic(wsId, {
    workspaceId: wsId,
    title: "Topic Four for Slot Replacement",
    titleHash: `hash-4-${Date.now()}`,
    urlHash: `url-4-${Date.now()}`,
    source: "HackerNews",
    url: "https://example.com/4",
    status: "DISCOVERED",
    discoveredAt: new Date(),
  });
  const oldOccId = winners[0].occurrenceId!;
  const existingContent = await store.createContent(wsId, {
    workspaceId: wsId,
    topicId: t1._id!,
    topicTitle: t1.title,
    sourceText: "Authored draft",
    status: "draft",
    occurrenceId: oldOccId,
  } as any);

  const replaceRes = await store.reserveTopicForSchedule({
    workspaceId: wsId,
    topicId: t4._id!,
    slotId: slots[0]._id!,
    localDate,
    scheduledAt,
    timezone: "Asia/Kolkata",
    authorizeGeneration: true,
    authorizeAutoPublish: true,
    replaceExisting: true,
    platform: "linkedin",
  });
  assert.equal(replaceRes.conflict, false);
  assert.equal(replaceRes.replacedOccurrenceId, oldOccId);
  const oldOccAfter = await store.getSlotOccurrenceById(wsId, oldOccId);
  assert.equal(oldOccAfter?.status, "cancelled");
  const preservedContent = await store.getContentById(wsId, existingContent._id!);
  assert.ok(preservedContent, "Replacement must not delete existing authored content");
  console.log("  PASS  3. Explicit replacement is transactional and preserves existing authored content");

  // 4. Autonomous occurrence reservation does not overwrite manual occurrence on same slot/date
  const autoRes = await store.reserveSlotOccurrence({
    workspaceId: wsId,
    slotId: slots[0]._id!,
    localDate,
    scheduledAt,
    expectedRevision: 1,
    origin: "autonomous",
  });
  assert.equal(autoRes.created, false, "Autonomous reservation must not overwrite occupied slot");
  console.log("  PASS  4. Autonomous reservation respects occupied manual slot");

  // 5. Rescheduling cancels stale publish jobs for linked publication
  const newOccId = replaceRes.occurrenceId!;
  const variant = await store.createContentVariant(wsId, {
    workspaceId: wsId,
    contentId: existingContent._id!,
    platform: "linkedin",
    text: "LinkedIn post body",
    status: "draft",
  } as any);
  const pub = await store.createPublication(wsId, {
    workspaceId: wsId,
    contentId: existingContent._id!,
    contentVariantId: variant._id!,
    occurrenceId: newOccId,
    platform: "linkedin",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt,
  } as any);
  await enqueuePublishJob(wsId, pub._id!, scheduledAt, store);
  const jobsBefore = await store.getActiveJobsForPublication(wsId, pub._id!);
  assert.equal(jobsBefore.length, 1);

  await store.cancelAutomationJobsForPublication(wsId, pub._id!);
  const newTime = new Date("2027-06-16T04:00:00.000Z");
  await store.updatePublication(wsId, pub._id!, { scheduledAt: newTime });
  await enqueuePublishJob(wsId, pub._id!, newTime, store);
  const jobsAfter = await store.getActiveJobsForPublication(wsId, pub._id!);
  assert.equal(jobsAfter.length, 1);
  assert.notEqual(jobsAfter[0]._id, jobsBefore[0]._id, "Reschedule must replace stale job");
  console.log("  PASS  5. Rescheduling invalidates stale jobs and enqueues fresh job");

  console.log("\nAll 5 PG scheduling & calendar correctness scenarios passed!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
