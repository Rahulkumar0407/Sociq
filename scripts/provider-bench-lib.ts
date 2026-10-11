/**
 * Shared measurement primitives for the provider quality + latency benchmark.
 *
 * MEASUREMENT ONLY. Nothing here changes production behavior: it wraps
 * `globalThis.fetch` inside a benchmark process to time each provider HTTP
 * attempt, and derives per-post content metrics from text the pipeline
 * already produced. No provider, prompt, gate, or failover rule is modified.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { analyzeStructure, type StructureFeatures } from "@/lib/content/structure";
import { runQualityGate, type RewriteCategory } from "@/lib/content/qualityGate";
import { analyzeProvenance, summarizeProvenance } from "@/lib/content/provenance";
import type { BenchCase, BenchPersona } from "@/lib/content/benchCases";

/* ------------------------------------------------------------------ */
/* Percentiles                                                         */
/* ------------------------------------------------------------------ */

export function percentile(values: number[], p: number): number {
  const s = [...values].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (s.length === 0) return 0;
  const idx = Math.ceil((p / 100) * s.length) - 1;
  return s[Math.max(0, Math.min(s.length - 1, idx))];
}

export interface LatencyStats {
  n: number;
  min: number;
  mean: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  max: number;
}

export function latencyStats(values: number[]): LatencyStats {
  const v = values.filter((n) => Number.isFinite(n));
  const s = [...v].sort((a, b) => a - b);
  const mean = s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10 : 0;
  return {
    n: s.length,
    min: s.length ? s[0] : 0,
    mean,
    p50: percentile(s, 50),
    p75: percentile(s, 75),
    p90: percentile(s, 90),
    p95: percentile(s, 95),
    max: s.length ? s[s.length - 1] : 0,
  };
}

export function round(n: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export function rate(num: number, den: number): number | null {
  return den > 0 ? round(num / den, 3) : null;
}

export function sha256(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/* ------------------------------------------------------------------ */
/* Fetch probe: per-attempt HTTP timing + payload accounting            */
/* ------------------------------------------------------------------ */

export interface HttpAttempt {
  /** host[:port] of the endpoint, no credentials, no path. */
  host: string;
  startedAt: number;
  /** time to response headers (server-side think + queue + first byte) */
  headersMs: number;
  /** time spent reading the body after headers */
  bodyMs: number;
  totalMs: number;
  status?: number;
  requestBytes: number;
  responseBytes: number;
  /** "json" | "text" — which consumer read the body. */
  readAs?: string;
  promptSha: string;
  promptChars: number;
  /** Provider-reported token usage when the payload exposes it. */
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    thoughtTokens?: number;
  };
  error?: string;
}

/**
 * Extracts the USER PROMPT from any of the three wire dialects so the SAME
 * string can be hashed across providers (identical-input proof).
 * Gemini puts the user turn in contents[].parts[].text and the system prompt
 * in systemInstruction. OpenAI-compatible providers put the system turn in
 * messages[role=system] and the user turn in messages[role=user]. Only the
 * user turn is hashed, otherwise the three dialects would never agree.
 */
export function extractPromptText(body: unknown): { text: string; promptChars: number } {
  let text = "";
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const contents = b.contents as Array<{ role?: string; parts?: Array<{ text?: string }> }> | undefined;
    if (Array.isArray(contents)) {
      text = contents
        .flatMap((c) => (c.parts || []).map((p) => p.text || ""))
        .join("\n");
    }
    const messages = b.messages as Array<{ role?: string; content?: unknown }> | undefined;
    if (Array.isArray(messages)) {
      const users = messages.filter((m) => (m.role || "user") === "user");
      const picked = users.length > 0 ? users : messages.slice(-1);
      text = picked
        .map((m) => (typeof m.content === "string" ? m.content : ""))
        .filter(Boolean)
        .join("\n");
    }
  }
  return { text, promptChars: text.length };
}

