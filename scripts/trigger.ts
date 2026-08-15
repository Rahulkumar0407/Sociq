import "./loadEnv";
import {
  runAutonomousCycle,
  runAutonomousCycleForAllWorkspaces,
} from "@/lib/agent/pipeline";

/**
 * Trigger the autonomous cycle from the CLI.
 *   npm run agent:run                 -> all workspaces (deliberate orchestration)
 *   npm run agent:run -- <workspaceId> -> a single explicit workspace
 */
async function main() {
  const workspaceId = process.argv[2];
  if (workspaceId) {
    const result = await runAutonomousCycle(workspaceId);
    console.log(JSON.stringify({ workspaceId, ...result }, null, 2));
    process.exit(result.success ? 0 : 1);
  }
  const results = await runAutonomousCycleForAllWorkspaces();
  console.log(JSON.stringify(results, null, 2));
  const ok = results.every((r) => r.result.success || r.result.status === "skipped");
  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
