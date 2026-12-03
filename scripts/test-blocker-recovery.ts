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
  const now = new Date();
  const pt = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
  // use a time 15 min later
  const later = new Date(now.getTime() + 15*60000);
  const postingTime = `${String(later.getHours()).padStart(2,"0")}:${String(later.getMinutes()).padStart(2,"0")}`;
  await store.setWorkspaceAutomationPreferences(ws, {
    mode: "autonomous",
    autoPublishEnabled: true,
    publishingConsent: true,
    postingTime,
  });
  // blocked state
  await store.updateAgentState(ws, { aiProviderBlocked: true, aiProviderBlockReason: "AI_PROVIDER_REQUIRED" });

  let blocked = true;
  const credentialCheck = async () => { if (blocked) throw new Error("Add a Groq or Gemini API key"); };

  await runPublicationPreparationSweep(store, now, { workspaceId: ws, credentialCheck });
  let jobs = await store.listAutomationJobs(ws, {});
  console.log("Jobs while blocked:", jobs.length);
  if (jobs.length !== 0) { console.error("FAIL: job created while blocked"); process.exit(1); }

  // repair credential
  blocked = false;
  await store.updateAgentState(ws, { aiProviderBlocked: false, aiProviderBlockReason: undefined });
  await runPublicationPreparationSweep(store, new Date(now.getTime() + 60000), { workspaceId: ws, credentialCheck });
  jobs = await store.listAutomationJobs(ws, {});
  console.log("Jobs after recovery:", jobs.length);
  if (jobs.length !== 1) { console.error("FAIL: expected 1 job after recovery"); process.exit(1); }
  console.log("PASS: credential recovery works");
}
main();