function usageFrom(data: unknown): HttpAttempt["usage"] {
  if (!data || typeof data !== "object") return undefined;
  const d = data as Record<string, unknown>;
  const g = d.usageMetadata as Record<string, number> | undefined;
  if (g) {
    return {
      promptTokens: g.promptTokenCount,
      completionTokens: g.candidatesTokenCount,
      totalTokens: g.totalTokenCount,
      thoughtTokens: g.thoughtsTokenCount,
    };
  }
  const u = d.usage as Record<string, number> | undefined;
  if (u) {
    return {
      promptTokens: u.prompt_tokens,
      completionTokens: u.completion_tokens,
      totalTokens: u.total_tokens,
      completionTokensDetailsReasoning: (u as Record<string, number>).completion_tokens_details
        ? (u as unknown as { completion_tokens_details?: { reasoning_tokens?: number } })
            .completion_tokens_details?.reasoning_tokens
        : undefined,
    } as HttpAttempt["usage"];
  }
  return undefined;
}

let attempts: HttpAttempt[] = [];
let capture = false;
let promptSink: string | null = null;
let promptSeq = 0;

/**
 * When PROMPT_CAPTURE_DIR is set, every extracted USER PROMPT is written to
 * disk. Used to prove cross-dialect input identity (Gemini's `contents` vs
 * OpenAI-compatible `messages`) by direct comparison rather than by inference.
 */
function savePrompt(provider: string, text: string): void {
  if (!promptSink || !text) return;
  try {
    fs.mkdirSync(promptSink, { recursive: true });
    promptSeq += 1;
    fs.writeFileSync(path.join(promptSink, `${String(promptSeq).padStart(3, "0")}-${provider}.txt`), text, "utf-8");
  } catch {
    /* capture is best-effort and must never break a run */
  }
}

export function beginCapture(): void {
  attempts = [];
  capture = true;
}
export function endCapture(): HttpAttempt[] {
  capture = false;
  return attempts;
}
export function capturedAttempts(): HttpAttempt[] {
  return attempts;
}

/** Installs the timing wrapper. Idempotent. */
export function installFetchProbe(): void {
  const g = globalThis as unknown as { __sociqFetchProbe?: boolean };
  if (g.__sociqFetchProbe) return;
  g.__sociqFetchProbe = true;
  const original = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!capture) return original(input, init);

    let host = "unknown";
    try {
      host = new URL(typeof input === "string" ? input : input.toString()).host;
    } catch {
      /* keep default */
    }
    const startedAt = Date.now();
    const bodyStr = typeof init?.body === "string" ? init.body : "";
    const { text: promptText, promptChars } = extractPromptText(
      bodyStr ? safeParse(bodyStr) : null,
    );
    if (process.env.PROMPT_CAPTURE_DIR) {
      promptSink = process.env.PROMPT_CAPTURE_DIR;
    }
    savePrompt(host, promptText);

    const rec: HttpAttempt = {
      host,
      startedAt,
      headersMs: 0,
      bodyMs: 0,
      totalMs: 0,
      requestBytes: bodyStr ? Buffer.byteLength(bodyStr, "utf-8") : 0,
      responseBytes: 0,
      promptSha: sha256(promptText || "EMPTY"),
      promptChars,
    };

    let res: Response;
    try {
      res = await original(input, init);
    } catch (err) {
      rec.headersMs = Date.now() - startedAt;
      rec.totalMs = rec.headersMs;
      rec.error = (err as Error)?.name || "transport-error";
      attempts.push(rec);
      throw err;
    }
    rec.status = res.status;
    rec.headersMs = Date.now() - startedAt;

    // Shadow json()/text() so body-read time and token usage are recorded
    // without consuming the stream the adapter is about to read.
    const origJson = res.json.bind(res);
    const origText = res.text.bind(res);
    res.json = async (): Promise<unknown> => {
      const t = Date.now();
      const data = await origJson();
      rec.bodyMs = Date.now() - t;
      rec.readAs = "json";
      rec.totalMs = rec.headersMs + rec.bodyMs;
      rec.responseBytes = Buffer.byteLength(JSON.stringify(data), "utf-8");
      rec.usage = usageFrom(data);
      if (!attempts.includes(rec)) attempts.push(rec);
      return data;
    };
    res.text = async (): Promise<string> => {
      const t = Date.now();
      const s = await origText();
      rec.bodyMs = Date.now() - t;
      rec.readAs = "text";
      rec.totalMs = rec.headersMs + rec.bodyMs;
      rec.responseBytes = Buffer.byteLength(s, "utf-8");
      if (!attempts.includes(rec)) attempts.push(rec);
      return s;
    };
    if (!attempts.includes(rec)) attempts.push(rec);
    return res;
  };
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Content metrics                                                     */
/* ------------------------------------------------------------------ */

