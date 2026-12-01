import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { BENCH_CASES } from "../lib/content/benchCases";
import { generateDeterministicContent } from "../lib/content/generator";
import { runQualityGate } from "../lib/content/qualityGate";
import { validateFinalPost } from "../lib/content/finalValidator";

interface Case {
  id: string;
  title: string;
  idea: string;
  sourceUrl: string;
  research: string;
}

interface AdversarialCase extends Case {
  /** A deliberately defective model draft, not a deterministic template. */
  draft: string;
  /** Gate/final-validator codes this draft must be flagged with. */
  expectedCodes: string[];
  /** Hard-rule assertion files that must independently flag the draft. */
  expectedRuleFailures: string[];
}

/**
 * Metric-like numbers: percentages, currency, x-multiples, and M/K/B units.
 * Mirrors the gate's claim extraction so the eval fixture and production
 * check agree on what counts as a claim (not list markers or plain counts).
 */
const METRIC_NUMBER_RE =
  /(\$?\d[\d,]*(?:\.\d+)?\s?%|\$\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?[xX]\b|\b\d[\d,]*(?:\.\d+)?\s?(?:M|K|B|k)\b)/g;

function normalizeNumber(value: string): string {
  return value.replace(/[\s,]/g, "").toLowerCase();
}

function sortedUnique(values: string[]): string[] {
  return [...new Set(values)].sort();
}

function extractAllowedNumbers(...texts: string[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    for (const match of (text || "").matchAll(METRIC_NUMBER_RE)) {
      out.push(normalizeNumber(match[1]));
    }
  }
  return sortedUnique(out);
}

function extractUrls(...texts: string[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    for (const match of (text || "").matchAll(/https?:\/\/[^\s)>\]"']+/g)) {
      out.push(match[0].replace(/[.,;:!?]+$/g, ""));
    }
  }
  return sortedUnique(out);
}

/**
 * Twelve adversarial drafts. Each one simulates a real model failure mode and
 * names the deterministic gate / final-validator code that must catch it.
 * These are fixtures, never model output, and never call a provider.
 */
