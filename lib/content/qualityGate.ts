/**
 * Pre-publish quality gate (LinkedIn Intelligence Phase 1).
 *
 * Internally a writing-quality / voice-consistency gate — never an
 * "AI detector". User-facing language stays simple: "Written in your
 * voice" / "Needs a quick review" / "Ready".
 *
 * Pipeline: DRAFT -> DETERMINISTIC -> STYLE -> STRUCTURE -> FORMAT -> READY.
 * Only drafts with real issues (high severity, or 2+ medium) trigger a
 * targeted LLM rewrite; good drafts pass through untouched (fast path).
 */
import type { IPersonaStory, SocialPlatform } from "@/lib/types";
import { PLATFORM_CONFIGS } from "@/lib/publication/platforms";
import type { HookFormula } from "@/lib/content/hookFormulas";

export type GateSeverity = "low" | "medium" | "high";
export type GatePass = "deterministic" | "style" | "structure" | "format";

export interface GateIssue {
  code: string;
  pass: GatePass;
  severity: GateSeverity;
  message: string;
}

export interface GateResult {
  passed: boolean;
  needsRewrite: boolean;
  issues: GateIssue[];
}

export interface GateInput {
  text: string;
  platform: SocialPlatform;
  /** The user's own idea text — numbers originating here are trusted. */
  idea?: string;
  stories?: IPersonaStory[];
  hookFormula?: HookFormula | null;
  /** Persona rules (e.g. "no buzzwords") extend the deterministic checks. */
  personaRules?: string[];
}

/* ------------------------------------------------------------------ */
/* PASS 1 — deterministic hygiene                                       */
/* ------------------------------------------------------------------ */

const PLACEHOLDER_PATTERNS: RegExp[] = [
  /\[[^\]\n]{0,80}\]/,
  /\bTODO\b/i,
  /lorem ipsum/i,
  /\bYour (Name|Company|Title)\b/,
  /\[Your\b/i,
  /\bACME\b/,
  /\(insert [^)]*\)/i,
];

const INTERNAL_TOKEN_PATTERNS: RegExp[] = [
  /<untrusted/i,
  /^SYSTEM:/im,
  /as an ai\b/i,
  /as a language model/i,
];

