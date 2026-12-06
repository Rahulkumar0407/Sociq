/**
 * Bug Condition Exploration Test: AI Credentials Missing with Automation Enabled
 *
 * This test verifies Bug Condition 1.1 from the autonomous pipeline reliability fix:
 * "When AI credentials are missing but automation is enabled, the system should fail
 * gracefully rather than creating stuck jobs."
 *
 * Expected behavior on UNFIXED code: Test FAILS because:
 * - aiProviderBlocked flag is NOT set after credential failure
 * - User has no clear recovery path
 *
 * Expected behavior on FIXED code: Test PASSES because:
 * - aiProviderBlocked flag is set after credential failure
 * - User sees clear guidance for recovery
 *
 * Run with: npx tsx scripts/test-bug-credential-missing.ts
 *
 * Validates: Requirements 2.1 - Credential pre-check blocks automation before job creation
 */

import assert from "node:assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "../lib/db/memoryStore";
import {
  executeAutonomousCycleForWorkspace,
  runPublicationPreparationSweep,
} from "../lib/automation/runAutonomousCycle";
import type { IAgentState, IWorkspace } from "../lib/types";

/**
 * Property: For any workspace with automation enabled but missing AI credentials,
 * the system must NOT create automation jobs that will get stuck.
 *
 * The correct behavior is to:
 * 1. Detect missing credentials BEFORE creating jobs
 * 2. Return early with a clear error code (AI_PROVIDER_REQUIRED)
 * 3. Set aiProviderBlocked flag on the agent state for recovery UI
 * 4. NOT create any queued/processing jobs
 */
async function testMissingCredentialsBlocksJobCreation(): Promise<void> {
  const store = new MemoryBackend();
  await store.init();

  // Create workspace with owner
  const workspace = await store.createWorkspace({
    name: "Test Workspace - No Credentials",
    slug: `test-no-creds-${Date.now()}`,
    ownerId: `user-no-creds-${randomUUID()}`,
  });
  const workspaceId = workspace._id!;
  const ownerId = workspace.ownerId;

  // Create agent state with AUTONOMOUS mode enabled but NO credentials
  // This is the bug condition: automation is enabled but AI provider is missing
  const initialState = await store.getAgentState(workspaceId);
  await store.updateAgentState(workspaceId, {
    automationMode: "autonomous",
    autoPublishEnabled: true,
    publishingConsent: true,
    isProcessing: false,
  });

  // Verify bug condition is set: automation enabled but no credentials stored
  const stateBefore = await store.getAgentState(workspaceId);
  assert.equal(
    stateBefore.automationMode,
    "autonomous",
    "Bug condition: automation mode should be autonomous",
  );

  // Execute autonomous cycle with missing credentials
  // FIXED code should:
  // 1. Return early with status 'failed' and errorCode 'AI_PROVIDER_REQUIRED'
  // 2. Set aiProviderBlocked = true on agent state
  // UNFIXED code will:
  // 1. Return with error but NOT set aiProviderBlocked flag
  const result = await executeAutonomousCycleForWorkspace(
    workspaceId,
    new Date(),
    store,
    {
      userId: ownerId,
      credentials: {}, // Empty credentials - this is the bug condition
    },
  );

  console.log("Result:", JSON.stringify(result, null, 2));

  // ASSERTION 1: No automation jobs should be created in a stuck state
  const jobs = await store.listAutomationJobs(workspaceId, {});
  const stuckJobs = jobs.filter(
    (j) =>
      j.status === "queued" ||
      j.status === "processing" ||
      (j.status === "failed" && !j.lastError?.includes("AI_PROVIDER_REQUIRED")),
  );

  if (stuckJobs.length > 0) {
    console.error(
      `FAIL: Found ${stuckJobs.length} stuck jobs after missing credential run`,
    );
    console.error(
      "Stuck jobs:",
      stuckJobs.map((j) => ({ id: j._id, status: j.status, error: j.lastError })),
    );
    throw new Error(
      `BUG EXPOSED: ${stuckJobs.length} jobs created without credential check - jobs get stuck`,
    );
  }

  // ASSERTION 2: The result should indicate failure with clear error code
  if (result.status === "completed") {
    throw new Error(
      "BUG EXPOSED: Autonomous cycle completed despite missing AI credentials",
    );
  }

  // ASSERTION 3: Error code should be AI_PROVIDER_REQUIRED (or similar)
  const validErrorCodes = [
    "AI_PROVIDER_REQUIRED",
    "AI_PROVIDER_INVALID",
    "AI_PROVIDER_RATE_LIMITED",
    "AI_PROVIDER_UNAVAILABLE",
  ];
  const hasValidErrorCode =
    result.errorCode && validErrorCodes.includes(result.errorCode);
  const errorMessageIncludesGuidance =
    result.error?.includes("Groq") ||
    result.error?.includes("Gemini") ||
    result.error?.includes("API key") ||
    result.error?.includes("Settings");

  if (result.status === "failed" && !hasValidErrorCode && !errorMessageIncludesGuidance) {
    console.error("Result error code:", result.errorCode);
    console.error("Result error message:", result.error);
    throw new Error(
      "INCOMPLETE FIX: Failed but without clear error code or guidance",
    );
  }

  // ASSERTION 4: aiProviderBlocked flag MUST be set for recovery UI
  // This is the KEY bug condition - the flag should be set so the UI can show
  // a clear recovery path to the user
  const stateAfter = await store.getAgentState(workspaceId);
  if (!stateAfter.aiProviderBlocked) {
    console.error("Agent state after:", {
      aiProviderBlocked: stateAfter.aiProviderBlocked,
      aiProviderBlockReason: stateAfter.aiProviderBlockReason,
    });
    throw new Error(
      "BUG EXPOSED: aiProviderBlocked flag NOT set after credential failure - user has no recovery path",
    );
  }

  // ASSERTION 5: aiProviderBlockReason should be set to AI_PROVIDER_REQUIRED
  if (stateAfter.aiProviderBlockReason !== "AI_PROVIDER_REQUIRED") {
    console.error("Agent state block reason:", stateAfter.aiProviderBlockReason);
    throw new Error(
      "BUG EXPOSED: aiProviderBlockReason not set to AI_PROVIDER_REQUIRED",
    );
  }

  console.log("✓ PASS: Missing credentials properly blocked automation and set recovery flags");
}