/** Number tokens: 42, 3.5x, 60%, $1.2B, 2026 — the concreteness signal. */
const NUMBER_RE = /(?:\$|€|£)?\d[\d,.]*\s?(?:%|x|ms|s|k|m|b|bn|hrs?|hrs|days?|weeks?|months?|years?)?\b/gi;
const GENERIC_PHRASES = [
  "in today's world", "in the ever-evolving", "it's important to note",
  "game-changer", "game changer", "delve", "tapestry", "landscape of",
  "navigate the", "unlock the", "unleash", "harness the power", "at the end of the day",
  "it's no secret", "needless to say", "the bottom line is that", "moving forward",
  "in conclusion", "as we look ahead", "the future of", "pave the way",
  "level up", "deep dive", "thought leader", "synergy", "paradigm shift",
  "it's not just", "more than just", "not only", "let's dive", "here's the thing",
  "buckle up", "the truth is", "reality is", "look no further",
];
const CTA_RE =
  /\b(comment|share|repost|follow|subscribe|DM|link in|check out|read more|sign up|try it|thoughts\?|agree\?|drop)\b/i;

const STOPWORDS = new Set([
  "the","a","an","and","or","but","if","then","than","that","this","these","those","is","are","was","were","be","been","being","to","of","in","on","at","for","with","from","by","as","it","its","we","you","i","they","he","she","not","no","so","do","does","did","has","have","had","will","would","can","could","should","may","might","must","there","here","what","when","where","which","who","how","why","all","any","each","more","most","other","some","such","only","own","same","too","very","just","also","about","into","over","under","again","further","once","about","their","them","our","your","my","out","up","down","off","because","while","during","before","after","above","below","between","through","until","against","among","per","via","one","two","three","use","using","used","make","makes","made","get","gets","got","like","just","even","still","much","many","lot","way","thing","things","people","time","day","days","work","works","new","good","great","need","know","see","look","help","let","get","right","sure","actually","really","often","always","never","sometimes","lot","bit","less","least",
]);

