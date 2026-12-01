/**
 * Real Gemini generation smoke test. This script intentionally does NOT use
 * forceDeterministic. It requires GEMINI_API_KEY and performs live API calls.
 */
import "./loadEnv";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { discoverTopics } from "@/lib/agent/discovery";
import { evaluateTopic } from "@/lib/agent/judge";
import { performDeepResearch } from "@/lib/agent/research";
import { generatePost } from "@/lib/agent/writer";
import { validatePost } from "@/lib/agent/validator";
import { generateContentFromIdea } from "@/lib/content/generator";
import { getHookFormula } from "@/lib/content/hookFormulas";
import { runQualityGate } from "@/lib/content/qualityGate";
import { getGeminiModel } from "@/lib/llm/client";
import type { ITopic } from "@/lib/types";

interface GeminiCall {
  model: string;
  status: number;
  latencyMs: number;
}

let passed = 0;
let failed = 0;

function assert(condition: unknown, label: string): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

function requireCondition(condition: unknown, label: string): asserts condition {
  if (!condition) throw new Error(`Live verification failed: ${label}`);
  assert(true, label);
}

function preview(text: string, length = 180): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > length ? `${normalized.slice(0, length)}…` : normalized;
}

async function main(): Promise<void> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error("GEMINI_API_KEY is required for the live Gemini test.");
  }

  console.log("==================================================");
  console.log("SOCIQ — Real Gemini Generation Verification");
  console.log("==================================================");
  console.log(`Model: ${getGeminiModel()}`);

  const originalFetch = globalThis.fetch;
  const geminiCalls: GeminiCall[] = [];
  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    if (!url.startsWith("https://generativelanguage.googleapis.com/")) {
      return originalFetch(input, init);
    }

    const started = Date.now();
    const response = await originalFetch(input, init);
    const model = url.match(/\/models\/([^/:]+):generateContent/)?.[1] || "unknown";
    const call = {
      model,
      status: response.status,
      latencyMs: Date.now() - started,
    };
    geminiCalls.push(call);
    console.log(
      `  → Gemini ${call.model}: HTTP ${call.status} in ${call.latencyMs}ms`,
    );
    return response;
  }) as typeof fetch;

  try {
    const store = new MemoryBackend();
    await store.init();
    const user = await store.createUser({
      email: "gemini-live@example.com",
      name: "Gemini Live Test",
    });
    const workspace = await store.createWorkspace({
      name: "Gemini Live Verification",
      slug: "gemini-live-verification",
      ownerId: user._id!,
    });
    await store.createMembership({
      userId: user._id!,
      workspaceId: workspace._id!,
      role: "owner",
    });
    const persona = await store.savePersona(workspace._id!, {
      workspaceId: workspace._id!,
      name: "Alex Rivera",
      bio: "AI infrastructure engineer focused on inference performance and developer tooling.",
      expertise: ["LLM inference", "AI infrastructure", "developer tooling"],
      targetAudience: "AI engineers and technical leaders",
      tone: "analytical, direct, concise",
      writingStyle: "editorial",
      rules: [
        "Use only supplied facts and numbers.",
        "Avoid hype and generic motivational language.",
        "Prefer concrete mechanisms over broad claims.",
      ],
    });
    const story = await store.createStory(workspace._id!, {
      workspaceId: workspace._id!,
      category: "RECEIPT",
      title: "Cut API p99 latency from 420ms to 90ms",
      detail:
        "Replaced N+1 billing queries with one batched loader and added a single indexed lookup.",
      metrics: "420ms to 90ms p99; 78% reduction",
      tags: ["latency", "API", "backend", "batching"],
      isPublic: false,
    });

    console.log("\n1. Studio idea → canonical thought → LinkedIn/X/Instagram");
    const studioStart = geminiCalls.length;
    const studioStarted = Date.now();
    const generated = await generateContentFromIdea({
      workspaceId: workspace._id!,
      userId: user._id,
      backend: store,
      request: {
        idea:
          "How batching N+1 API queries with an indexed loader cut p99 latency from 420ms to 90ms.",
        title: "The batched-loader latency fix",
        platforms: ["linkedin", "x", "instagram"],
        generationConfig: {
          tone: "analytical and direct",
          audience: "backend engineers",
          style: "concise, evidence-led",
          hookStyle: "receipt-insight",
        },
      },
    });
    const studioLatencyMs = Date.now() - studioStarted;
    const studioCalls = geminiCalls.slice(studioStart);

    requireCondition(
      studioCalls.some((call) => call.status === 200),
      "Studio completed at least one real Gemini request",
    );
    requireCondition(
      generated.content.status === "ready",
      "Studio persisted canonical content as ready",
    );
    requireCondition(
      generated.content.canonicalText && generated.content.canonicalText.length >= 15,
      "Studio generated a real canonical thought",
    );

    const variants = generated.variants;
    requireCondition(
      (["linkedin", "x", "instagram"] as const).every(
        (platform) => typeof variants[platform]?.text === "string",
      ),
      "Studio response exposes typed keyed variants",
    );
    for (const platform of ["linkedin", "x", "instagram"] as const) {
      const variant = variants[platform];
      requireCondition(
        Boolean(variant?.text),
        `Studio generated the ${platform} variant`,
      );
      console.log(`    ${platform}: ${preview(variant!.text)}`);
    }

    const contentMetadata = (generated.content.metadata || {}) as Record<string, unknown>;
    const usedStoryIds = contentMetadata.usedStoryIds;
    requireCondition(
      Array.isArray(usedStoryIds) && usedStoryIds.includes(story._id),
      "Story Bank retrieval supplied the relevant verified story",
    );
    requireCondition(
      contentMetadata.hookFormulaId === "receipt-insight",
      "the selected hook formula reached generation",
    );
    console.log(`    Studio latency: ${studioLatencyMs}ms across ${studioCalls.length} Gemini request(s)`);

    console.log("\n2. Story Bank + selected hook → quality gate result");
    const linkedIn = variants.linkedin!;
    const hook = getHookFormula("receipt-insight");
    requireCondition(Boolean(hook), "the persisted hook formula can be resolved");
    const gate = runQualityGate({
      text: linkedIn.text,
      platform: "linkedin",
      idea:
        "How batching N+1 API queries with an indexed loader cut p99 latency from 420ms to 90ms.",
      stories: [story],
      hookFormula: hook!,
    });
    const persistedGate = contentMetadata.qualityGate as
      | { passed?: boolean; issueCodes?: string[]; rewrote?: boolean }
      | undefined;
    requireCondition(Boolean(persistedGate), "the Studio quality gate produced a result");
    requireCondition(
      Array.isArray(persistedGate?.issueCodes) &&
        JSON.stringify(persistedGate.issueCodes) === JSON.stringify(gate.issues.map((i) => i.code)),
      "the persisted quality-gate result matches the generated LinkedIn draft",
    );
    console.log(
      `    Quality gate: passed=${persistedGate?.passed}, rewrote=${persistedGate?.rewrote}, issues=${persistedGate?.issueCodes?.length || 0}`,
    );

    console.log("\n3. Live public discovery → Gemini editorial judge");
    const discovered = await discoverTopics(
      { hn: 2, github: 2, arxiv: 2, rss: 2 },
      ["AI", "inference", "developer tools"],
    );
    requireCondition(discovered.length > 0, "public discovery returned live source items");

    const acceptedCandidate: ITopic = {
      workspaceId: workspace._id!,
      title: "Gemini 3.6 Flash adds low-latency structured generation for agent workflows",
      url: "https://ai.google.dev/gemini-api/docs/models/gemini-3.6-flash",
      urlHash: "live-gemini-3-6-flash",
      titleHash: "live-gemini-3-6-flash",
      source: "HackerNews",
      snippet:
        "The model supports structured outputs, controlled thinking levels, search grounding, and a one-million-token input window.",
      discoveredAt: new Date(),
      status: "DISCOVERED",
    };
    const judgeStart = geminiCalls.length;
    const judgeStarted = Date.now();
    const judged = await evaluateTopic(acceptedCandidate, persona, [
      "AI infrastructure",
      "developer tooling",
    ]);
    const judgeCalls = geminiCalls.slice(judgeStart);
    requireCondition(
      judgeCalls.some((call) => call.status === 200),
      "the discovery judge used a successful real Gemini request",
    );
    requireCondition(
      judged.score.totalScore >= 0 && judged.score.totalScore <= 100,
      "the judge returned a bounded five-dimensional score",
    );
    console.log(
      `    Judge: ${judged.decision} ${judged.score.totalScore}/100 in ${Date.now() - judgeStarted}ms`,
    );

    console.log("\n4. Accepted topic → live research synthesis");
    const researchStart = geminiCalls.length;
    const researchStarted = Date.now();
    const research = await performDeepResearch(acceptedCandidate);
    const researchCalls = geminiCalls.slice(researchStart);
    requireCondition(
      researchCalls.some((call) => call.status === 200),
      "research synthesis used a successful real Gemini request",
    );
    requireCondition(
      research.keyTakeaways.length > 0,
      "research synthesis returned factual takeaways",
    );
    console.log(
      `    Research: ${research.keyTakeaways.length} takeaways in ${Date.now() - researchStarted}ms`,
    );
    for (const takeaway of research.keyTakeaways) console.log(`    - ${preview(takeaway)}`);

    console.log("\n5. Research synthesis → autonomous writer → validation");
    const writerStart = geminiCalls.length;
    const writerStarted = Date.now();
    const post = await generatePost(acceptedCandidate, research, persona, {
      geminiApiKey: process.env.GEMINI_API_KEY,
    });
    const writerCalls = geminiCalls.slice(writerStart);
    requireCondition(
      writerCalls.some((call) => call.status === 200),
      "the autonomous writer used a successful real Gemini request",
    );
    const postValidation = validatePost(post);
    requireCondition(
      postValidation.isValid,
      `the autonomous draft passed validation${postValidation.error ? `: ${postValidation.error}` : ""}`,
    );
    requireCondition(Boolean(post.content), "the autonomous writer returned generated content");
    console.log(
      `    Writer: ${post.content?.split(/\s+/).length || 0} words in ${Date.now() - writerStarted}ms`,
    );
    console.log(`    ${preview(post.content || "")}`);

    const failedCalls = geminiCalls.filter((call) => call.status >= 400);
    console.log("\nLive call summary");
    console.log(
      `  ${geminiCalls.length} Gemini request(s), ${geminiCalls.filter((c) => c.status === 200).length} successful, ${failedCalls.length} transient/client error response(s).`,
    );
    for (const call of geminiCalls) {
      console.log(`  - ${call.model}: HTTP ${call.status}, ${call.latencyMs}ms`);
    }

    console.log(`\n${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    globalThis.fetch = originalFetch;
  }
}

void main().catch((error) => {
  console.error(`\nLIVE TEST FAILED: ${(error as Error).message}`);
  process.exitCode = 1;
});
