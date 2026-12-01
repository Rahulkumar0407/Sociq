/**
 * Claim provenance (Writer v3).
 *
 * Every material claim in a draft is internally labeled as one of:
 * RESEARCH_BACKED / USER_PROVIDED / STORY_BANK / INTERPRETATION / OPINION /
 * UNSUPPORTED — without any LLM call. The writer must never present
 * INTERPRETATION or OPINION as objective fact, and must never invent
 * experiences, achievements, experiments, team results, metrics, customer
 * stories, or quotes unless backed by user/stored evidence.
 */
import type { IPersonaStory } from "@/lib/types";

export type ClaimProvenance =
  | "RESEARCH_BACKED"
  | "USER_PROVIDED"
  | "STORY_BANK"
  | "INTERPRETATION"
  | "OPINION"
  | "UNSUPPORTED";

export interface ProvenanceFinding {
  sentence: string;
  provenance: Exclude<ClaimProvenance, "INTERPRETATION" | "OPINION"> | "INTERPRETATION" | "OPINION";
  /** What kind of claim this sentence makes (for targeted gate issues). */
  kind: "experience" | "number" | "absolute" | "framing" | "none";
  detail: string;
}

export interface ProvenanceInput {
  text: string;
  idea?: string;
  evidenceFacts?: string[];
  stories?: IPersonaStory[];
}

const STOPWORDS = new Set(
  "a,an,the,and,or,but,of,to,in,on,for,with,from,by,at,as,is,are,was,were,be,been,being,it,its,this,that,these,those,i,you,we,they,he,she,my,your,our,their,me,us,him,her,not,no,so,if,then,than,too,very,just,about,into,over,after,before,between,how,what,when,where,why,which,who,will,would,can,could,should,do,does,did,have,has,had,all,any,each,more,most,other,some,such,only,own,same,out,up,down,off,new".split(","),
);

function contentTokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of (text || "").toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length >= 3 && !STOPWORDS.has(w)) out.add(w);
  }
  return out;
}

export function splitSentences(text: string): string[] {
  // Ordered-list markers ("1.", "2)", "-", "•") are structure, not claims —
  // strip them so a bare "1." is never read as a numeric assertion.
  const delisted = (text || "")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-•*])\s+/, ""))
    .join("\n");
  return delisted
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
}

const OPINION_MARKERS = [
  "i think", "i believe", "i feel", "my take", "my read", "my view",
  "in my view", "in our view", "should", "worth ", "seems", "?",
];
const INTERPRETATION_MARKERS = [
  "my read", "suggests", "likely", "probably", "the real story",
  "means that", "signals that", "points to",
];
const SETTLED_FACT_FRAMINGS = [
  "it is clear that", "obviously", "undoubtedly", "the fact is",
  "without question", "without a doubt",
];

const ACHIEVEMENT_VERBS = [
  "built", "launched", "shipped", "grew", "cut", "increased", "reduced",
  "scaled", "raised", "founded", "sold", "quit", "rewrote", "migrated",
  "tested", "spent", "found", "interviewed", "surveyed", "measured",
  "ran", "led", "joined", "hired", "pitched", "optimized", "debugged",
];

const EXPERIENCE_PATTERNS: RegExp[] = [
  new RegExp(`\\b(i|we)\\s+(${ACHIEVEMENT_VERBS.join("|")})\\b`, "i"),
  /\bmy\s+(team|company|startup|co-founder|cofounder)\b/i,
  /\b(our)\s+(users|customers|team|data|revenue|pipeline)\b/i,
  /\bin my experience\b/i,
  /\bwhen i\s+(joined|started|led|ran)\b/i,
  /\b(during a recent|last week|yesterday|earlier this week)\b[^.]{0,80}\b(i|we|my|our)\b/i,
  /\b(i|we)\s+(stared at|spent\s+\w+\s+hours|ran into|wrestled with|chased down)\b/i,
  /\b(i|we|my|our)\b[^.]{0,60}\b\d+\s+(months?|years?|weeks?)\b/i,
];

export const ABSOLUTE_PHRASES = [
  "only way", "best solution", "the only", "the future of",
  "the definitive", "proven to", "no one", "guaranteed to", "every single",
];
export const ABSOLUTE_SINGLE = [
  "best", "worst", "only", "never", "always", "guarantee", "guaranteed",
  "everyone", "everybody", "nobody", "impossible", "perfect", "ultimate", "proven",
];
const RESULT_WORDS = [
  "result", "results", "outcome", "proves", "prove", "shows", "show",
  "data", "study", "benchmark", "achieved", "outcome",
];
export const OPINION_HEDGES = [
  "i think", "i believe", "i feel", "my take", "my view", "in my view",
  "for our", "in our experience", "seems", "my read",
];

