import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";

async function main() {
  const store = new MemoryBackend();
  await store.init();
  const u = await store.createUser({ email: "u@example.com", name: "U" });
  const w = await store.createWorkspace({ name: "W", slug: "w", ownerId: u._id! });
  const ws = w._id!;
  await store.setWorkspaceAutomationPreferences(ws, {
    mode: "autonomous",
    autoPublishEnabled: true,
    publishingConsent: true,
    postingTime: "09:00",
    postingTimes: ["09:00", "13:00", "18:50"],
  });
  const slots = await store.ensureScheduleSlots(ws, ["09:00", "13:00", "18:50"]);
  console.log("Slot IDs:", slots.map(s => s._id));

  const credentialCheck = async () => {};
  const base = new Date(); base.setHours(0,0,0,0);
  const times = [ [8,45], [12,45], [18,35] ];
  for (const [h,m] of times) {
    const t = new Date(base); t.setHours(h,m,0,0);
    await runPublicationPreparationSweep(store, t, { workspaceId: ws, credentialCheck });
  }

  const jobs = await store.listAutomationJobs(ws, {});
  console.log("Jobs created:", jobs.length);
  if (jobs.length !== 3) { console.error("FAIL: expected 3 jobs"); process.exit(1); }

  // repeated sweep
  const t = new Date(base); t.setHours(8,45,0,0);
  await runPublicationPreparationSweep(store, t, { workspaceId: ws, credentialCheck });
  const jobs2 = await store.listAutomationJobs(ws, {});
  if (jobs2.length !== 3) { console.error("FAIL: duplicate jobs after repeat"); process.exit(1); }

  // concurrent sweeps
  await Promise.all([
    runPublicationPreparationSweep(store, new Date(base.getTime()+12*3600000), { workspaceId: ws, credentialCheck }),
    runPublicationPreparationSweep(store, new Date(base.getTime()+12*3600000), { workspaceId: ws, credentialCheck }),
  ]);
  const jobs3 = await store.listAutomationJobs(ws, {});
  if (jobs3.length !== 3) { console.error("FAIL: duplicate jobs after concurrent"); process.exit(1); }

  console.log("PASS: multi-slot reservation");
}
main();