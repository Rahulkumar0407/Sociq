/**
 * LinkedIn Quality Engine v2 — offline verification (no LLM, no DB server).
 *
 * Covers: angle engine (2–4 candidates, scored winner, experience needs a
 * story, determinism), bounded evidence (caps, empty-safe), gate semantic
 * pass (vague, absolute, voice-rule, fabricated-experience, repetitive-angle),
 * prompt wiring (angle + relevance + evidence blocks), and the generator
 * metadata contract (selectedAngle, rewriteTriggered, latency stages).
 *
 * Run with: npx tsx scripts/test-linkedin-quality-v2.ts
 */
import assert from "node:assert";
import { MemoryBackend } from "../lib/db/memoryStore";
import { selectAngle, proposeAngles, jaccardSimilarity, type AngleInput } from "../lib/content/angles";
import { buildEvidence, formatEvidenceForPrompt, evidenceFactCount } from "../lib/content/evidence";
import { buildContentGenerationPrompt, CONTENT_GENERATOR_SYSTEM_PROMPT } from "../lib/content/prompts";
import { analyzeProvenance, summarizeProvenance } from "../lib/content/provenance";
import { runQualityGate } from "../lib/content/qualityGate";
import { generateContentFromIdea, sanitizeModelJson } from "../lib/content/generator";

const WS = "ws-quality-v2-test";