/**
 * Property: For any preparation sweep run without credentials,
 * the system must NOT create autonomous_cycle jobs AND must set aiProviderBlocked.
 */
async function testPreparationSweepMissingCredentials(): Promise<void> {
  const store = new MemoryBackend();
  await store.init();

  const workspace = await store.createWorkspace({
    name: "Test Prep Sweep - No Credentials",
    slug: `test-prep-no-creds-${Date.now()}`,
    ownerId: `user-prep-no-creds-${randomUUID()}`,
  });
  const workspaceId = workspace._id!;
  const ownerId = workspace.ownerId;

  // Setup autonomous mode with all required flags
  await store.updateAgentState(workspaceId, {
    automationMode: "autonomous",
    autoPublishEnabled: true,
    publishingConsent: true,
    postingTimes: ["09:00"],
    timezone: "UTC",
    isProcessing: false,
  });

  // Create a posting slot
  await store.ensureScheduleSlots(workspaceId, ["09:00"]);

  // Run preparation sweep with credential check that throws
  const credentialCheck = async (userId: string, workspaceId: string): Promise<void> => {
    throw new Error("Add a Groq or Gemini API key in Settings to use AI features.");
  };

  // Run preparation sweep 15 minutes before today's 09:00 UTC slot so it is
  // inside the 30-minute preparation window regardless of wall-clock time.
  const slotToday = new Date();
  slotToday.setUTCHours(9, 0, 0, 0);
  if (slotToday.getTime() <= Date.now()) slotToday.setUTCDate(slotToday.getUTCDate() + 1);
  const prepNow = new Date(slotToday.getTime() - 15 * 60 * 1000);
  const result = await runPublicationPreparationSweep(store, prepNow, {
    workspaceId,
    credentialCheck,
  });

  console.log("Prep sweep result:", result);

  // ASSERTION: No jobs should be prepared
  const jobs = await store.listAutomationJobs(workspaceId, {});
  const queuedJobs = jobs.filter((j) => j.status === "queued");

  if (queuedJobs.length > 0) {
    console.error(
      `FAIL: Found ${queuedJobs.length} queued jobs after prep sweep with missing credentials`,
    );
    throw new Error(
      `BUG EXPOSED: Preparation sweep created ${queuedJobs.length} jobs despite missing credentials`,
    );
  }

  // ASSERTION: aiProviderBlocked MUST be set for recovery
  const state = await store.getAgentState(workspaceId);
  if (!state.aiProviderBlocked) {
    console.error("Agent state after prep sweep:", {
      aiProviderBlocked: state.aiProviderBlocked,
      aiProviderBlockReason: state.aiProviderBlockReason,
    });
    throw new Error(
      "BUG EXPOSED: aiProviderBlocked flag NOT set after prep sweep credential failure",
    );
  }

  console.log("✓ PASS: Preparation sweep properly skipped and set recovery flags");
}

/**
 * NOTE: credential recovery (flag cleared on PUT /api/settings/llm-credentials,
 * fresh cycles resuming) is covered end-to-end by
 * scripts/test-autonomous-reliability-regressions-pg.ts R2 against real
 * PostgreSQL. The former Test 3 here only asserted a manual store update
 * cleared the flag — a tautology with no production path — so it was removed.
 */

/**
 * Run all bug condition exploration tests
 */
async function main(): Promise<void> {
  console.log("=== Bug Condition Exploration: Missing AI Credentials ===\n");

  let passed = 0;
  let failed = 0;

  try {
    console.log("Test 1: Missing credentials blocks job creation");
    await testMissingCredentialsBlocksJobCreation();
    passed++;
  } catch (err) {
    console.error(`FAIL: ${(err as Error).message}`);
    failed++;
  }

  console.log("");

  try {
    console.log("Test 2: Preparation sweep with missing credentials");
    await testPreparationSweepMissingCredentials();
    passed++;
  } catch (err) {
    console.error(`FAIL: ${(err as Error).message}`);
    failed++;
  }

  console.log("\n=== Summary ===");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);

  if (failed > 0) {
    console.log(
      "\n[BUG EXPOSED] Tests failed as expected on unfixed code.",
    );
    console.log(
      "The fix should: (1) Check credentials before job creation, (2) Set aiProviderBlocked flag, (3) Provide clear error guidance.",
    );
    process.exit(1);
  }

  console.log("\n[SUCCESS] All tests passed - fix is working correctly.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Test runner error:", err);
  process.exit(1);
});
