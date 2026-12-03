import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";
import { processAutomationBatch } from "@/lib/automation/dispatcher";

async function main() {
  const store = new MemoryBackend();
  await store.init();
  (global as any).__sociqGetUserLLMCredentials = async () => ({ groqApiKey: "test-key" });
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
  await store.ensureScheduleSlots(ws, ["09:00", "13:00", "18:50"]);
  for (let i = 0; i < 3; i++) {
    await store.saveTopic(ws, { workspaceId: ws, title: `Topic ${i}`, url: `https://example.com/${i}`, urlHash: `h${i}`, titleHash: `th${i}`, source: "Manual", discoveredAt: new Date(), status: "EVALUATED", editorialScore: 80 - i });
  }
  const credentialCheck = async () => {};

  const base = new Date(); base.setHours(0,0,0,0);
  const times = [ [8,45], [12,45], [18,35] ];
  for (const [h,m] of times) {
    const t = new Date(base); t.setHours(h,m,0,0);
    await runPublicationPreparationSweep(store, t, { workspaceId: ws, credentialCheck });
  }

  const batch = await processAutomationBatch({ workspaceId: ws, customStore: store, batchSize: 10 });
  console.log("batch claimed:", batch.claimedCount, "completed:", batch.completedCount, "failed:", batch.failedCount);
  for (const r of batch.jobResults) console.log("job", r.jobId, r.status, r.error);

  const jobs = await store.listAutomationJobs(ws, {});
  console.log("Total jobs:", jobs.length);
  if (jobs.length < 3) { console.error("FAIL: expected at least 3 jobs"); process.exit(1); }
  console.log("PASS (partial): preparation + dispatch");
}
main();