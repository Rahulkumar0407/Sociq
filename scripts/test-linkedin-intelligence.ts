/**
 * LinkedIn Intelligence Phase 1 — offline verification (no DB, no LLM).
 *
 * Covers: story validation + workspace-scoped CRUD (memory backend),
 * keyword retrieval (relevant vs irrelevant, max 2), hook selection
 * (automatic + manual), and all four quality-gate passes including the
 * targeted-rewrite trigger rules. Run with:
 *   npx tsx scripts/test-linkedin-intelligence.ts
 */
import { MemoryBackend } from "@/lib/db/memoryStore";
import type { StorageBackend } from "@/lib/db/backend";
import {
  validateStoryInput,
  scoreStory,
  retrieveRelevantStories,
} from "@/lib/content/stories";
import {
  HOOK_FORMULAS,
  selectHookFormula,
  getHookFormula,
} from "@/lib/content/hookFormulas";
import { runQualityGate, buildQualityRewritePrompt } from "@/lib/content/qualityGate";

let passed = 0;
let failed = 0;

function assert(cond: boolean, label: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

const WS = "ws-test-linkedin-intel";

async function main(): Promise<void> {
  const store: StorageBackend = new MemoryBackend();
  await store.init();

  console.log("Story validation");
  try {
    validateStoryInput({ category: "BOGUS", title: "T", detail: "D" });
    assert(false, "rejects unknown category");
  } catch {
    assert(true, "rejects unknown category");
  }
  try {
    validateStoryInput({ category: "receipt", title: "Shipped caching layer", detail: "Cut p99 latency." });
    assert(true, "accepts lowercase category");
  } catch {
    assert(false, "accepts lowercase category");
  }
  try {
    validateStoryInput({ category: "RECEIPT", title: "OK", detail: "x" });
    assert(false, "rejects 1-char detail");
  } catch {
    assert(true, "rejects 1-char detail");
  }

  console.log("Story CRUD (workspace-scoped)");
  const s1 = await store.createStory(WS, {
    workspaceId: WS,
    category: "RECEIPT",
    title: "Cut API p99 latency 420ms to 90ms",
    detail: "Replaced N+1 queries with a batched loader in the billing service.",
    metrics: "420ms to 90ms, 78% reduction",
    tags: ["latency", "backend"],
    isPublic: true,
  });
  assert(!!s1._id, "story created with _id");
  const s2 = await store.createStory(WS, {
    workspaceId: WS,
    category: "SCAR",
    title: "Launched without a rollback plan",
    detail: "Push caused 20 minutes of downtime on a Friday deploy.",
    tags: ["deployments"],
    isPublic: false,
  });
  const other = await store.createStory("ws-other", {
    workspaceId: "ws-other",
    category: "ANECDOTE",
    title: "Unrelated memory",
    detail: "Something from a different workspace entirely.",
    tags: [],
    isPublic: false,
  });
  void other;
  const listed = await store.listStories(WS);
  assert(listed.length === 2, "lists only own workspace stories");
  assert(listed.every((s) => s.workspaceId === WS), "no cross-workspace leakage");
  const updated = await store.updateStory(WS, s1._id!, { title: "Cut API p99 latency" });
  assert(updated.title === "Cut API p99 latency", "update edits title");
  let missingThrew = false;
  try {
    await store.updateStory(WS, "nope", { title: "x" });
  } catch {
    missingThrew = true;
  }
  assert(missingThrew, "update of missing story throws");
  await store.deleteStory(WS, s2._id!);
  assert((await store.listStories(WS)).length === 1, "delete removes story");

  console.log("Retrieval (keyword overlap, max 2, irrelevant excluded)");
  await store.createStory(WS, {
    workspaceId: WS,
    category: "ANECDOTE",
    title: "Gardening on weekends",
    detail: "Tomatoes and patience.",
    tags: ["gardening"],
    isPublic: false,
  });
  const rel = await retrieveRelevantStories(
    store,
    WS,
    { idea: "How we cut API latency with batched loaders", expertise: ["backend"] },
    2,
  );
  assert(rel.length >= 1, "finds the latency story");
  assert(rel[0].story.category === "RECEIPT", "most relevant story ranks first");
  assert(rel.length <= 2, "returns at most 2 stories");
  assert(rel.every((r) => r.story.title !== "Gardening on weekends"), "irrelevant story excluded");
  const none = await retrieveRelevantStories(
    store,
    WS,
    { idea: "Quantum baking recipes for sourdough" },
    2,
  );
  assert(none.length === 0, "no match returns [] (never force a story)");
  assert(
    scoreStory(rel[0].story, { idea: "unrelated weather talk" }) === 0,
    "zero score for unrelated context",
  );

  console.log("Hook library + selection");
  assert(HOOK_FORMULAS.length >= 8 && HOOK_FORMULAS.length <= 12, `library has 8-12 structures (has ${HOOK_FORMULAS.length})`);
  assert(
    HOOK_FORMULAS.every((f) => f.openingPattern && f.progression && f.purpose && f.whenToUse && f.whenNotToUse),
    "every formula documents pattern/progression/purpose/use/avoid",
  );
  assert(
    !JSON.stringify(HOOK_FORMULAS).match(/34% more reach|more reach|algorithm hack|viral hack/i),
    "no reach-hack marketing claims encoded",
  );
  assert(getHookFormula("receipt-insight")?.name === "Specific Receipt → Insight", "manual lookup by id");
  assert(getHookFormula("bogus") === null, "unknown id returns null");
  assert(
    selectHookFormula({ idea: "latency work", storyCategories: ["RECEIPT"] }).id === "receipt-insight",
    "receipt story selects receipt structure",
  );
  assert(
    selectHookFormula({ idea: "anything", storyCategories: [], hookStyle: "myth-correction" }).id === "myth-correction",
    "manual hookStyle wins",
  );
  assert(
    selectHookFormula({ idea: "anything", storyCategories: [], hookStyle: "bogus" }).id === "observation-implication",
    "invalid manual id falls back to default",
  );
  assert(
    selectHookFormula({ idea: "My biggest deployment mistake taught me about rollbacks" }).id ===
      "mistake-mechanism-lesson",
    "mistake keyword selects mistake structure",
  );

  console.log("Quality gate");
  const good = runQualityGate({
    text: "Most teams measure deployment speed. Few measure how fast they recover.\n\nWe cut our API p99 from 420ms to 90ms by replacing N+1 queries with a batched loader.\n\nRecovery speed is the metric that actually protects weekends.",
    platform: "linkedin",
    idea: "deployment recovery speed",
    stories: [{
      workspaceId: WS,
      category: "RECEIPT",
      title: "Cut API p99 latency",
      detail: "Replaced N+1 queries with a batched loader.",
      metrics: "420ms to 90ms",
      tags: [],
    }],
  });
  assert(good.passed && !good.needsRewrite, "good draft passes with no rewrite");
  assert(good.issues.length === 0, "good draft has zero issues");

  const fabricated = runQualityGate({
    text: "We cut our API p99 from 420ms to 90ms with a batched loader.\n\nSmall change, massive outcome for our customers this quarter.",
    platform: "linkedin",
    idea: "latency improvements in general",
  });
  assert(
    fabricated.issues.some((i) => i.code === "possible-fabricated-experience"),
    "ungrounded first-person achievement claim flagged without a story",
  );

  const placeholder = runQualityGate({
    text: "We achieved [INSERT METRIC] with our new [Your Company] platform. TODO: add details.",
    platform: "linkedin",
  });
  assert(!placeholder.passed && placeholder.needsRewrite, "placeholder draft triggers rewrite");
  assert(placeholder.issues.some((i) => i.code === "placeholder-text" && i.severity === "high"), "placeholder is high severity");

  const aiCluster = runQualityGate({
    text: "In today's fast-paced world, we must delve into the comprehensive landscape to unlock seamless synergy. Furthermore, our robust cutting-edge platform will foster holistic empowerment. Let's embark on this pivotal journey.",
    platform: "linkedin",
  });
  assert(aiCluster.issues.some((i) => i.code === "ai-style-cluster"), "AI-phrasing cluster detected");

  const singleWord = runQualityGate({
    text: "We use caching to leverage idle capacity during off-peak hours.\n\nSmall change, real savings on our bill.",
    platform: "linkedin",
  });
  assert(!singleWord.issues.some((i) => i.code === "ai-style-cluster"), "single ordinary word does not trigger cluster");

  const dashes = runQualityGate({
    text: "One thing — and only one thing — matters here — focus — real focus — every day.",
    platform: "linkedin",
  });
  assert(dashes.issues.some((i) => i.code === "excessive-em-dashes"), "em-dash excess flagged");

  const overLimit = runQualityGate({ text: "x".repeat(3001), platform: "linkedin" });
  assert(overLimit.issues.some((i) => i.code === "over-limit" && i.severity === "high"), "LinkedIn 3000-char limit enforced");

  const underLimit = runQualityGate({ text: "Short post.\n\nTwo paragraphs here.", platform: "x" });
  assert(underLimit.passed, "short X post passes");

  const unverified = runQualityGate({
    text: "We grew revenue 340% in one quarter with this approach.\n\nHere is the full breakdown of what changed.",
    platform: "linkedin",
    idea: "growth approach",
    stories: [{
      workspaceId: WS,
      category: "RECEIPT",
      title: "Shipped onboarding flow",
      detail: "Rebuilt the signup flow over two weeks.",
      tags: [],
    }],
  });
  assert(unverified.issues.some((i) => i.code === "unverified-number"), "invented 340% flagged against story facts");

  const verifiedNumber = runQualityGate({
    text: "We cut p99 from 420ms to 90ms with a batched loader.\n\nLatency work compounds faster than new features.",
    platform: "linkedin",
    idea: "latency work",
    stories: [{
      workspaceId: WS,
      category: "RECEIPT",
      title: "Cut API p99 latency",
      detail: "Replaced N+1 queries with a batched loader.",
      metrics: "420ms to 90ms",
      tags: [],
    }],
  });
  assert(!verifiedNumber.issues.some((i) => i.code === "unverified-number"), "story-backed numbers pass fidelity");

  const receiptHook = runQualityGate({
    text: "Vague thoughts about performance in general.\n\nNo specifics anywhere in this post at all.",
    platform: "linkedin",
    hookFormula: getHookFormula("receipt-insight"),
  });
  assert(receiptHook.issues.some((i) => i.code === "hook-not-followed"), "receipt structure without a number flagged");

  console.log("Targeted rewrite brief");
  const brief = buildQualityRewritePrompt({
    text: "We achieved [INSERT METRIC] with our platform.",
    platform: "linkedin",
    issues: placeholder.issues,
    voice: "direct",
  });
  assert(brief.includes("[placeholder-text]"), "brief names the failing check codes");
  assert(brief.includes("keep all facts and numbers exactly as written"), "brief forbids inventing facts");
  assert(brief.includes("Return ONLY the rewritten draft text"), "brief demands text-only output (no second JSON parse)");
  const backingBrief = buildQualityRewritePrompt({
    text: "We cut latency 90% for every team this quarter.",
    platform: "linkedin",
    issues: [{ code: "unsupported-claim", pass: "semantic", severity: "medium", message: "Unbacked." }],
    voice: "direct",
  });
  assert(backingBrief.includes("EXCEPT the flagged unbacked"), "brief carves flagged numbers out of keep-facts for backing issues");

  console.log(`\n${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
