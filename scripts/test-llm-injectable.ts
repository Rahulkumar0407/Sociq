import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import type { ITopic, IPersona } from "@/lib/types";
import type { ResearchData } from "@/lib/agent/research";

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
  });
  await store.saveTopic(ws, {
    workspaceId: ws,
    title: "Topic 1",
    url: "https://example.com/1",
    urlHash: "h1",
    titleHash: "th1",
    source: "Manual",
    discoveredAt: new Date(),
    status: "ACCEPTED",
    editorialScore: 90,
  });

  const mockGenerate = async () => ({
    title: "Topic 1",
    content: "This is a test post with enough content to pass validation. It provides practical value and insights.",
    summary: "summary",
    whySelected: "reason",
    whyNow: "now",
    keyTakeaways: ["takeaway"],
    sources: ["https://example.com/1"],
    persona: "Creator",
    generation: { origin: "model", provider: "mock", model: "mock", fallbackUsed: false, validated: false, validator: "pending", researchSources: ["https://example.com/1"] },
  });

  const result = await runAutonomousCycle(ws, store, {
    credentials: { groqApiKey: "test" },
    dependencies: {
      research: async () => ({ fullText: "research", keyTakeaways: ["takeaway"], codeSnippets: [], origin: "deterministic" }),
      generate: mockGenerate as any,
    },
  });
  console.log("Result:", result.status, result.message);
  if (result.status !== "completed") {
    console.error("FAIL:", result.status, result.message);
    process.exit(1);
  }
  console.log("PASS: LLM injection works");
}
main();