const BROKEN_MARKDOWN_PATTERNS: RegExp[] = [
  /```/,
  /!\[[^\]]*\]\(/,
  /^\s*\|.*\|\s*$/m,
  /\*\*[^*\n]+\*\*/,
  /^#{1,6}\s/m,
];

const REPEATED_PUNCT_PATTERNS: RegExp[] = [
  /([!?])\1{2,}/,
  /\.{4,}/,
  /, {2,}/,
  /—{2,}|–{2,}/,
];

const TEMPLATE_FRAGMENTS: RegExp[] = [
  /\bin conclusion\b[,.]?/i,
];

function countEmDashes(text: string): number {
  const m = text.match(/[—–]/g);
  return m ? m.length : 0;
}

function passDeterministic(text: string, issues: GateIssue[]): void {
  for (const re of PLACEHOLDER_PATTERNS) {
    if (re.test(text)) {
      issues.push({
        code: "placeholder-text",
        pass: "deterministic",
        severity: "high",
        message: "Draft contains placeholder text that must be filled or removed.",
      });
      break;
    }
  }
  for (const re of INTERNAL_TOKEN_PATTERNS) {
    if (re.test(text)) {
      issues.push({
        code: "internal-token",
        pass: "deterministic",
        severity: "high",
        message: "Draft leaks an internal/system token into publishable text.",
      });
      break;
    }
  }
  for (const re of BROKEN_MARKDOWN_PATTERNS) {
    if (re.test(text)) {
      issues.push({
        code: "broken-markdown",
        pass: "deterministic",
        severity: "medium",
        message: "Draft contains markdown that LinkedIn will render as raw characters.",
      });
      break;
    }
  }
  for (const re of REPEATED_PUNCT_PATTERNS) {
    if (re.test(text)) {
      issues.push({
        code: "repeated-punctuation",
        pass: "deterministic",
        severity: "medium",
        message: "Draft contains excessive repeated punctuation.",
      });
      break;
    }
  }
  if (countEmDashes(text) > 3) {
    issues.push({
      code: "excessive-em-dashes",
      pass: "deterministic",
      severity: "medium",
      message: `Draft uses ${countEmDashes(text)} em-dashes; prefer commas or short sentences.`,
    });
  }
  for (const re of TEMPLATE_FRAGMENTS) {
    if (re.test(text)) {
      issues.push({
        code: "template-fragment",
        pass: "deterministic",
        severity: "low",
        message: "Draft contains a generic template fragment.",
      });
      break;
    }
  }
}

/* ------------------------------------------------------------------ */
/* PASS 2 — style signals (density / clustering, never single words)    */
/* ------------------------------------------------------------------ */

const STYLE_SIGNALS: string[] = [
  "in today's fast-paced world",
  "in todays fast-paced world",
  "delve into",
  "game-changer",
  "game changer",
  "cutting-edge",
  "cutting edge",
  "supercharge",
  "foster",
  "comprehensive",
  "seamless",
  "robust",
  "furthermore",
  "moreover",
  "in conclusion",
  "it's important to note",
  "it is important to note",
  "it's worth noting",
  "dive into",
  "deep dive",
  "ever-evolving",
  "tapestry",
  "unlock",
  "empower",
  "holistic",
  "synergy",
  "synergies",
  "utilize",
  "plethora",
  "testament to",
  "embark on",
  "pivotal",
  "beacon",
  "realm of",
  "vibrant",
  "nestled",
  "boasts",
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function passStyle(text: string, issues: GateIssue[]): void {
  const lower = text.toLowerCase();
  const found: string[] = [];
  let hits = 0;
  for (const signal of STYLE_SIGNALS) {
    const re = new RegExp(`\\b${escapeRegExp(signal)}\\b`, "i");
    if (re.test(lower)) {
      found.push(signal);
      const all = lower.match(new RegExp(`\\b${escapeRegExp(signal)}\\b`, "gi"));
      hits += all ? all.length : 1;
    }
  }
  if (found.length === 0) return;
  const words = lower.split(/\s+/).filter(Boolean).length || 1;
  const density = (hits / words) * 100;
  // A single ordinary word ("leverage" once) is never enough — flag only
  // clusters: 3+ distinct signals, 4+ total hits, or high density.
  if (found.length >= 3 || hits >= 4 || density > 3) {
    issues.push({
      code: "ai-style-cluster",
      pass: "style",
      severity: "medium",
      message: `Draft clusters generic phrasing (${found.slice(0, 5).join("; ")}). Rewrite those lines in the author's concrete voice.`,
    });
  }
}

/* ------------------------------------------------------------------ */
/* PASS 3 — structural quality                                          */
/* ------------------------------------------------------------------ */

const GENERIC_OPENERS: RegExp[] = [
  /^(excited|thrilled|honored|honoured|humbled)\b/i,
  /^i('m| am) (excited|thrilled|honored|humbled)/i,
  /^i have some (news|exciting news)/i,
  /^big (news|announcement)/i,
];

function firstMeaningfulLine(text: string): string {
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (t) return t;
  }
  return "";
}

function extractMetricClaims(text: string): string[] {
  // Numbers that function as claims: % / $ / x-multiples / M-K-B suffixes.
  const out = new Set<string>();
  const res = text.matchAll(/(\$?\d[\d,]*(?:\.\d+)?\s?%|\$\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?[xX]\b|\b\d[\d,]*(?:\.\d+)?\s?(?:M|K|B)\b)/g);
  for (const m of res) out.add(m[1].replace(/\s+/g, "").toLowerCase());
  return [...out];
}

