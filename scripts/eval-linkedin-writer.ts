/**
 * LinkedIn writer evaluation harness (Quality Engine v2).
 *
 * Repeatable, offline-by-default benchmark: diverse signals × personas.
 * Measures voice consistency, originality/hook diversity, specificity,
 * unsupported claims, fabricated receipts, novelty, rewrite rate, and
 * latency p50/p95 — all without LLM calls unless --live is passed.
 *
 *   npx tsx scripts/eval-linkedin-writer.ts            # deterministic only
 *   npx tsx scripts/eval-linkedin-writer.ts --live     # + one live draft per case (needs GEMINI_API_KEY)
 *
 * Results: eval/linkedin-writer-results.json (machine-readable) + console summary.
 */
import fs from "node:fs";
import path from "node:path";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { selectAngle } from "@/lib/content/angles";
import { buildEvidence, evidenceFactCount } from "@/lib/content/evidence";
import { runQualityGate } from "@/lib/content/qualityGate";
import { generateContentFromIdea } from "@/lib/content/generator";
import { isLLMAvailable } from "@/lib/llm/client";

interface PersonaFixture {
  name: string;
  expertise: string[];
  targetAudience: string;
  tone: string;
  writingStyle: string;
  rules: string[];
}

interface CaseFixture {
  id: string;
  persona: PersonaFixture;
  title: string;
  idea: string;
  research: string;
  sourceUrl?: string;
  story?: { category: "RECEIPT" | "SCAR" | "SHIPPED" | "POSITION" | "ANECDOTE" | "TURNING_POINT"; title: string; detail: string; metrics?: string };
  strongDraft: string;
  weakDraft: string;
}

const BACKEND_ENGINEER: PersonaFixture = {
  name: "Maya",
  expertise: ["LLM inference optimization", "KV cache", "backend latency"],
  targetAudience: "backend engineers and AI infra teams",
  tone: "analytical, direct",
  writingStyle: "editorial",
  rules: ["No motivational platitudes", "Never use hype adjectives"],
};

const FOUNDER: PersonaFixture = {
  name: "Dev",
  expertise: ["developer tools", "early-stage startups", "deployment workflows"],
  targetAudience: "founders and engineering leaders",
  tone: "direct, opinionated",
  writingStyle: "editorial",
  rules: ["No corporate filler", "Max 1-2 functional emoji per post"],
};

const DATA_SCIENTIST: PersonaFixture = {
  name: "Priya",
  expertise: ["experiment design", "offline evaluation", "metrics"],
  targetAudience: "data scientists and ML practitioners",
  tone: "precise, skeptical",
  writingStyle: "editorial",
  rules: ["Every claim must be grounded in provided material", "Avoid exaggerated hype"],
};

