import "./loadEnv";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { executeAutonomousCyclesForAllWorkspaces } from "@/lib/automation/runAutonomousCycle";

const CYCLE_INTERVAL_MS = 30 * 60 * 1000;
const BATCH_INTERVAL_MS = 15 * 1000; // Check automation job queue every 15 seconds

async function cycleTick(): Promise<void> {
  const iso = new Date().toISOString();
  console.log(`[worker] ${iso} — starting autonomous cycle sweep`);
  try {
    const results = await executeAutonomousCyclesForAllWorkspaces();
    console.log(
      `[worker] autonomous cycle completed for ${results.length} workspace(s):`,
      JSON.stringify(results.map((r) => ({ workspaceId: r.workspaceId, status: r.status, reason: r.reason }))),
    );
  } catch (err) {
    console.error(`[worker] cycle error:`, (err as Error).message);
  }
}

async function automationBatchTick(): Promise<void> {
  try {
    const res = await processAutomationBatch();
    if (res.claimedCount > 0) {
      console.log(
        `[worker] processed ${res.claimedCount} job(s): ${res.completedCount} completed, ${res.failedCount} failed, ${res.deadLetterCount} dead letter`,
      );
    }
  } catch (err) {
    console.error(`[worker] automation dispatcher error:`, (err as Error).message);
  }
}

// Boot runs
automationBatchTick();
cycleTick();

const batchHandle = setInterval(automationBatchTick, BATCH_INTERVAL_MS);
const cycleHandle = setInterval(cycleTick, CYCLE_INTERVAL_MS);

function shutdown() {
  console.log("[worker] shutting down");
  clearInterval(batchHandle);
  clearInterval(cycleHandle);
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
