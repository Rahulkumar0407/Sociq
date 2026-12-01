import assert from "node:assert/strict";
import { BENCH_CASES } from "@/lib/content/benchCases";
import { validateFinalPost } from "@/lib/content/finalValidator";
import { runQualityGate } from "@/lib/content/qualityGate";

const codes = (text: string, options: Partial<Parameters<typeof runQualityGate>[0]> = {}) =>
  runQualityGate({ text, platform: "linkedin", ...options }).issues.map((issue) => issue.code);

assert.equal(BENCH_CASES.length, 36, "the offline benchmark retains all 36 input cases");
assert.equal(new Set(BENCH_CASES.map((item) => item.id)).size, 36, "benchmark case IDs are unique");
for (const item of BENCH_CASES) {
  assert.ok(item.idea.trim().length >= 3, `${item.id} has a usable idea`);
  assert.ok(/^https:\/\//.test(item.sourceUrl), `${item.id} has a source URL`);
}

const adversarialCases = [
  {
    name: "short draft misses the requested minimum",
    text: "One short sentence.",
    check: (text: string) =>
      codes(text, { targetMinChars: 600 }).includes("under-target-length"),
  },
  {
    name: "draft exceeds LinkedIn's hard limit",
    text: "x".repeat(3001),
    check: (text: string) => codes(text).includes("over-limit"),
  },
  {
    name: "unsupported URL is blocked",
    text: "Read the details at https://unrelated.invalid/research.",
    check: (text: string) =>
      validateFinalPost({ text }).issues.some((issue) => issue.code === "fabricated-url"),
  },
  {
    name: "model JSON envelope is blocked",
    text: '{"canonical":{"text":"draft"},"variants":[]}',
    check: (text: string) =>
      codes(text).includes("json-envelope") &&
      validateFinalPost({ text }).issues.some((issue) => issue.code === "json-envelope"),
  },
  {
    name: "bracketed evidence leakage is detected and repaired",
    text: "[FACT] The cache key controls reuse.",
    check: (text: string) =>
      validateFinalPost({ text }).issues.some((issue) => issue.code === "leaked-provenance-tag"),
  },
  {
    name: "stock contrast construction is flagged",
    text: "This is not a tooling problem, but a workflow problem.",
    check: (text: string) => codes(text).includes("unnecessary-contrast"),
  },
  {
    name: "generic conclusion is flagged",
    text: "The team measured the effect. In conclusion, the future looks bright.",
    check: (text: string) => codes(text).includes("generic-conclusion"),
  },
  {
    name: "redundant triad is flagged",
    text: "Planning, careful planning, and planning ahead all happen before launch.",
    check: (text: string) => codes(text).includes("forced-triad"),
  },
  {
    name: "excessive dash usage is flagged",
    text: "Small changes help — reviews stay clear — rollbacks stay safe — operators sleep.",
    check: (text: string) => codes(text).includes("excessive-em-dashes"),
  },
  {
    name: "stacked qualifiers are flagged",
    text: "The change could really potentially improve the handoff.",
    check: (text: string) => codes(text).includes("stacked-qualifiers"),
  },
  {
    name: "mechanical paragraph openings are flagged",
    text:
      "This is really very important for teams.\n\n" +
      "This is really very important for reviews.\n\n" +
      "This is really very important for releases.",
    check: (text: string) => codes(text).includes("repetitive-paragraph-openings"),
  },
  {
    name: "Markdown link syntax is detected",
    text: "Read [the report](https://unrelated.invalid/report).",
    check: (text: string) =>
      validateFinalPost({ text }).issues.some((issue) => issue.code === "fabricated-url"),
  },
] as const;

for (const testCase of adversarialCases) {
  assert.ok(testCase.check(testCase.text), `offline evaluator catches: ${testCase.name}`);
}

const validDraft =
  "A cache key can shape latency more than a model change.\n\n" +
  "When requests share a stable prefix, the service can reuse work instead of rebuilding the same context. " +
  "That helps only when real traffic repeats those prefixes; varied prompts can leave the cache cold.\n\n" +
  "The useful measurement is not a single headline number. Track hit rate alongside tail latency, then " +
  "compare the result across the traffic segments that matter to your users.\n\n" +
  "If the hit rate is low, inspect request construction before tuning the model. The bottleneck may sit in " +
  "a changing identifier or an inconsistent system prompt, not in inference itself.\n\n" +
  "Start with a small canary and keep a rollback path. A cache should make repeated work cheaper without " +
  "making behavior harder to explain.";
const finalDraft = validateFinalPost({ text: validDraft });
const validGate = runQualityGate({
  text: validDraft,
  platform: "linkedin",
  contentDepth: "custom",
  targetMinChars: 1,
  targetMaxChars: 3000,
});
assert.ok(validDraft.length >= 600 && validDraft.length <= 3000, "valid fixture meets character bounds");
assert.equal(finalDraft.accepted, true, "valid fixture passes final URL/format validation");
assert.equal(
  validGate.issues.some((issue) => issue.severity === "high"),
  false,
  "valid fixture has no high-severity quality findings",
);

console.log(
  `Offline LinkedIn evaluation passed: ${BENCH_CASES.length} benchmark inputs, ${adversarialCases.length} adversarial cases, 1 valid draft.`,
);
