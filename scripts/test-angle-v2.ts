/**
 * Angle Engine v2 — offline verification (no LLM, no DB server).
 *
 * Covers §13: persona grounding, candidate coverage, confidence
 * classification, reranker invalid class / timeout / quota failure,
 * deterministic fallback, shadow-mode isolation, and question-ending
 * variability. Run with: npx tsx scripts/test-angle-v2.ts
 */
import assert from "node:assert";
import { MemoryBackend } from "../lib/db/memoryStore";
import { selectAngle, proposeAngles, analyzeCandidateCoverage, type AngleInput } from "../lib/content/angles";
import { characterizeSignal } from "../lib/content/signalProfile";
import {
  buildPersonaProfile,
  expandTopics,
  scorePersonaRelevance,
} from "../lib/content/personaProfile";
import {
  classifyAngleConfidence,
  shouldRerank,
} from "../lib/content/angleConfidence";
import {
  buildRerankPrompt,
  getRerankMode,
  runSemanticRerank,
  type ShadowRerankInput,
} from "../lib/content/semanticRerank";
import { CONTENT_GENERATOR_SYSTEM_PROMPT } from "../lib/content/prompts";
import { analyzeStructure, classifyConclusion, classifyOpening } from "../lib/content/structure";
import { generateContentFromIdea } from "../lib/content/generator";

const WS = "ws-angle-v2-test";

function rerankInput(over: Partial<ShadowRerankInput> = {}): ShadowRerankInput {
  return {
    signalTitle: "Speculative decoding at 2.1x throughput",
    idea: "We deployed speculative decoding and hit 2.1x throughput.",
    personaName: "Maya",
    expertise: ["LLM inference optimization", "backend latency"],
    audience: "backend engineers and AI infra teams",
    tone: "analytical, direct",
    rules: ["Prefer specifics: names, versions, numbers, mechanisms"],
    evidenceFacts: ["2.1x throughput at 74% acceptance"],
    story: null,
    recentTitles: [],
    candidates: [
      { class: "implication", thesis: "Why X changes what teams do.", whyItFits: "fallback" },
      { class: "technical-breakdown", thesis: "How X works under the hood.", whyItFits: "mechanism" },
    ],
    deterministicWinner: "implication",
    ...over,
  };
}

