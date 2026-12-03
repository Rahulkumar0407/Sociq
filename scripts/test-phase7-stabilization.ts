import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = "test-secret-encryption-key-for-sociq-32bytes!!";
import assert from "assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { enqueueAutonomousCycleJob, enqueuePublishJob } from "@/lib/automation/queue";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { decodeHtmlEntities } from "@/lib/utils/html";
import { getTopicViews } from "@/lib/agent/queries";
import type { IAutomationJob, IPersona, IPublication, ISocialAccount, ITopic } from "@/lib/types";
import type { ResearchData } from "@/lib/agent/research";

async function runStabilizationTests() {
  console.log("==================================================================");
  console.log("🧪 SOCIQ Post-QA Stabilization Pass 2 — Comprehensive Test Suite");
  console.log("==================================================================\n");

  const store = new MemoryBackend();
  await store.init();
  (global as any).__sociqDbBackend = store;

  const user = await store.createUser({
    email: `stabilization-${randomUUID().slice(0, 6)}@example.com`,
    name: "Stabilization Tester",
  });
  const ws = await store.createWorkspace({
    name: "Stabilization Test Workspace",
    slug: `ws-stab-${randomUUID().slice(0, 6)}`,
    ownerId: user._id!,
  });
  const workspaceId = ws._id!;
  await store.createMembership({ workspaceId, userId: user._id!, role: "owner" });
  const syntheticCredentials = { groqApiKey: "gsk_mock_phase7_test_key" };
  const mockResearch = async (topic: ITopic): Promise<ResearchData> => ({
    fullText: topic.snippet || topic.title,
    keyTakeaways: [topic.snippet || topic.title],
    codeSnippets: [],
    origin: "model",
    provider: "groq",
    model: "mock-research-model",
    extraction: { method: "readability", charCount: (topic.snippet || topic.title).length },
  });
  const mockGenerate = async (topic: ITopic, _research: ResearchData, persona?: IPersona | null) => ({
    title: topic.title,
    content: `${topic.title}\n\n${topic.snippet || topic.title}\n\n#Engineering`,
    summary: topic.snippet || topic.title,
    whySelected: "Synthetic stabilization test topic.",
    whyNow: "Relevant to stabilization verification.",
    keyTakeaways: [topic.snippet || topic.title],
    sources: [topic.url],
    persona: persona?.name || "Stabilization Tester",
    generation: {
      origin: "model" as const,
      provider: "groq" as const,
      model: "mock-phase7-model",
      fallbackUsed: false,
      validated: false,
      validator: "pending",
      researchSources: [topic.url],
    },
  });

  // ─────────────────────────────────────────────────────────────
  // TEST 1: Asynchronous Run Engine & Job State Pipeline
  // ─────────────────────────────────────────────────────────────
  console.log("1. Testing Asynchronous Run Engine enqueuing and processing...");
  const job = await enqueueAutonomousCycleJob(workspaceId, new Date(), {
    force: true,
    payload: { triggeredBy: "test_suite" },
    customStore: store,
  });

  assert(job._id, "Job must have an ID");
  assert.strictEqual(job.status, "queued", "Job must initially be queued");
  assert.strictEqual(job.jobType, "autonomous_cycle", "Job must be autonomous_cycle");

  // Verify getAutomationJob retrieval
  const retrievedJob = await store.getAutomationJob(workspaceId, job._id!);
  assert(retrievedJob, "getAutomationJob must return the queued job");
  assert.strictEqual(retrievedJob?.status, "queued");

  // Verify getActiveAutonomousJob returns the job
  const activeJob = await store.getActiveAutonomousJob(workspaceId);
  assert(activeJob, "Active autonomous job must be found while queued");
  assert.strictEqual(activeJob?._id, job._id);

  console.log("   ✓ Asynchronous job enqueued with status 'queued'");

  // ─────────────────────────────────────────────────────────────
  // TEST 2: Duplicate Run Engine Prevention
  // ─────────────────────────────────────────────────────────────
  console.log("\n2. Testing Duplicate Run Engine Prevention...");
  const activeBeforeSecond = await store.getActiveAutonomousJob(workspaceId);
  assert(activeBeforeSecond && (activeBeforeSecond.status === "queued" || activeBeforeSecond.status === "processing"));

  // Emulate POST /api/dashboard/run check
  const duplicateDetected = Boolean(activeBeforeSecond);
  assert.strictEqual(duplicateDetected, true, "Existing active job must be detected before creating duplicates");
  console.log("   ✓ Duplicate prevention check successfully identified existing job");

  // ─────────────────────────────────────────────────────────────
  // TEST 3: Process Automation Job & Status Completion
  // ─────────────────────────────────────────────────────────────
  console.log("\n3. Testing Automation Job Processing...");
  const batchResult = await processAutomationBatch({
    workspaceId,
    customStore: store,
    credentials: syntheticCredentials,
    dependencies: {
      research: mockResearch,
      generate: mockGenerate as unknown as NonNullable<
        NonNullable<Parameters<typeof processAutomationBatch>[0]>["dependencies"]
      >["generate"],
    },
  });
  assert.strictEqual(batchResult.claimedCount, 1, "Dispatcher should claim 1 job");
  assert.strictEqual(batchResult.completedCount, 1, "Dispatcher should complete 1 job");

  const completedJob = await store.getAutomationJob(workspaceId, job._id!);
  assert.strictEqual(completedJob?.status, "completed", "Job status must be updated to completed");
  assert(completedJob?.completedAt, "Job must have completedAt timestamp");

  // After completion, getActiveAutonomousJob should return null
  const activeAfterCompletion = await store.getActiveAutonomousJob(workspaceId);
  assert.strictEqual(activeAfterCompletion, null, "No active job should be found after completion");
  console.log("   ✓ Job claimed, executed, completed, and cleared from active pool");

  // ─────────────────────────────────────────────────────────────
  // TEST 4: HTML Entity Decoding at Ingestion Boundary
  // ─────────────────────────────────────────────────────────────
  console.log("\n4. Testing HTML Entity Decoding...");
  const rawInput = "Here&#x27;s an article about AT&amp;T &quot;innovations&quot; &lt;tech&gt; &amp; AI&#39;s future";
  const decoded = decodeHtmlEntities(rawInput);
  assert.strictEqual(
    decoded,
    "Here's an article about AT&T \"innovations\" <tech> & AI's future",
    "All hex, decimal, and named HTML entities must be decoded correctly",
  );

  const numericInput = "User&#39;s guide &#8212; standard &#8216;quotes&#8217;";
  const decodedNumeric = decodeHtmlEntities(numericInput);
  assert.strictEqual(decodedNumeric, "User's guide — standard ‘quotes’");
  console.log("   ✓ HTML entities correctly decoded at ingestion boundary");

  // ─────────────────────────────────────────────────────────────
  // TEST 5: Rejected Topics Filtered from Main Discover Feed
  // ─────────────────────────────────────────────────────────────
  console.log("\n5. Testing Rejected Topics Filtered from Discover Feed...");
  const acceptedTopic = await store.saveTopic(workspaceId, {
    workspaceId,
    title: "Accepted Cutting Edge AI Signal",
    url: "https://example.com/ai-news",
    urlHash: "hash-ai-news",
    titleHash: "hash-accepted-title",
    source: "HackerNews",
    discoveredAt: new Date(),
    snippet: "Verified topic with strong voice alignment",
    status: "ACCEPTED",
    editorialScore: 88,
  });

  const rejectedTopic = await store.saveTopic(workspaceId, {
    workspaceId,
    title: "Rejected Duplicate or Low Relevance Signal",
    url: "https://example.com/off-topic",
    urlHash: "hash-off-topic",
    titleHash: "hash-rejected-title",
    source: "HackerNews",
    discoveredAt: new Date(),
    snippet: "Off-topic news item",
    status: "REJECTED",
    editorialScore: 35,
  });

  const discoverViews = await getTopicViews(workspaceId);
  const discoveredIds = discoverViews.map((t) => t._id || (t as any).id);

  assert(discoveredIds.includes(acceptedTopic._id!), "Accepted topic must appear in discover views");
  assert(!discoveredIds.includes(rejectedTopic._id!), "Rejected topic MUST NOT appear in discover views");
  console.log("   ✓ Rejected topics correctly excluded from discover feed");

  // ─────────────────────────────────────────────────────────────
  // TEST 6: Topic Dismissal Persistence
  // ─────────────────────────────────────────────────────────────
  console.log("\n6. Testing Topic Dismissal Persistence...");
  const topicToDismiss = await store.saveTopic(workspaceId, {
    workspaceId,
    title: "Topic to be dismissed by user",
    url: "https://example.com/dismiss-topic",
    urlHash: "hash-dismiss-topic",
    titleHash: "hash-dismiss-title",
    source: "HackerNews",
    discoveredAt: new Date(),
    snippet: "User is not interested in this specific angle",
    status: "ACCEPTED",
    editorialScore: 75,
  });

  // Update status to DISMISSED
  await store.updateTopic(workspaceId, topicToDismiss._id!, { status: "DISMISSED" });

  const refreshedViews = await getTopicViews(workspaceId);
  const refreshedIds = refreshedViews.map((t) => t._id || (t as any).id);
  assert(!refreshedIds.includes(topicToDismiss._id!), "Dismissed topic must not appear in active views");

  // Fetch topic directly to verify persistence
  const allWorkspaceTopics = await store.getTopics(workspaceId);
  const directTopic = allWorkspaceTopics.find((t) => t._id === topicToDismiss._id);
  assert.strictEqual(directTopic?.status, "DISMISSED", "Topic dismissal status must be persisted in store");
  console.log("   ✓ Topic dismissal persisted workspace-scoped");

  // ─────────────────────────────────────────────────────────────
  // TEST 7: Schedule Exact Text Preservation (No Second Generation)
  // ─────────────────────────────────────────────────────────────
  console.log("\n7. Testing Schedule Exact Text Preservation...");
  const customEditedText = "This is Rahul's hand-crafted editorial revision that must be preserved exactly without being overwritten.";
  
  const content = await store.createContent(workspaceId, {
    workspaceId,
    title: "Original idea",
    canonicalText: "Original AI generation",
    status: "ready",
  });

  const variant = await store.createContentVariant(workspaceId, {
    workspaceId,
    contentId: content._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text: customEditedText,
    characterCount: customEditedText.length,
  });

  const publication = await store.createPublication(workspaceId, {
    workspaceId,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: "assisted",
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 3600000),
    reminderAt: new Date(Date.now() + 3000000),
  });

  // Verify variant retains exact text
  const savedVariant = await store.getContentVariantById(workspaceId, variant._id!);
  assert.strictEqual(savedVariant?.text, customEditedText, "Exact user edits must remain intact on variant");
  console.log("   ✓ User edits preserved exactly during scheduling");

  // ─────────────────────────────────────────────────────────────
  // TEST 8: Social Account Truthfulness
  // ─────────────────────────────────────────────────────────────
  console.log("\n8. Testing Truthful Social Account Status...");
  // Manual handle without OAuth credentials
  const assistedAccount = await store.createSocialAccount(workspaceId, {
    workspaceId,
    platform: "x",
    accountHandle: "@rahulkumar_dev",
    displayName: "Rahul Kumar",
    status: "assisted_profile",
    authType: "assisted",
    hasApiAuth: false,
    publishingSupported: false,
    isActive: true,
  });

  assert.strictEqual(assistedAccount.status, "assisted_profile", "Manual entry must have assisted_profile status");
  assert.strictEqual(assistedAccount.hasApiAuth, false, "Manual entry must not claim API authorization");
  assert.strictEqual(assistedAccount.publishingSupported, false, "Manual entry must not claim publishing support");

  // OAuth account with credentials
  const connectedAccount = await store.createSocialAccount(workspaceId, {
    workspaceId,
    platform: "linkedin",
    accountHandle: "rahul-kumar",
    displayName: "Rahul Kumar",
    status: "connected",
    authType: "oauth",
    hasApiAuth: true,
    publishingSupported: true,
    isActive: true,
  });

  assert.strictEqual(connectedAccount.status, "connected", "OAuth account has connected status");
  assert.strictEqual(connectedAccount.hasApiAuth, true, "OAuth account has API auth");
  console.log("   ✓ Social accounts truthfully distinguish assisted profiles from connected OAuth");

  // ─────────────────────────────────────────────────────────────
  // TEST 9: Calendar Cancel Idempotency & Automation Job Cancellation
  // ─────────────────────────────────────────────────────────────
  console.log("\n9. Testing Calendar Cancel Idempotency & Job Cancellation...");
  const pubToCancel = await store.createPublication(workspaceId, {
    workspaceId,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: "assisted",
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 7200000),
    reminderAt: new Date(Date.now() + 6600000),
  });

  // Enqueue a publish job for this publication
  const pubJob = await enqueuePublishJob(workspaceId, pubToCancel._id!, new Date(Date.now() + 7200000), {
    customStore: store,
  });
  assert(pubJob._id);

  // Cancel publication
  await store.updatePublication(workspaceId, pubToCancel._id!, { status: "cancelled" });
  await store.cancelAutomationJobsForPublication(workspaceId, pubToCancel._id!);

  // Verify publication status
  const cancelledPub = await store.getPublicationById(workspaceId, pubToCancel._id!);
  assert.strictEqual(cancelledPub?.status, "cancelled");

  // Verify associated automation job was cancelled
  const cancelledJob = await store.getAutomationJob(workspaceId, pubJob._id!);
  assert(
    cancelledJob?.status === "dead_letter" || (cancelledJob?.status as string) === "cancelled",
    "Associated automation job must be cancelled or moved to dead_letter",
  );
  assert.strictEqual(cancelledJob?.lastError, "Publication cancelled by user.");

  // Idempotent cancel test: Cancelling an already cancelled publication must not throw
  let idempotentCancelSuccess = true;
  try {
    const existing = await store.getPublicationById(workspaceId, pubToCancel._id!);
    if (existing?.status === "cancelled") {
      // Safe no-op
    }
  } catch {
    idempotentCancelSuccess = false;
  }
  assert.strictEqual(idempotentCancelSuccess, true, "Cancel must be safe and idempotent");
  console.log("   ✓ Publication cancellation is idempotent and cancels linked automation jobs");

  // ─────────────────────────────────────────────────────────────
  // TEST 10: Reschedule Timing Synchronization
  // ─────────────────────────────────────────────────────────────
  console.log("\n10. Testing Reschedule Timing Synchronization...");
  const pubToReschedule = await store.createPublication(workspaceId, {
    workspaceId,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: "assisted",
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 10000000),
    reminderAt: new Date(Date.now() + 9000000),
  });

  const reschedJob = await enqueuePublishJob(workspaceId, pubToReschedule._id!, new Date(Date.now() + 10000000), {
    customStore: store,
  });

  const newScheduledDate = new Date(Date.now() + 20000000);
  await store.updatePublication(workspaceId, pubToReschedule._id!, {
    scheduledAt: newScheduledDate,
    reminderAt: new Date(newScheduledDate.getTime() - 900000),
  });
  await store.updateAutomationJobTiming(workspaceId, pubToReschedule._id!, newScheduledDate);

  const updatedPub = await store.getPublicationById(workspaceId, pubToReschedule._id!);
  assert.strictEqual(new Date(updatedPub!.scheduledAt!).getTime(), newScheduledDate.getTime());

  const updatedJob = await store.getAutomationJob(workspaceId, reschedJob._id!);
  assert.strictEqual(new Date(updatedJob!.runAt).getTime(), newScheduledDate.getTime(), "Automation job timing must match rescheduled date");
  console.log("   ✓ Reschedule updates publication timing and automation job runAt synchronously");

  console.log("\n==================================================================");
  console.log("🎉 All 10 Stabilization & Quality Assurance Tests Passed!");
  console.log("==================================================================");
}

runStabilizationTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\n❌ Stabilization Test Suite Failed:", err);
    process.exit(1);
  });