function passStructure(input: GateInput, issues: GateIssue[]): void {
  const { text, stories, hookFormula } = input;
  const opening = firstMeaningfulLine(text);
  if (!opening) {
    issues.push({
      code: "empty-opening",
      pass: "structure",
      severity: "high",
      message: "Draft has no readable opening line.",
    });
    return;
  }
  for (const re of GENERIC_OPENERS) {
    if (re.test(opening)) {
      issues.push({
        code: "generic-opener",
        pass: "structure",
        severity: "medium",
        message: "Opening is a generic announcement cliché; lead with the idea instead.",
      });
      break;
    }
  }
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (input.platform === "linkedin" && paragraphs.length < 2 && text.length > 400) {
    issues.push({
      code: "single-block",
      pass: "structure",
      severity: "low",
      message: "Long post is a single block; break it into readable paragraphs.",
    });
  }
  if (hookFormula?.id === "receipt-insight") {
    const head = text.slice(0, 300);
    if (!/\d/.test(head)) {
      issues.push({
        code: "hook-not-followed",
        pass: "structure",
        severity: "medium",
        message: "Selected 'receipt' structure but the opening states no concrete number.",
      });
    }
  }
  // Receipt fidelity: metric-like claims must match supplied user facts
  // (story rows) or the user's own idea text — nowhere else.
  if (stories && stories.length > 0) {
    const sourcePool = [
      ...stories.map((s) => `${s.title} ${s.detail} ${s.metrics || ""}`),
      input.idea || "",
    ].join("\n").toLowerCase().replace(/[\s,]/g, "");
    for (const claim of extractMetricClaims(text)) {
      if (!sourcePool.includes(claim)) {
        issues.push({
          code: "unverified-number",
          pass: "structure",
          severity: "high",
          message: `Draft states "${claim}" which matches no supplied story fact. Remove it or add the fact to the Story Bank first.`,
        });
        break;
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* PASS 4 — LinkedIn/platform format (extends, never replaces)          */
/* ------------------------------------------------------------------ */

function passFormat(input: GateInput, issues: GateIssue[]): void {
  const cfg = PLATFORM_CONFIGS[input.platform];
  if (!cfg) return;
  const len = input.text.length;
  if (len > cfg.charLimit) {
    issues.push({
      code: "over-limit",
      pass: "format",
      severity: "high",
      message: `Draft is ${len} characters; ${cfg.displayName} allows ${cfg.charLimit}. Shorten before publishing.`,
    });
  } else if (len > cfg.warnThreshold) {
    issues.push({
      code: "near-limit",
      pass: "format",
      severity: "low",
      message: `Draft is ${len}/${cfg.charLimit} characters — close to the limit.`,
    });
  }
}

/* ------------------------------------------------------------------ */
/* Runner + targeted rewrite prompt                                     */
/* ------------------------------------------------------------------ */

/**
 * Runs all four passes. GOOD DRAFT -> { passed: true, needsRewrite: false }
 * (fast path, no LLM). PROBLEMATIC DRAFT -> needsRewrite with the issue
 * list driving one targeted rewrite.
 */
export function runQualityGate(input: GateInput): GateResult {
  const issues: GateIssue[] = [];
  const text = (input.text || "").trim();
  if (!text) {
    return {
      passed: false,
      needsRewrite: false,
      issues: [{
        code: "empty-text",
        pass: "deterministic",
        severity: "high",
        message: "Nothing to check: draft text is empty.",
      }],
    };
  }
  const normalized: GateInput = { ...input, text };
  passDeterministic(text, issues);
  passStyle(text, issues);
  passStructure(normalized, issues);
  passFormat(normalized, issues);

  const high = issues.filter((i) => i.severity === "high").length;
  const medium = issues.filter((i) => i.severity === "medium").length;
  const needsRewrite = high > 0 || medium >= 2;
  return { passed: !needsRewrite, needsRewrite, issues };
}

/**
 * Builds a targeted rewrite brief: fix ONLY the listed issues, keep
 * everything else (voice, facts, structure) intact.
 */
export function buildQualityRewritePrompt(params: {
  text: string;
  platform: SocialPlatform;
  issues: GateIssue[];
  voice?: string;
}): string {
  const fixes = params.issues
    .filter((i) => i.severity !== "low")
    .map((i) => `- [${i.code}] ${i.message}`)
    .join("\n");
  return `Rewrite the following ${params.platform} draft to fix ONLY these writing-quality issues. Keep the author's voice${params.voice ? ` (${params.voice})` : ""}, keep all facts and numbers exactly as written, keep the same structure and length. Do not add new claims, hashtags, or ideas.

ISSUES TO FIX:
${fixes}

DRAFT:
${params.text}

Return ONLY the rewritten draft text, no JSON, no commentary.`;
}
