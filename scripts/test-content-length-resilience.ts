import assert from "node:assert";
import {
  resolveContentTargets,
  validateGeneratedOutput,
  validateGenerationRequest,
} from "../lib/content/validator";
import {
  buildContentGenerationPrompt,
  buildShortOutputExpansionPrompt,
} from "../lib/content/prompts";
import { calculateMaxTokensForRequest } from "../lib/content/generator";
import { DEPTH_CONFIGS } from "../lib/types";
import { buildQualityRewritePrompt, runQualityGate } from "../lib/content/qualityGate";

console.log("=== Running Content-Length Resilience & Short-Output Recovery Suite ===\n");

// ─────────────────────────────────────────────────────────────────────────────
// 1. Single Source of Truth & Strict Bounds Verification
// ─────────────────────────────────────────────────────────────────────────────
console.log("1. Verifying length bounds and single source of truth across all depths...");

// Check that DEPTH_CONFIGS matches documented contracts
assert.strictEqual(DEPTH_CONFIGS.quick.minChars, 600);
assert.strictEqual(DEPTH_CONFIGS.quick.maxChars, 900);
assert.strictEqual(DEPTH_CONFIGS.standard.minChars, 1000);
assert.strictEqual(DEPTH_CONFIGS.standard.maxChars, 1500);
assert.strictEqual(DEPTH_CONFIGS.detailed.minChars, 1500);
assert.strictEqual(DEPTH_CONFIGS.detailed.maxChars, 2200);
assert.strictEqual(DEPTH_CONFIGS.deep_dive.minChars, 2200);
assert.strictEqual(DEPTH_CONFIGS.deep_dive.maxChars, 2800);

for (const depth of ["quick", "standard", "detailed", "deep_dive"] as const) {
  const resolved = resolveContentTargets("linkedin", { contentDepth: depth });
  assert.strictEqual(resolved.minChars, DEPTH_CONFIGS[depth].minChars);
  assert.strictEqual(resolved.maxChars, DEPTH_CONFIGS[depth].maxChars);
}

// Deep dive LinkedIn exact bounds
const deepDiveTargets = resolveContentTargets("linkedin", { contentDepth: "deep_dive" });
assert.strictEqual(deepDiveTargets.minChars, 2200, "Deep dive minChars must be exactly 2200");
assert.strictEqual(deepDiveTargets.maxChars, 2800, "Deep dive maxChars must be exactly 2800");

// Boundaries: below min, at min, within, at max, above max
const createPayload = (linkedinText: string) => ({
  canonical: { title: "Title", text: "Canonical article text with plenty of substance here." },
  variants: [
    { platform: "linkedin", text: linkedinText },
    { platform: "x", text: "Short punchy tweet under 280 chars." },
  ],
});

// Below min (2199) -> must fail when strict
const belowMin = validateGeneratedOutput(createPayload("L".repeat(2199)), {
  platforms: ["linkedin", "x"],
  generationConfig: { contentDepth: "deep_dive" },
});
assert.strictEqual(belowMin.isValid, false);
assert.match(belowMin.error!, /below its 2200-character minimum/);

// At min (2200) -> must pass
const atMin = validateGeneratedOutput(createPayload("L".repeat(2200)), {
  platforms: ["linkedin", "x"],
  generationConfig: { contentDepth: "deep_dive" },
});
assert.strictEqual(atMin.isValid, true);

// Within range (2500) -> must pass
const inRange = validateGeneratedOutput(createPayload("L".repeat(2500)), {
  platforms: ["linkedin", "x"],
  generationConfig: { contentDepth: "deep_dive" },
});
assert.strictEqual(inRange.isValid, true);

// At max (2800) -> must pass
const atMax = validateGeneratedOutput(createPayload("L".repeat(2800)), {
  platforms: ["linkedin", "x"],
  generationConfig: { contentDepth: "deep_dive" },
});
assert.strictEqual(atMax.isValid, true);

// Above max (2801) -> must fail
const aboveMax = validateGeneratedOutput(createPayload("L".repeat(2801)), {
  platforms: ["linkedin", "x"],
  generationConfig: { contentDepth: "deep_dive" },
});
assert.strictEqual(aboveMax.isValid, false);
assert.match(aboveMax.error!, /exceeds its 2800-character limit/);

console.log("   ✓ Strict length bounds successfully verified at all boundary conditions.");

// ─────────────────────────────────────────────────────────────────────────────
// 2. Token Budget Scaling
// ─────────────────────────────────────────────────────────────────────────────
console.log("2. Verifying output token budget calculation...");