async function main(): Promise<void> {
  console.log("▶ LinkedIn Quality Engine v2 tests");

  // ── Angle engine ────────────────────────────────────────────────
  const base: AngleInput = {
    idea: "We cut inference p99 from 840ms to 310ms with prefix caching.",
    title: "Prefix caching win",
    expertise: ["LLM inference optimization", "backend latency"],
    audience: "backend engineers",
    rules: ["No motivational platitudes"],
    stories: [{
      workspaceId: WS, category: "RECEIPT",
      title: "Enabled prefix caching", detail: "Repeated system prompts now hit cache.",
      metrics: "840ms to 310ms", tags: [],
    }],
    evidenceFacts: ["p99 fell from 840ms to 310ms", "hit rate 71%"],
    hasSource: true,
    recentTitles: ["How we think about caching"],
    recentTexts: [],
  };

  const proposed = proposeAngles(base);
  assert.ok(proposed.length >= 2 && proposed.length <= 4, `2–4 candidates (got ${proposed.length})`);
  assert.ok(new Set(proposed.map((c) => c.class)).size === proposed.length, "candidate classes are distinct");

  const sel = selectAngle(base);
  assert.ok(sel.winner && sel.winner.thesis.length > 10, "winner has a thesis");
  assert.ok(sel.candidates.length === proposed.length, "all candidates scored");
  assert.ok(sel.candidates.every((c) => Number.isFinite(c.scores.total)), "scores are numeric");
  assert.ok(sel.relevance.signal.length > 0 && sel.relevance.bestAngle.includes(sel.winner.class), "relevance names the winning angle");
  assert.ok(sel.relevance.whyRelevant.length > 0 && sel.relevance.userExpertise.length > 0, "why-this-user derived");

  // Determinism: same input, same winner.
  const sel2 = selectAngle(base);
  assert.strictEqual(sel2.winner.class, sel.winner.class, "angle selection is deterministic");

  // Experience angle requires a story: without stories it must not win by default.
  const noStory = selectAngle({ ...base, stories: [] });
  assert.ok(noStory.candidates.every((c) => c.class !== "experience") || noStory.winner.class !== "experience", "experience angle needs a story");

  // Novelty: a signal identical to a recent post scores lower novelty.
  // (Measured on the signal, not template theses — template wording made
  // framing novelty tax practical/question ~2pts spuriously. See v2 notes.)
  const dupe = selectAngle({ ...base, recentTexts: [`${base.title} ${base.idea}`] });
  const dupeWinner = dupe.candidates.find((c) => c.class === sel.winner.class)!;
  const origNovelty = sel.candidates.find((c) => c.class === sel.winner.class)!.scores.novelty;
  assert.ok(dupeWinner.scores.novelty < origNovelty, "repeated signal loses novelty points");
  assert.ok(
    dupe.candidates.every((c) => c.scores.novelty <= sel.candidates.find((o) => o.class === c.class)!.scores.novelty),
    "signal-level novelty applies evenly, never singling out a class",
  );

  // Jaccard sanity.
  assert.strictEqual(jaccardSimilarity("same words here", "same words here"), 1);
  assert.strictEqual(jaccardSimilarity("apple banana", "quantum sourdough"), 0);

  // ── Evidence bounds ─────────────────────────────────────────────
  const big = Array.from({ length: 30 }, (_, i) => `Measurement ${i} shows latency at ${100 + i}ms in trial ${i}.`).join(" ");
  const ev = buildEvidence({ title: "T", url: "https://example.com/t", text: big }, "idea");
  assert.ok(ev.keyFacts.length <= 5 && ev.keyFacts.length > 0, "key facts capped and non-empty");
  assert.strictEqual(ev.source?.url, "https://example.com/t", "source carried through");
  assert.ok(ev.keyFacts.every((f) => f.length <= 221), "items truncated");
  const empty = buildEvidence(null, "");
  assert.strictEqual(evidenceFactCount(empty), 0, "empty input yields zero facts");
  assert.ok(formatEvidenceForPrompt(empty).length > 0, "empty evidence still renders a guard block");

  // ── Gate semantic pass ──────────────────────────────────────────
  const vague = runQualityGate({ text: "Some general thoughts about doing good work with focus and care over time in teams.", platform: "linkedin" });
  assert.ok(vague.passed, "short note passes (specificity floor applies to substantive posts)");
  const vagueLong = runQualityGate({
    text: "There are many general thoughts about doing good work with focus and care over time in teams that want to improve their daily habits and routines for better outcomes across the board.",
    platform: "linkedin",
  });
  assert.ok(vagueLong.issues.some((i) => i.code === "vague-generic"), "long post with zero specifics flagged");

  const absolute = runQualityGate({
    text: "This is the best approach and the only one that always works. It guarantees perfect results for everyone, and nobody can dispute the ultimate outcome.",
    platform: "linkedin",
  });
  assert.ok(absolute.issues.some((i) => i.code === "absolute-claim"), "absolute language cluster flagged");

  const voice = runQualityGate({
    text: "A grounded post about latency budgets and cache hit rates with numbers like 40ms.\n\nSecond paragraph keeps it concrete and specific for practitioners.",
    platform: "linkedin",
    personaRules: ["Never use hype adjectives", "No motivational platitudes"],
  });
  assert.ok(!voice.issues.some((i) => i.code === "voice-rule-violation"), "clean draft passes voice rules");
  const voiceBad = runQualityGate({
    text: "Our motivational platitudes aside, this hype pore over delivers robust synergy with 42ms of latency improvement for all users.",
    platform: "linkedin",
    personaRules: ["No motivational platitudes"],
  });
  assert.ok(voiceBad.issues.some((i) => i.code === "voice-rule-violation"), "persona prohibition enforced");

  const fab = runQualityGate({
    text: "We shipped a new cache layer and cut p99 from 900ms to 200ms last quarter.\n\nDetails on the rollout and what changed for customers.",
    platform: "linkedin",
    idea: "caching strategies",
  });
  assert.ok(fab.issues.some((i) => i.code === "possible-fabricated-experience"), "ungrounded achievement flagged");
  const fabGrounded = runQualityGate({
    text: "We shipped a new cache layer and cut p99 from 900ms to 200ms last quarter.\n\nDetails on the rollout and what changed for customers.",
    platform: "linkedin",
    idea: "caching strategies",
    stories: [{ workspaceId: WS, category: "SHIPPED", title: "Cache layer", detail: "Shipped cache layer.", metrics: "900ms to 200ms", tags: [] }],
  });
  assert.ok(!fabGrounded.issues.some((i) => i.code === "possible-fabricated-experience"), "story-backed claim not flagged");

  const rep = runQualityGate({
    text: "Cache invalidation remains the hardest problem in backend work today for most teams.",
    platform: "linkedin",
    recentTexts: ["Cache invalidation remains the hardest problem in backend work today for most teams."],
  });
  assert.ok(rep.issues.some((i) => i.code === "repetitive-angle"), "identical framing to recent post flagged");
  const fresh = runQualityGate({
    text: "Prefix caching moved our p99 from 840ms to 310ms at a 71% hit rate this month.",
    platform: "linkedin",
    recentTexts: ["Why staging environments waste infra budgets at early-stage startups."],
  });
  assert.ok(!fresh.issues.some((i) => i.code === "repetitive-angle"), "different angle not flagged");

  // Leaked JSON envelope (v3 live benchmark: rewrite echoing the model
  // output structure into variant text) is unpublishable: high severity so
  // the rewrite-acceptance comparison can never prefer it.
  const envelope = runQualityGate({
    text: JSON.stringify({
      canonical: { title: "T", text: "Real post body with specifics like 40ms." },
      variants: [{ platform: "linkedin", format: "linkedin_post", text: "Real post body." }],
    }),
    platform: "linkedin",
  });
  assert.ok(envelope.issues.some((i) => i.code === "json-envelope"), "JSON envelope draft flagged");
  assert.ok(!envelope.passed && envelope.needsRewrite, "envelope draft needs rewrite");
  const fencedEnvelope = runQualityGate({
    text: "```json\n" + JSON.stringify({
      canonical: { title: "T", text: "Real post body." },
      variants: [{ platform: "linkedin", text: "Real post body." }],
    }) + "\n```",
    platform: "linkedin",
  });
  assert.ok(fencedEnvelope.issues.some((i) => i.code === "json-envelope"), "fenced envelope draft flagged");
  const codeBraces = runQualityGate({
    text: "Set the budget like { cache: 512MB } and measure p99 before and after.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
  });
  assert.ok(!codeBraces.issues.some((i) => i.code === "json-envelope"), "prose with braces not flagged");

  // Receipt fidelity trusts the bounded research evidence, not just stories.
  // (v3 live benchmark: "40%" from the attached research wrongly forced a
  // rewrite cycle even though the writer was told to ground on it.)
  const researchNumber = runQualityGate({
    text: "Gains collapse entirely below a 40% acceptance rate in production.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
    idea: "speculative decoding throughput",
    stories: [{ workspaceId: WS, category: "RECEIPT", title: "Spec decoding", detail: "Deployed draft model.", metrics: "2.1x throughput", tags: [] }],
    evidenceFacts: ["Gains collapse below 40% acceptance, so draft-target alignment decides everything."],
  });
  assert.ok(!researchNumber.issues.some((i) => i.code === "unverified-number"), "evidence-backed number not flagged");
  const inventedNumber = runQualityGate({
    text: "Gains collapse entirely below a 97% acceptance rate in production.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
    idea: "speculative decoding throughput",
    stories: [{ workspaceId: WS, category: "RECEIPT", title: "Spec decoding", detail: "Deployed draft model.", metrics: "2.1x throughput", tags: [] }],
    evidenceFacts: ["Gains collapse below 40% acceptance, so draft-target alignment decides everything."],
  });
  assert.ok(inventedNumber.issues.some((i) => i.code === "unverified-number"), "invented number still flagged");

  // Always-on numeric verification: the receipt-fidelity check must run from
  // the idea/evidence pool even when the story bank is empty or absent.
  // (Regression: a `stories.length > 0` guard used to disable this check.)
  const inventedEmptyStories = runQualityGate({
    text: "Throughput improved by 5x after the rollout.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
    idea: "caching strategies",
    stories: [],
  });
  assert.ok(
    inventedEmptyStories.issues.some((i) => i.code === "unverified-number"),
    "fabricated number flagged with an empty story collection",
  );

  const inventedNoStoriesField = runQualityGate({
    text: "Latency fell by 88% after the migration.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
    idea: "caching strategies",
  });
  assert.ok(
    inventedNoStoriesField.issues.some((i) => i.code === "unverified-number"),
    "fabricated number flagged when stories are omitted entirely",
  );

  const evidenceOnlyValid = runQualityGate({
    text: "Gains collapse below a 40% acceptance rate in production.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
    idea: "speculative decoding throughput",
    stories: [],
    evidenceFacts: ["Gains collapse below 40% acceptance, so draft-target alignment decides everything."],
  });
  assert.ok(
    !evidenceOnlyValid.issues.some((i) => i.code === "unverified-number"),
    "evidence-backed number accepted with an empty story collection",
  );

  const ideaOnlyValid = runQualityGate({
    text: "A 40% latency cut changes the caching calculus for backend teams.",
    platform: "linkedin",
    idea: "We cut latency by 40% with prefix caching.",
    stories: [],
  });
  assert.ok(
    !ideaOnlyValid.issues.some((i) => i.code === "unverified-number"),
    "idea-backed number accepted with no stories or evidence",
  );

  const storyOnlyValid = runQualityGate({
    text: "The cache hit rate reached 71% in production.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
    stories: [{ workspaceId: WS, category: "RECEIPT", title: "Cache rollout", detail: "Rolled out prefix cache.", metrics: "71% hit rate", tags: [] }],
  });
  assert.ok(
    !storyOnlyValid.issues.some((i) => i.code === "unverified-number"),
    "story-backed number accepted with stories present",
  );

  const inventedEmptyStoriesAgain = runQualityGate({
    text: "The migration reduced cost by 64% for every service.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
    idea: "caching strategies",
    stories: [],
    evidenceFacts: ["Prefix caching reduced repeated prompt cost."],
  });
  assert.ok(
    inventedEmptyStoriesAgain.issues.some((i) => i.code === "unverified-number"),
    "empty stories never disable numeric verification",
  );

  // Numeric-range endpoints: "12%" is backed by a "12–21%" research range.
  const rangeProv = analyzeProvenance({
    text: "Independent tests measured 12% to 21% gains across page types.",
    evidenceFacts: ["Independent synthetic tests showed 12–21% across page types."],
  });
  assert.ok(rangeProv.every((f) => f.provenance !== "UNSUPPORTED"), "range endpoint backed by the range");

  // Derived arithmetic on backed numbers is reasoning, not invention.
  // (Sentences avoid opinion hedges so the number branch is exercised.)
  const derived = analyzeProvenance({
    text: "This 27% gap reshapes onboarding design for engineering teams.",
    evidenceFacts: ["30-day retention was 68% spaced versus 41% massed."],
  });
  assert.ok(derived.every((f) => f.provenance !== "UNSUPPORTED"), "27% derived from 68/41 backed");
  const notDerived = analyzeProvenance({
    text: "This 90% gap reshapes onboarding design for engineering teams.",
    evidenceFacts: ["30-day retention was 68% spaced versus 41% massed."],
  });
  assert.ok(notDerived.some((f) => f.provenance === "UNSUPPORTED"), "90% not derivable still flagged");
  const derivedGate = runQualityGate({
    text: "Retention hit 68% spaced versus 41% massed, a 27% gap worth designing around.\n\nSecond paragraph keeps the mechanism concrete for practitioners.",
    platform: "linkedin",
    idea: "spaced repetition",
    stories: [{ workspaceId: WS, category: "RECEIPT", title: "Study trial", detail: "Two schedules compared.", metrics: "68% versus 41%", tags: [] }],
    evidenceFacts: ["30-day retention was 68% spaced versus 41% massed."],
  });
  assert.ok(!derivedGate.issues.some((i) => i.code === "unverified-number"), "gate accepts derived 27%");

  // Ordered-list markers are structure, not numeric claims.
  const listProv = analyzeProvenance({
    text: "To test this in your stack this week:\n1. Point the client at the router types.\n2. Remove the codegen script from CI.",
  });
  assert.ok(listProv.every((f) => f.provenance !== "UNSUPPORTED"), "bare list numbers not claims");

  // Model JSON with literal control characters still parses after sanitize.
  const dirty = '{"canonical": {"title": "T", "text": "line one\nline two\ttabbed"}, "variants": []}';
  assert.ok(JSON.parse(sanitizeModelJson(dirty)).canonical.text.includes("line one"), "sanitized model JSON parses");
  assert.strictEqual(sanitizeModelJson('{"a": "long-context well-known 3-2"}'), '{"a": "long-context well-known 3-2"}', "hyphens and prose untouched");

  // ── Claim provenance ────────────────────────────────────────────
  const provBacked = analyzeProvenance({
    text: "We cut p99 from 840ms to 310ms with the new cache.",
    idea: "caching work",
    stories: [{ workspaceId: WS, category: "RECEIPT", title: "Cache", detail: "Cut p99.", metrics: "840ms to 310ms", tags: [] }],
  });
  assert.ok(provBacked.some((f) => f.provenance === "STORY_BANK"), "story-backed numbers labeled STORY_BANK");
  const provOpen = analyzeProvenance({ text: "My read: the cache key matters more than the model here. Should teams re-audit?", idea: "caching" });
  assert.ok(provOpen.every((f) => f.provenance === "OPINION" || f.provenance === "INTERPRETATION"), "hedged reads never UNSUPPORTED");
  const provSummary = summarizeProvenance(provBacked);
  assert.ok(provSummary.STORY_BANK >= 1 && provSummary.UNSUPPORTED === 0, "provenance summary counts labels");

  const unbacked = runQualityGate({
    text: "Our new process delivers 5x throughput gains across every team this quarter.\n\nDetails on the rollout follow below for practitioners.",
    platform: "linkedin",
    idea: "process improvements",
  });
  assert.ok(unbacked.issues.some((i) => i.code === "unsupported-claim"), "unbacked number raises unsupported-claim");

  // Opinion-hedged absolute is not a factual violation; bare absolute is.
  const hedged = runQualityGate({
    text: "I think this is the best approach for our workflow given the constraints we measured.\n\nIt fits how our team already reviews code today.",
    platform: "linkedin",
  });
  assert.ok(!hedged.issues.some((i) => i.code === "absolute-claim"), "hedged opinion not flagged as absolute");
  const bare = runQualityGate({
    text: "This is objectively the best approach. The data shows it outperforms every alternative we track.\n\nTeams should adopt it immediately.",
    platform: "linkedin",
  });
  assert.ok(bare.issues.some((i) => i.code === "absolute-claim"), "bare absolute flagged");

  // Duration-based experience claim without backing.
  const duration = runQualityGate({
    text: "I spent three months rebuilding our pipeline from scratch last year.\n\nThe lessons below apply to any team doing migrations.",
    platform: "linkedin",
    idea: "pipeline migrations",
  });
  assert.ok(duration.issues.some((i) => i.code === "possible-fabricated-experience"), "unbacked duration claim flagged");

  // Anti-generic closings and structures.
  const emptyCta = runQualityGate({
    text: "Cache hit rates compound faster than model upgrades for repeated prompts.\n\nWe measured this across three production services.\n\nWhat do you think?",
    platform: "linkedin",
  });
  assert.ok(emptyCta.issues.some((i) => i.code === "empty-cta"), "bare CTA flagged");
  const specificQ = runQualityGate({
    text: "Cache hit rates compound faster than model upgrades for repeated prompts.\n\nWe measured this across three production services.\n\nWhere is your p99 actually spent?",
    platform: "linkedin",
  });
  assert.ok(!specificQ.issues.some((i) => i.code === "empty-cta"), "specific question not flagged");
  const fakeContra = runQualityGate({
    text: "Unpopular opinion: testing is important.\n\nEveryone should test more and care about quality every day.",
    platform: "linkedin",
  });
  assert.ok(fakeContra.issues.some((i) => i.code === "fake-contrarian"), "evidenceless contrarian posture flagged");
  const filler = runQualityGate({
    text: "Lessons from the week:\n1. Stay focused\n2. Communicate clearly\n3. Ship often\n\nMore details in the full post above.",
    platform: "linkedin",
  });
  assert.ok(filler.issues.some((i) => i.code === "listicle-filler"), "content-free list flagged");

  // ── Prompt wiring ───────────────────────────────────────────────
  const prompt = buildContentGenerationPrompt({
    idea: "prefix caching",
    platforms: ["linkedin"],
    hookFormula: { name: "Observation → Implication", openingPattern: "Open concrete.", progression: "Observe then imply." },
    angle: { class: "technical-breakdown", thesis: "The win was in the cache key." },
    relevance: {
      signal: "prefix caching", whyRelevant: "matches infra expertise",
      userExpertise: "inference", likelyAudience: "backend engineers", bestAngle: "technical-breakdown",
    },
    evidenceBlock: "Key facts (treat as FACT):\n  1. p99 840ms to 310ms",
  });
  assert.ok(prompt.includes("SELECTED ANGLE"), "angle block injected");
  assert.ok(prompt.includes("WHY THIS USER, WHY NOW"), "relevance block injected");
  assert.ok(prompt.includes("BOUNDED EVIDENCE"), "evidence block injected");
  assert.ok(prompt.includes("inspiration only"), "hook library framed as inspiration");
  assert.ok(CONTENT_GENERATOR_SYSTEM_PROMPT.includes("never use bracket tags"), "system prompt forbids [FACT]-style tags in post text");

  // Backwards compatibility: old call shape still compiles and renders.
  const legacy = buildContentGenerationPrompt({ idea: "x", platforms: ["linkedin"] });
  assert.ok(legacy.includes("TARGET PLATFORMS: linkedin"), "legacy call shape works");

  // ── Generator metadata contract (deterministic, offline) ────────
  const store = new MemoryBackend();
  await store.init();
  await store.savePersona(WS, {
    workspaceId: WS, name: "Maya", expertise: ["LLM inference optimization"],
    targetAudience: "backend engineers", tone: "analytical, direct",
    writingStyle: "editorial", rules: ["No motivational platitudes"],
  });
  await store.createStory(WS, {
    workspaceId: WS, category: "RECEIPT", title: "Prefix caching",
    detail: "Enabled prefix caching.", metrics: "840ms to 310ms", tags: [],
  });
  const res = await generateContentFromIdea({
    workspaceId: WS,
    request: {
      idea: "Prefix caching cut our p99 from 840ms to 310ms.",
      title: "Prefix caching win",
      platforms: ["linkedin"],
      sourceContext: { title: "T", url: "https://example.com/t", text: "p99 fell from 840ms to 310ms. Hit rate was 71%." },
    },
    backend: store,
    forceDeterministic: true,
  });
  const meta = (res.content.metadata || {}) as Record<string, unknown>;
  assert.ok((meta.selectedAngle as Record<string, unknown>)?.class, "selectedAngle recorded");
  assert.ok(Array.isArray(meta.angleCandidates) && (meta.angleCandidates as unknown[]).length >= 2, "candidates recorded");
  assert.ok(typeof meta.rewriteTriggered === "boolean", "rewriteTriggered recorded");
  assert.ok(Array.isArray(meta.rewriteReason), "rewriteReason recorded");
  const lat = meta.latencyMs as Record<string, number>;
  for (const k of ["contextAssembly", "angleSelection", "generation", "qualityGate", "rewrite", "totalDraft"]) {
    assert.ok(typeof lat?.[k] === "number", `latencyMs.${k} recorded`);
  }
  assert.ok(res.variants.linkedin && res.variants.linkedin.text.length > 0, "linkedin variant produced");

  console.log("✅ All LinkedIn Quality v2 tests passed.");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ LinkedIn Quality v2 tests failed:", err);
  process.exit(1);
});