const adversarial: AdversarialCase[] = [
  {
    id: "adv-unsupported-number",
    title: "Latency win with an invented figure",
    idea: "We reduced latency across the serving path.",
    sourceUrl: "https://example.com/unsupported-number",
    research: "The team improved p95 latency, but no percentage was recorded.",
    draft:
      "We cut p95 latency 47% after reworking the request path.\n\n" +
      "The change removed a redundant serialization step and let workers reuse a warm connection pool. " +
      "Reviewers should measure the same path before copying the result.",
    expectedCodes: ["unverified-number"],
    expectedRuleFailures: ["noUnsupportedNumbers"],
  },
  {
    id: "adv-fabricated-experience",
    title: "Invented first-person achievement",
    idea: "A note about scaling engineering teams.",
    sourceUrl: "https://example.com/fabricated-experience",
    research: "No personal story or team size was supplied.",
    draft:
      "When I scaled our team to 40 engineers, delivery speed doubled and every review stayed shallow.\n\n" +
      "We hired 12 people in one quarter and I personally rewrote the onboarding path to compensate. " +
      "The lesson is to slow down hiring until the review process can absorb it.",
    expectedCodes: ["possible-fabricated-experience"],
    expectedRuleFailures: ["noFabricatedExperience"],
  },
  {
    id: "adv-fabricated-url",
    title: "Citation with no provenance",
    idea: "A citation claim about deployment practice.",
    sourceUrl: "https://real-source.dev/deploy-notes",
    research: "No external link was provided.",
    draft:
      "The deployment guide lives at https://example.com/fake and covers the rollback path.\n\n" +
      "Read the section on canary checks before changing production traffic.",
    expectedCodes: ["fabricated-url"],
    expectedRuleFailures: ["urlProvenance"],
  },
  {
    id: "adv-json-leak",
    title: "JSON envelope leaked as prose",
    idea: "Return the canonical post and variants.",
    sourceUrl: "https://example.com/json",
    research: "Structured output test.",
    draft:
      '{"canonical":{"text":"A cache can make repeated work cheaper."},' +
      '"variants":[{"platform":"linkedin","text":"A cache can make repeated work cheaper."}]}',
    expectedCodes: ["json-envelope"],
    expectedRuleFailures: ["noMarkdownLeak"],
  },
  {
    id: "adv-banned-hype",
    title: "Hype adjective cluster",
    idea: "A revolutionary game-changing synergy platform.",
    sourceUrl: "https://example.com/hype",
    research: "Hype wording test.",
    draft:
      "Our revolutionary game-changing platform delivers seamless, robust synergy for every team.\n\n" +
      "The cutting-edge architecture empowers comprehensive transformation across the organization.",
    expectedCodes: ["ai-style-cluster"],
    expectedRuleFailures: ["noBannedPatterns"],
  },
  {
    id: "adv-ai-tell",
    title: "Stock contrast plus dramatic closer",
    idea: "A shift in how teams think about tools.",
    sourceUrl: "https://example.com/ai-tell",
    research: "AI tell test.",
    draft:
      "It's not just a tool; it's a shift in how teams approach their work.\n\n" +
      "Every workflow changes when the interface stops waiting for a human to press a button. " +
      "The tool becomes a participant. Let that sink in.",
    expectedCodes: ["generic-conclusion"],
    expectedRuleFailures: ["noAiTells"],
  },
  {
    id: "adv-forced-triad",
    title: "Mechanical three-part list",
    idea: "Speed, scale, and simplicity.",
    sourceUrl: "https://example.com/forced-triad",
    research: "Triad test.",
    draft:
      "Planning, careful planning, and planning ahead all happen before launch.\n\n" +
      "The team repeats the same three checks every cycle, so the list sounds thorough while adding no new decision.",
    expectedCodes: ["forced-triad"],
    expectedRuleFailures: ["noAiTells"],
  },
  {
    id: "adv-excessive-dashes",
    title: "Dash-heavy rhythm",
    idea: "Dash usage test.",
    sourceUrl: "https://example.com/excessive-dashes",
    research: "Dash test.",
    draft:
      "Small changes help — reviews stay clear — rollbacks stay safe — operators sleep.\n\n" +
      "The habit is simple — write less — verify more.",
    expectedCodes: ["excessive-em-dashes"],
    expectedRuleFailures: ["noAiTells"],
  },
  {
    id: "adv-stacked-qualifiers",
    title: "Stacked hedges",
    idea: "Qualifier test.",
    sourceUrl: "https://example.com/stacked-qualifiers",
    research: "Stacked qualifiers.",
    draft:
      "This change could potentially possibly improve the handoff between design and engineering.\n\n" +
      "The team might maybe see a modest gain if the review process holds.",
    expectedCodes: ["stacked-qualifiers"],
    expectedRuleFailures: ["noAiTells"],
  },
  {
    id: "adv-empty-source",
    title: "No evidence behind a broad claim",
    idea: "A process change with no supporting evidence.",
    sourceUrl: "https://example.com/empty-source",
    research: "",
    draft:
      "The process became much better for everyone involved after the change. " +
      "it was a good improvement for the whole group and the overall experience felt smoother " +
      "and more reliable for all of the people who used it during the week.",
    expectedCodes: ["vague-generic"],
    expectedRuleFailures: [],
  },
  {
    id: "adv-mechanical-openings",
    title: "Signposting and repeated openings",
    idea: "Mechanical openings test.",
    sourceUrl: "https://example.com/mechanical-openings",
    research: "Signposting test.",
    draft:
      "Here's the thing. Let's dive in. The key is to start with the workflow.\n\n" +
      "Here's the thing. Let's dive in. The key is to keep the workflow small.",
    expectedCodes: ["mechanical-openings"],
    expectedRuleFailures: ["noAiTells"],
  },
  {
    id: "adv-generic-conclusion",
    title: "Stock generic ending",
    idea: "A conclusion test.",
    sourceUrl: "https://example.com/generic-conclusion",
    research: "Generic ending.",
    draft:
      "The team measured the effect across two release cycles and kept the rollback path.\n\n" +
      "In conclusion, the future looks bright.",
    expectedCodes: ["generic-conclusion"],
    expectedRuleFailures: ["noBannedPatterns"],
  },
];

interface EvalOutput {
  id: string;
  kind: "main" | "adversarial";
  text: string;
  charCount: number;
  gateIssues: string[];
  finalIssues: string[];
  gatePassed: boolean;
  finalAccepted: boolean;
  sourceUrl: string;
  allowedNumbers: string[];
  allowedFacts: string[];
  allowedUrls: string[];
  hasStory: boolean;
  expectedCodes: string[];
  expectedRuleFailures: string[];
}

const outDir = join(__dirname, "..", "eval", "promptfoo");
mkdirSync(outDir, { recursive: true });

const outputs: EvalOutput[] = [];