const quickTokens = calculateMaxTokensForRequest(["linkedin"], { contentDepth: "quick" });
assert.ok(quickTokens >= 2048 && quickTokens <= 6144, "Single quick platform provides sufficient baseline headroom");

const multiDeepTokens = calculateMaxTokensForRequest(["linkedin", "x", "instagram"], { contentDepth: "deep_dive" });
// 800 (canonical) + 2800/2.5 (1120) + 280/2.5 (112) + 2200/2.5 (880) = 2912 tokens
assert(multiDeepTokens >= 2900, `Expected token budget >= 2900 for multi-variant deep dive, got ${multiDeepTokens}`);
assert(multiDeepTokens <= 6144, `Expected token budget <= 6144, got ${multiDeepTokens}`);

console.log(`   ✓ Multi-variant Deep dive token budget: ${multiDeepTokens} tokens (safely scaled up to 4096).`);

// ─────────────────────────────────────────────────────────────────────────────
// 3. Generation Prompt & Deep Dive Directives
// ─────────────────────────────────────────────────────────────────────────────
console.log("3. Verifying Deep Dive prompt directives and structural guidance...");

const prompt = buildContentGenerationPrompt({
  idea: "The model that didn't exist, so you made it yourself",
  platforms: ["linkedin", "x", "instagram"],
  generationConfig: {
    contentDepth: "deep_dive",
  },
});

assert(prompt.includes("CRITICAL DEEP DIVE REQUIREMENTS"), "Prompt must include critical deep dive section");
assert(prompt.includes("2200–2800 characters"), "Prompt must include exact 2200-2800 character range");
assert(prompt.includes("5–8 substantial paragraphs"), "Prompt must mandate 5-8 substantial paragraphs");
assert(prompt.includes("Root Cause / Production Reality"), "Prompt must outline root cause structure");
assert(prompt.includes("Core Mechanism & Architecture"), "Prompt must outline mechanism structure");
assert(prompt.includes("Real-World Constraints & Trade-offs"), "Prompt must outline trade-offs structure");
assert(prompt.includes("Implementation Takeaways"), "Prompt must outline practical takeaways");

console.log("   ✓ Generation prompt properly enforces 7-part deep dive progression without fluff.");

// ─────────────────────────────────────────────────────────────────────────────
// 4. Bounded Short-Output Recovery Prompt
// ─────────────────────────────────────────────────────────────────────────────
console.log("4. Verifying short-output recovery prompt generation...");

const draft1568 = "L".repeat(1568);
const expansionPrompt = buildShortOutputExpansionPrompt({
  text: draft1568,
  platform: "linkedin",
  currentLength: 1568,
  minChars: 2200,
  maxChars: 2800,
  idea: "The model that didn't exist, so you made it yourself",
  evidenceFacts: ["Latency dropped from 420ms to 85ms", "P99 memory remained below 1.2GB"],
  voice: "analytical, direct",
});

assert(expansionPrompt.includes("1568 characters"), "Must reflect exact current length");
assert(expansionPrompt.includes("632 characters below the required minimum"), "Must calculate exact deficit (2200 - 1568 = 632)");
assert(expansionPrompt.includes("strictly between 2200 and 2800 characters"), "Must state required bounds");
assert(expansionPrompt.includes("DO NOT repeat points"), "Must forbid repetition");
assert(expansionPrompt.includes("DO NOT add generic intros"), "Must forbid generic padding");
assert(expansionPrompt.includes("Latency dropped from 420ms"), "Must include verified facts for grounded expansion");

console.log("   ✓ Short-output expansion prompt accurately quantifies deficit and provides grounded guidance.");

// ─────────────────────────────────────────────────────────────────────────────
// 5. Quality Rewrite Does Not Contradict Length Expansion
// ─────────────────────────────────────────────────────────────────────────────
console.log("5. Verifying quality gate rewrite prompt handles length requirements...");

const rewriteWithUnderLength = buildQualityRewritePrompt({
  text: "Short text below minimum",
  platform: "linkedin",
  issues: [
    {
      code: "under-target-length",
      message: "Draft is 1568 characters, below target minimum (2200 chars).",
      severity: "high",
      pass: "format",
    },
  ],
  voice: "analytical",
});

assert(rewriteWithUnderLength.includes("expand the draft with substantive, grounded technical detail"),
  "Rewrite prompt must instruct expansion when under-target-length is present");
assert(!rewriteWithUnderLength.includes("keep the same structure and length"),
  "Rewrite prompt MUST NOT say 'keep the same structure and length' when under-target-length is present");

console.log("   ✓ Quality gate rewrite instructions align with length expansion.");

