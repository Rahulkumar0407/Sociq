import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = "test-secret-encryption-key-for-sociq-32bytes!!";
import assert from "node:assert/strict";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";
import { computeNextPostingSlot } from "@/lib/agent/pipeline";

async function main() {
  const store = new MemoryBackend();
  await store.init();
  (global as any).__sociqDbBackend = store;

  const user = await store.createUser({ email: `pt-${randomUUID().slice(0,6)}@example.com`, name: "PT User" });
  const ws = await store.createWorkspace({ name: "PT WS", slug: `pt-${randomUUID().slice(0,6)}`, ownerId: user._id! });
  const workspaceId = ws._id!;

  await store.savePersona(workspaceId, { workspaceId, name: "P", bio: "b", tone: "Direct", expertise: ["AI"], writingStyle: "Clear", rules: [] });
  await store.addInterest(workspaceId, "AI");
  await store.createSocialAccount(workspaceId, {
    workspaceId, platform: "linkedin", accountName: "A", displayName: "A", accountHandle: "h", status: "connected", isActive: true,
    scopes: ["w_member_social"], publishingSupported: true, encryptedAccessToken: "tok", tokenExpiresAt: new Date(Date.now() + 86400000),
  } as any);

  // Current time 15:42 IST, new posting time 15:57 IST (15 min from now)
  const nowIst = new Date("2026-12-02T10:12:00.000Z"); // 15:42 IST
  const postingTime = "15:57";
  const tz = "Asia/Kolkata";
  await store.updateAgentState(workspaceId, {
    automationMode: "autonomous", autoPublishEnabled: true, publishingConsent: true,
    postingTime, timezone: tz, postingFrequency: "daily", dailyDiscoveryEnabled: true,
  });

  const slot = computeNextPostingSlot(nowIst, postingTime, tz, "daily");
  const diffMin = (slot.getTime() - nowIst.getTime()) / 60000;
  console.log("slot:", slot.toISOString(), "diffMin:", diffMin);
  assert.ok(diffMin >= 14 && diffMin <= 16, `slot should be ~15 min from now, got ${diffMin}`);

  // Sweep at nowIst must enqueue preparation (no eligible publication)
  const r = await runPublicationPreparationSweep(store, nowIst, { workspaceId });
  console.log("sweep:", r);
  assert.ok(r.prepared >= 1, "preparation must be enqueued for 15-min slot");
  console.log("✅ 15-minute posting-time edge case passed.");
}

main().catch((e) => { console.error(e); process.exit(1); });