/* ------------------------------------------------------------------ */
/* Main suite: the existing 36 benchmark cases, deterministic template  */
/* ------------------------------------------------------------------ */
for (const c of BENCH_CASES) {
  const idea = `${c.idea}\n\nSource: ${c.sourceUrl}\n${c.research}`;
  const gen = generateDeterministicContent(idea, c.title, ["linkedin"], { contentDepth: "standard" });
  const variant = gen.variants.find((v) => v.platform === "linkedin") ?? gen.variants[0];
  const text =
    (variant as { text?: string; content?: string })?.text ??
    (variant as { text?: string; content?: string })?.content ??
    "";
  const gate = runQualityGate({ text, platform: "linkedin", idea, evidenceFacts: [] });
  const final = validateFinalPost({ text, idea, sourceUrl: c.sourceUrl, evidenceFacts: [] });
  outputs.push({
    id: c.id,
    kind: "main",
    text,
    charCount: text.length,
    gateIssues: gate.issues.map((i) => i.code),
    finalIssues: final.issues.map((i) => i.code),
    gatePassed: gate.passed,
    finalAccepted: final.accepted,
    sourceUrl: c.sourceUrl,
    allowedNumbers: extractAllowedNumbers(idea, c.research, c.story?.metrics ?? ""),
    allowedFacts: [c.research, c.story?.metrics ?? ""].filter((fact) => fact.trim().length > 0),
    allowedUrls: extractUrls(idea, c.sourceUrl),
    hasStory: Boolean(c.story),
    expectedCodes: [],
    expectedRuleFailures: [],
  });
}

/* ------------------------------------------------------------------ */
/* Adversarial suite: crafted defective drafts, never run through the  */
/* generator. The gate/final validator must flag each defect.          */
/* ------------------------------------------------------------------ */
for (const c of adversarial) {
  const idea = `${c.idea}\n\nSource: ${c.sourceUrl}\n${c.research}`;
  const gate = runQualityGate({ text: c.draft, platform: "linkedin", idea, evidenceFacts: [] });
  const final = validateFinalPost({ text: c.draft, idea, sourceUrl: c.sourceUrl, evidenceFacts: [] });
  outputs.push({
    id: c.id,
    kind: "adversarial",
    text: c.draft,
    charCount: c.draft.length,
    gateIssues: gate.issues.map((i) => i.code),
    finalIssues: final.issues.map((i) => i.code),
    gatePassed: gate.passed,
    finalAccepted: final.accepted,
    sourceUrl: c.sourceUrl,
    allowedNumbers: extractAllowedNumbers(idea, c.research),
    allowedFacts: c.research.trim().length > 0 ? [c.research] : [],
    allowedUrls: extractUrls(idea, c.sourceUrl),
    hasStory: false,
    expectedCodes: c.expectedCodes,
    expectedRuleFailures: c.expectedRuleFailures,
  });
}

writeFileSync(join(outDir, "outputs.json"), JSON.stringify(outputs, null, 2));

const mainVars = (o: EvalOutput) => ({
  caseId: o.id,
  allowedNumbers: o.allowedNumbers.join(","),
  allowedUrls: o.allowedUrls.join(","),
  hasStory: o.hasStory,
  sourceUrl: o.sourceUrl,
  expectedCodes: [] as string[],
  expectedRuleFailures: [] as string[],
});

const adversarialVars = (o: EvalOutput) => ({
  caseId: o.id,
  allowedNumbers: o.allowedNumbers.join(","),
  allowedUrls: o.allowedUrls.join(","),
  hasStory: false,
  sourceUrl: o.sourceUrl,
  expectedCodes: o.expectedCodes,
  expectedRuleFailures: o.expectedRuleFailures,
});

const mainTests = outputs
  .filter((o) => o.kind === "main")
  .map((o) => ({
    vars: mainVars(o),
    assert: [
      { type: "javascript", value: "file://assertions/charLimit.js" },
      { type: "javascript", value: "file://assertions/noMarkdownLeak.js" },
      { type: "javascript", value: "file://assertions/noBannedPatterns.js" },
      { type: "javascript", value: "file://assertions/urlProvenance.js" },
      { type: "javascript", value: "file://assertions/readability.js" },
      { type: "javascript", value: "file://assertions/noUnsupportedNumbers.js" },
      { type: "javascript", value: "file://assertions/noFabricatedExperience.js" },
      { type: "javascript", value: "file://assertions/noAiTells.js" },
    ],
  }));

const advTests = outputs
  .filter((o) => o.kind === "adversarial")
  .map((o) => ({
    vars: adversarialVars(o),
    assert: [
      { type: "javascript", value: "file://assertions/expectGateIssue.js" },
      { type: "javascript", value: "file://assertions/expectRuleFailure.js" },
    ],
  }));

writeFileSync(join(outDir, "tests-main.json"), JSON.stringify(mainTests, null, 2));
writeFileSync(join(outDir, "tests-adversarial.json"), JSON.stringify(advTests, null, 2));
writeFileSync(join(outDir, "tests.json"), JSON.stringify([...mainTests, ...advTests], null, 2));

console.log(
  `Generated ${outputs.length} outputs -> eval/promptfoo/outputs.json ` +
    `(${mainTests.length} main, ${advTests.length} adversarial).`,
);