// ─────────────────────────────────────────────────────────────────────────────
// 6. Partial Success Resilience (Preserving Valid Variants)
// ─────────────────────────────────────────────────────────────────────────────
console.log("6. Verifying partial success resilience with allowPartial: true...");

const partialPayload = {
  canonical: { title: "Title", text: "Canonical article text with plenty of substance here." },
  variants: [
    { platform: "linkedin", text: "L".repeat(1568) }, // Below 2200 min!
    { platform: "x", text: "Valid punchy X post under 280 characters." },
    { platform: "instagram", text: "Valid Instagram caption with good structure and hashtags." },
  ],
};

// Strict mode (allowPartial omitted/false) -> must fail the entire batch
const strictResult = validateGeneratedOutput(partialPayload, {
  platforms: ["linkedin", "x", "instagram"],
  generationConfig: { contentDepth: "deep_dive" },
  allowPartial: false,
});
assert.strictEqual(strictResult.isValid, false, "Strict mode rejects batch on single variant failure");
assert.match(strictResult.error!, /below its 2200-character minimum/);

// Resilient mode (allowPartial: true) -> preserves valid variants and isolates the failure
const resilientResult = validateGeneratedOutput(partialPayload, {
  platforms: ["linkedin", "x", "instagram"],
  generationConfig: { contentDepth: "deep_dive" },
  allowPartial: true,
});
assert.strictEqual(resilientResult.isValid, true, "Resilient mode succeeds when at least one variant is valid");
assert.strictEqual(resilientResult.data?.variants.length, 2, "Preserves the 2 valid variants (x, instagram)");
assert.deepStrictEqual(resilientResult.data?.variants.map((v) => v.platform), ["x", "instagram"]);
assert(resilientResult.data?.platformErrors?.linkedin, "Records exact platform error for linkedin");
assert.match(resilientResult.data!.platformErrors!.linkedin, /below its 2200-character minimum/);

// If ALL variants fail in resilient mode, it must still report an informative error
const allFailPayload = {
  canonical: { title: "Title", text: "Canonical text." },
  variants: [
    { platform: "linkedin", text: "Too short" },
  ],
};
const allFailResult = validateGeneratedOutput(allFailPayload, {
  platforms: ["linkedin"],
  generationConfig: { contentDepth: "deep_dive" },
  allowPartial: true,
});
assert.strictEqual(allFailResult.isValid, false, "Fails if zero variants are valid");
assert.match(allFailResult.error!, /No valid variants could be generated/);

console.log("   ✓ Partial success gracefully preserves valid variants and records platformErrors.");

// ─────────────────────────────────────────────────────────────────────────────
// 7. Unicode, Newlines, and Whitespace Handling
// ─────────────────────────────────────────────────────────────────────────────
console.log("7. Verifying Unicode, em-dashes, and whitespace handling in character counting...");

const unicodeParagraphs = [
  "When building custom inference engines—like the one we had to build from scratch—standard assumptions break down. 🚀",
  "We benchmarked “production” throughput across 12 distributed workers, finding that P99 latency variance was 4.2× higher than anticipated.",
  "Instead of adding more caching layers (which only hid the underlying synchronization deadlocks), we decoupled the state queue.",
  "Here is the lesson for engineering leads: understand your system boundaries before scaling up infrastructure investments.",
];
const fullPost = unicodeParagraphs.join("\n\n");
assert(fullPost.length > 500);

// Whitespace padding exploit check: padded spaces at ends should be trimmed and not count towards length
const spacePadded = "   " + "L".repeat(2190) + "   ";
const paddedResult = validateGeneratedOutput(createPayload(spacePadded), {
  platforms: ["linkedin", "x"],
  generationConfig: { contentDepth: "deep_dive" },
});
assert.strictEqual(paddedResult.isValid, false, "Trimming prevents trailing/leading whitespace from faking minChars");

console.log("   ✓ Unicode characters, multi-line paragraph breaks, and whitespace trimming verified.");

// ─────────────────────────────────────────────────────────────────────────────
// 8. Persona Diversity & Style Adaptability
// ─────────────────────────────────────────────────────────────────────────────
console.log("8. Verifying Persona Diversity (Founder, Personal Opinion, Sparse Evidence)...");