async function main(): Promise<void> {
  console.log("▶ Angle Engine v2 tests");

  // ── Persona grounding ───────────────────────────────────────────
  const expanded = expandTopics(["backend", "infrastructure"]);
  assert.ok(expanded.has("latency") && expanded.has("reliability") && expanded.has("databases"), "backend/infra expands to related topics");
  const single = expandTopics(["systems"]);
  assert.ok(!single.has("observability"), "one shared word does not activate a whole cluster");
  const multi = expandTopics(["backend", "latency"]);
  assert.ok(multi.has("observability"), "two corroborating seeds activate the cluster");
  const prof = buildPersonaProfile({
    expertise: ["LLM inference optimization", "backend latency"],
    audience: "backend engineers and AI infra teams",
    rules: ["Prefer specifics: names, versions, numbers, mechanisms"],
    stories: [],
  });
  assert.ok(!prof.topics.has("and") && !prof.topics.has("the"), "function words carry no topical signal");
  const rel = scorePersonaRelevance(
    "Speculative decoding at 2.1x throughput We deployed speculative decoding with a 1B draft model and hit 2.1x throughput with a 74% token acceptance rate",
    prof,
  );
  assert.ok(rel >= 2, `matched persona scores non-zero (got ${rel})`);
  const stranger = buildPersonaProfile({
    expertise: ["watercolor painting"],
    audience: "gallery owners",
    rules: [],
    stories: [],
  });
  assert.strictEqual(
    scorePersonaRelevance("Speculative decoding at 2.1x throughput with a 1B draft model", stranger),
    0,
    "mismatched persona scores ~zero",
  );

  // ── Candidate coverage (the 5 v1 failure cases) ─────────────────
  // Each fixture carries the evidence the real bench case carries. Without
  // evidence the constructor is RIGHT to refuse an angle that needs some
  // (e.g. trend-interpretation on an unsourced claim), so these assertions
  // are about evidence-aware construction, not about forcing a proposal.
  const proposed = (title: string, idea: string, over: Partial<AngleInput> = {}): string[] =>
    proposeAngles({ idea, title, hasSource: true, evidenceFacts: [], ...over }).map((c) => c.class);
  assert.ok(
    proposed("Long prompts quietly degrade answers", "Past ~60k tokens instruction-following decayed though the window supports 128k.", { evidenceFacts: ["Scores held to 32k, slipped 18% at 64k, fell 41% at 120k."] }).includes("technical-breakdown"),
    "ai-context-rot proposes technical-breakdown",
  );
  assert.ok(
    proposed("Notes students actually revisit", "Students who rewrite notes as questions revisit them; verbatim notes get archived.", { evidenceFacts: ["Question-form notes were reopened 3x more often."] }).includes("practical"),
    "pd-note-system proposes practical",
  );
  assert.ok(
    proposed("End-to-end type safety without codegen", "Inferring API types directly from the router removed our codegen step.").includes("technical-breakdown"),
    "dx-typesafe-api proposes technical-breakdown",
  );
  assert.ok(
    proposed("18% faster layout in the new release", "The browser release claims 18% faster layout; synthetic tests confirm it.", { evidenceFacts: ["Independent tests showed 12-21% across page types."] }).includes("trend-interpretation"),
    "in-browser-release proposes trend-interpretation",
  );
  assert.ok(
    proposed("Mentorship that survives busy quarters", "Mentorship pairs with a shared 30-minute artifact survive; calendar-only pairs die.", { evidenceFacts: ["Pairs with a joint doc had 81% survival versus 34%."] }).includes("practical"),
    "ed-mentorship proposes practical",
  );

  // Coverage is evidence-gated, not keyword-gated: an angle that needs
  // material must not be proposed when there is none.
  assert.ok(
    !proposed("Some news", "A vendor announced a new dashboard.", { evidenceFacts: [], hasSource: false }).includes("trend-interpretation"),
    "trend-interpretation refused without a checkable claim",
  );
  assert.ok(
    !proposeAngles({ idea: "We shipped a redesign.", title: "Redesign", stories: [] } as never)
      .some((c) => c.class === "experience"),
    "experience refused without a story",
  );

  // Coverage audit explains itself rather than just counting failures.
  const covered = analyzeCandidateCoverage({
    idea: "Mentorship pairs with a shared 30-minute artifact survive busy quarters; calendar-only pairs quietly die.",
    title: "Mentorship that survives busy quarters",
    audience: "product managers, designers, and engineering partners",
    evidenceFacts: ["Pairs with a joint doc had 81% six-month survival versus 34%."],
    hasSource: true,
  } as never);
  assert.ok(!covered.coverageFailure, "a specific angle was constructed");
  assert.ok(covered.reasons.length > 0, "coverage reports why each angle was eligible");
  assert.ok(covered.eligibleSpecific.length > 0, "eligible specific angles are named");
  assert.ok(covered.profile.audienceKind === "leader", `audience classified (${covered.profile.audienceKind})`);

  // Cue precision: substring matching produced false traits, so a word cue
  // must not fire inside an unrelated longer word.
  const prec = characterizeSignal({
    idea: "Layout improved across page types in the new release.",
    title: "Faster layout",
    evidenceFacts: [],
  });
  assert.ok(!prec.traits.has("mechanism"), `"types" inside "page types" does not imply mechanism (${[...prec.traits]})`);
  // Cue recall: inflection tolerance keeps "decay" matching "decayed".
  assert.ok(
    characterizeSignal({ idea: "Instruction-following decayed past the limit.", title: "Long prompts", evidenceFacts: [] }).traits.has("mechanism"),
    "inflected cue still matches",
  );

  // ── Confidence classification ───────────────────────────────────
  const strongSel = selectAngle({
    idea: "Prefix caching cut inference p99 from 840ms to 310ms at 71% hit rate.",
    title: "Prefix caching win",
    expertise: ["LLM inference optimization", "backend latency"],
    audience: "backend engineers",
    rules: ["Prefer specifics: names, versions, numbers, mechanisms"],
    stories: [{ workspaceId: WS, category: "RECEIPT", title: "Cache win", detail: "Enabled prefix caching for repeated prompts.", metrics: "840ms to 310ms", tags: [] }],
    evidenceFacts: ["p99 fell from 840ms to 310ms", "hit rate 71%", "no model change needed"],
    hasSource: true,
    recentTitles: [],
    recentTexts: [],
  });
  const strongConf = classifyAngleConfidence(strongSel, "Prefix caching win Prefix caching cut inference p99 from 840ms to 310ms at 71% hit rate.");
  assert.strictEqual(strongConf.level, "HIGH", `decisive specific winner is HIGH (${strongConf.reasons.join("; ")})`);
  assert.ok(!shouldRerank(strongConf), "HIGH does not trigger rerank");
  const tieSel = selectAngle({
    idea: "Notes.",
    title: "Notes",
    expertise: ["watercolor painting"],
    audience: "gallery owners",
    rules: [],
    stories: [],
    evidenceFacts: [],
    hasSource: false,
    recentTitles: [],
    recentTexts: [],
  });
  const tieConf = classifyAngleConfidence(tieSel, "Notes Notes.");
  assert.strictEqual(tieConf.level, "AMBIGUOUS", "thin generic tie is AMBIGUOUS");
  assert.ok(tieConf.reasons.length >= 2, "ambiguous lists failed conditions");
  assert.ok(shouldRerank(tieConf), "AMBIGUOUS triggers rerank");

  // ── Reranker: invalid class / timeout / quota → fallback ─────────
  const badClass = await runSemanticRerank(rerankInput(), {
    generate: async () => JSON.stringify({ selectedAngle: "telepathy", rationale: "x", confidence: "high" }),
    timeoutMs: 5000,
  });
  assert.ok(badClass.fallback && badClass.selectedAngle === "implication", "invalid class falls back to deterministic");
  assert.ok(/invalid class/i.test(badClass.error || ""), "invalid class error recorded");

  // Malformed / non-JSON output must also fall back, never propagate.
  for (const [label, raw] of [
    ["non-JSON", "I think the tradeoff angle is best, honestly."],
    ["truncated JSON", '{"selectedAngle": "implic'],
    ["JSON array", '[{"selectedAngle":"implication"}]'],
    ["empty object", "{}"],
    ["null class", '{"selectedAngle": null, "rationale": "x", "confidence": "high"}'],
  ] as [string, string][]) {
    const r = await runSemanticRerank(rerankInput(), { generate: async () => raw, timeoutMs: 5000 });
    assert.ok(
      r.fallback && r.selectedAngle === "implication" && r.confidence === "low",
      `${label} falls back to the deterministic winner`,
    );
  }
  // Prose around a valid JSON object is tolerated; the class is still
  // validated. An out-of-vocabulary confidence is coerced conservatively
  // rather than trusted, because only the class id drives the decision.
  const chatty = await runSemanticRerank(rerankInput(), {
    generate: async () => 'Sure! Here you go:\n{"selectedAngle":"technical-breakdown","rationale":"mechanism fits","confidence":"certain"}\nHope that helps.',
    timeoutMs: 5000,
  });
  assert.ok(!chatty.fallback && chatty.selectedAngle === "technical-breakdown", "prose-wrapped valid JSON is honoured");
  assert.strictEqual(chatty.confidence, "medium", "out-of-vocabulary confidence is coerced, not trusted");

  // Quota / rate-limit failure: the LLM client throws, and the shadow
  // observation must degrade to a fallback rather than fail the draft.
  const quota = await runSemanticRerank(rerankInput(), {
    generate: async () => { throw new Error("Gemini rate or quota limits were reached (429)"); },
    timeoutMs: 5000,
  });
  assert.ok(quota.fallback && quota.selectedAngle === "implication", "quota failure falls back to deterministic");
  assert.ok(/quota/i.test(quota.error || ""), "quota error recorded for the audit");
  assert.ok(!quota.didFlip, "a fallback never counts as a flip");

  const hanging = runSemanticRerank(rerankInput(), {
    generate: () => new Promise<string>(() => {}),
    timeoutMs: 60,
  });
  const timedOut = await hanging;
  assert.ok(timedOut.fallback && /timed out/i.test(timedOut.error || ""), "timeout falls back");
  assert.ok(timedOut.latencyMs < 5000, "timeout resolves promptly");

  const savedKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const noKey = await runSemanticRerank(rerankInput(), { timeoutMs: 10000 });
    assert.ok(noKey.fallback && noKey.selectedAngle === "implication", "missing key falls back without throwing");
  } finally {
    if (savedKey !== undefined) process.env.GEMINI_API_KEY = savedKey;
  }

  const good = await runSemanticRerank(rerankInput(), {
    generate: async () => JSON.stringify({ selectedAngle: "technical-breakdown", rationale: "mechanism fits", confidence: "high" }),
    timeoutMs: 5000,
  });
  assert.ok(!good.fallback && good.selectedAngle === "technical-breakdown" && good.didFlip, "valid pick respected with flip recorded");
  assert.strictEqual(good.confidence, "high", "structured confidence parsed");

  // Blindness: prompt carries no deterministic scores.
  const prompt = buildRerankPrompt(rerankInput());
  assert.ok(!/scores|total:/i.test(prompt), "rerank prompt leaks no scores");

  // Mode gating.
  const savedMode = process.env.SEMANTIC_RERANK_MODE;
  process.env.SEMANTIC_RERANK_MODE = "shadow";
  assert.strictEqual(getRerankMode(), "shadow", "shadow mode recognized");
  delete process.env.SEMANTIC_RERANK_MODE;
  assert.strictEqual(getRerankMode(), "off", "default is off");
  if (savedMode !== undefined) process.env.SEMANTIC_RERANK_MODE = savedMode;

  // ── Shadow-mode isolation (offline, deterministic path) ──────────
  // Three properties, all through the real production pipeline:
  //   1. shadow mode NEVER changes the production winner
  //   2. off mode makes NO LLM call and records no shadow metadata
  //   3. shadow mode is TRIGGERED, not always-on — a HIGH-confidence case
  //      records no shadow observation unless the control-group override is
  //      set (§8). This is what keeps shadow cost proportional to ambiguity.
  async function runOnce(mode: string | undefined, idea: string, forceShadow = false, withSource = false): Promise<{
    winner: string;
    confidence: string;
    shadow: Record<string, unknown> | undefined;
  }> {
    if (mode === undefined) delete process.env.SEMANTIC_RERANK_MODE;
    else process.env.SEMANTIC_RERANK_MODE = mode;
    const store = new MemoryBackend();
    await store.init();
    await store.savePersona(WS, {
      workspaceId: WS, name: "Maya",
      expertise: ["LLM inference optimization", "KV cache", "backend latency"],
      targetAudience: "backend engineers and AI infra teams",
      tone: "analytical, direct", writingStyle: "editorial",
      rules: ["Prefer specifics: names, versions, numbers, mechanisms"],
    });
    const res = await generateContentFromIdea({
      workspaceId: WS,
      request: {
        idea,
        title: "Cache win",
        platforms: ["linkedin"],
        // buildEvidence extracts facts from source text only, so a sourceless
        // draft genuinely has evidenceAvailable = 0 and is AMBIGUOUS by
        // design. The HIGH fixture therefore needs a source, as the
        // benchmark cases all have one.
        sourceContext: withSource
          ? {
              title: "Prefix caching notes",
              url: "https://example.com/prefix-cache",
              text: "Enabling prefix caching for repeated prompts cut p99 from 840ms to 310ms. The measured hit rate was 71% across the replayed traffic sample. No model change was required to get the win.",
            }
          : undefined,
      },
      backend: store,
      forceDeterministic: true,
      forceShadow,
    });
    const meta = (res.content.metadata || {}) as Record<string, unknown>;
    return {
      winner: ((meta.selectedAngle || {}) as { class?: string }).class || "",
      confidence: ((meta.angleConfidence || {}) as { level?: string }).level || "",
      shadow: meta.semanticShadow as Record<string, unknown> | undefined,
    };
  }
  const DECISIVE = "Prefix caching cut p99 from 840ms to 310ms at a 71% hit rate with no model change.";
  const offRun = await runOnce(undefined, DECISIVE, false, true);
  const shadowRun = await runOnce("shadow", DECISIVE, false, true);
  assert.strictEqual(offRun.confidence, "HIGH", `fixture is HIGH confidence (${offRun.confidence})`);
  assert.ok(offRun.winner && offRun.winner === shadowRun.winner, "shadow mode never changes the production winner");
  assert.strictEqual(offRun.shadow, undefined, "off mode records no shadow metadata");
  assert.strictEqual(
    shadowRun.shadow, undefined,
    "HIGH-confidence case makes no shadow call (triggered, not always-on)",
  );
  const controlRun = await runOnce("shadow", DECISIVE, true, true);
  assert.ok(controlRun.shadow !== undefined, "control-group override runs the reranker on a HIGH case");
  assert.strictEqual(
    (controlRun.shadow || {}).reason, "control",
    "control run is labelled as a control, not a trigger",
  );
  assert.strictEqual(
    controlRun.winner, shadowRun.winner,
    "control run still cannot change the production winner",
  );
  // An AMBIGUOUS case triggers on its own. A sourceless draft has no bounded
  // evidence at all, so it is AMBIGUOUS by construction.
  const sourceless = await runOnce("shadow", DECISIVE, false, false);
  assert.strictEqual(sourceless.confidence, "AMBIGUOUS", "sourceless draft is AMBIGUOUS (no evidence to argue from)");
  assert.ok(sourceless.shadow !== undefined, "AMBIGUOUS case triggers the shadow reranker");
  const ambiguous = await runOnce("shadow", "Notes.");
  assert.strictEqual(ambiguous.confidence, "AMBIGUOUS", "thin case is AMBIGUOUS");
  delete process.env.SEMANTIC_RERANK_MODE;
  if (savedMode !== undefined) process.env.SEMANTIC_RERANK_MODE = savedMode;

  // ── Question-ending variability ──────────────────────────────────
  const linkedinSpec = CONTENT_GENERATOR_SYSTEM_PROMPT.split("PLATFORM SPECIFICATIONS:")[1].split('- "x"')[0];
  assert.ok(!/discussion prompt/i.test(linkedinSpec), "no mandatory discussion prompt in LinkedIn spec");
  assert.ok(/only when it genuinely invites/i.test(linkedinSpec), "questions are conditional, not default");
  assert.ok(
    /crisp takeaway|memorable statement|practical next step/.test(linkedinSpec),
    "non-question closings are named as valid endings",
  );
  assert.strictEqual(classifyConclusion("What would you do here?"), "question", "question close classified");
  assert.strictEqual(classifyConclusion("My read: alignment decides everything."), "takeaway", "takeaway close classified");
  assert.strictEqual(classifyConclusion("Agree? Comment below."), "cta", "cta close classified");
  assert.strictEqual(
    classifyConclusion("Ship the boring fix before the clever one."),
    "statement",
    "declarative close classified as a statement",
  );
  assert.strictEqual(classifyOpening("We deployed a 1B draft model in production."), "story", "story opening classified");
  const varied = analyzeStructure("We shipped the fix in March.\n\nLatency fell 40% in a week.\n\nMy read: ship the boring fix first.");
  assert.ok(!varied.questionEnding && varied.closingType === "takeaway", "non-question closing measured");

  // Telemetry must be able to report BOTH shapes, not just one.
  const endsWithQuestion = analyzeStructure("Latency fell 40% in a week.\n\nWhat would you do here?");
  assert.ok(endsWithQuestion.questionEnding && endsWithQuestion.closingType === "question", "question ending measured");
  assert.ok(endsWithQuestion.ctaPresent === false, "a substantive question is not a bare CTA");
  const withCta = analyzeStructure("Latency fell 40% in a week.\n\nComment below with your numbers.");
  assert.ok(withCta.ctaPresent && withCta.closingType === "cta", "CTA presence measured");
  assert.ok(!withCta.questionEnding, "a CTA ending is not counted as a question ending");
  // Closing variety is a distribution, not a target: the classifier must be
  // able to return every type, otherwise a 0% or 100% question rate would be
  // an artifact of the measurement.
  assert.deepStrictEqual(
    [...new Set([
      analyzeStructure("A.\n\nShip the boring fix first.").closingType,
      analyzeStructure("A.\n\nThe lesson was scope.").closingType,
      analyzeStructure("A.\n\nWhat changed?").closingType,
      analyzeStructure("A.\n\nComment below.").closingType,
      analyzeStructure("A.\n\n#one #two").closingType,
    ])].sort(),
    ["cta", "hashtags-only", "question", "statement", "takeaway"],
    "all five closing types are reachable",
  );

  console.log("✅ All Angle Engine v2 tests passed.");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Angle Engine v2 tests failed:", err);
  process.exit(1);
});
