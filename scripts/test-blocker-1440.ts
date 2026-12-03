import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";

async function main() {
  const store = new MemoryBackend();
  await store.init();
  const wsIds: string[] = [];
  for (let i = 0; i < 4; i++) {
    const u = await store.createUser({ email: `u${i}@example.com`, name: `U${i}` });
    const w = await store.createWorkspace({ name: `W${i}`, slug: `w${i}`, ownerId: u._id! });
    await store.setWorkspaceAutomationPreferences(w._id!, {
      mode: "autonomous",
      autoPublishEnabled: true,
      publishingConsent: true,
      postingTime: "09:00",
    });
    wsIds.push(w._id!);
  }
  let totalJobs = 0;
  for (let tick = 0; tick < 1440; tick++) {
    const now = new Date(Date.now() + tick * 60000);
    for (const ws of wsIds) {
      await runPublicationPreparationSweep(store, now, { workspaceId: ws });
    }
  }
  for (const ws of wsIds) {
    const jobs = await store.listAutomationJobs(ws, {});
    totalJobs += jobs.length;
  }
  console.log("Total jobs created across 4 workspaces after 1440 ticks:", totalJobs);
  if (totalJobs !== 0) {
    console.error("FAIL: expected 0 jobs");
    process.exit(1);
  }
  console.log("PASS: no unnecessary jobs created");
}
main();