function tokenize(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .split(/[^a-z0-9'\-]+/)
    .filter(Boolean);
}

/** Content-word bigram set — used for repetition and formula fingerprints. */
export function bigrams(text: string): Set<string> {
  const t = tokenize(text);
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(`${t[i]} ${t[i + 1]}`);
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export interface ContentMetrics {
  chars: number;
  words: number;
  numbers: number;
  numberDensity: number;
  /** 0-1: fraction of content sentences carrying a concrete anchor. */
  specificSentenceRate: number;
  specificity: number;
  /** Fraction of content sentences traceable to the case's evidence/idea. */
  evidenceGrounding: number;
  groundedSentences: number;
  contentSentences: number;
  unsupportedClaims: number;
  supportedClaims: number;
  fabricatedExperience: boolean;
  absoluteClaims: number;
  genericPhrases: string[];
  genericness: number;
  questionEnding: boolean;
  ctaPresent: boolean;
  hashtags: number;
  unverifiedNumbers: number;
  voiceRuleViolations: number;
  aiStyleClusters: number;
  listicleFiller: number;
  vagueGeneric: number;
  hookFormulaId?: string;
  openingForm: string;
  closingType: string;
  paragraphs: number;
  bullets: number;
  sentencePatterns: string[];
  structure: StructureFeatures;
  firstLine: string;
}

export interface EvidenceContext {
  idea: string;
  evidenceFacts: string[];
  stories: Array<{ title: string; detail: string; category: string }>;
  /** Pre-tokenized grounding pool (idea + evidence + story detail). */
  pool: Set<string>;
}

export function buildEvidenceContext(
  idea: string,
  evidenceFacts: string[],
  stories: Array<{ title: string; detail: string; category: string }>,
): EvidenceContext {
  const pool = new Set<string>();
  for (const chunk of [idea, ...evidenceFacts, ...stories.map((s) => `${s.title} ${s.detail}`)]) {
    for (const t of tokenize(chunk)) {
      if (!STOPWORDS.has(t) && t.length > 2) pool.add(t);
    }
  }
  return { idea, evidenceFacts, stories, pool };
}

export function measureContent(
  text: string,
  ctx: EvidenceContext,
  personaRules: string[],
  hookFormulaId: string | undefined,
): ContentMetrics {
  const clean = (text || "").trim();
  const struct = analyzeStructure(clean);
  const sentences = clean
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);

  const words = tokenize(clean);
  const numbers = (clean.match(NUMBER_RE) || []).length;

  // Specificity: concrete anchors (numbers, capitalized proper nouns, units)
  // per 100 words, scaled so ~1 anchor/50 words = 1.0.
  const properNouns = (clean.match(/(?<![.!?]\s)(?<!^)\b[A-Z][a-z]{2,}\b/gm) || []).length;
  const units = (clean.match(/\b\d+(?:\.\d+)?\s?(?:%|ms|x|k|m|b|bn)\b/gi) || []).length;
  const anchors = numbers + properNouns + units;
  const specificity = words.length ? round((anchors / words.length) * 50, 2) : 0;

  // Evidence grounding: content-word overlap with the case's evidence pool.
  const pool = ctx.pool;
  const contentSent = sentences.filter((s) => {
    const t = tokenize(s).filter((x) => !STOPWORDS.has(x) && x.length > 2);
    return t.length >= 3;
  });
  let grounded = 0;
  for (const s of contentSent) {
    const t = new Set(tokenize(s).filter((x) => !STOPWORDS.has(x) && x.length > 2));
    if (t.size === 0) continue;
    let hit = 0;
    for (const x of t) if (pool.has(x)) hit++;
    if (hit / t.size >= 0.25) grounded++;
  }

  // Provenance: unsupported + absolute claims, same analyzer production uses.
  const findings = analyzeProvenance({
    text: clean,
    idea: ctx.idea,
    evidenceFacts: ctx.evidenceFacts,
    stories: ctx.stories as never,
  });
  const prov = summarizeProvenance(findings);

  // Genericness: explicit phrase hits, normalized per 100 words.
  const lower = clean.toLowerCase();
  const genericPhrases = GENERIC_PHRASES.filter((p) => lower.includes(p));
  const genericness = words.length ? round((genericPhrases.length / words.length) * 100, 2) : 0;

  // Full quality-gate pass on the FINAL text (post-rewrite when applied) so
  // gate outcomes are comparable to what the pipeline recorded.
  const gate = runQualityGate({
    text: clean,
    platform: "linkedin",
    idea: ctx.idea,
    personaRules,
    evidenceFacts: ctx.evidenceFacts,
  });
  const codeCount = (code: string) => gate.issues.filter((i) => i.code === code).length;

  return {
    chars: clean.length,
    words: words.length,
    numbers,
    numberDensity: words.length ? round((numbers / words.length) * 100, 2) : 0,
    specificSentenceRate: sentences.length
      ? round(sentences.filter((s) => NUMBER_RE.test(s) || /\b[A-Z][a-z]{2,}\b/.test(s)).length / sentences.length, 3)
      : 0,
    specificity,
    evidenceGrounding: contentSent.length ? round(grounded / contentSent.length, 3) : 0,
    groundedSentences: grounded,
    contentSentences: contentSent.length,
    unsupportedClaims: prov.UNSUPPORTED || 0,
    // Grounded = research-backed + user-provided + story-bank. Interpretation
    // and opinion are legitimately authorial, so they are NOT counted here.
    supportedClaims:
      (prov.RESEARCH_BACKED || 0) + (prov.USER_PROVIDED || 0) + (prov.STORY_BANK || 0),
    fabricatedExperience: gate.issues.some((i) => i.code === "possible-fabricated-experience"),
    absoluteClaims: codeCount("absolute-claim"),
    genericPhrases,
    genericness,
    questionEnding: struct.questionEnding,
    ctaPresent: CTA_RE.test(clean),
    hashtags: struct.hashtags,
    unverifiedNumbers: codeCount("unverified-number"),
    voiceRuleViolations: codeCount("voice-rule-violation"),
    aiStyleClusters: codeCount("ai-style-cluster"),
    listicleFiller: codeCount("listicle-filler"),
    vagueGeneric: codeCount("vague-generic"),
    hookFormulaId,
    openingForm: struct.openingForm,
    closingType: struct.closingType,
    paragraphs: struct.paragraphs,
    bullets: struct.bullets,
    sentencePatterns: describeSentencePatterns(clean),
    structure: struct,
    firstLine: struct.firstLine,
  };
}

/** Fingerprint: how each sentence OPENS (structural habit per provider). */
const SUBORDINATORS = new Set([
  "when", "because", "if", "while", "after", "before", "since", "unless",
  "until", "once", "whereas", "although", "though",
]);
const PRONOUN_OPEN = new Set(["i", "we", "my", "our", "you", "your", "it", "they"]);
const DETERMINER_OPEN = new Set(["the", "a", "an", "this", "that", "these", "those", "there"]);

export function describeSentencePatterns(text: string): string[] {
  const sentences = (text || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const s of sentences) {
    const w = tokenize(s);
    if (w.length === 0) continue;
    if (s.length < 45) {
      out.push("short");
    } else if (SUBORDINATORS.has(w[0])) {
      out.push("subordinate-open");
    } else if (PRONOUN_OPEN.has(w[0])) {
      out.push("pronoun-open");
    } else if (DETERMINER_OPEN.has(w[0])) {
      out.push("determiner-open");
    } else if (/^(but|so|and|or|yet)\b/i.test(s)) {
      out.push("conjunction-open");
    } else if (w[0].length > 8) {
      out.push("long-word-open");
    } else {
      out.push("plain-open");
    }
  }
  return out;
}

/** Distribution helper for fingerprint tables. */
export function distribution(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of values) out[v] = (out[v] || 0) + 1;
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]));
}