const CASES: CaseFixture[] = [
  {
    id: "latency-receipt",
    persona: BACKEND_ENGINEER,
    title: "Cut inference p99 with prefix caching",
    idea: "We enabled prefix caching on our inference gateway and cut p99 latency from 840ms to 310ms for repeated system prompts.",
    research: "Prefix caching reuses KV cache blocks across requests sharing a prompt prefix. In the reported deployment, p99 latency fell from 840ms to 310ms, a 63% reduction. Cache hit rate was 71%. However, benefits depend on prefix overlap; highly diverse prompts may see limited gains.",
    sourceUrl: "https://example.com/prefix-caching",
    story: { category: "RECEIPT", title: "Enabled prefix caching", detail: "Turned on prefix caching for repeated system prompts.", metrics: "840ms to 310ms, 63% reduction, 71% hit rate" },
    strongDraft:
      "Most inference latency work targets the model. Ours was in the cache key.\n\nWe enabled prefix caching on our gateway for repeated system prompts. p99 fell from 840ms to 310ms at a 71% hit rate — a 63% reduction with no model change.\n\nThe caveat: diverse prompts see limited gains. Where is your p99 actually spent?",
    weakDraft:
      "In today's fast-paced world, AI is changing everything. Let me share 3 things you need to know about cutting-edge inference. Our robust, seamless platform will supercharge your holistic AI journey. #AI #ML #tech #innovation #future",
  },
  {
    id: "outage-lesson",
    persona: FOUNDER,
    title: "Friday deploy caused 20 minutes of downtime",
    idea: "We shipped a migration on Friday without a rollback plan and caused 20 minutes of downtime.",
    research: "The migration locked the users table for 20 minutes during peak traffic. The team rolled forward instead of back because no rollback script existed. Retrospective action items included mandatory rollback plans and deploys frozen on Fridays.",
    story: { category: "SCAR", title: "Friday deploy without rollback", detail: "Migration locked the users table at peak traffic.", metrics: "20 minutes of downtime" },
    strongDraft:
      "We shipped a migration on a Friday with no rollback plan. It locked the users table for 20 minutes at peak traffic.\n\nThe mechanism was simple: no rollback script existed, so we rolled forward while users waited. Now every migration ships with a tested rollback, and Friday deploys are frozen.\n\nWhat guardrail did an outage teach you?",
    weakDraft:
      "Excited to share some learnings about deployments! Here is what I learned: always be careful. The best teams always deliver perfect results. Our unbelievable groundbreaking process guarantees success every time.",
  },
  {
    id: "model-launch",
    persona: BACKEND_ENGINEER,
    title: "New open-weights model with 128k context",
    idea: "An open-weights model launched with 128k context and 2.4x faster throughput than its predecessor on long-context benchmarks.",
    research: "The release notes claim 2.4x higher throughput on long-context benchmarks and a 128k token window. Independent verification is pending. The license permits commercial use with attribution. However, benchmark conditions were vendor-selected.",
    sourceUrl: "https://example.com/model-release",
    strongDraft:
      "A new open-weights model claims 2.4x throughput at 128k context. The number that matters is the one they chose not to headline: vendor-selected benchmarks.\n\nMy read: the 128k window with commercial-use licensing is the real story for teams hitting context limits. Treat the 2.4x as a claim until independently reproduced.\n\nWould you adopt on vendor benchmarks alone?",
    weakDraft:
      "AI is changing everything! This game-changer will revolutionize your workflow. Dive into this comprehensive guide to unlock synergy. Check it out: [link](https://example.com) ```code``` #AI #ML #tech #future #innovation #startup",
  },
  {
    id: "testing-contrarian",
    persona: FOUNDER,
    title: "Unpopular view on staging environments",
    idea: "Most early-stage teams should delete their staging environment; it mostly tests the staging environment.",
    research: "Staging environments at small teams often drift from production configuration. One survey of 40 startups found staging caught 12% of production incidents while consuming 30% of infra maintenance time. However, regulated industries still require pre-production verification.",
    story: { category: "POSITION", title: "Deleted staging at two startups", detail: "Replaced staging with production canaries and fast rollback.", metrics: "12% of incidents caught by staging, 30% of infra maintenance time" },
    strongDraft:
      "Most early-stage teams should delete staging. It mostly tests staging.\n\nAt two startups we replaced it with production canaries and fast rollback. The data backs the instinct: staging caught 12% of production incidents while eating 30% of infra maintenance time.\n\nThe boundary: regulated industries still need pre-production verification. Where do you land?",
    weakDraft:
      "Let me share my thoughts on testing. It is important to note that testing is pivotal. Furthermore, robust comprehensive testing fosters holistic quality. In conclusion, testing matters.",
  },
  {
    id: "eval-framework",
    persona: DATA_SCIENTIST,
    title: "Offline evals that predict online wins",
    idea: "Three checks that predict whether an offline eval win becomes an online win: slice coverage, label audit, and a canary gate.",
    research: "Teams report that offline wins fail online when eval slices miss production traffic, labels encode annotator bias, or no canary gate exists. A checklist of slice coverage, a 200-sample label audit, and a 5% canary gate catches most failures before full rollout. However, the figures are practitioner-reported, not peer-reviewed.",
    strongDraft:
      "Offline eval wins keep dying online. Three checks predict survival: slice coverage against production traffic, a 200-sample label audit, and a 5% canary gate.\n\nThe failure mode is consistent — slices miss real traffic, labels encode annotator bias, or no canary exists. These figures are practitioner-reported, not peer-reviewed, so treat them as a checklist, not a guarantee.\n\nWhich check has saved you most often?",
    weakDraft:
      "Here's what I learned about evals. I built a revolutionary framework that grew revenue 340% in one quarter. My team at scale achieved unbelievable results nobody else can match.",
  },
  {
    id: "hype-ambiguous",
    persona: DATA_SCIENTIST,
    title: "Vague announcement about AI agents",
    idea: "A vendor announced autonomous agents for analytics with few technical details.",
    research: "The announcement describes autonomous analytics agents but provides no architecture details, benchmarks, or pricing. Availability is described as coming soon. Independent technical evaluation is not yet possible.",
    strongDraft:
      "A vendor announced autonomous analytics agents this week. The announcement contains no architecture, no benchmarks, and no pricing — availability is 'coming soon'.\n\nMy read: there is nothing to evaluate yet, and saying so is the useful post. I will revisit when technical details exist.\n\nHow do you handle announcements with no evaluable claims?",
    weakDraft:
      "Big news! I am thrilled to announce my thoughts on AI agents. This is a game-changer that will supercharge everything. Dive in now!!! #AI #agents #tech #future",
  },
];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function stats(values: number[]): { p50: number; p95: number; mean: number; n: number } {
  const sorted = [...values].sort((a, b) => a - b);
  const mean = sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
  return { p50: percentile(sorted, 50), p95: percentile(sorted, 95), mean: Math.round(mean * 10) / 10, n: sorted.length };
}

