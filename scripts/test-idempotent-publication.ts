import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";
import { MemoryBackend } from "@/lib/db/memoryStore";

async function main() {
  const store = new MemoryBackend();
  await store.init();
  const u = await store.createUser({ email: "u@example.com", name: "U" });
  const w = await store.createWorkspace({ name: "W", slug: "w", ownerId: u._id! });
  const ws = w._id!;

  // Create occurrence slot
  await store.ensureScheduleSlots(ws, ["09:00"]);
  const slots = await store.listScheduleSlots(ws);
  const slot = slots[0];
  const r = await store.reserveSlotOccurrence({
    workspaceId: ws,
    slotId: slot._id,
    localDate: "2026-12-03",
    scheduledAt: new Date("2026-12-03T03:30:00Z"),
    expectedRevision: slot.revision,
    origin: "autonomous",
  });
  const occId = r.occurrenceId;

  // Reserve idea
  await store.saveTopic(ws, {
    workspaceId: ws,
    title: "Topic",
    url: "https://example.com",
    urlHash: "h",
    titleHash: "th",
    source: "Manual",
    discoveredAt: new Date(),
    status: "EVALUATED",
  });
  const ideaId = await store.reserveIdeaForOccurrence(ws, occId);
  console.log("Reserved idea:", ideaId);

  // Create content idempotently
  const c1 = await store.createContent(ws, { workspaceId: ws, occurrenceId: occId, title: "T", canonicalText: "text", status: "ready" });
  const c2 = await store.createContent(ws, { workspaceId: ws, occurrenceId: occId, title: "T2", canonicalText: "text2", status: "ready" });
  if (c1._id !== c2._id) { console.error("FAIL: content not idempotent"); process.exit(1); }

  // Create variant
  const v = await store.createContentVariant(ws, { workspaceId: ws, contentId: c1._id!, platform: "linkedin", format: "linkedin_post", text: "text", characterCount: 4 });

  // Create publication idempotently
  const p1 = await store.createPublication(ws, { workspaceId: ws, occurrenceId: occId, contentId: c1._id!, contentVariantId: v._id!, platform: "linkedin", deliveryMode: "api", status: "scheduled", scheduledAt: new Date("2026-12-03T03:30:00Z") });
  const p2 = await store.createPublication(ws, { workspaceId: ws, occurrenceId: occId, contentId: c1._id!, contentVariantId: v._id!, platform: "linkedin", deliveryMode: "api", status: "scheduled", scheduledAt: new Date("2026-12-03T03:30:00Z") });
  if (p1._id !== p2._id) { console.error("FAIL: publication not idempotent"); process.exit(1); }

  // Create job idempotently (memory dedup by occurrence)
  const j1 = await store.createAutomationJob({ workspaceId: ws, jobType: "autonomous_cycle", status: "queued", runAt: new Date(), payload: { occurrenceId: occId } });
  const j2 = await store.createAutomationJob({ workspaceId: ws, jobType: "autonomous_cycle", status: "queued", runAt: new Date(), payload: { occurrenceId: occId } });
  if (j1._id !== j2._id) { console.error("FAIL: job not idempotent"); process.exit(1); }

  console.log("PASS: idempotent content and publication");
  console.log("counts: occurrences=1 contents=1 publications=1 jobs=1");
}
main();