export function mean(values: number[]): number {
  const v = values.filter((n) => Number.isFinite(n));
  return v.length ? round(v.reduce((a, b) => a + b, 0) / v.length, 2) : 0;
}

export function rewriteCategoryMap(): Record<RewriteCategory, number> {
  return {
    genericness: 0,
    voice: 0,
    "unsupported-claim": 0,
    "fabricated-experience": 0,
    repetition: 0,
    structure: 0,
    "platform-fit": 0,
    other: 0,
  };
}

/* ------------------------------------------------------------------ */
/* Final-validation verdicts (Provider Resilience V2.1 P0)              */
/*                                                                     */
/* Every generated case ends in exactly one of four mutually exclusive */
/* verdicts — the categories never overlap, so totals reconcile by      */
/* construction:                                                       */
/*                                                                     */
/*   attempts            = successful generations + provider failures  */
/*   successful          = ACCEPT + REPAIRED + BLOCKED                  */
/*   publishable content = ACCEPT + REPAIRED (BLOCKED excluded)         */
/*                                                                     */
/* A blocked draft is a completed pipeline run (the provider delivered */
/* and the gate chain ran), never a successful *content* result.       */
/* ------------------------------------------------------------------ */

export type FinalVerdict = "ACCEPT" | "REPAIRED" | "BLOCKED" | "PROVIDER_FAILURE";

