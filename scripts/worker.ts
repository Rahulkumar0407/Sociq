import "./loadEnv";
import { runAutonomousCycleForAllWorkspaces } from "@/lib/agent/pipeline";

const INTERVAL_MS = 30 * 60 * 1000;

async function tick(): Promise<void> {
  const iso = new Date().toISOString();
  console.log(`[worker] ${iso} — starting autonomous cycle (all workspaces)`);
  try {
    const results = await runAutonomousCycleForAllWorkspaces();
    console.log(
      `[worker] cycle finished for ${results.length} workspace(s):`,
      JSON.stringify(results.map((r) => ({ workspaceId: r.workspaceId, status: r.result.status }))),
    );
  } catch (err) {
    console.error(`[worker] cycle error:`, (err as Error).message);
  }
}

// Run immediately on boot, then on a fixed interval.
tick();
const handle = setInterval(tick, INTERVAL_MS);

function shutdown() {
  console.log("[worker] shutting down");
  clearInterval(handle);
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
