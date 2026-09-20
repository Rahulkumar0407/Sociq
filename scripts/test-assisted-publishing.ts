import "./loadEnv";
import assert from "assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import {
  assertValidTransition,
  computeReminderAt,
  isValidTransition,
} from "@/lib/publication/lifecycle";
import { processScheduledReminders } from "@/lib/publication/reminder";
import { getPlatformConfig } from "@/lib/publication/platforms";
import type { IPublication, PublicationStatus } from "@/lib/types";

async function main() {
  console.log("================================================================");
  console.log("🧪 SOCIQ Phase 2 — Real Publication & Assisted Publishing Tests");
  console.log("================================================================\n");

  const store = new MemoryBackend();
  await store.init();

  const userA = await store.createUser({
    email: `pub-user-a-${randomUUID().slice(0, 6)}@example.com`,
    name: "Publisher A",
  });
  const userB = await store.createUser({
    email: `pub-user-b-${randomUUID().slice(0, 6)}@example.com`,
    name: "Publisher B",
  });

  const wsA = await store.createWorkspace({
    name: "Workspace A",
    slug: `ws-a-${randomUUID().slice(0, 6)}`,
    ownerId: userA._id!,
  });
  const wsB = await store.createWorkspace({
    name: "Workspace B",
    slug: `ws-b-${randomUUID().slice(0, 6)}`,
    ownerId: userB._id!,
  });

  const workspaceIdA = wsA._id!;
  const workspaceIdB = wsB._id!;

  // 1. Setup sample Content and ContentVariants for Workspace A
  const ideaA = await store.createContentIdea(workspaceIdA, {
    workspaceId: workspaceIdA,
    title: "Understanding FlashAttention 3",
    sourceType: "user",
  });
  const contentA = await store.createContent(workspaceIdA, {
    workspaceId: workspaceIdA,
    ideaId: ideaA._id,
    title: "FlashAttention 3 Architecture",
    canonicalText: "Detailed canonical text on Hopper FP8 attention...",
    status: "ready",
  });
  const variantA = await store.createContentVariant(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: contentA._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text: "Why FlashAttention-3 matters for systems engineering leaders...",
  });

  console.log("1. Testing Publication Creation & Workspace Isolation...");

  const schedTime = new Date(Date.now() + 60 * 60 * 1000); // 1 hour in future
  const reminderTime = computeReminderAt(schedTime, 15); // 15 mins before

  const pubA = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: contentA._id,
    contentVariantId: variantA._id!,
    platform: "linkedin",
    deliveryMode: "assisted",
    status: "scheduled",
    scheduledAt: schedTime,
    reminderAt: reminderTime,
  });

  assert(pubA._id, "Publication created with _id");
  assert(pubA.status === "scheduled", "Publication status is scheduled");
  assert(pubA.deliveryMode === "assisted", "Delivery mode is assisted");
  assert(pubA.platform === "linkedin", "Platform is linkedin");

  // Multi-tenant isolation
  const fetchedA = await store.getPublicationById(workspaceIdA, pubA._id!);
  assert(fetchedA !== null, "Workspace A can fetch its publication");

  const fetchedB = await store.getPublicationById(workspaceIdB, pubA._id!);
  assert(fetchedB === null, "Workspace B CANNOT access Workspace A publication");

  const listB = await store.listPublications(workspaceIdB);
  assert(listB.length === 0, "Workspace B publication list is empty");

  console.log("   ✅ Publication Creation & Isolation verified.\n");

  console.log("2. Testing Publication Lifecycle State Machine...");

  // Valid transitions
  assert(isValidTransition("draft", "scheduled") === true, "draft -> scheduled is valid");
  assert(isValidTransition("scheduled", "ready_to_publish") === true, "scheduled -> ready_to_publish is valid");
  assert(isValidTransition("ready_to_publish", "user_published") === true, "ready_to_publish -> user_published is valid");
  assert(isValidTransition("scheduled", "cancelled") === true, "scheduled -> cancelled is valid");
  assert(isValidTransition("ready_to_publish", "scheduled") === true, "ready_to_publish -> scheduled (reschedule) is valid");

  // Invalid illegal transitions
  assert(isValidTransition("cancelled", "user_published") === false, "cancelled -> user_published is prohibited");
  assert(isValidTransition("user_published", "draft") === false, "user_published -> draft is prohibited");
  assert(isValidTransition("user_published", "scheduled") === false, "user_published -> scheduled is prohibited");

  let caughtIllegal = false;
  try {
    assertValidTransition("user_published", "draft");
  } catch {
    caughtIllegal = true;
  }
  assert(caughtIllegal, "assertValidTransition throws on illegal state transition");

  console.log("   ✅ Publication State Machine transitions verified.\n");

  console.log("3. Testing Reminder Engine & Threshold Sweep...");

  // Create a publication whose reminder is due now
  const duePub = await store.createPublication(workspaceIdA, {
    workspaceId: workspaceIdA,
    contentId: contentA._id,
    contentVariantId: variantA._id!,
    platform: "x",
    deliveryMode: "assisted",
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 10 * 60 * 1000), // in 10 mins
    reminderAt: new Date(Date.now() - 5 * 60 * 1000),   // reminder was 5 mins ago (due)
  });

  const dueList = await store.getPublicationsReadyForReminder(new Date());
  assert(dueList.length >= 1, "getPublicationsReadyForReminder found due publication");
  assert(dueList.some((p) => p._id === duePub._id), "Found specific due publication");

  // Run reminder processor
  const processed = await processScheduledReminders(new Date(), undefined, store);
  assert(processed.processedCount >= 1, "Reminder sweep processed at least 1 publication");

  const refreshedDuePub = await store.getPublicationById(workspaceIdA, duePub._id!);
  assert(refreshedDuePub?.status === "ready_to_publish", "Due publication transitioned to ready_to_publish");
  assert(refreshedDuePub?.readyAt !== undefined, "readyAt timestamp recorded");

  // Ensure running sweep a second time is idempotent (doesn't re-process ready posts)
  const secondSweep = await processScheduledReminders(new Date(), undefined, store);
  assert(
    !secondSweep.updatedPublicationIds.includes(duePub._id!),
    "Second reminder sweep ignores already-ready publication",
  );

  console.log("   ✅ Reminder Engine & Idempotent Sweep verified.\n");

  console.log("4. Testing User Confirmation (USER_PUBLISHED)...");

  const confirmNow = new Date();
  const confirmedPub = await store.updatePublication(workspaceIdA, duePub._id!, {
    status: "user_published",
    publishedAt: confirmNow,
    userPublishedAt: confirmNow,
  });

  assert(confirmedPub.status === "user_published", "Status updated to user_published");
  assert(confirmedPub.userPublishedAt !== undefined, "userPublishedAt timestamp stored");

  // Log activity
  await store.saveActivity(workspaceIdA, {
    workspaceId: workspaceIdA,
    timestamp: confirmNow,
    event: "publication_confirmed",
    postId: confirmedPub._id,
  });

  const activities = await store.getActivities(workspaceIdA);
  const confirmActivity = activities.find((a) => a.event === "publication_confirmed");
  assert(confirmActivity !== undefined, "publication_confirmed activity logged");

  console.log("   ✅ User Confirmation & Activity logging verified.\n");

  console.log("5. Testing Rescheduling & Cancellation...");

  // Reschedule pubA
  const newSchedTime = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 hours future
  const newReminderTime = computeReminderAt(newSchedTime, 30); // 30 min reminder
  const rescheduledPub = await store.updatePublication(workspaceIdA, pubA._id!, {
    status: "scheduled",
    scheduledAt: newSchedTime,
    reminderAt: newReminderTime,
  });

  assert(rescheduledPub.status === "scheduled", "Status remains scheduled on reschedule");
  assert(rescheduledPub.scheduledAt?.getTime() === newSchedTime.getTime(), "New scheduledAt applied");
  assert(rescheduledPub.reminderAt?.getTime() === newReminderTime.getTime(), "New reminderAt calculated");

  // Cancel pubA
  const cancelledPub = await store.updatePublication(workspaceIdA, pubA._id!, {
    status: "cancelled",
    cancelledAt: new Date(),
  });
  assert(cancelledPub.status === "cancelled", "Status is cancelled");
  assert(cancelledPub.cancelledAt !== undefined, "cancelledAt is set");

  // Verify cancelled publication will not be picked up by reminder sweep
  const cancelledDueList = await store.getPublicationsReadyForReminder(new Date(Date.now() + 3 * 60 * 60 * 1000));
  assert(!cancelledDueList.some((p) => p._id === pubA._id), "Cancelled publication excluded from reminder sweep");

  console.log("   ✅ Rescheduling & Cancellation verified.\n");

  console.log("6. Testing Platform Configuration & Character Bounds...");

  const liConfig = getPlatformConfig("linkedin");
  assert(liConfig.charLimit === 3000, "LinkedIn limit is 3000");
  assert(liConfig.webComposerUrl.includes("linkedin.com"), "LinkedIn URL matches");

  const xConfig = getPlatformConfig("x");
  assert(xConfig.charLimit === 280, "X limit is 280");
  assert(xConfig.webComposerUrl.includes("x.com"), "X URL matches");

  const igConfig = getPlatformConfig("instagram");
  assert(igConfig.requiresMedia === true, "Instagram requires media");

  console.log("   ✅ Platform Configuration verified.\n");

  console.log("================================================================");
  console.log("🎉 ALL PHASE 2 ASSISTED PUBLISHING TESTS PASSED!");
  console.log("================================================================\n");
}

main().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
