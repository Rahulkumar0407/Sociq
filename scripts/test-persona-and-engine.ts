import "./loadEnv";
import assert from "assert";
import { randomUUID } from "crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import {
  buildPersonaSystemPrompt,
  buildEditorialJudgePrompt,
  buildWriterPrompt,
} from "@/lib/llm/prompts";
import { generatePostDeterministic } from "@/lib/agent/writer";
import { evaluateTopic } from "@/lib/agent/judge";
import type { IPersona, ITopic } from "@/lib/types";

async function main() {
  console.log("================================================================");
  console.log("🧪 SOCIQ Phase 1 — Persona & Workspace Configuration Test Suite");
  console.log("================================================================\n");

  const store = new MemoryBackend();
  await store.init();

  const userA = await store.createUser({
    email: `sarah-${randomUUID().slice(0, 6)}@example.com`,
    name: "Sarah Chen",
  });
  const userB = await store.createUser({
    email: `alex-${randomUUID().slice(0, 6)}@example.com`,
    name: "Alex Rivera",
  });

  const wsA = await store.createWorkspace({
    name: "Sarah's AI Lab",
    slug: `sarah-lab-${randomUUID().slice(0, 6)}`,
    ownerId: userA._id!,
  });
  const wsB = await store.createWorkspace({
    name: "Alex's Infra Studio",
    slug: `alex-infra-${randomUUID().slice(0, 6)}`,
    ownerId: userB._id!,
  });

  const workspaceIdA = wsA._id!;
  const workspaceIdB = wsB._id!;

  console.log("1. Testing Persona Persistence & Workspace Isolation...");

  const personaA: Omit<IPersona, "_id" | "createdAt" | "updatedAt"> = {
    workspaceId: workspaceIdA,
    name: "Sarah Chen",
    bio: "Head of AI Research at NextGen Labs.",
    expertise: ["Neural Architecture Search", "Transformer Optimization", "WebGPU"],
    targetAudience: "ML researchers and performance engineers",
    tone: "academic, rigorous, precise",
    writingStyle: "deep-dive technical analysis",
    rules: ["Always cite arXiv benchmarks", "Never use marketing buzzwords"],
  };

  const savedPersonaA = await store.savePersona(workspaceIdA, personaA);
  assert(savedPersonaA._id, "Persona A has an ID");
  assert(savedPersonaA.name === "Sarah Chen", "Persona A name is preserved");
  assert(savedPersonaA.workspaceId === workspaceIdA, "Persona A belongs to Workspace A");

  // Verify retrieval
  const fetchedA = await store.getPersona(workspaceIdA);
  assert(fetchedA !== null, "Can fetch Persona A");
  assert(fetchedA?.name === "Sarah Chen", "Fetched Persona A matches");
  assert(fetchedA?.expertise.includes("WebGPU"), "Expertise array retrieved correctly");

  // Verify Workspace Isolation
  const fetchedB = await store.getPersona(workspaceIdB);
  assert(fetchedB === null, "Workspace B cannot see Workspace A's persona");

  // Test Update
  const updatedA = await store.updatePersona(workspaceIdA, {
    tone: "bold and visionary",
  });
  assert(updatedA.tone === "bold and visionary", "Persona A tone successfully updated");

  console.log("   ✅ Persona CRUD & Workspace Isolation verified.\n");

  console.log("2. Testing Workspace Interests Management...");

  const interest1 = await store.addInterest(workspaceIdA, "WebGPU Compute", "rss");
  assert(interest1._id, "Interest has ID");
  assert(interest1.keyword === "WebGPU Compute", "Keyword matches");

  const interest2 = await store.addInterest(workspaceIdA, "Kernel Fusion", "github");
  const listA = await store.listInterests(workspaceIdA);
  assert(listA.length === 2, "Workspace A has 2 interests");

  // Workspace Isolation
  const listB = await store.listInterests(workspaceIdB);
  assert(listB.length === 0, "Workspace B has 0 interests");

  // Duplicate Prevention
  let dupErrorThrown = false;
  try {
    await store.addInterest(workspaceIdA, "WebGPU Compute");
  } catch {
    dupErrorThrown = true;
  }
  assert(dupErrorThrown, "Duplicate interest in the same workspace is prevented");

  // Remove Interest
  await store.removeInterest(workspaceIdA, interest1._id!);
  const listAAfterDelete = await store.listInterests(workspaceIdA);
  assert(listAAfterDelete.length === 1, "Interest successfully deleted");
  assert(listAAfterDelete[0].keyword === "Kernel Fusion", "Correct interest remains");

  console.log("   ✅ Workspace Interests CRUD & Duplicate Prevention verified.\n");

  console.log("3. Testing Dynamic AI Prompt Construction...");

  const personaTech: IPersona = {
    workspaceId: "test_tech",
    name: "Alex Rivera",
    bio: "Senior Infrastructure Engineer.",
    expertise: ["Distributed Systems", "vLLM", "FlashAttention"],
    targetAudience: "Systems Architects",
    tone: "candid and analytical",
    writingStyle: "concise engineering post",
    rules: ["Highlight memory footprints", "No emojis"],
  };

  const personaStartup: IPersona = {
    workspaceId: "test_startup",
    name: "Elena Rostova",
    bio: "Founder & Product Strategist.",
    expertise: ["Developer Experience", "SaaS Growth", "Product Led Growth"],
    targetAudience: "Tech Founders & Product Leaders",
    tone: "inspirational and actionable",
    writingStyle: "story-driven breakdown",
    rules: ["Focus on time-to-value", "Actionable takeaway for founders"],
  };

  const sysPromptTech = buildPersonaSystemPrompt(personaTech);
  const sysPromptStartup = buildPersonaSystemPrompt(personaStartup);

  assert(sysPromptTech.includes("Alex Rivera"), "Tech prompt includes Alex Rivera");
  assert(sysPromptTech.includes("FlashAttention"), "Tech prompt includes FlashAttention");
  assert(sysPromptTech.includes("candid and analytical"), "Tech prompt includes custom tone");

  assert(sysPromptStartup.includes("Elena Rostova"), "Startup prompt includes Elena Rostova");
  assert(sysPromptStartup.includes("Developer Experience"), "Startup prompt includes DevRel/DX");
  assert(sysPromptStartup.includes("inspirational and actionable"), "Startup prompt includes custom tone");
  assert(sysPromptTech !== sysPromptStartup, "Prompts differ completely based on active Persona");

  console.log("   ✅ Dynamic AI System Prompts construct uniquely per Persona.\n");

  console.log("4. Testing Writer & Editorial Evaluation with Custom Persona...");

  const candidateTopic: ITopic = {
    _id: "test_topic_1",
    workspaceId: workspaceIdA,
    title: "FlashAttention-3: Fast and Accurate Attention with FP8 on Hopper GPUs",
    url: "https://arxiv.org/abs/2407.08608",
    urlHash: "hash1",
    titleHash: "hash2",
    source: "arXiv",
    snippet: "We introduce FlashAttention-3, releasing 1.5x-2x speedup on Hopper H100 GPUs with hardware FP8 tensor cores.",
    discoveredAt: new Date(),
    status: "DISCOVERED",
  };

  // Evaluation
  const evalResult = await evaluateTopic(candidateTopic, personaTech, ["FlashAttention", "GPU"]);
  assert(evalResult.score.totalScore > 0, "Evaluation produced a totalScore");
  assert(typeof evalResult.decision === "string", "Evaluation produced a decision");
  console.log(`   Evaluation score: ${evalResult.score.totalScore}/100, Decision: ${evalResult.decision}`);

  // Writer
  const postDraft = generatePostDeterministic(
    candidateTopic,
    {
      fullText: "FlashAttention-3 achieves 75% utilization on H100 with asynchronous warp specialization.",
      keyTakeaways: ["FP8 tensor core support", "Asynchronous softmax and GEMM overlap"],
      codeSnippets: [],
      origin: "deterministic",
    },
    personaTech,
  );

  assert(postDraft.persona === "Alex Rivera", "Draft persona matches custom persona name");
  assert(postDraft.content && postDraft.content.length > 50, "Draft post content generated");
  console.log(`   Generated post title: "${postDraft.title}"`);
  console.log(`   Persona attribution: "${postDraft.persona}"`);

  console.log("   ✅ Writer and Judge successfully execute with dynamic Persona.\n");

  console.log("================================================================");
  console.log("🎉 ALL PHASE 1 PERSONA & WORKSPACE TESTS PASSED!");
  console.log("================================================================\n");
}

main().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
