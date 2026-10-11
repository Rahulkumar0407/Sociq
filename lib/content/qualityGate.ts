/**
 * Pre-publish quality gate (LinkedIn Intelligence Phase 1).
 *
 * Internally a writing-quality / voice-consistency gate — never an
 * "AI detector". User-facing language stays simple: "Written in your
 * voice" / "Needs a quick review" / "Ready".
 *
 * Pipeline: DRAFT -> DETERMINISTIC -> STYLE -> STRUCTURE -> SEMANTIC -> FORMAT -> READY.
 * Only drafts with real issues (high severity, or 2+ medium) trigger a
 * targeted LLM rewrite; good drafts pass through untouched (fast path).
 *
 * The SEMANTIC pass is deterministic heuristics (specificity, absolutes,
 * voice-rule, fabricated-experience, angle repetition) — never extra LLM calls.
 */
import type { IPersonaStory, SocialPlatform } from "@/lib/types";
import { PLATFORM_CONFIGS } from "@/lib/publication/platforms";
import { jaccardSimilarity } from "@/lib/content/angles";
import {
  analyzeProvenance,
  absoluteMatches,
  classifyAbsoluteSentence,
  expandNumericRangeEndpoints,
  isDerivedNumber,
  ABSOLUTE_PHRASES,
  ABSOLUTE_SINGLE,
} from "@/lib/content/provenance";
import type { HookFormula } from "@/lib/content/hookFormulas";

export type GateSeverity = "low" | "medium" | "high";
export type GatePass = "deterministic" | "style" | "structure" | "semantic" | "format";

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
  /** Recent published texts for angle-repetition detection (never a rejection). */
  recentTexts?: string[];
  /** Bounded evidence facts for claim-provenance checks. */
  evidenceFacts?: string[];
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

/**
 * True when the draft text is a leaked model JSON envelope
 * (`{"canonical": …, "variants": …}`) instead of publishable prose.
 *
 * Found by the v3 live benchmark (2/36 drafts): the targeted rewrite can
 * echo the JSON envelope into the variant text, and without this check the
 * recheck accepts it as "strictly better" because envelope prose trips
 * fewer writing-quality rules. Deterministic — no LLM call.
 */