function includesWord(haystack: string, word: string): boolean {
  return new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`, "i").test(haystack);
}

export type AbsoluteSentenceKind = "factual-absolute" | "hedged-opinion" | "none";

export interface AbsoluteMatch {
  term: string;
  /** True when a negation ("not", "no", "never"…) precedes the term. */
  negated: boolean;
}

function isNegatedAt(lower: string, idx: number): boolean {
  const window = lower.slice(Math.max(0, idx - 25), idx);
  return /\b(not|no|never|without|n't|hardly|barely)\b/.test(window);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * All absolute-term occurrences in a sentence with negation flags.
 * "not a guarantee" is negated; "the best solution" is not.
 */
export function absoluteMatches(sentence: string): AbsoluteMatch[] {
  const out: AbsoluteMatch[] = [];
  const lower = sentence.toLowerCase();
  for (const p of ABSOLUTE_PHRASES) {
    let idx = lower.indexOf(p);
    while (idx >= 0) {
      out.push({ term: p, negated: isNegatedAt(lower, idx) });
      idx = lower.indexOf(p, idx + 1);
    }
  }
  for (const t of ABSOLUTE_SINGLE) {
    const re = new RegExp(`\\b${escapeRegExp(t)}s?\\b`, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(sentence)) !== null) {
      out.push({ term: t, negated: isNegatedAt(lower, m.index) });
    }
  }
  return out;
}

/** True when every absolute in the sentence is negated ("not a guarantee"). */
export function isNegatedAbsolute(sentence: string): boolean {
  const m = absoluteMatches(sentence);
  return m.length > 0 && m.every((x) => x.negated);
}

/**
 * Sentence-level absolute detection with opinion and negation awareness.
 * "I think this is the best approach for our workflow." -> hedged-opinion.
 * "This is objectively the best approach." -> factual-absolute.
 * "Treat it as a checklist, not a guarantee." -> none (negated).
 */
export function classifyAbsoluteSentence(sentence: string): AbsoluteSentenceKind {
  const live = absoluteMatches(sentence).filter((m) => !m.negated);
  if (live.length === 0) return "none";
  const lower = sentence.toLowerCase();
  if (OPINION_HEDGES.some((h) => lower.includes(h))) return "hedged-opinion";
  return "factual-absolute";
}

function storyPool(stories: IPersonaStory[] | undefined): string {
  return (stories || []).map((s) => `${s.title} ${s.detail} ${s.metrics || ""}`).join("\n");
}

/**
 * Endpoint forms of numeric ranges in a source text ("12–21%" also backs
 * "12%" and "21%"). Exported so the gate's receipt-fidelity pool matches
 * provenance exactly.
 */
export function expandNumericRangeEndpoints(raw: string): string[] {
  const endpoints: string[] = [];
  for (const m of raw.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*[–—-]\s*(\d[\d,]*(?:\.\d+)?)(\s?%|\s?(?:ms|s|m|k|b|x))?/g)) {
    const suffix = (m[3] || "").trim();
    endpoints.push(m[1], m[2]);
    if (suffix) { endpoints.push(`${m[1]}${suffix}`, `${m[2]}${suffix}`); }
  }
  return endpoints;
}

/**
 * True when a claim number is exactly derivable from two backed numbers via
 * subtraction or ratio (e.g. "27%" from backed 68% and 41%; "63%" from 840
 * to 310). Derived arithmetic on evidence is RESEARCH reasoning, not invention.
 * Purely deterministic; pool size is bounded so pairwise search is trivial.
 */
export function isDerivedNumber(claim: string, poolText: string): boolean {
  const toNum = (s: string): number | null => {
    const m = s.replace(/[$,]/g, "").match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    const v = parseFloat(m[0]);
    return Number.isFinite(v) ? v : null;
  };
  const target = toNum(claim);
  if (target === null) return false;
  const poolNums = [...new Set(
    (poolText.match(/\$?-?\d[\d,]*(?:\.\d+)?\s?%?/g) || []).map(toNum).filter((v): v is number => v !== null),
  )].slice(0, 60);
  const close = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(0.6, Math.abs(b) * 0.01);
  const claimIsPct = claim.includes("%");
  for (let i = 0; i < poolNums.length; i++) {
    for (let j = 0; j < poolNums.length; j++) {
      if (i === j) continue;
      const diff = poolNums[i] - poolNums[j];
      if (close(target, diff)) return true;
      if (claimIsPct && poolNums[j] !== 0 && close(target, (diff / poolNums[j]) * 100)) return true;
    }
  }
  return false;
}

function normalizedPool(input: ProvenanceInput): string {
  const raw = [storyPool(input.stories), input.idea || "", (input.evidenceFacts || []).join("\n")]
    .join("\n").toLowerCase();
  // Expand numeric ranges ("12–21%", "12-21", "840ms to 310ms" stays literal):
  // a claim of either endpoint ("12%") is backed by the range.
  const endpoints = expandNumericRangeEndpoints(raw);
  return `${raw}\n${endpoints.join("\n")}`.replace(/[\s,]/g, "");
}

const HYPOTHETICAL_MARKER_RE = /\b(for example|e\.g\.|suppose|imagine|say you have|consider a|hypothetically)\b/i;

function isTechnicalConstantToken(sentence: string, index: number, rawToken: string): boolean {
  const before = sentence.slice(Math.max(0, index - 28), index);
  const after = sentence.slice(index + rawToken.length, index + rawToken.length + 16);
  // Exit/status/return codes (e.g. "exit 0", "status 0", "exit with 0")
  if (/\b(?:exit|status|return|code|exits\s+with)\s*$/i.test(before)) return true;
  // HTTP status codes (e.g. "HTTP 404", "status 503")
  if (/\bhttp\s*$/i.test(before)) return true;
  // Algorithm notation / complexity (e.g. "log2", "O(log2 n)", "base 2")
  if (/\blog\s*$/i.test(before) || /^[\s)]*(?:steps|runs|n)\b/i.test(after) && /\blog/i.test(before)) return true;
  // Version numbers (e.g. "v2.1", "v20.11", "v1.0.3")
  if (/\bv$/i.test(before) || /(?:\bv\d+\.|\d+\.)\s*$/i.test(before) || /^\.\d+/.test(after)) return true;
  return false;
}

function isOrderedListMarkerToken(sentence: string, index: number, rawToken: string): boolean {
  if (!/^\d+$/.test(rawToken)) return false;
  const num = Number(rawToken);
  if (!Number.isInteger(num) || num < 1 || num > 20) return false;

  const before = sentence.slice(0, index);
  const after = sentence.slice(index + rawToken.length);

  // Parenthesized list markers like "(1) write a script, (2) start bisect, (3) ..."
  if (/\($/.test(before) && /^\)\s+[A-Za-z]/.test(after)) {
    const beforeParen = before.slice(0, -1);
    const hasSequentialParens = /\(1\)\s+[^()]{1,160}\(2\)\s+/.test(sentence);
    const atClauseStart = /(?:^|[\n:;,])\s*$/.test(beforeParen);
    if (hasSequentialParens || atClauseStart) return true;
  }

  // Inline ordered markers like "1) first, 2) second" or "1. first" after clause boundary
  if (/^[.)]\s+[A-Za-z]/.test(after) && /(?:^|[\n:;,])\s*$/.test(before)) {
    return true;
  }

  // Explicit "Step 1:" / "Phase 2:" structural labels
  if (/\b(?:step|phase|part)\s+$/i.test(before) && /^\s*[:\-–—]/.test(after)) {
    return true;
  }

  return false;
}

const SPELLED_DURATION_RE =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|hundred|few|several|multi)[-\s]+(millisecond|milliseconds|ms|second|seconds|minute|minutes|hour|hours|day|days)\b/gi;

const WORD_NUMBERS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5",
  six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", fifteen: "15", twenty: "20",
  thirty: "30", forty: "40", fifty: "50", sixty: "60", hundred: "100",
};

/**
 * Extracts spelled-out or vague quantified time/latency phrases (e.g.
 * "five-minute", "a few milliseconds", "multi-hour") and returns those
 * that do not appear in the supplied evidence pool.
 */
export function findUnbackedDurationPhrases(sentence: string, rawPool: string): string[] {
  const poolLower = rawPool.toLowerCase();
  const poolCompact = poolLower.replace(/[\s,-]/g, "");
  const unbacked: string[] = [];
  for (const m of sentence.matchAll(SPELLED_DURATION_RE)) {
    const phrase = m[0].toLowerCase();
    const word = m[1].toLowerCase();
    const unit = m[2].toLowerCase();
    const compactPhrase = phrase.replace(/[\s-]/g, "");
    const digit = WORD_NUMBERS[word];
    const digitUnit = digit ? `${digit}${unit}` : "";
    const inPool =
      poolLower.includes(phrase) ||
      poolCompact.includes(compactPhrase) ||
      (digitUnit.length > 0 && poolCompact.includes(digitUnit));
    if (!inPool) unbacked.push(m[0]);
  }
  return unbacked;
}

function extractNumberTokens(sentence: string): string[] {
  const out = new Set<string>();
  const res = sentence.matchAll(/(\$?\d[\d,]*(?:\.\d+)?\s?%|\$\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?[xX]\b|\b\d[\d,]*(?:\.\d+)?\s?(?:M|K|B|m|k|b)\b|\b\d[\d,]*(?:\.\d+)?\b)/g);
  for (const m of res) {
    const raw = m[1];
    const idx = m.index ?? 0;
    if (isTechnicalConstantToken(sentence, idx, raw)) continue;
    if (isOrderedListMarkerToken(sentence, idx, raw)) continue;
    const norm = raw.replace(/[\s,]/g, "").toLowerCase();
    if (/\d/.test(norm) && norm.length <= 24) out.add(norm);
  }
  return [...out];
}

/** Sentences describing a concrete first-person experience or result. */
export function extractExperienceSentences(text: string): string[] {
  return splitSentences(text).filter((s) => EXPERIENCE_PATTERNS.some((re) => re.test(s)));
}

function backingFor(sentence: string, input: ProvenanceInput): "STORY_BANK" | "USER_PROVIDED" | "RESEARCH_BACKED" | null {
  const poolTokens = contentTokens(
    [storyPool(input.stories), input.idea || "", (input.evidenceFacts || []).join(" ")].join(" "),
  );
  const sentTokens = contentTokens(sentence);
  let overlap = 0;
  for (const t of sentTokens) if (poolTokens.has(t)) overlap++;
  if (overlap < 2) return null;
  // Attribute to the most specific matching source.
  const sent = sentence.toLowerCase();
  const inStory = [...contentTokens(storyPool(input.stories))].filter((t) => contentTokens(sent).has(t)).length >= 2;
  if (inStory) return "STORY_BANK";
  const inIdea = [...contentTokens(input.idea || "")].filter((t) => contentTokens(sent).has(t)).length >= 2;
  if (inIdea) return "USER_PROVIDED";
  return "RESEARCH_BACKED";
}

/**
 * Label every material claim sentence. Plain statements without claim
 * markers are INTERPRETATION (the author's read) — never an issue by itself.
 * Only UNSUPPORTED findings can raise gate issues.
 */
export function analyzeProvenance(input: ProvenanceInput): ProvenanceFinding[] {
  const findings: ProvenanceFinding[] = [];
  const pool = normalizedPool(input);

  for (const sentence of splitSentences(input.text)) {
    const lower = sentence.toLowerCase();

    // Opinion / interpretation stated as such is legitimate — label and move on.
    if (OPINION_MARKERS.some((m) => lower.includes(m))) {
      findings.push({ sentence, provenance: "OPINION", kind: "none", detail: "Stated as opinion/question." });
      continue;
    }
    const isInterpretation = INTERPRETATION_MARKERS.some((m) => lower.includes(m));
    if (isInterpretation && !SETTLED_FACT_FRAMINGS.some((m) => lower.includes(m))) {
      findings.push({ sentence, provenance: "INTERPRETATION", kind: "none", detail: "Stated as interpretation." });
      continue;
    }
    // Interpretation dressed as settled fact.
    if (SETTLED_FACT_FRAMINGS.some((m) => lower.includes(m))) {
      findings.push({ sentence, provenance: "UNSUPPORTED", kind: "framing", detail: "Presents interpretation as settled fact." });
      continue;
    }

    // First-person experience/result requires provenance from Story Bank or a
    // first-person user idea — third-person evidenceFacts never authorize
    // inventing a personal anecdote.
    if (EXPERIENCE_PATTERNS.some((re) => re.test(sentence))) {
      const sent = sentence.toLowerCase();
      const inStory = [...contentTokens(storyPool(input.stories))].filter((t) => contentTokens(sent).has(t)).length >= 2;
      const userHasFirstPerson = /\b(i|we|my|our|us)\b/i.test(input.idea || "");
      const inIdea = userHasFirstPerson && [...contentTokens(input.idea || "")].filter((t) => contentTokens(sent).has(t)).length >= 2;
      if (inStory) {
        findings.push({ sentence, provenance: "STORY_BANK", kind: "experience", detail: "Experience backed by STORY_BANK." });
      } else if (inIdea) {
        findings.push({ sentence, provenance: "USER_PROVIDED", kind: "experience", detail: "Experience backed by USER_PROVIDED." });
      } else {
        findings.push({ sentence, provenance: "UNSUPPORTED", kind: "experience", detail: "First-person experience/result with no backing in story or first-person user idea." });
      }
      continue;
    }

    // Numeric claims require a matching source — a literal match or an exact
    // derivation (difference/ratio) from backed numbers. Clearly labeled
    // hypothetical examples without first-person claims are treated as illustrative.
    const numbers = extractNumberTokens(sentence);
    if (numbers.length > 0 && !HYPOTHETICAL_MARKER_RE.test(sentence)) {
      const rawPool = [storyPool(input.stories), input.idea || "", (input.evidenceFacts || []).join("\n")].join("\n");
      const isBacked = (n: string): boolean => pool.includes(n) || isDerivedNumber(n, rawPool);
      const backed = numbers.filter(isBacked);
      if (backed.length === numbers.length) {
        const unbackedDurations = findUnbackedDurationPhrases(sentence, rawPool);
        if (unbackedDurations.length > 0) {
          findings.push({
            sentence,
            provenance: "UNSUPPORTED",
            kind: "number",
            detail: `Quantified time/latency claim (${unbackedDurations.slice(0, 2).join(", ")}) matches no supplied source.`,
          });
          continue;
        }
        const kind = (input.stories || []).length > 0 && numbers.some((n) => storyPool(input.stories).toLowerCase().replace(/[\s,]/g, "").includes(n))
          ? "STORY_BANK"
          : (input.idea || "").toLowerCase().replace(/[\s,]/g, "") && numbers.some((n) => (input.idea || "").toLowerCase().replace(/[\s,]/g, "").includes(n))
            ? "USER_PROVIDED"
            : "RESEARCH_BACKED";
        findings.push({ sentence, provenance: kind as ProvenanceFinding["provenance"], kind: "number", detail: "Numbers match a supplied source." });
      } else {
        findings.push({ sentence, provenance: "UNSUPPORTED", kind: "number", detail: `Numbers (${numbers.filter((n) => !isBacked(n)).slice(0, 3).join(", ")}) match no supplied source.` });
      }
      continue;
    }

    if (!HYPOTHETICAL_MARKER_RE.test(sentence)) {
      const rawPool = [storyPool(input.stories), input.idea || "", (input.evidenceFacts || []).join("\n")].join("\n");
      const unbackedDurations = findUnbackedDurationPhrases(sentence, rawPool);
      if (unbackedDurations.length > 0) {
        findings.push({
          sentence,
          provenance: "UNSUPPORTED",
          kind: "number",
          detail: `Quantified time/latency claim (${unbackedDurations.slice(0, 2).join(", ")}) matches no supplied source.`,
        });
        continue;
      }
    }

    // Absolute factual assertions require backing (negated terms exempt).
    const liveMatches = absoluteMatches(sentence).filter((m) => !m.negated);
    const hasPhrase = liveMatches.some((m) => ABSOLUTE_PHRASES.includes(m.term));
    const hasSingle = liveMatches.some((m) => ABSOLUTE_SINGLE.includes(m.term));
    if ((hasPhrase || hasSingle) && !OPINION_HEDGES.some((h) => lower.includes(h))) {
      const material = RESULT_WORDS.some((w) => includesWord(sentence, w)) || hasPhrase;
      if (material) {
        const backing = backingFor(sentence, input);
        if (backing) {
          findings.push({ sentence, provenance: backing, kind: "absolute", detail: "Absolute claim backed by a supplied source." });
        } else {
          findings.push({ sentence, provenance: "UNSUPPORTED", kind: "absolute", detail: "Absolute factual claim with no backing." });
        }
        continue;
      }
    }

    findings.push({ sentence, provenance: "INTERPRETATION", kind: "none", detail: "General statement; author's read." });
  }
  return findings;
}

export type ProvenanceSummary = Record<ClaimProvenance, number>;

export function summarizeProvenance(findings: ProvenanceFinding[]): ProvenanceSummary {
  const out: ProvenanceSummary = {
    RESEARCH_BACKED: 0, USER_PROVIDED: 0, STORY_BANK: 0,
    INTERPRETATION: 0, OPINION: 0, UNSUPPORTED: 0,
  };
  for (const f of findings) out[f.provenance]++;
  return out;
}