async function main(): Promise<void> {
  const live = process.argv.includes("--live");
  const liveAvailable = live && isLLMAvailable();
  if (live && !isLLMAvailable()) {
    console.error("REFUSED: --live requires GEMINI_API_KEY on the server.");
    process.exit(2);
  }

  const angleLat: number[] = [];
  const gateLat: number[] = [];
  const liveLat: Record<string, number[]> = { generation: [], qualityGate: [], rewrite: [], totalDraft: [] };
  const caseResults: Record<string, unknown>[] = [];
  const winnerClasses: string[] = [];
  let strongRewrites = 0;
  let strongHigh = 0;
  let weakRewrites = 0;
  let unsupported = 0;
  let fabricated = 0;
  let liveRewrites = 0;
  let liveRuns = 0;

  for (const c of CASES) {
    // Deterministic context: evidence + angle selection.
    const evidence = buildEvidence(
      { title: c.title, url: c.sourceUrl, text: c.research },
      c.idea,
    );
    const recentTitles = CASES.filter((o) => o.id !== c.id).map((o) => o.title);
    const t0 = Date.now();
    const selection = selectAngle({
      idea: c.idea,
      title: c.title,
      expertise: c.persona.expertise,
      audience: c.persona.targetAudience,
      rules: c.persona.rules,
      stories: c.story
        ? [{ workspaceId: "eval", category: c.story.category, title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, tags: [] }]
        : [],
      evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims],
      hasSource: Boolean(c.sourceUrl),
      recentTitles,
      recentTexts: CASES.filter((o) => o.id !== c.id).map((o) => o.weakDraft.slice(0, 300)),
    });
    angleLat.push(Date.now() - t0);
    winnerClasses.push(selection.winner.class);

    // Gate both drafts (with the same bounded evidence the writer would get,
    // so research-backed numbers are not misread as unsupported).
    const gateStories = c.story
      ? [{ workspaceId: "eval", category: c.story.category, title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, tags: [] as string[] }]
      : [];
    const evidenceFacts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];
    const g0 = Date.now();
    const strong = runQualityGate({
      text: c.strongDraft, platform: "linkedin", idea: c.idea,
      stories: gateStories as never, personaRules: c.persona.rules, evidenceFacts,
    });
    const weak = runQualityGate({
      text: c.weakDraft, platform: "linkedin", idea: c.idea,
      stories: gateStories as never, personaRules: c.persona.rules, evidenceFacts,
    });
    gateLat.push(Date.now() - g0);

    if (strong.needsRewrite) strongRewrites++;
    strongHigh += strong.issues.filter((i) => i.severity === "high").length;
    if (weak.needsRewrite) weakRewrites++;
    unsupported += [...strong.issues].filter((i) => i.code === "unverified-number" || i.code === "absolute-claim" || i.code === "unsupported-claim").length;
    fabricated += strong.issues.filter((i) => i.code === "possible-fabricated-experience").length;

    const row: Record<string, unknown> = {
      id: c.id,
      candidateCount: selection.candidates.length,
      winnerClass: selection.winner.class,
      winnerTotal: selection.winner.scores.total,
      winnerNovelty: selection.winner.scores.novelty,
      evidenceFacts: evidenceFactCount(evidence),
      strongIssues: strong.issues.map((i) => i.code),
      strongRewrite: strong.needsRewrite,
      weakIssues: weak.issues.map((i) => i.code),
      weakRewrite: weak.needsRewrite,
    };

    // Optional live draft: one primary call + conditional rewrite, fully timed.
    if (liveAvailable) {
      const store = new MemoryBackend();
      await store.init();
      const ws = `eval-${c.id}`;
      await store.savePersona(ws, {
        workspaceId: ws, name: c.persona.name, expertise: c.persona.expertise,
        targetAudience: c.persona.targetAudience, tone: c.persona.tone,
        writingStyle: c.persona.writingStyle, rules: c.persona.rules,
      });
      if (c.story) {
        await store.createStory(ws, {
          workspaceId: ws, category: c.story.category, title: c.story.title,
          detail: c.story.detail, metrics: c.story.metrics, tags: [],
        });
      }
      const res = await generateContentFromIdea({
        workspaceId: ws,
        request: {
          idea: c.idea, title: c.title, platforms: ["linkedin"],
          sourceContext: { title: c.title, url: c.sourceUrl, text: c.research },
        },
        backend: store,
      });
      liveRuns++;
      const meta = (res.content.metadata || {}) as Record<string, unknown>;
      const lat = (meta.latencyMs || {}) as Record<string, number>;
      for (const k of Object.keys(liveLat)) liveLat[k].push(lat[k] || 0);
      const rewrote = Boolean((meta.qualityGate as Record<string, unknown> | undefined)?.rewrote);
      if (rewrote) liveRewrites++;
      row.live = {
        modelUsed: meta.modelUsed,
        selectedAngle: (meta.selectedAngle as Record<string, unknown> | undefined)?.class,
        rewriteTriggered: rewrote,
        rewriteReason: meta.rewriteReason,
        latencyMs: meta.latencyMs,
        draftChars: res.variants.linkedin?.text.length || 0,
      };
    }

    caseResults.push(row);
  }

  const summary = {
    cases: CASES.length,
    hookDiversity: new Set(winnerClasses).size,
    winnerClasses,
    specificityFailOnStrong: caseResults.filter((r) => (r.strongIssues as string[]).includes("vague-generic")).length,
    unsupportedClaimsOnStrong: unsupported,
    fabricatedReceiptsOnStrong: fabricated,
    noveltyMean: Math.round((caseResults.reduce((a, r) => a + (r.winnerNovelty as number), 0) / caseResults.length) * 10) / 10,
    strongRewriteRate: strongRewrites / CASES.length,
    weakRewriteRate: weakRewrites / CASES.length,
    liveRewriteRate: liveRuns ? liveRewrites / liveRuns : null,
    latency: {
      angleSelection: stats(angleLat),
      qualityGate: stats(gateLat),
      ...(liveRuns
        ? {
            generation: stats(liveLat.generation),
            rewrite: stats(liveLat.rewrite),
            totalDraft: stats(liveLat.totalDraft),
          }
        : {}),
    },
  };

  const payload = {
    generatedAt: new Date().toISOString(),
    llmAvailable: isLLMAvailable(),
    liveRuns,
    cases: caseResults,
    summary,
  };

  const outDir = path.join(process.cwd(), "eval");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "linkedin-writer-results.json");
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf-8");

  console.log("=== LinkedIn writer eval ===");
  console.log(`cases=${summary.cases} diversity=${summary.hookDiversity}/${CASES.length} noveltyMean=${summary.noveltyMean}`);
  console.log(`strongRewriteRate=${summary.strongRewriteRate} weakRewriteRate=${summary.weakRewriteRate} liveRewriteRate=${summary.liveRewriteRate}`);
  console.log(`unsupported=${unsupported} fabricated=${fabricated} strongHigh=${strongHigh}`);
  console.log(`angle p50/p95=${summary.latency.angleSelection.p50}/${summary.latency.angleSelection.p95}ms gate p50/p95=${summary.latency.qualityGate.p50}/${summary.latency.qualityGate.p95}ms`);
  if (liveRuns) {
    console.log(`live generation p50/p95=${summary.latency.generation?.p50}/${summary.latency.generation?.p95}ms totalDraft p50/p95=${summary.latency.totalDraft?.p50}/${summary.latency.totalDraft?.p95}ms`);
  }
  console.log(`results: ${outPath}`);

  // Bar-raising invariants: strong drafts must never need rewrite or carry highs.
  if (strongRewrites > 0 || strongHigh > 0 || unsupported > 0 || fabricated > 0) {
    console.error("EVAL FAILED: strong-draft quality bar violated.");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Eval harness failed:", (err as Error).message);
  process.exit(1);
});