function looksLikeJsonEnvelope(text: string): boolean {
  let t = text.trim();
  // A fenced envelope is still a leaked envelope.
  const fenced = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) t = fenced[1].trim();
  if (!t.startsWith("{")) return false;
  // Cheap structural pre-check before paying for a parse.
  if (!/"(canonical|variants|characterCount)"\s*:/.test(t.slice(0, 2000))) return false;
  try {
    const parsed = JSON.parse(t) as { canonical?: unknown; variants?: unknown };
    return (
      !!parsed &&
      typeof parsed === "object" &&
      "canonical" in parsed &&
      "variants" in parsed
    );
  } catch {
    // Truncated-but-obvious envelope: opens like one even if it won't parse.
    return /^\{\s*"canonical"\s*:/.test(t);
  }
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
  if (looksLikeJsonEnvelope(text)) {
    issues.push({
      code: "json-envelope",
      pass: "deterministic",
      severity: "high",
      message: "Draft is a JSON envelope, not post text. Publish the inner post prose, never the model output structure.",
    });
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
  "location-agnostic",
  "location agnostic",
  "geographic assumption",
  "geographic assumptions",
  "paradigm shift",
  "revolutionize",
  "revolutionizing",
  "fundamental network assumptions",
  "underlying infrastructure design",
  "multifaceted",
  "harness the power",
  "at the forefront of",
  "interconnected landscape",
  "spearhead",
  "transformative potential",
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
  /^here'?s what i learned/i,
  /^ai is changing everything/i,
  /^in today'?s fast[-\s]?paced world/i,
  /^let me share/i,
  /^\d+ things you need to know/i,
  /^in today'?s (digital|modern|rapidly)/i,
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
  // (story rows), the user's own idea text, or the bounded research evidence
  // the writer was told to ground on — nowhere else. Exact derivations
  // (difference/ratio of two backed numbers) count as backed, not invented.
  if (stories && stories.length > 0) {
    const rawPool = [
      ...stories.map((s) => `${s.title} ${s.detail} ${s.metrics || ""}`),
      input.idea || "",
      ...(input.evidenceFacts || []),
    ].join("\n").toLowerCase();
    const sourcePool = `${rawPool}\n${expandNumericRangeEndpoints(rawPool).join("\n")}`.replace(/[\s,]/g, "");
    for (const claim of extractMetricClaims(text)) {
      if (!sourcePool.includes(claim) && !isDerivedNumber(claim, rawPool)) {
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
/* PASS 4 — semantic quality (deterministic heuristics, no LLM)        */
/* ------------------------------------------------------------------ */

function countConcreteMarkers(text: string): { numbers: number; properNouns: number; urls: number } {
  const numbers = (text.match(/\d/g) || []).length;
  const properNouns = (text.match(/\b[A-Z][a-zA-Z]{2,}(?:\s+[A-Z][a-zA-Z]{2,})*/g) || []).length;
  const urls = (text.match(/https?:\/\/\S+/g) || []).length;
  return { numbers, properNouns, urls };
}

/** Extract prohibited terms from free-text persona rules ("no X", "never X", quoted phrases). */
export function extractProhibitedTerms(rules: string[] | undefined): string[] {
  const out: string[] = [];
  for (const rule of rules || []) {
    const src = rule || "";
    for (const m of src.matchAll(/(?:\bno\b|\bnever\b|\bavoid\b|don't use|do not use)\s+([a-z][a-z\- ]{2,40})/gi)) {
      const term = (m[1] || "").replace(/[.,;:!?)"']+$/g, "").trim().toLowerCase();
      if (term.length >= 3 && !out.includes(term)) out.push(term);
    }
    for (const m of src.matchAll(/"([^"]{3,60})"/g)) {
      const term = (m[1] || "").trim().toLowerCase();
      if (term.length >= 3 && !out.includes(term)) out.push(term);
    }
  }
  return out;
}

function firstWords(text: string, n: number): string {
  return (text || "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, n).join(" ");
}

function passSemantic(input: GateInput, issues: GateIssue[]): void {
  const { text } = input;

  // Weak specificity: a substantive post with zero concrete markers is generic.
  if (input.platform === "linkedin" && text.length >= 150) {
    const markers = countConcreteMarkers(text);
    if (markers.numbers === 0 && markers.properNouns < 3 && markers.urls === 0) {
      issues.push({
        code: "vague-generic",
        pass: "semantic",
        severity: "medium",
        message: "Draft states no concrete number, name, or source — add one specific fact or example.",
      });
    }
  }

  // Contextual absolute detection: a single material absolute in factual
  // form is surfaced; hedged opinions ("I think X is best for us") are not.
  // Backstop: 3+ distinct absolute terms anywhere still flags.
  {
    const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    const factualAbsolutes: string[] = [];
    for (const s of sentences) {
      if (classifyAbsoluteSentence(s) === "factual-absolute") {
        const material =
          /\d/.test(s) ||
          ABSOLUTE_PHRASES.some((p) => s.toLowerCase().includes(p)) ||
          /\b(objectively|clearly|undeniably|fact)\b/i.test(s) ||
          /\b(result|results|outcome|prove|proves|show|shows|data|study|benchmark|achieved)\b/i.test(s);
        if (material) factualAbsolutes.push(s);
      }
    }
    const distinctSingles = [...new Set(
      absoluteMatches(text).filter((m) => !m.negated && ABSOLUTE_SINGLE.includes(m.term)).map((m) => m.term),
    )];
    if (factualAbsolutes.length > 0 || distinctSingles.length >= 3) {
      const preview = factualAbsolutes.length > 0
        ? factualAbsolutes[0].slice(0, 90)
        : distinctSingles.slice(0, 4).join(", ");
      issues.push({
        code: "absolute-claim",
        pass: "semantic",
        severity: "medium",
        message: `Draft states an absolute as fact ("${preview}"). Soften, hedge as opinion, or support with evidence.`,
      });
    }
  }

  // Voice mismatch: draft violates an explicit persona prohibition.
  {
    const prohibited = extractProhibitedTerms(input.personaRules);
    const lower = text.toLowerCase();
    const violated = prohibited.filter((t) => t.length >= 3 && lower.includes(t));
    if (violated.length > 0) {
      issues.push({
        code: "voice-rule-violation",
        pass: "semantic",
        severity: "medium",
        message: `Draft violates the author's own rule ("${violated[0]}"). Rewrite that line in-voice.`,
      });
    }
  }

  // Claim provenance: every material claim labeled RESEARCH_BACKED /
  // USER_PROVIDED / STORY_BANK / INTERPRETATION / OPINION / UNSUPPORTED.
  // Only UNSUPPORTED findings raise issues — and only once per kind.
  {
    const findings = analyzeProvenance({
      text,
      idea: input.idea,
      evidenceFacts: input.evidenceFacts,
      stories: input.stories,
    });
    const unsupported = findings.filter((f) => f.provenance === "UNSUPPORTED");
    const experienceFabricated = unsupported.filter((f) => f.kind === "experience");
    const otherUnsupported = unsupported.filter((f) => f.kind !== "experience");
    if (experienceFabricated.length > 0) {
      issues.push({
        code: "possible-fabricated-experience",
        pass: "semantic",
        severity: "medium",
        message: `Draft claims a personal experience/result with no backing ("${experienceFabricated[0].sentence.slice(0, 90)}"). Remove it or add the fact to the Story Bank first.`,
      });
    }
    if (otherUnsupported.length > 0) {
      issues.push({
        code: "unsupported-claim",
        pass: "semantic",
        severity: "medium",
        message: `Draft states a claim with no backing ("${otherUnsupported[0].sentence.slice(0, 90)}"). Ground it in evidence or soften it.`,
      });
    }
  }

  // Repetitive angle: same argument/hook/framing as a recent post.
  {
    const recent = input.recentTexts || [];
    if (recent.length > 0) {
      let maxSim = 0;
      for (const r of recent) maxSim = Math.max(maxSim, jaccardSimilarity(text, r));
      const sameOpening = recent.some((r) => firstWords(r, 8) === firstWords(text, 8) && firstWords(text, 8).length > 0);
      if (maxSim >= 0.5 || sameOpening) {
        issues.push({
          code: "repetitive-angle",
          pass: "semantic",
          severity: "medium",
          message: "Draft repeats a recent post's argument and framing — take a new angle, evidence, or implication.",
        });
      }
    }
  }

  // Anti-generic closings and structures (flexible signals, low severity
  // except manufactured contrarianism — never a template mandate).
  if (input.platform === "linkedin") {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    const closing = lines.length > 0 ? lines[lines.length - 1] : "";
    // Empty CTA: a bare engagement prompt sharing no content with the body.
    if (/^(what do you think|thoughts\?|comment below|let me know.*comment|drop .*comment|agree\?|comments\?)/i.test(closing)) {
      const bodyTokens = new Set(
        lines.slice(0, -1).join(" ").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4),
      );
      const closingTokens = closing.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
      const shared = closingTokens.filter((t) => bodyTokens.has(t)).length;
      if (shared < 1) {
        issues.push({
          code: "empty-cta",
          pass: "semantic",
          severity: "low",
          message: "Closing is a bare engagement prompt with no topic substance — ask a specific question instead.",
        });
      }
    }
    // Listicle filler: 3+ consecutive short bullets/numbers with no specifics.
    {
      const items = lines
        .filter((l) => /^(\d+[.)]|[-•*])\s+/.test(l))
        .map((l) => l.replace(/^(\d+[.)]|[-•*])\s+/, ""));
      if (items.length >= 3 && items.every((t) => t.length < 60 && !/\d|https?:\/\//.test(t))) {
        issues.push({
          code: "listicle-filler",
          pass: "semantic",
          severity: "low",
          message: "Numbered list carries no specifics — give each item evidence or drop the list.",
        });
      }
    }
    // Fake contrarianism: manufactured edge with zero evidence.
    {
      const opening = lines.length > 0 ? lines[0] : "";
      if (/^(unpopular opinion|hot take|controversial take|truth bomb)\b/i.test(opening)) {
        const markers = countConcreteMarkers(text);
        if (markers.numbers === 0 && markers.urls === 0) {
          issues.push({
            code: "fake-contrarian",
            pass: "semantic",
            severity: "medium",
            message: "Contrarian framing with no supporting evidence — add proof or drop the posture.",
          });
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* PASS 5 — LinkedIn/platform format (extends, never replaces)          */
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
  if (input.platform === "linkedin") {
    // Usually 3–5 highly relevant hashtags on LinkedIn.
    const hashtags = input.text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
    if (hashtags.length > 5) {
      issues.push({
        code: "excessive-hashtags",
        pass: "format",
        severity: "medium",
        message: `Draft has ${hashtags.length} hashtags; LinkedIn posts should prefer 3–5 highly relevant ones.`,
      });
    }
    // Emoji abuse: more than 3 emoji signals decorative filler.
    const emoji = input.text.match(/\p{Extended_Pictographic}/gu) ?? [];
    if (emoji.length > 3) {
      issues.push({
        code: "emoji-abuse",
        pass: "format",
        severity: "medium",
        message: `Draft uses ${emoji.length} emoji; keep at most 0–3 functional ones or none.`,
      });
    }
    // Broken links: markdown links and bare broken URLs render badly on LinkedIn.
    if (/\[[^\]]+\]\(https?:[^)]+\)/.test(input.text)) {
      issues.push({
        code: "markdown-link",
        pass: "format",
        severity: "medium",
        message: "Draft contains a markdown link; LinkedIn renders it as raw characters. Use a bare URL.",
      });
    }
    // Repeated phrases: the same 4+ word phrase 3+ times reads as filler.
    const words = input.text.toLowerCase().split(/\s+/).filter(Boolean);
    const seen = new Map<string, number>();
    for (let i = 0; i + 4 <= words.length; i++) {
      const phrase = words.slice(i, i + 4).join(" ");
      seen.set(phrase, (seen.get(phrase) || 0) + 1);
    }
    for (const [, count] of seen) {
      if (count >= 3) {
        issues.push({
          code: "repeated-phrase",
          pass: "format",
          severity: "medium",
          message: "Draft repeats the same phrase 3+ times; vary the wording.",
        });
        break;
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Runner + targeted rewrite prompt                                     */
/* ------------------------------------------------------------------ */

/**
 * Runs all five passes. GOOD DRAFT -> { passed: true, needsRewrite: false }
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
  passSemantic(normalized, issues);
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
  // Benchmark finding (v3 live): when the flagged issue IS an unbacked
  // number/claim, "keep all facts exactly" preserves the defect and the
  // rewrite can never be accepted. Carve those flagged claims out.
  const NUMBER_CODES = new Set([
    "unverified-number",
    "unsupported-claim",
    "absolute-claim",
    "possible-fabricated-experience",
  ]);
  const hasBackingIssue = params.issues.some((i) => i.severity !== "low" && NUMBER_CODES.has(i.code));
  const voiceBit = `Keep the author's voice${params.voice ? ` (${params.voice})` : ""}`;
  const keepLine = hasBackingIssue
    ? `${voiceBit}, keep the same structure and length, and keep all verified facts exactly as written — EXCEPT the flagged unbacked numbers/claims below: remove them or soften them into explicitly-labeled opinion ("My read:"). Do not add new claims, hashtags, or ideas.`
    : `${voiceBit}, keep all facts and numbers exactly as written, keep the same structure and length. Do not add new claims, hashtags, or ideas.`;
  return `Rewrite the following ${params.platform} draft to fix ONLY these writing-quality issues. ${keepLine}

WRITING STYLE DIRECTIVES:
- Use simple, natural, conversational English that a college student or working professional understands immediately.
- Replace stiff, robotic, or overly academic phrases with everyday, relatable wording.
- Keep one main idea with a clear, practical takeaway.
- Use 0–3 relevant emojis for visual clarity and usually 3–5 relevant hashtags at the end.
- Do NOT emit markdown **bold** or *italic* asterisks in plain text.

ISSUES TO FIX:
${fixes}

DRAFT:
${params.text}

Return ONLY the rewritten draft text, no JSON, no commentary.`;
}

/* ------------------------------------------------------------------ */
/* Rewrite analysis taxonomy                                            */
/* ------------------------------------------------------------------ */

export type RewriteCategory =
  | "genericness"
  | "voice"
  | "unsupported-claim"
  | "fabricated-experience"
  | "repetition"
  | "structure"
  | "platform-fit"
  | "other";

const ISSUE_CATEGORIES: Record<string, RewriteCategory> = {
  "vague-generic": "genericness",
  "ai-style-cluster": "genericness",
  "template-fragment": "genericness",
  "listicle-filler": "genericness",
  "voice-rule-violation": "voice",
  "excessive-em-dashes": "voice",
  "unverified-number": "unsupported-claim",
  "absolute-claim": "unsupported-claim",
  "unsupported-claim": "unsupported-claim",
  "possible-fabricated-experience": "fabricated-experience",
  "repetitive-angle": "repetition",
  "repeated-phrase": "repetition",
  "repeated-punctuation": "repetition",
  "empty-opening": "structure",
  "generic-opener": "structure",
  "single-block": "structure",
  "hook-not-followed": "structure",
  "empty-cta": "structure",
  "fake-contrarian": "structure",
  "over-limit": "platform-fit",
  "near-limit": "platform-fit",
  "excessive-hashtags": "platform-fit",
  "emoji-abuse": "platform-fit",
  "markdown-link": "platform-fit",
  "broken-markdown": "platform-fit",
  "empty-text": "other",
  "placeholder-text": "other",
  "internal-token": "other",
  "json-envelope": "other",
};

/** Group a gate issue code into a rewrite-analysis category. */
export function categorizeIssue(code: string): RewriteCategory {
  return ISSUE_CATEGORIES[code] || "other";
}
