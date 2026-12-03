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

  // Save 3 eligible topics
  for (let i = 0; i < 3; i++) {
    await store.saveTopic(ws, {
      workspaceId: ws,
      title: `Topic ${i}`,
      url: `https://example.com/${i}`,
      urlHash: `hash${i}`,
      titleHash: `thash${i}`,
      source: "Manual",
      discoveredAt: new Date(),
      snippet: "snippet",
      status: "EVALUATED",
      editorialScore: 80 - i,
    });
  }
  // One rejected topic
  await store.saveTopic(ws, {
    workspaceId: ws,
    title: "Rejected",
    url: "https://example.com/rej",
    urlHash: "hashrej",
    titleHash: "thashrej",
    source: "Manual",
    discoveredAt: new Date(),
    snippet: "snippet",
    status: "REJECTED",
    editorialScore: 90,
  });

  // Reserve 3 occurrences
  const occs = ["occ1", "occ2", "occ3"];
  const reserved = await Promise.all(occs.map((o) => store.reserveIdeaForOccurrence(ws, o)));
  console.log("Reserved ideas:", reserved);
  if (reserved.some((r) => !r)) { console.error("FAIL: not all reserved"); process.exit(1); }
  const unique = new Set(reserved);
  if (unique.size !== 3) { console.error("FAIL: duplicate ideas reserved"); process.exit(1); }

  // Reuse on repeat
  const reuse = await store.reserveIdeaForOccurrence(ws, "occ1");
  if (reuse !== reserved[0]) { console.error("FAIL: reuse mismatch"); process.exit(1); }

  // Insufficient ideas: new occurrence should return null
  const extra = await store.reserveIdeaForOccurrence(ws, "occ4");
  if (extra !== null) { console.error("FAIL: expected null for insufficient"); process.exit(1); }

  console.log("PASS: atomic idea reservation");
}
main();