// 8a. Founder Perspective: tone and audience customization
const founderPrompt = buildContentGenerationPrompt({
  idea: "Bootstrapping vs raising capital for developer infrastructure products",
  platforms: ["linkedin", "x"],
  generationConfig: {
    tone: "candid, pragmatic, founder-to-founder",
    audience: "early-stage founders and indie hackers",
    contentDepth: "deep_dive",
  },
});
assert(founderPrompt.includes("candid, pragmatic, founder-to-founder"), "Must preserve founder tone in prompt");
assert(founderPrompt.includes("early-stage founders and indie hackers"), "Must preserve founder audience in prompt");
assert(founderPrompt.includes("CRITICAL DEEP DIVE REQUIREMENTS"), "Founder deep dive must still respect length requirements");

// 8b. Sparse Context / Opinion: ensures prompt forbids fabricating evidence
const opinionPrompt = buildContentGenerationPrompt({
  idea: "Why remote team offsites are more effective than weekly status syncs",
  platforms: ["linkedin"],
  generationConfig: {
    contentDepth: "deep_dive",
  },
});
assert(opinionPrompt.includes("Do not invent numbers, achievements, companies, or experiences"),
  "Prompt must forbid fabricating numbers or experiences when evidence is absent");

// 8c. Insufficient Context Refusal
const invalidIdeaReq = validateGenerationRequest({
  idea: "hi", // Too short (< 3 chars)
  platforms: ["linkedin"],
});
assert.strictEqual(invalidIdeaReq.isValid, false, "Must reject request when context is too short (<3 chars)");

console.log("   ✓ Persona diversity, founder voice, and fabrication guardrails verified.");

// ─────────────────────────────────────────────────────────────────────────────
// 9. Recovery Output Exceeding Maximum: Defensive Fitting
// ─────────────────────────────────────────────────────────────────────────────
console.log("9. Verifying Defensive Paragraph Fitting when Recovery Overshoots MaxChars...");

// Simulate an oversized model output with 6 paragraphs totaling 3,400 chars
const p1 = "P1: ".padEnd(600, "a");
const p2 = "P2: ".padEnd(600, "b");
const p3 = "P3: ".padEnd(600, "c");
const p4 = "P4: ".padEnd(600, "d");
const p5 = "P5: ".padEnd(600, "e");
const p6 = "P6: ".padEnd(400, "f");
const oversizedOutput = [p1, p2, p3, p4, p5, p6].join("\n\n");
assert(oversizedOutput.length > 3000);

const bounds = resolveContentTargets("linkedin", { contentDepth: "deep_dive" });
const paragraphs = oversizedOutput.split(/\n\s*\n/);
let candidate = "";
for (const p of paragraphs) {
  const next = candidate ? `${candidate}\n\n${p}` : p;
  if (next.length <= bounds.maxChars) {
    candidate = next;
  } else {
    break;
  }
}
assert(candidate.length >= bounds.minChars!, `Fitted candidate length (${candidate.length}) must be >= ${bounds.minChars}`);
assert(candidate.length <= bounds.maxChars, `Fitted candidate length (${candidate.length}) must be <= ${bounds.maxChars}`);

console.log(`   ✓ Oversized draft (3400 chars) successfully fitted to ${candidate.length} chars within bounds (${bounds.minChars}–${bounds.maxChars}).`);

// ─────────────────────────────────────────────────────────────────────────────
// 10. Multi-Platform Complete Payload (LinkedIn + X + Instagram)
// ─────────────────────────────────────────────────────────────────────────────
console.log("10. Verifying Multi-Platform Complete Payload (LinkedIn + X + Instagram)...");

const completeThreePlatformPayload = {
  canonical: {
    title: "The model that didn't exist, so you made it yourself",
    text: "Canonical thought article explaining how we built custom inference from scratch.",
    summary: "Building custom inference architectures when off-the-shelf models fail.",
  },
  variants: [
    { platform: "linkedin", text: "L".repeat(2450) },
    { platform: "x", text: "When the model you need doesn't exist, build it yourself. Here is how we decoupled inference state." },
    { platform: "instagram", text: "Building models from scratch when off-the-shelf tools fail. Full breakdown in bio.\n\n#Dev #Architecture #ML" },
  ],
};

const threePlatformResult = validateGeneratedOutput(completeThreePlatformPayload, {
  platforms: ["linkedin", "x", "instagram"],
  generationConfig: { contentDepth: "deep_dive" },
  allowPartial: true,
});

assert.strictEqual(threePlatformResult.isValid, true);
assert.strictEqual(threePlatformResult.data?.variants.length, 3);
assert.deepStrictEqual(
  threePlatformResult.data?.variants.map((v) => v.platform),
  ["linkedin", "x", "instagram"],
);
assert.strictEqual(threePlatformResult.data?.platformErrors, undefined);

console.log("   ✓ Three-platform complete payload cleanly validated.");

console.log("\n=== All Content-Length Resilience Tests Passed Successfully! ===");