export interface FinalValidationRecord {
  /** Exactly one of the four verdicts above. */
  verdict: FinalVerdict;
  /** Initial quality-gate verdict on the pre-rewrite draft (advisory). */
  gateInitial: "PASS" | "NEEDS_REWRITE" | "NOT_RUN";
  /** Decisive quality-gate verdict on the final text (post-rewrite). */
  gateFinal: "PASS" | "FAIL" | "NOT_RUN";
  /** Final-validation verdict on the exact final text. */
  finalAccepted: boolean;
  finalRepaired: boolean;
  finalBlocked: boolean;
  /** Every issue code on the final text (repaired + blocking). */
  finalIssueCodes: string[];
  finalBlockingCodes: string[];
  finalInitialCodes: string[];
  /** Repair was attempted (rewrite ran) / adopted (text changed + accepted). */
  repairAttempted: boolean;
  repairAdopted: boolean;
  finalLength: number;
  /** URL provenance: pass, or the blocking code that stopped it. */
  urlOutcome: string;
  unsupportedOutcome: string;
  fabricatedOutcome: string;
  /** Whether the final output may become publishable content. */
  publishable: boolean;
}

export function classifyFinalVerdict(params: {
  ok: boolean;
  blocked?: boolean;
  accepted?: boolean;
  /** Accepted after repair: validator deterministic repair OR adopted rewrite. */
  repaired?: boolean;
}): FinalVerdict {
  if (!params.ok) return "PROVIDER_FAILURE";
  if (params.blocked) return "BLOCKED";
  if (params.accepted === false) return "BLOCKED";
  if (params.repaired) return "REPAIRED";
  return "ACCEPT";
}

function outcomeFor(code: string, blockingCodes: string[]): string {
  return blockingCodes.includes(code) ? `blocked:${code}` : "pass";
}

export function buildFinalValidationRecord(params: {
  ok: boolean;
  post: string;
  gatePassed?: boolean;
  gateIssueCodes?: string[];
  rewriteTriggered?: boolean;
  rewriteAdopted?: boolean;
  finalAccepted?: boolean;
  finalRepaired?: boolean;
  finalBlocked?: boolean;
  finalIssueCodes?: string[];
  finalBlockingCodes?: string[];
  finalInitialCodes?: string[];
}): FinalValidationRecord {
  const blocking = params.finalBlockingCodes || [];
  const verdict = classifyFinalVerdict({
    ok: params.ok,
    blocked: params.finalBlocked,
    accepted: params.finalAccepted,
    repaired: params.finalRepaired,
  });
  return {
    verdict,
    gateInitial: params.ok ? (params.rewriteTriggered ? "NEEDS_REWRITE" : "PASS") : "NOT_RUN",
    gateFinal: !params.ok ? "NOT_RUN" : params.gatePassed ? "PASS" : "FAIL",
    finalAccepted: params.finalAccepted ?? (params.ok && verdict !== "BLOCKED"),
    finalRepaired: params.finalRepaired ?? false,
    finalBlocked: params.finalBlocked ?? verdict === "BLOCKED",
    finalIssueCodes: params.finalIssueCodes || [],
    finalBlockingCodes: blocking,
    finalInitialCodes: params.finalInitialCodes || [],
    repairAttempted: params.rewriteTriggered ?? false,
    repairAdopted: params.rewriteAdopted ?? Boolean(params.rewriteTriggered),
    finalLength: (params.post || "").length,
    urlOutcome: params.ok ? outcomeFor("fabricated-url", blocking) : "not-run",
    unsupportedOutcome: params.ok ? outcomeFor("unsupported-claim", blocking) : "not-run",
    fabricatedOutcome: params.ok ? outcomeFor("possible-fabricated-experience", blocking) : "not-run",
    publishable: verdict === "ACCEPT" || verdict === "REPAIRED",
  };
}

export type { BenchCase, BenchPersona };
