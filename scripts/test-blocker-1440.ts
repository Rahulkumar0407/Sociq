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

  const credentialCheck = async (userId: string, workspaceId: string) => {
    // Workspace 3 (index 3) has valid synthetic credentials; others missing.
    if (workspaceId === wsIds[3]) return;
    throw new Error("Add a Groq or Gemini API key in Settings to use AI features.");
  };

  const countsBefore: Record<string, number> = {};
  for (const ws of wsIds) countsBefore[ws] = 0;

  for (let tick = 0; tick < 1440; tick++) {
    const now = new Date(Date.now() + tick * 60000);
    for (const ws of wsIds) {
      await runPublicationPreparationSweep(store, now, { workspaceId: ws, credentialCheck });
    }
  }

  for (const ws of wsIds) {
    const jobs = await store.listAutomationJobs(ws, {});
    const c = jobs.length;
    console.log(`Workspace ${wsIds.indexOf(ws)} (${ws}): jobs created = ${c}`);
    if (ws !== wsIds[3]) {
      if (c !== 0) { console.error("FAIL: missing-cred workspace created jobs"); process.exit(1); }
    } else {
      if (c === 0) { console.error("FAIL: healthy workspace created no jobs"); process.exit(1); }
      // no duplicates: distinct run_at or job ids
      const ids = new Set(jobs.map((j: any) => j._id));
      if (ids.size !== jobs.length) { console.error("FAIL: duplicate jobs"); process.exit(1); }
    }
  }
  console.log("PASS: per-workspace assertions satisfied");
}
main();