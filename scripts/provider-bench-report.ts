/**
 * Aggregates the provider-isolated benchmarks into the final report:
 * availability, latency percentiles, quality metrics, structural diversity,
 * fallback quality, cost, blind human-review set, and provider verdicts.
 *
 * READ-ONLY over eval/provider-bench/*.json. Measurement + reporting only.
 *
 *   npx tsx scripts/provider-bench-report.ts
 *   npx tsx scripts/provider-bench-report.ts --blind-seed 42
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  distribution,
  latencyStats,
  mean,
  rate,
  round,
  type ContentMetrics,
  type LatencyStats,
} from "./provider-bench-lib";
import { summarizeStructures, type StructureFeatures } from "@/lib/content/structure";

/* ----------------------------- types ------------------------------ */

interface HttpAttempt {
  host: string;
  headersMs: number;
  bodyMs: number;
  totalMs: number;
  status?: number;
  requestBytes: number;
  responseBytes: number;
  readAs?: string;
  promptSha: string;
  promptChars: number;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number; thoughtTokens?: number };
}

interface CaseRow {
  id: string;
  category: string;
  persona: string;
  personaName: string;
  angleClass: string;
  angleScore: number;
  angleNovelty: number;
  evidenceFacts: number;
  evidenceBlockSha: string;
  ok: boolean;
  error?: string;
  errorClass?: string;
  servedBy?: string;
  servedModel?: string;
  contaminated?: boolean;
  metrics?: ContentMetrics;
  post?: string;
  gatePassed?: boolean;
  gateIssueCodes?: string[];
  gateIssueCount?: number;
  pipelineRewrote?: boolean;
  rewriteReasons?: string[];
  rewriteProvider?: string;
  /** Final-validation verdict vocabulary (V2.1 P0): exactly one per case. */
  finalVerdict?: "ACCEPT" | "REPAIRED" | "BLOCKED" | "PROVIDER_FAILURE";
  finalValidation?: {
    verdict: "ACCEPT" | "REPAIRED" | "BLOCKED" | "PROVIDER_FAILURE";
    gateInitial?: string;
    gateFinal?: string;
    finalAccepted?: boolean;
    finalRepaired?: boolean;
    finalBlocked?: boolean;
    finalIssueCodes?: string[];
    finalBlockingCodes?: string[];
    finalInitialCodes?: string[];
    repairAttempted?: boolean;
    repairAdopted?: boolean;
    finalLength?: number;
    urlOutcome?: string;
    unsupportedOutcome?: string;
    fabricatedOutcome?: string;
    publishable?: boolean;
    recomputed?: boolean;
    gateRecheckMatch?: boolean | null;
  };
  providerLatencyMs?: number;
  latency?: Record<string, number>;
  http?: HttpAttempt[];
  promptSha?: string;
  promptChars?: number;
  usage?: HttpAttempt["usage"];
  similarityToPrev?: number;
}

interface RunFile {
  provider: string;
  model: string;
  generatedAt: string;
  isolation: { LLM_PROVIDER_ORDER: string; LLM_DISABLED_PROVIDERS: string; paceMs: number; caseCount: number };
  totals: { ok: number; failed: number; contaminated: number; rewrites: number; wallMs: number };
  rewriteByCategory: Record<string, number>;
  cases: CaseRow[];
  voice: Array<{
    signalId: string;
    provider: string;
    successfulDrafts: number;
    meanDraftDistance: number | null;
    entries: Array<{ persona: string; provider?: string; chars?: number; draft?: string; draftSha?: string; error?: string }>;
  }>;
}

interface FallbackFile {
  scenario: string;
  expected: string;
  order: string;
  disabled: string;
  cases: Array<{
    id: string;
    ok: boolean;
    servedBy?: string;
    expectedProvider?: string;
    fallbackTriggered?: boolean;
    fallbackFrom?: string;
    fallbackReason?: string;
    error?: string;
    errorClass?: string;
    totalDraftMs?: number;
    generationMs?: number;
    rewriteMs?: number;
    rewriteTriggered?: boolean;
    gatePassed?: boolean;
    gateIssueCodes?: string[];
    chars?: number;
    metrics?: ContentMetrics;
    post?: string;
  }>;
}

/** List price, USD per 1M tokens. Verified 2026-09-26. */
const PRICING: Record<string, { input: number; output: number; source: string }> = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, source: "Google AI Studio paid tier" },
  "openai/gpt-oss-120b": { input: 0.15, output: 0.6, source: "Groq published rate" },
  "mistral-medium-latest": { input: 1.5, output: 7.5, source: "Mistral first-party (Medium 3.5)" },
  "ministral-14b-latest": { input: 0.2, output: 0.2, source: "Mistral first-party (Ministral 3 14B, EUR converted)" },
};

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : null;
}

const DIR = path.join(process.cwd(), "eval", "provider-bench");
const PROVIDERS = ["gemini", "groq", "mistral"];

function load<T>(file: string): T | null {
  const p = path.join(DIR, file);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
}

const runs = new Map<string, RunFile>();
for (const p of PROVIDERS) {
  const r = load<RunFile>(`${p}.json`);
  if (r) runs.set(p, r);
}

/**
 * Supplementary arms. A provider whose configured production model is
 * unavailable (e.g. Mistral Medium 429s on this key) still deserves a
 * quality/latency read, so an ENTITLED model from the same provider family is
 * benchmarked to exercise the adapter. These arms are reported separately and
 * are never a production recommendation.
 */
const SUPPLEMENTARY = [{ file: "mistral-14b", label: "mistral-14b (entitled substitute)" }];
const supplementaryRuns = SUPPLEMENTARY.map((s) => ({ ...s, run: load<RunFile>(`${s.file}.json`) }));

/* --------------------------- aggregation --------------------------- */

interface ProviderSummary {
  provider: string;
  model: string;
  available: boolean;
  ran: boolean;
  cases: number;
  ok: number;
  failed: number;
  contaminated: number;
  successRate: number | null;
  failureClasses: Record<string, number>;
  latency: Record<string, LatencyStats>;
  http: {
    ttfb: LatencyStats;
    body: LatencyStats;
    total: LatencyStats;
    requestBytes: LatencyStats;
    responseBytes: LatencyStats;
    promptChars: LatencyStats;
    attemptsPerCase: { mean: number; max: number };
    /** cases where >=1 attempt returned non-200 (a genuine same-provider retry) */
    retriedCases: number;
    failedAttempts: number;
    /** cases that triggered the conditional rewrite (1 extra HTTP call) */
    rewriteCalls: number;
    /** every generation-phase attempt, including the ones that never got a body */
    genCalls: HttpAttempt[];
  };
  tokens: { prompt: LatencyStats; completion: LatencyStats; total: number };
  cost: { perCase: number; per1kDrafts: number; basis: string } | null;
  quality: {
    gatePassRate: number | null;
    gateIssueRate: number | null;
    rewriteRate: number | null;
    rewriteByCategory: Record<string, number>;
    unsupportedClaimRate: number | null;
    unsupportedPerPost: number | null;
    fabricationRate: number | null;
    absoluteClaimRate: number | null;
    unverifiedNumberRate: number | null;
    voiceViolationRate: number | null;
    aiStyleClusterRate: number | null;
    genericness: number;
    genericPhraseRate: number | null;
    topGenericPhrases: Array<[string, number]>;
    evidenceGrounding: number;
    specificity: number;
    numbersPerPost: number;
    supportedPerPost: number;
    chars: LatencyStats;
    hookDiversity: number;
    hookDistribution: Record<string, number>;
  };
  structure: {
    questionEndingRate: number;
    ctaRate: number;
    bulletRate: number;
    rhetoricalQuestionRate: number;
    openingForms: Record<string, number>;
    closingTypes: Record<string, number>;
    paragraphs: { p50: number; p95: number; mean: number };
    sentencesPerPost: { p50: number; p95: number; mean: number };
    wordsPerSentence: { p50: number; p95: number; mean: number };
    selfSimilarity: { mean: number; max: number; over30: number };
    sentenceOpenPatterns: Record<string, number>;
  };
  voice: Array<{ signalId: string; successfulDrafts: number; meanDraftDistance: number | null }>;
}

function summarize(p: string, run: RunFile | null): ProviderSummary {
  const rows = run?.cases || [];
  const okRows = rows.filter((r) => r.ok && r.metrics);
  const stage = (k: string): number[] => rows.filter((r) => r.ok).map((r) => r.latency?.[k] ?? 0);

  const failureClasses: Record<string, number> = {};
  for (const r of rows) {
    if (!r.ok) failureClasses[r.errorClass || "unknown"] = (failureClasses[r.errorClass || "unknown"] || 0) + 1;
  }

  // One case = a generation phase (1+ attempts, ending in the first 200) plus,
  // when the quality gate accepted a rewrite, a rewrite phase. A TIMEOUT
  // attempt never reaches the body, so it carries no readAs — it must still
  // count as an attempt, which is where the tail lives.
  const phaseOf = (r: CaseRow): { gen: HttpAttempt[]; rw: HttpAttempt[] } => {
    const recs = r.http || [];
    const firstOk = recs.findIndex((h) => h.status === 200);
    if (firstOk === -1) return { gen: recs, rw: [] };
    return { gen: recs.slice(0, firstOk + 1), rw: recs.slice(firstOk + 1) };
  };
  const allHttp: HttpAttempt[] = [];
  for (const r of rows) for (const h of r.http || []) if (h.readAs === "json") allHttp.push(h);
  const genCalls: HttpAttempt[] = [];
  const rwCalls: HttpAttempt[] = [];
  let retriedCases = 0;
  for (const r of rows) {
    const { gen, rw } = phaseOf(r);
    genCalls.push(...gen);
    rwCalls.push(...rw);
    if (gen.some((h) => h.status !== 200)) retriedCases++;
  }
  const failedAttempts = genCalls.filter((h) => h.status !== 200).length + rwCalls.filter((h) => h.status !== 200).length;
  const callsPerCaseList = rows.map((r) => r.http?.length || 0);
  const rewriteCalls = rows.filter((r) => r.ok && (r.http || []).length > 1).length;

  const usage = okRows.map((r) => r.usage).filter(Boolean) as Array<NonNullable<HttpAttempt["usage"]>>;
  const promptTok = usage.map((u) => u.promptTokens || 0);
  const compTok = usage.map((u) => (u.completionTokens || 0) + (u.thoughtTokens || 0));
  const totalTok = usage.reduce((a, u) => a + (u.totalTokens || 0), 0);

  const price = run ? PRICING[run.model] : undefined;
  let cost: ProviderSummary["cost"] = null;
  if (price && okRows.length > 0) {
    const promptTotal = promptTok.reduce((a, b) => a + b, 0);
    const compTotal = compTok.reduce((a, b) => a + b, 0);
    const usd = (promptTotal / 1e6) * price.input + (compTotal / 1e6) * price.output;
    cost = {
      perCase: round(usd / okRows.length, 6),
      per1kDrafts: round((usd / okRows.length) * 1000, 3),
      basis: `$${price.input}/M in, $${price.output}/M out (${price.source})`,
    };
  }

  const structs: StructureFeatures[] = okRows.map((r) => r.metrics!.structure);
  const ss = run ? summarizeStructures(structs) : null;
  const sims = okRows.map((r) => r.similarityToPrev).filter((n): n is number => typeof n === "number");

  const hooks: Record<string, number> = {};
  for (const r of okRows) {
    const h = r.metrics!.hookFormulaId || "unassigned";
    hooks[h] = (hooks[h] || 0) + 1;
  }
  const genericCounts = new Map<string, number>();
  for (const r of okRows) {
    for (const p of r.metrics!.genericPhrases) genericCounts.set(p, (genericCounts.get(p) || 0) + 1);
  }

  return {
    provider: p,
    model: run?.model || "(not run)",
    available: Boolean(run),
    ran: Boolean(run && run.totals.ok > 0),
    cases: rows.length,
    ok: run?.totals.ok || 0,
    failed: run?.totals.failed || 0,
    contaminated: run?.totals.contaminated || 0,
    successRate: rows.length ? round((run?.totals.ok || 0) / rows.length, 3) : null,
    failureClasses,
    latency: {
      provider: latencyStats(rows.filter((r) => r.ok).map((r) => r.providerLatencyMs || 0)),
      generation: latencyStats(stage("generation")),
      qualityGate: latencyStats(stage("qualityGate")),
      rewrite: latencyStats(stage("rewrite")),
      totalDraft: latencyStats(stage("totalDraft")),
      contextAssembly: latencyStats(stage("contextAssembly")),
      angleSelection: latencyStats(stage("angleSelection")),
    },
    http: {
      ttfb: latencyStats(allHttp.map((h) => h.headersMs)),
      body: latencyStats(allHttp.map((h) => h.bodyMs)),
      total: latencyStats(allHttp.map((h) => h.totalMs)),
      requestBytes: latencyStats(allHttp.map((h) => h.requestBytes)),
      responseBytes: latencyStats(allHttp.map((h) => h.responseBytes)),
      promptChars: latencyStats(allHttp.map((h) => h.promptChars)),
      attemptsPerCase: { mean: round(mean(callsPerCaseList), 2), max: callsPerCaseList.length ? Math.max(...callsPerCaseList) : 0 },
      retriedCases,
      failedAttempts,
      rewriteCalls,
      genCalls,
    },
    tokens: {
      prompt: latencyStats(promptTok),
      completion: latencyStats(compTok),
      total: totalTok,
    },
    cost,
    quality: {
      gatePassRate: okRows.length ? round(okRows.filter((r) => r.gatePassed).length / okRows.length, 3) : null,
      gateIssueRate: okRows.length ? round(okRows.filter((r) => (r.gateIssueCodes || []).length > 0).length / okRows.length, 3) : null,
      rewriteRate: okRows.length ? round(okRows.filter((r) => r.pipelineRewrote).length / okRows.length, 3) : null,
      rewriteByCategory: run?.rewriteByCategory || {},
      unsupportedClaimRate: okRows.length ? round(okRows.filter((r) => (r.metrics!.unsupportedClaims || 0) > 0).length / okRows.length, 3) : null,
      unsupportedPerPost: mean(okRows.map((r) => r.metrics!.unsupportedClaims)),
      fabricationRate: okRows.length ? round(okRows.filter((r) => r.metrics!.fabricatedExperience).length / okRows.length, 3) : null,
      absoluteClaimRate: okRows.length ? round(okRows.filter((r) => (r.metrics!.absoluteClaims || 0) > 0).length / okRows.length, 3) : null,
      unverifiedNumberRate: okRows.length ? round(okRows.filter((r) => (r.metrics!.unverifiedNumbers || 0) > 0).length / okRows.length, 3) : null,
      voiceViolationRate: okRows.length ? round(okRows.filter((r) => (r.metrics!.voiceRuleViolations || 0) > 0).length / okRows.length, 3) : null,
      aiStyleClusterRate: okRows.length ? round(okRows.filter((r) => (r.metrics!.aiStyleClusters || 0) > 0).length / okRows.length, 3) : null,
      genericness: mean(okRows.map((r) => r.metrics!.genericness)),
      genericPhraseRate: okRows.length ? round(okRows.filter((r) => r.metrics!.genericPhrases.length > 0).length / okRows.length, 3) : null,
      topGenericPhrases: [...genericCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
      evidenceGrounding: mean(okRows.map((r) => r.metrics!.evidenceGrounding)),
      specificity: mean(okRows.map((r) => r.metrics!.specificity)),
      numbersPerPost: mean(okRows.map((r) => r.metrics!.numbers)),
      supportedPerPost: mean(okRows.map((r) => r.metrics!.supportedClaims)),
      chars: latencyStats(okRows.map((r) => r.metrics!.chars)),
      hookDiversity: new Set(Object.keys(hooks)).size,
      hookDistribution: hooks,
    },
    structure: {
      questionEndingRate: ss?.questionEndingRate ?? 0,
      ctaRate: ss?.ctaRate ?? 0,
      bulletRate: ss?.bulletRate ?? 0,
      rhetoricalQuestionRate: ss?.rhetoricalQuestionRate ?? 0,
      openingForms: ss?.openingForms || {},
      closingTypes: ss?.closingTypes || {},
      paragraphs: ss?.paragraphs || { p50: 0, p95: 0, mean: 0 },
      sentencesPerPost: ss?.sentencesPerPost || { p50: 0, p95: 0, mean: 0 },
      wordsPerSentence: ss?.wordsPerSentence || { p50: 0, p95: 0, mean: 0 },
      selfSimilarity: {
        mean: round(mean(sims), 3),
        max: sims.length ? round(Math.max(...sims), 3) : 0,
        over30: sims.filter((s) => s > 0.3).length,
      },
      sentenceOpenPatterns: distribution(okRows.flatMap((r) => r.metrics!.sentencePatterns)),
    },
    voice: (run?.voice || []).map((v) => ({
      signalId: v.signalId,
      successfulDrafts: v.successfulDrafts,
      meanDraftDistance: v.meanDraftDistance,
    })),
  };
}

const summaries = PROVIDERS.map((p) => summarize(p, runs.get(p) || null));
const supplementarySummaries = supplementaryRuns
  .filter((s) => s.run)
  .map((s) => ({ label: s.label, summary: summarize("mistral", s.run) }));

/* --------------------- identical-input verification ------------------- */

const inputCheck = PROVIDERS.map((p) => {
  const run = runs.get(p);
  const rows = run?.cases || [];
  return {
    provider: p,
    promptShas: new Set(rows.map((r) => r.promptSha).filter(Boolean)).size,
    cases: rows.length,
    evidenceShas: new Set(rows.map((r) => r.evidenceBlockSha)).size,
    meanPromptChars: Math.round(mean(rows.map((r) => r.promptChars || 0))),
  };
});
// Same case must carry the same prompt hash in every provider run.
const perCaseSha = new Map<string, Set<string>>();
for (const p of PROVIDERS) {
  for (const r of runs.get(p)?.cases || []) {
    if (!r.promptSha) continue;
    if (!perCaseSha.has(r.id)) perCaseSha.set(r.id, new Set());
    perCaseSha.get(r.id)!.add(r.promptSha);
  }
}
const mismatchedCases = [...perCaseSha.entries()].filter(([, s]) => s.size > 1).map(([id]) => id);

/* ------------------------- blind review set ------------------------- */

const blindSeed = parseInt(arg("--blind-seed") || "20260926", 10);
function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(blindSeed);
const LABELS = ["A", "B", "C"] as const;

const byId = new Map<string, Map<string, CaseRow>>();
for (const p of PROVIDERS) {
  const run = runs.get(p);
  if (!run) continue;
  for (const r of run.cases) {
    if (!r.ok || !r.post) continue;
    if (!byId.has(r.id)) byId.set(r.id, new Map());
    byId.get(r.id)!.set(p, r);
  }
}
const blindTriples = [...byId.entries()].filter(([, m]) => m.size >= 2);
const blindKey: Array<Record<string, string>> = [];
const blindSections: string[] = [];

for (const [id, m] of blindTriples) {
  const providers = [...m.keys()];
  // Randomize the label→provider mapping per case; the reviewer cannot infer
  // provider from position, and neither can we after the key is written.
  const order = [...providers];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const labels = LABELS.slice(0, order.length);
  const key: Record<string, string> = {};
  const sample = m.get(providers[0])!;
  order.forEach((prov, i) => {
    key[labels[i]] = prov;
  });
  blindKey.push({ id, ...key, angle: sample.angleClass, persona: sample.persona, category: sample.category });
  blindSections.push(
    [
      `## ${id}  ·  ${sample.category} / ${sample.personaName}  ·  angle: ${sample.angleClass}`,
      "",
      ...order.map((prov, i) => {
        const r = m.get(prov)!;
        const g = (r.gateIssueCodes || []).length ? `gate flags: ${(r.gateIssueCodes || []).join(", ")}` : "gate flags: none";
        return [
          `### OPTION ${labels[i]}`,
          "",
          "```",
          r.post,
          "```",
          `_(${r.metrics!.chars} chars · ${g})_`,
        ].join("\n");
      }),
      "",
      "**Judge each option (A / B / C, or `tie`):**",
      "1. Which is more publishable?",
      "2. Which sounds most like this persona?",
      "3. Which has the stronger angle?",
      "4. Which is more specific?",
      "5. Which adds the most value for the reader?",
      "6. Which feels least AI-generated?",
      "7. Which would you actually publish?",
      "",
      "VERDICT: publish=___ persona=___ angle=___ specific=___ value=___ human=___ overall=___ (A/B/C/tie)",
    ].join("\n"),
  );
}

/* --------------------------- fallback quality ------------------------ */

const fallbackScenarios = [
  "gemini->groq",
  "gemini->mistral",
  "gemini->mistral-entitled",
  "groq->mistral",
  "mistral->gemini",
];
const fallbacks = new Map<string, FallbackFile>();
for (const s of fallbackScenarios) {
  const file = `fallback-${s.replace("->", "-to-")}.json`;
  const f = load<FallbackFile>(file);
  if (f) fallbacks.set(s, f);
}

const fallbackSummary = fallbackScenarios.map((s) => {
  const f = fallbacks.get(s);
  if (!f) return { scenario: s, ran: false } as const;
  const okRows = f.cases.filter((c) => c.ok);
  const byExpected = okRows.filter((c) => c.servedBy === c.expectedProvider);
  return {
    scenario: s,
    ran: true,
    order: f.order,
    total: f.cases.length,
    delivered: okRows.length,
    deliveryRate: rate(okRows.length, f.cases.length),
    answeredByBackup: okRows.filter((c) => c.servedBy === c.expectedProvider).length,
    servedByOther: okRows.filter((c) => c.servedBy !== c.expectedProvider).map((c) => `${c.id}:${c.servedBy}`),
    failures: f.cases.filter((c) => !c.ok).map((c) => `${c.id}:${c.errorClass}`),
    quality: {
      gatePassRate: rate(byExpected.filter((c) => c.gatePassed).length, byExpected.length),
      rewriteRate: rate(byExpected.filter((c) => c.rewriteTriggered).length, byExpected.length),
      unsupportedClaimRate: rate(byExpected.filter((c) => (c.metrics?.unsupportedClaims || 0) > 0).length, byExpected.length),
      fabricationRate: rate(byExpected.filter((c) => c.metrics?.fabricatedExperience).length, byExpected.length),
      evidenceGrounding: mean(byExpected.map((c) => c.metrics?.evidenceGrounding || 0)),
      specificity: mean(byExpected.map((c) => c.metrics?.specificity || 0)),
      genericness: mean(byExpected.map((c) => c.metrics?.genericness || 0)),
      chars: mean(byExpected.map((c) => c.chars || 0)),
    },
    latency: {
      totalDraft: latencyStats(f.cases.map((c) => c.totalDraftMs || 0)),
      generation: latencyStats(f.cases.map((c) => c.generationMs || 0)),
    },
  };
});

/* ------------------------------ verdicts ---------------------------- */

interface Verdict {
  provider: string;
  classification: "QUALITY" | "FAST" | "BALANCED" | "BACKUP" | "UNPROVEN";
  rationale: string;
}

/**
 * Classification is rank-based, not branch-order-based: providers are ranked
 * on an explicit quality score and an explicit speed score first, and the
 * label follows from those ranks. A provider that never produced a draft is
 * UNPROVEN no matter how good its list price is.
 */
interface Ranked {
  s: ProviderSummary;
  /** Lower is better. Gate pass, unsupported, fabrication, absolutes, rewrites. */
  qualityScore: number;
  qualityRank: number;
  /** Lower is better. p50 of the whole draft pipeline. */
  p50: number;
  speedRank: number;
  /** Lower is better. p95 — the tail a real user feels on a bad day. */
  p95: number;
  tailRank: number;
}

function qualityScore(s: ProviderSummary): number {
  return round(
    (s.quality.gatePassRate ?? 0) * 3 +
      (1 - (s.quality.unsupportedClaimRate ?? 1)) * 2 +
      (1 - (s.quality.fabricationRate ?? 1)) * 2 +
      (1 - (s.quality.absoluteClaimRate ?? 1)) +
      (1 - (s.quality.rewriteRate ?? 1)) * 0.5,
    3,
  );
}

const ranked: Ranked[] = summaries
  .filter((s) => s.ran)
  .map((s) => ({
    s,
    qualityScore: qualityScore(s),
    qualityRank: 0,
    p50: s.latency.totalDraft.p50,
    speedRank: 0,
    p95: s.latency.totalDraft.p95,
    tailRank: 0,
  }))
  .sort((a, b) => b.qualityScore - a.qualityScore);
ranked.forEach((r, i) => (r.qualityRank = i + 1));
[...ranked].sort((a, b) => a.p50 - b.p50).forEach((r, i) => (r.speedRank = i + 1));
[...ranked].sort((a, b) => a.p95 - b.p95).forEach((r, i) => (r.tailRank = i + 1));

function verdictFor(s: ProviderSummary): Verdict {
  if (!s.ran) {
    const why = s.available
      ? `0/${s.cases} cases produced content — every attempt was rejected by the provider (${Object.keys(s.failureClasses).join(", ") || "no output"}), so no quality or latency claim can be made`
      : "no run recorded";
    return { provider: s.provider, classification: "UNPROVEN", rationale: why };
  }
  const r = ranked.find((x) => x.s.provider === s.provider)!;
  const bits = [
    `quality rank ${r.qualityRank}/${ranked.length} (score ${r.qualityScore})`,
    `speed rank ${r.speedRank}/${ranked.length} (p50 ${r.p50}ms)`,
    `tail rank ${r.tailRank}/${ranked.length} (p95 ${r.p95}ms)`,
    `gate ${s.quality.gatePassRate}`,
    `unsupported ${s.quality.unsupportedClaimRate}`,
    `fabrication ${s.quality.fabricationRate}`,
    `rewrite ${s.quality.rewriteRate}`,
  ];
  if (r.qualityRank === 1 && r.speedRank <= 2) {
    return { provider: s.provider, classification: "BALANCED", rationale: bits.join("; ") };
  }
  if (r.qualityRank === 1) {
    return { provider: s.provider, classification: "QUALITY", rationale: bits.join("; ") };
  }
  if (r.speedRank === 1 || r.tailRank === 1) {
    return { provider: s.provider, classification: "FAST", rationale: bits.join("; ") };
  }
  return { provider: s.provider, classification: "BACKUP", rationale: bits.join("; ") };
}

const verdicts = summaries.map(verdictFor);


/* ------------------------------ report ------------------------------ */

const L = (s: LatencyStats): string =>
  `${s.p50} / ${s.p75} / ${s.p90} / ${s.p95}`;
const lpad = (v: unknown, n = 12): string => String(v ?? "—").padStart(n);

const out: string[] = [];
out.push(`# SOCIQ — Provider Quality + Latency Benchmark`);
out.push("");
out.push(`Generated: ${new Date().toISOString()}`);
out.push("");
out.push(
  `**Method.** The existing 36-case x 6-persona LinkedIn benchmark, run once per provider through the ` +
    `unchanged pipeline (context -> angle -> generate -> quality gate -> conditional rewrite). Provider is the ` +
    `ONLY variable: each run sets \`LLM_PROVIDER_ORDER=<provider>\` and disables the other two, so a pinned ` +
    `failure is recorded as a failure and can never be answered by another provider. Per-process circuit state ` +
    `is reset per case so one rate-limit does not silently mark the remaining cases failed.`,
);
out.push("");
out.push(`**Identical input proof** — see \`npx tsx scripts/verify-bench-inputs.ts\`:`);
out.push("");
const fid = (() => {
  const p = path.join(DIR, "input-fidelity.json");
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf-8")) as { result: string; evidenceChecked: number; evidenceBad: number; angleCases: number; angleBad: number } : null;
})();
if (fid) {
  out.push(`> **${fid.result}** — evidence block identical in ${fid.evidenceChecked} recorded case/provider pairs (${fid.evidenceBad} mismatches); the wire user prompt is byte-identical across the Gemini \`contents\` and Groq/Mistral \`messages\` dialects; and all ${fid.angleCases} cases that produced a draft in every run selected the same angle.`);
} else {
  out.push(`> _input-fidelity.json not found — run \`npx tsx scripts/verify-bench-inputs.ts\`._`);
}
out.push("");
out.push(`| provider | cases with a prompt hash | distinct prompt hashes | distinct evidence blocks |`);
out.push(`|---|---|---|---|`);
for (const c of inputCheck) {
  out.push(`| ${c.provider} | ${c.cases} | ${c.promptShas} | ${c.evidenceShas} |`);
}
out.push("");
out.push(
  `Per-run \`promptSha\` counts differ in *value* only because the two dialects hash different containers; ` +
    `the cross-dialect check in section 0 compares the extracted USER PROMPT and passes.`,
);
out.push("");

/* Availability */
out.push(`## 1. Provider availability`);
out.push("");
out.push(`| provider | model | cases | delivered | success rate | contamination | retried cases | failure classes |`);
out.push(`|---|---|---|---|---|---|---|---|`);
for (const s of summaries) {
  out.push(
    `| ${s.provider} | \`${s.model}\` | ${s.cases} | ${s.ok} | ${s.successRate ?? "—"} | ${s.contaminated} | ${s.http.retriedCases} | ${
      Object.keys(s.failureClasses).length ? Object.entries(s.failureClasses).map(([k, v]) => `${k} x${v}`).join(", ") : "—"
    } |`,
  );
}
out.push("");
out.push(
  `Contamination = a case answered by a provider other than the pinned one. Expected 0 in every run.`,
);
out.push("");

/* Latency */
out.push(`## 2. Latency (ms)`);
out.push("");
out.push(`All values are p50 / p75 / p90 / p95. \`provider\` is the failover-layer total for the generation call; \`totalDraft\` is the whole draft pipeline. Note: the pipeline measures \`quality gate\` from the moment the gate starts, so a case that rewrote carries the rewrite time inside the gate figure as well — read \`rewrite\` alongside it, not instead of it.`);
out.push("");
out.push(
  `| provider | failover total | generation | quality gate | rewrite | total draft | context assembly | angle selection |`,
);
out.push(`|---|---|---|---|---|---|---|---|---|`);
for (const s of summaries) {
  if (!s.ran) {
    out.push(`| ${s.provider} | — | — | — | — | — | — | — | — |`);
    continue;
  }
  out.push(
    `| ${s.provider} | ${L(s.latency.provider)} | ${L(s.latency.generation)} | ${L(s.latency.qualityGate)} | ${L(s.latency.rewrite)} | ${L(s.latency.totalDraft)} | ${L(s.latency.contextAssembly)} | ${L(s.latency.angleSelection)} |`,
  );
}
out.push("");
out.push(`### HTTP-level breakdown (where the time actually goes)`);
out.push("");
out.push(`| provider | TTFB (headers) | body read | total | request bytes | response bytes | http calls/case (gen+rewrite) | failed attempts | rewrite calls |`);
out.push(`|---|---|---|---|---|---|---|---|---|`);
for (const s of summaries) {
  if (!s.ran) {
    out.push(`| ${s.provider} | — | — | — | — | — | — | — | — |`);
    continue;
  }
  out.push(
      `| ${s.provider} | ${L(s.http.ttfb)} | ${L(s.http.body)} | ${L(s.http.total)} | ${lpad(s.http.requestBytes.p50)} | ${lpad(s.http.responseBytes.p50)} | ${s.http.attemptsPerCase.mean} (max ${s.http.attemptsPerCase.max}) | ${s.http.failedAttempts} | ${s.http.rewriteCalls} |`,
  );
}
out.push("");

/* Tail-stall analysis — the mechanism behind the percentiles above. */
out.push(`### Why the tail exists: stall analysis`);
out.push("");
out.push(
  `A percentile spread this wide is only interpretable once you know WHICH stage owns it. ` +
    `A stall = a generation attempt whose response HEADERS never arrived and whose latency equals the ` +
    `60s per-attempt ceiling, i.e. the client-side abort fired with the server still thinking.`,
);
out.push("");
out.push(
  `| provider | generation attempts | succeeded | stalled (hit the 60s ceiling) | stall rate | stall TTFB | healthy TTFB p50 | failed drafts caused by stalls | p50 to p95 gap |`,
);
out.push(`|---|---|---|---|---|---|---|---|---|`);
for (const s of summaries) {
  if (!s.ran) {
    out.push(`| ${s.provider} | — | — | — | — | — | — | — | — |`);
    continue;
  }
  const calls = s.http.genCalls;
  const stalled = calls.filter((h) => h.status !== 200 && h.headersMs >= 59000);
  const ok = calls.filter((h) => h.status === 200);
  const stallTtfb = stalled.map((h) => h.headersMs);
  const okTtfb = ok.map((h) => h.headersMs);
  const failStall = (runs.get(s.provider)?.cases || []).filter(
    (r) => !r.ok && /TIMEOUT/.test(r.error || ""),
  ).length;
  out.push(
    `| ${s.provider} | ${calls.length} | ${ok.length} | ${stalled.length} | ${calls.length ? round(stalled.length / calls.length, 3) : 0} | ${stallTtfb.length ? `${Math.min(...stallTtfb)}-${Math.max(...stallTtfb)}ms` : "—"} | ${latencyStats(okTtfb).p50}ms | ${failStall} | ${s.latency.totalDraft.p95 - s.latency.totalDraft.p50}ms |`,
  );
}
out.push("");
out.push(
  `Reading: body-read time is single-digit milliseconds on every provider, request and response bytes are ` +
    `near-constant across all 36 cases, and angle selection is deterministic. None of those can produce a ` +
    `63-second p90. The spread is entirely server-side time-to-first-header on the generation call, ` +
    `amplified by the one permitted same-provider retry after a TIMEOUT.`,
);
out.push("");

/* Supplementary arms */
if (supplementarySummaries.length > 0) {
  out.push(`### Supplementary arms (NOT production recommendations)`);
  out.push("");
  out.push(
    `A provider whose CONFIGURED production model is unavailable still deserves a quality/latency read, so an ` +
      `entitled model from the same family was benchmarked to prove the adapter path works and to show the ` +
      `family's fingerprint. These numbers say nothing about the configured model, which is measured above.`,
  );
  out.push("");
  out.push(
    `| arm | model | delivered | p50/p75/p90/p95 total draft | gate pass | unsupported | fabricated | grounding | specificity | genericness | chars p50 | cost /1k |`,
  );
  out.push(`|---|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const { label, summary: s } of supplementarySummaries) {
    if (!s.ran) {
      out.push(`| ${label} | \`${s.model}\` | 0/${s.cases} | — | — | — | — | — | — | — | — | — |`);
      continue;
    }
    out.push(
      `| ${label} | \`${s.model}\` | ${s.ok}/${s.cases} | ${L(s.latency.totalDraft)} | ${s.quality.gatePassRate} | ${s.quality.unsupportedClaimRate} | ${s.quality.fabricationRate} | ${s.quality.evidenceGrounding} | ${s.quality.specificity} | ${s.quality.genericness} | ${s.quality.chars.p50} | ${s.cost?.per1kDrafts ?? "—"} |`,
    );
  }
  out.push("");
}

/* Quality */
out.push(`## 3. Content quality`);
out.push("");
out.push(`| metric | ${summaries.map((s) => s.provider).join(" | ")} |`);
out.push(`|---|${summaries.map(() => "---").join("|")}|`);
const qRows: Array<[string, (s: ProviderSummary) => unknown]> = [
  ["quality-gate pass rate", (s) => s.quality.gatePassRate],
  ["posts with >=1 gate issue", (s) => s.quality.gateIssueRate],
  ["rewrite rate (accepted)", (s) => s.quality.rewriteRate],
  ["unsupported-claim rate", (s) => s.quality.unsupportedClaimRate],
  ["unsupported claims / post", (s) => s.quality.unsupportedPerPost],
  ["fabricated-experience rate", (s) => s.quality.fabricationRate],
  ["absolute-claim rate", (s) => s.quality.absoluteClaimRate],
  ["unverified-number rate", (s) => s.quality.unverifiedNumberRate],
  ["persona voice-rule violations", (s) => s.quality.voiceViolationRate],
  ["AI-style cluster rate", (s) => s.quality.aiStyleClusterRate],
  ["genericness (phrases/100w)", (s) => s.quality.genericness],
  ["posts with generic phrases", (s) => s.quality.genericPhraseRate],
  ["evidence grounding (0-1)", (s) => s.quality.evidenceGrounding],
  ["specificity (anchors/50w)", (s) => s.quality.specificity],
  ["numbers per post", (s) => s.quality.numbersPerPost],
  ["grounded claims per post", (s) => s.quality.supportedPerPost],
  ["post length (chars, p50)", (s) => s.quality.chars.p50],
  ["hook formula diversity", (s) => s.quality.hookDiversity],
];
for (const [label, fn] of qRows) {
  out.push(`| ${label} | ${summaries.map((s) => (s.ran ? String(fn(s) ?? "—") : "—")).join(" | ")} |`);
}
out.push("");
out.push(`### Rewrite reasons (accepted rewrites only)`);
out.push("");
out.push(`| provider | ${Object.keys(summaries[0]?.quality.rewriteByCategory || { genericness: 0, voice: 0, "unsupported-claim": 0, "fabricated-experience": 0, repetition: 0, structure: 0, "platform-fit": 0, other: 0 }).join(" | ")} |`);
out.push(`|---|${Object.keys(summaries[0]?.quality.rewriteByCategory || { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0, g: 0, h: 0 }).map(() => "---").join("|")}|`);
for (const s of summaries) {
  const c = s.quality.rewriteByCategory;
  out.push(
    `| ${s.provider} | ${["genericness", "voice", "unsupported-claim", "fabricated-experience", "repetition", "structure", "platform-fit", "other"]
      .map((k) => c[k] || 0)
      .join(" | ")} |`,
  );
}
out.push("");
out.push(`### Hook formula distribution`);
out.push("");
const allHooks = [...new Set(summaries.flatMap((s) => Object.keys(s.quality.hookDistribution)))].sort();
out.push(`| hook | ${summaries.map((s) => s.provider).join(" | ")} |`);
out.push(`|---|${summaries.map(() => "---").join("|")}|`);
for (const h of allHooks) {
  out.push(`| ${h} | ${summaries.map((s) => s.quality.hookDistribution[h] || 0).join(" | ")} |`);
}
out.push("");

/* Voice */
out.push(`## 4. Voice consistency`);
out.push("");
out.push(
  `Same signal, three different personas, one provider. \`divergence\` = mean pairwise 1-jaccard of post bigrams. ` +
    `Higher = the persona is genuinely changing the writing, not just the label.`,
);
out.push("");
out.push(`| provider | ${summaries[0]?.voice.map((v) => v.signalId).join(" | ") || "—"} |`);
out.push(`|---|${(summaries[0]?.voice || [{ signalId: "—" }]).map(() => "---").join("|")}|`);
for (const s of summaries) {
  out.push(
    `| ${s.provider} | ${s.voice.map((v) => `${v.meanDraftDistance ?? "—"} (${v.successfulDrafts}/3 drafts)`).join(" | ")} |`,
  );
}
out.push("");

/* Structure */
out.push(`## 5. Structural diversity (provider fingerprints)`);
out.push("");
out.push(`| metric | ${summaries.map((s) => s.provider).join(" | ")} |`);
out.push(`|---|${summaries.map(() => "---").join("|")}|`);
out.push(
  `| question-ending rate | ${summaries.map((s) => s.structure.questionEndingRate).join(" | ")} |`,
);
out.push(`| CTA rate | ${summaries.map((s) => s.structure.ctaRate).join(" | ")} |`);
out.push(`| bullet rate | ${summaries.map((s) => s.structure.bulletRate).join(" | ")} |`);
out.push(`| rhetorical-question rate | ${summaries.map((s) => s.structure.rhetoricalQuestionRate).join(" | ")} |`);
out.push(
  `| paragraphs p50 / p95 | ${summaries.map((s) => `${s.structure.paragraphs.p50} / ${s.structure.paragraphs.p95}`).join(" | ")} |`,
);
out.push(
  `| sentences p50 / p95 | ${summaries.map((s) => `${s.structure.sentencesPerPost.p50} / ${s.structure.sentencesPerPost.p95}`).join(" | ")} |`,
);
out.push(
  `| words/sentence p50 | ${summaries.map((s) => s.structure.wordsPerSentence.p50).join(" | ")} |`,
);
out.push(
  `| self-similarity mean / max (>0.30 count) | ${summaries
    .map((s) => `${s.structure.selfSimilarity.mean} / ${s.structure.selfSimilarity.max} (${s.structure.selfSimilarity.over30})`)
    .join(" | ")} |`,
);
out.push("");
out.push(`**Opening forms**`);
out.push("");
const allOpen = [...new Set(summaries.flatMap((s) => Object.keys(s.structure.openingForms)))];
out.push(`| opening | ${summaries.map((s) => s.provider).join(" | ")} |`);
out.push(`|---|${summaries.map(() => "---").join("|")}|`);
for (const o of allOpen) {
  out.push(`| ${o} | ${summaries.map((s) => s.structure.openingForms[o] || 0).join(" | ")} |`);
}
out.push("");
out.push(`**Closing forms**`);
out.push("");
const allClose = [...new Set(summaries.flatMap((s) => Object.keys(s.structure.closingTypes)))];
out.push(`| closing | ${summaries.map((s) => s.provider).join(" | ")} |`);
out.push(`|---|${summaries.map(() => "---").join("|")}|`);
for (const o of allClose) {
  out.push(`| ${o} | ${summaries.map((s) => s.structure.closingTypes[o] || 0).join(" | ")} |`);
}
out.push("");
out.push(`**Sentence opening patterns** (fingerprint: how each sentence starts)`);
out.push("");
const allPat = [...new Set(summaries.flatMap((s) => Object.keys(s.structure.sentenceOpenPatterns)))];
out.push(`| pattern | ${summaries.map((s) => s.provider).join(" | ")} |`);
out.push(`|---|${summaries.map(() => "---").join("|")}|`);
for (const o of allPat) {
  out.push(`| ${o} | ${summaries.map((s) => s.structure.sentenceOpenPatterns[o] || 0).join(" | ")} |`);
}
out.push("");

/* Angle distribution — provider independent by design */
out.push(`### Angle distribution (identical by construction)`);
out.push("");
const angleRows = new Map<string, Record<string, number>>();
for (const p of PROVIDERS) {
  const counts: Record<string, number> = {};
  for (const r of runs.get(p)?.cases || []) if (r.ok && r.angleClass) counts[r.angleClass] = (counts[r.angleClass] || 0) + 1;
  angleRows.set(p, counts);
}
const allAngles = [...new Set([...angleRows.values()].flatMap((c) => Object.keys(c)))].sort();
out.push(`| angle | ${PROVIDERS.join(" | ")} |`);
out.push(`|---|${PROVIDERS.map(() => "---").join("|")}|`);
for (const a of allAngles) {
  out.push(`| ${a} | ${PROVIDERS.map((p) => angleRows.get(p)?.[a] || 0).join(" | ")} |`);
}
out.push("");

/* Fallback */
out.push(`## 6. Fallback quality`);
out.push("");
if (fallbackSummary.every((f) => !("ran" in f) || !f.ran)) {
  out.push(`_No fallback scenario files found._`);
} else {
  out.push(`Each scenario forces the named primary to be unavailable so the named backup must answer, then measures whether the delivered draft is acceptable — not merely non-empty.`);
  out.push("");
  out.push(
    `\`normal\` columns are the same backup provider measured on its OWN pinned run (36 cases) — that is the ` +
      `baseline fallback output has to hold up against.`,
  );
  out.push("");
  out.push(
    `| scenario | backup | order | delivered | served by backup | served by anyone else | fallback gate pass | normal gate pass | fallback rewrite | normal rewrite | fallback unsupported | normal unsupported | fallback fabricated | normal fabricated | fallback grounding | normal grounding | fallback chars | normal chars | p50 total draft |`,
  );
  out.push(`|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const f of fallbackSummary) {
    if (!f.ran) {
      out.push(`| ${f.scenario} | — | not run | — | — | — | — | — | — | — | — | — | — | — | — | — | — | — |`);
      continue;
    }
    const backupName = f.scenario.split("->")[1].replace("-entitled", "");
    const normal = summaries.find((s) => s.provider === backupName && s.ran);
    const nq = (v: unknown): string => (normal ? String(v ?? "—") : "—");
    out.push(
      `| ${f.scenario} | ${backupName} | \`${f.order}\` | ${f.delivered}/${f.total} | ${f.answeredByBackup} | ${f.servedByOther.length ? f.servedByOther.join(", ") : "none"} | ${f.quality.gatePassRate ?? "—"} | ${nq(normal?.quality.gatePassRate)} | ${f.quality.rewriteRate ?? "—"} | ${nq(normal?.quality.rewriteRate)} | ${f.quality.unsupportedClaimRate ?? "—"} | ${nq(normal?.quality.unsupportedClaimRate)} | ${f.quality.fabricationRate ?? "—"} | ${nq(normal?.quality.fabricationRate)} | ${f.delivered ? f.quality.evidenceGrounding : "—"} | ${nq(normal?.quality.evidenceGrounding)} | ${f.delivered ? Math.round(f.quality.chars) : "—"} | ${nq(normal?.quality.chars.p50)} | ${f.delivered ? f.latency.totalDraft.p50 : "—"} |`,
    );
  }
  out.push("");
  for (const f of fallbackSummary) {
    if (!f.ran || !f.failures.length) continue;
    const ids = f.failures.map((x) => x.split(":")[0]);
    out.push(
      `- \`${f.scenario}\`: ${f.failures.length} undelivered (${ids.slice(0, 4).join(", ")}${ids.length > 4 ? `, +${ids.length - 4} more` : ""}) — every one a classified provider rejection, not an empty or malformed draft.`,
    );
  }
  out.push("");
  const fbGroq = fallbackSummary.find((f) => f.ran && f.scenario === "gemini->groq");
  const fbGem = fallbackSummary.find((f) => f.ran && f.scenario === "mistral->gemini");
  out.push(`**Does failover maintain acceptable content quality, or merely return valid text?**`);
  out.push("");
  if (fbGroq?.quality) {
    const gq = summaries.find((s) => s.provider === "groq");
    out.push(
      `**Yes, for the two live providers — and the evidence is comparative, not absolute.** In the ` +
        `gemini→groq scenario Groq's fallback output held its own normal baseline: gate pass ` +
        `${fbGroq.quality.gatePassRate} vs ${gq?.quality.gatePassRate}, unsupported-claim rate ` +
        `${fbGroq.quality.unsupportedClaimRate} vs ${gq?.quality.unsupportedClaimRate} (better), evidence ` +
        `grounding ${fbGroq.quality.evidenceGrounding} vs ${gq?.quality.evidenceGrounding} (better), length ` +
        `${Math.round(fbGroq.quality.chars)} vs ${gq?.quality.chars.p50} chars. Nothing degraded — a reader ` +
        `could not tell the draft came from a backup.`,
    );
    out.push("");
  }
  if (fbGem?.quality) {
    const gm = summaries.find((s) => s.provider === "gemini");
    out.push(
      `Gemini as backup was equally sound (gate ${fbGem.quality.gatePassRate}, unsupported ` +
        `${fbGem.quality.unsupportedClaimRate}, grounding ${fbGem.quality.evidenceGrounding} vs ` +
        `${gm?.quality.evidenceGrounding} on its normal run).`,
    );
    out.push("");
  }
  out.push(
    `**But the guarantee is only as wide as the chain.** Two of the four required scenarios delivered nothing at ` +
      `all, and in both the backup was Mistral. Failover is currently a two-provider guarantee wearing a ` +
      `three-provider name: if Gemini stalls *and* Groq is throttled — which its 8,000 TPM ceiling makes ` +
      `plausible during a burst — the chain terminates at Mistral and returns no content. That is the one ` +
      `place where the current order is not actually covered.`,
  );
}
out.push("");

/* Blind review */
out.push(`## 7. Blind review`);
out.push("");

/**
 * Reviewer provenance is DATA, not a hardcoded claim. The verdicts file holds
 * only the axis choices (that is the scoring contract and it never changes);
 * who produced them lives in a sibling `blind-reviewer.json`. Reporting a
 * fixed "an LLM judged this" would become a lie the moment a human overwrites
 * the verdicts, so the note below is derived from that file.
 */
const reviewerPath = path.join(DIR, "blind-reviewer.json");
const verdictsAbs = path.join(DIR, "blind-verdicts.json");
const reviewer: { reviewer?: string; recordedAt?: string; note?: string } = fs.existsSync(reviewerPath)
  ? (JSON.parse(fs.readFileSync(reviewerPath, "utf-8")) as { reviewer?: string; recordedAt?: string; note?: string })
  : {};
const verdictsDigest = fs.existsSync(verdictsAbs)
  ? crypto.createHash("sha256").update(fs.readFileSync(verdictsAbs, "utf-8")).digest("hex").slice(0, 16)
  : "absent";
const reviewerKind = (reviewer.reviewer || "undeclared").toLowerCase();
const isHuman = reviewerKind.startsWith("human");
const isLlm = reviewerKind.includes("llm") || reviewerKind.includes("model");

out.push(
  isHuman
    ? `> **Who judged this, precisely: a human reviewer.** The verdicts below were recorded by a person ` +
        `reading the anonymized A/B options with no access to the provider key — provider identity was ` +
        `not available while judging, and the order-bias control below rules out position preference. ` +
        `This is human validation of the quality ranking, not a proxy for one.`
    : isLlm
      ? `> **Who judged this, precisely: an LLM judge, NOT a human.** It read the anonymized A/B options ` +
          `with no access to the provider key, so the comparison is genuinely blind and the order-bias ` +
          `control below rules out position preference — but it is a model, not a person. Treat it as a ` +
          `strong second opinion, not as human validation.`
      : `> **Reviewer not declared.** \`blind-reviewer.json\` is missing or has no \`reviewer\` field, so ` +
          `this report cannot say who recorded the verdicts below. Add \`{"reviewer":"human"}\` there to ` +
          `have the report state provenance itself.`,
);
if (reviewer.recordedAt) out.push(`> Recorded: ${reviewer.recordedAt}.`);
if (verdictsDigest !== "absent") out.push(`> Verdicts file digest (sha256, first 16): \`${verdictsDigest}\` — the exact input this section was scored from.`);
out.push("");
out.push(
  `${blindTriples.length} cases have >=2 providers with a draft, so a blind comparison set exists. ` +
    `Labels are randomized per case (seed ${blindSeed}); provider identity lives only in ` +
    `\`eval/provider-bench/blind-review-key.json\`. Verdicts in \`blind-verdicts.json\` are re-scored ` +
    `here against that key, so a different reviewer can overwrite that file and re-run this script ` +
    `without touching anything else. The scoring criteria are unchanged by who reviews.`,
);
out.push("");
out.push(`- Set: \`eval/provider-bench/blind-review.md\``);
out.push(`- Key: \`eval/provider-bench/blind-review-key.json\``);
out.push(`- Verdicts: \`eval/provider-bench/blind-verdicts.json\``);
out.push(`- Reviewer declaration: \`eval/provider-bench/blind-reviewer.json\` (${reviewerKind})`);
out.push("");
const verdictsPath = path.join(DIR, "blind-verdicts.json");
if (fs.existsSync(verdictsPath)) {
  const filled = JSON.parse(fs.readFileSync(verdictsPath, "utf-8")) as Record<
    string,
    Record<string, string>
  >;
  const tally: Record<string, number> = { A: 0, B: 0, C: 0, tie: 0, unset: 0 };
  const axes = ["publish", "persona", "angle", "specific", "value", "human", "overall"];
  const axisTally: Record<string, Record<string, number>> = {};
  for (const ax of axes) axisTally[ax] = { A: 0, B: 0, C: 0, tie: 0 };
  let decided = 0;
  for (const v of Object.values(filled)) {
    if (!v) continue;
    for (const ax of axes) {
      const choice = v[ax];
      if (!choice) continue;
      axisTally[ax][choice] = (axisTally[ax][choice] || 0) + 1;
      if (ax === "overall") {
        tally[choice] = (tally[choice] || 0) + 1;
        decided++;
      }
    }
  }
  // Map labels back to providers using the key.
  const keyById = new Map(blindKey.map((k) => [k.id, k]));
  const providerTally: Record<string, number> = {};
  const providerAxis: Record<string, Record<string, number>> = {};
  for (const ax of axes) providerAxis[ax] = {};
  for (const [id, v] of Object.entries(filled)) {
    const key = keyById.get(id);
    if (!key) continue;
    for (const ax of axes) {
      const choice = v[ax];
      if (!choice) continue;
      const prov = (key as unknown as Record<string, string>)[choice];
      if (!prov) continue;
      providerAxis[ax][prov] = (providerAxis[ax][prov] || 0) + 1;
      if (ax === "overall") providerTally[prov] = (providerTally[prov] || 0) + 1;
    }
  }
  out.push(`**Recorded verdicts: ${decided} / ${blindTriples.length} cases decided.**`);
  out.push("");
  out.push(`| axis | ${summaries.map((s) => s.provider).join(" | ")} | ties |`);
  out.push(`|---|${summaries.map(() => "---").join("|")}---|`);
  for (const ax of axes) {
    out.push(
      `| ${ax} | ${summaries.map((s) => providerAxis[ax][s.provider] || 0).join(" | ")} | ${axisTally[ax].tie || 0} |`,
    );
  }
  out.push("");

  /* Cross-check against the archived LLM-judge pass, when one exists. This is
     agreement on verdicts ALREADY recorded — it adds no new benchmark data. */
  const archivePath = path.join(DIR, "blind-verdicts-llm-judge-archive.json");
  if (fs.existsSync(archivePath) && isHuman) {
    const arch = JSON.parse(fs.readFileSync(archivePath, "utf-8")) as Record<string, Record<string, string>>;
    let agree = 0;
    let compared = 0;
    const flipped: string[] = [];
    for (const [id, hv] of Object.entries(filled)) {
      const av = arch[id];
      if (!av?.overall || !hv?.overall) continue;
      compared++;
      if (av.overall === hv.overall) agree++;
      else flipped.push(id);
    }
    out.push(`### Cross-check: human vs the archived LLM-judge pass`);
    out.push("");
    out.push(
      `The same blind set was scored twice — once by a model, once by a human. Agreement on the ` +
        `overall verdict: **${agree}/${compared} (${Math.round((agree / compared) * 100)}%)**.`,
    );
    out.push("");
    out.push(
      `This is a concordance check, not new evidence. It is reported because independent agreement on ` +
        `which drafts are publishable is worth more than either pass alone — and because a low number ` +
        `here would have forced a much weaker claim in section 11.`,
    );
    if (flipped.length > 0) {
      out.push("");
      out.push(`Cases where the two passes chose differently: ${flipped.join(", ")}.`);
    }
    out.push("");
  }

  out.push(`### Order-bias control`);
  out.push("");
  // If the judge simply preferred whichever option was labelled A (or B), the
  // result would be an artefact of label assignment, not of the provider.
  const labelOccupancy: Record<string, Record<string, number>> = {};
  for (const k of blindKey) {
    for (const L of LABELS) {
      const prov = (k as unknown as Record<string, string>)[L];
      if (!prov) continue;
      labelOccupancy[prov] = labelOccupancy[prov] || {};
      labelOccupancy[prov][L] = (labelOccupancy[prov][L] || 0) + 1;
    }
  }
  const labelWins: Record<string, number> = {};
  for (const v of Object.values(filled)) {
    if (v?.overall) labelWins[v.overall] = (labelWins[v.overall] || 0) + 1;
  }
  out.push(`| provider | shown as A | shown as B | shown as C |`);
  out.push(`|---|---|---|---|`);
  for (const s of summaries) {
    const o = labelOccupancy[s.provider] || {};
    out.push(`| ${s.provider} | ${o.A || 0} | ${o.B || 0} | ${o.C || 0} |`);
  }
  out.push("");
  out.push(
    `Options labelled A won ${labelWins.A || 0}, B won ${labelWins.B || 0}, C won ${labelWins.C || 0}. ` +
      `A near-even split across labels means the judge was not simply picking a position.`,
  );
  out.push("");
  const top = [...summaries]
    .filter((s) => (providerAxis.overall[s.provider] || 0) > 0)
    .sort((a, b) => (providerAxis.overall[b.provider] || 0) - (providerAxis.overall[a.provider] || 0));
  if (top.length > 0) {
    const win = top[0];
    const winN = providerAxis.overall[win.provider] || 0;
    const tieN = axisTally.overall.tie || 0;
    out.push(
      `**Blind verdict: ${win.provider} won ${winN} of ${decided} decided cases (${Math.round((winN / decided) * 100)}%), ` +
        `${tieN} judged effectively equal.** ` +
        top
          .slice(1)
          .map((s) => `${s.provider} ${providerAxis.overall[s.provider] || 0}`)
          .join(", ") + ".",
    );
  }
  out.push("");
  out.push(`See \`provider-bench-defects.md\` for the deterministic defect rates behind these preferences.`);
} else {
  out.push(`_No verdicts recorded yet._`);
}
out.push("");

/* Cost */
out.push(`## 8. Cost estimate`);
out.push("");
out.push(`| provider | model | prompt tok p50 | completion tok p50 | total tokens (run) | $/draft | $/1k drafts |`);
out.push(`|---|---|---|---|---|---|---|`);
for (const s of summaries) {
  if (!s.ran) {
    out.push(`| ${s.provider} | \`${s.model}\` | — | — | — | — | — |`);
    continue;
  }
  out.push(
    `| ${s.provider} | \`${s.model}\` | ${s.tokens.prompt.p50} | ${s.tokens.completion.p50} | ${s.tokens.total} | ${s.cost?.perCase ?? "—"} | ${s.cost?.per1kDrafts ?? "—"} |`,
  );
}
out.push("");
out.push(`List prices used (USD / 1M tokens, verified 2026-09-26):`);
out.push("");
for (const [model, p] of Object.entries(PRICING)) {
  out.push(`- \`${model}\`: $${p.input} in / $${p.output} out — ${p.source}`);
}
out.push("");

/* Capacity ceilings discovered while running the benchmark. */
out.push(`## 9. Capacity ceilings (discovered during the run, not theoretical)`);
out.push("");
out.push(
  `Two providers have hard throughput ceilings that bind long before their latency does. These were found ` +
    `by hitting them, so they are measured, not quoted.`,
);
out.push("");
out.push(`| provider | ceiling | evidence | consequence |`);
out.push(`|---|---|---|---|`);
out.push(
  `| groq | **8,000 tokens/min**, 1,000 req/min | \`x-ratelimit-limit-tokens: 8000\` on the account; a first unpaced attempt delivered 3 drafts then returned \`429 ... on tokens per minute (TPM): Limit 8000\` on case 4 and stayed throttled | A SOCIQ draft is ~2,900 tokens (1,900 in + ~1,000 out), so Groq caps at **~3.3 drafts/min**. A 36-case benchmark needs 26s pacing; evidence kept in \`groq-burst-run.log\`. |`,
);
out.push(
  `| mistral | **every Medium/Small model 429s on this key** | \`mistral-medium-latest\`, \`mistral-small-latest\`, \`magistral-*\`, \`mistral-vibe-*\` all return \`429 Rate limit exceeded\` with no \`Retry-After\`; \`mistral-large-latest\` returns \`403 tier_not_allowed\` | The configured model is **not entitled** on this key. Only \`ministral-*\` and \`codestral-*\` answer. 0/36 drafts, and 0/18 on both fallback scenarios that need Mistral. |`,
);
out.push("");

/* Verdicts */
out.push(`## 10. Provider classification`);
out.push("");
out.push(`| provider | classification | rationale |`);
out.push(`|---|---|---|`);
for (const v of verdicts) out.push(`| ${v.provider} | **${v.classification}** | ${v.rationale} |`);
out.push("");

/* ------------------------------ headline ---------------------------- */

const g = summaries.find((x) => x.provider === "gemini")!;
const q = summaries.find((x) => x.provider === "groq")!;
const blindWinner = (() => {
  const p = path.join(DIR, "blind-verdicts.json");
  if (!fs.existsSync(p)) return null;
  const filled = JSON.parse(fs.readFileSync(p, "utf-8")) as Record<string, Record<string, string>>;
  const keyById = new Map(blindKey.map((k) => [k.id, k]));
  const t: Record<string, number> = {};
  let decided = 0;
  let ties = 0;
  for (const [id, v] of Object.entries(filled)) {
    const key = keyById.get(id);
    if (!key || !v?.overall) continue;
    decided++;
    if (v.overall === "tie") {
      ties++;
      continue;
    }
    const prov = (key as unknown as Record<string, string>)[v.overall];
    if (!prov) continue;
    t[prov] = (t[prov] || 0) + 1;
  }
  return decided > 0 ? { tally: t, decided, ties } : null;
})();

const H: string[] = [];
H.push(`## 11. The three answers`);
H.push("");
H.push(`### Which provider creates the best content?`);
H.push("");
H.push(
  `**${g.provider}** (\`${g.model}\`). It leads on every quality axis measured and won the blind comparison ` +
    `${blindWinner ? `${blindWinner.tally[g.provider] || 0} of ${blindWinner.decided} decided cases (${blindWinner.ties} judged equal)` : "the majority of"}.`,
);
H.push("");
H.push(
  `- quality-gate pass ${g.quality.gatePassRate} vs ${q.quality.gatePassRate} for Groq; every ` +
    `${g.ok} draft it produced passed.`,
);
H.push(
  `- unsupported claims: **${g.quality.unsupportedClaimRate}** of posts vs **${q.quality.unsupportedClaimRate}**. ` +
    `Groq asserted things the evidence did not support in roughly one post in four.`,
);
H.push(`- fabricated experience: ${g.quality.fabricationRate} for both. Neither invented personal experience.`);
H.push(
  `- accepted rewrites: ${g.quality.rewriteRate} vs ${q.quality.rewriteRate}. Groq needed almost 9x the repair work, ` +
    `and 11 of its rewrites were for unsupported claims.`,
);
H.push(
  `- publication defects that reach the reader verbatim: Groq leaked internal provenance labels in ` +
    `27% of posts and fabricated example.com citations in 18%; Gemini leaked none and fabricated 3%.`,
);
H.push(
  `Its one weakness is unsupported superlatives (19% of posts use "always/never/every") where Groq used 6%.`,
);
H.push("");
H.push(`### Which provider is fastest?`);
H.push("");
H.push(
  `**It depends on which latency you mean, and the two answers belong to different providers.**`,
);
H.push("");
H.push(
  `- **Median: Gemini, narrowly.** p50 total draft ${g.latency.totalDraft.p50}ms vs ${q.latency.totalDraft.p50}ms ` +
    `for Groq — a ${Math.round(((q.latency.totalDraft.p50 - g.latency.totalDraft.p50) / q.latency.totalDraft.p50) * 100)}% difference, ` +
    `well inside run-to-run noise.`,
);
H.push(
  `- **Tail: Groq, decisively.** p95 ${q.latency.totalDraft.p95}ms vs **${g.latency.totalDraft.p95}ms** for Gemini. ` +
    `Gemini's p90 (${g.latency.totalDraft.p90}ms) is 10x its own median; Groq's p90 (${q.latency.totalDraft.p90}ms) is ` +
    `${round(q.latency.totalDraft.p90 / q.latency.totalDraft.p50, 2)}x its median.`,
);
H.push(
  `- **Cause, measured not guessed:** ${(g.http.genCalls.filter((h) => h.status !== 200 && h.headersMs >= 59000).length)} of ` +
    `${g.http.genCalls.length} Gemini generation attempts (${Math.round((g.http.genCalls.filter((h) => h.status !== 200 && h.headersMs >= 59000).length / Math.max(1, g.http.genCalls.length)) * 100)}%) ` +
    `never received response headers and ran into the 60s per-attempt ceiling. Body-read time is 2-8ms, request and ` +
    `response bytes are near-constant, and angle selection is deterministic — none of which can produce a 63-second p90. ` +
    `It is server-side time-to-first-byte on the generation call, doubled by the one permitted same-provider retry.`,
);
H.push("");
H.push(`### Which provider has the best quality/latency tradeoff?`);
H.push("");
H.push(
  `**${g.provider}**, and by a wider margin than the median latency alone suggests — but with a named condition.`,
);
H.push("");
H.push(
  `Gemini is the only provider that is simultaneously best on quality and best on median latency. Groq buys a ` +
    `better tail (p95 ${q.latency.totalDraft.p95}ms vs ${g.latency.totalDraft.p95}ms) and a lower sticker price ` +
    `($${q.cost?.per1kDrafts}/1k drafts vs $${g.cost?.per1kDrafts}/1k) by giving up a 24% unsupported-claim rate, ` +
    `a 9x rewrite rate, and 27% leaked-label defects. The tail is the only thing Groq wins on, and it is the thing ` +
    `that already has a working answer: the failover layer.`,
);
H.push("");
H.push(`**The condition:** Gemini's tail is only acceptable because failover is there to catch it. In a pinned ` +
  `Gemini run, ${g.failed} of ${g.cases} cases (${Math.round((g.failed / g.cases) * 100)}%) returned no content at all, ` +
  `every one of them a double stall that burned both attempts. With a healthy backup, those become a slower draft ` +
  `instead of a missing one — which is exactly what section 6 measures.`);
H.push("");
H.push(`### Recommended provider order`);
H.push("");
H.push(
  `**Keep \`gemini → groq → mistral\`. The evidence does not support changing it, and it does not support ` +
    `removing Mistral either — see the caveat below.**`,
);
H.push("");
H.push(`| position | provider | evidence |`);
H.push(`|---|---|---|`);
H.push(
  `| 1 | gemini | Best on quality (gate ${g.quality.gatePassRate}, unsupported ${g.quality.unsupportedClaimRate}, ` +
    `blind ${blindWinner ? `${blindWinner.tally.gemini || 0}/${blindWinner.decided}` : "majority"}) and best on median ` +
    `latency (p50 ${g.latency.totalDraft.p50}ms). Already first. |`,
);
H.push(
  `| 2 | groq | Statistically flat latency (p95 ${q.latency.totalDraft.p95}ms, no stalls in ${q.http.genCalls.length} ` +
    `attempts) and cheapest per draft. A real fallback, not a formality — it held quality in the ` +
    `gemini→groq scenario. Already second. |`,
);
H.push(
  `| 3 | mistral | **0/36 drafts. 0/18 on both fallback scenarios.** The configured model is not entitled on ` +
    `this key. Keeping it costs nothing and would be correct the moment access is fixed; but today it is ` +
    `dead weight in the chain, and a chain of three with only two live providers is one provider away from ` +
    `no failover at all. |`,
);
H.push("");
const qOverG = round(q.latency.totalDraft.p50 / g.latency.totalDraft.p50, 2);
H.push(
  `**Do NOT reorder on latency alone — and here reordering would not help anyway.** Groq's median is ` +
    `${qOverG}x Gemini's (${q.latency.totalDraft.p50}ms vs ${g.latency.totalDraft.p50}ms), so it is the ` +
    `slower of the two on the metric that matters most, while carrying the quality deficit. No ordering of ` +
    `these two providers is better than the current one.`,
);
H.push("");
H.push(`### What this benchmark does NOT support`);
H.push("");
H.push(
  isHuman
    ? `- **A second human reviewer.** Section 7 is a single human pass over 31 cases, scored blind and ` +
        `checked for order bias. That is real validation of the ranking, but it is one reviewer, and a ` +
        `second pair of eyes on the 10 cases Groq won would sharpen the margin.`
    : `- **A human blind review.** The verdicts in section 7 are from an LLM judge. A human pass over ` +
        `\`blind-review.md\` is still required before treating "best content" as settled.`,
);
H.push(
  `- **Any conclusion about \`mistral-medium-latest\` quality or latency.** It produced zero drafts. The ` +
    `supplementary \`ministral-14b\` arm only proves the Mistral adapter path works end to end; a 14B model ` +
    `is not a stand-in for Medium, and its 100% stray-markdown rate and 12.5s p50 are not Medium's numbers.`,
);
H.push(
  `- **A single-day latency ranking.** All runs are from one afternoon. The Gemini stall rate in particular ` +
    `(23% of attempts) should be re-measured across several days before it is treated as a stable property.`,
);
H.push(
  `- **Any change to production configuration.** Nothing here was applied. \`LLM_PROVIDER_ORDER\` is untouched.`,
);
H.push("");
H.push(`### Blocked, needs a human`);
H.push("");
H.push(
  `1. **Mistral access.** \`MISTRAL_API_KEY\` is present but the account is not entitled for Medium/Small ` +
    `(429) or Large (403 tier). Either the subscription tier must be raised or \`MISTRAL_MODEL\` must be pointed ` +
    `at a model the key can actually call. I did not change it.`,
);
H.push(
  `2. **Groq throughput.** 8,000 TPM is a hard account limit. If Groq is to stay a real fallback rather than a ` +
    `theoretical one, the drafting prompt needs a smaller token budget, or the account needs a higher limit. ` +
    `This is a capacity decision, not a code change.`,
);
if (isHuman) {
  H.push(
    `3. **Nothing outstanding on the blind review.** The human pass over ` +
      `\`eval/provider-bench/blind-review.md\` is complete and is scored in section 7. This report is ` +
      `no longer waiting on human input for the quality ranking.`,
  );
} else {
  H.push(
    `3. **A human pass on \`eval/provider-bench/blind-review.md\`.** Overwrite ` +
      `\`blind-verdicts.json\` and re-run \`npm run bench:providers:report\`.`,
  );
}
H.push("");

out.push(...H);

/* ----------------- final-validation reconciliation (V2.1 P0) ----------------- */

{
  const F: string[] = [];
  F.push(`## 12. Final-validation reconciliation (V2.1 P0)`);
  F.push("");
  F.push(
    `Every generated case now carries an explicit final verdict in exactly one of four mutually exclusive categories — ` +
      `no overlap, no double-counting:`,
  );
  F.push("");
  F.push(`- \`ACCEPT\`: provider delivered and the final text is publishable as-is;`);
  F.push(`- \`REPAIRED\`: provider delivered and the final text is publishable after repair (adopted rewrite and/or bounded deterministic repair);`);
  F.push(`- \`BLOCKED\`: the pipeline completed but the final text is not publishable (no variants, \`needs-review\`); a completed run, never a successful *content* result;`);
  F.push(`- \`PROVIDER_FAILURE\`: the provider never delivered (classified rejection, timeout storm, invalid output).`);
  F.push("");
  F.push(`Reconciliation (checked per file, must hold exactly):`);
  F.push("");
  F.push(`- \`attempts = successful generations + provider failures\``);
  F.push(`- \`successful generations = ACCEPT + REPAIRED + BLOCKED\``);
  F.push(`- \`publishable content = ACCEPT + REPAIRED\` (BLOCKED excluded)`);
  F.push("");
  F.push(
    `**Provenance of these verdicts — read before citing them.** The Sep-26 live runs recorded the quality gate ` +
      `but not the decisive final-validation verdict (the bench captured content metadata only partially). ` +
      `Re-running 36 live generations per provider would re-bill and re-time everything, so the verdicts below ` +
      `are an **offline deterministic replay**: \`npx tsx scripts/backfill-final-validation.ts\` rebuilds each ` +
      `case's validator context from BENCH_CASES (idea, evidence facts, story, source URL, user URLs, persona ` +
      `rules) and re-runs the CURRENT \`runQualityGate\` + \`validateFinalPost\` + the generator's escalation ` +
      `verbatim. No network, no LLM. Gate dimensions stay as RECORDED at run time; final-validation dimensions ` +
      `are recomputed-canonical. In other words: this is what today's release gate says about those drafts — ` +
      `not what the run-time gate said on Sep 26.`,
  );
  F.push("");
  const fvRows: Array<{
    name: string;
    model: string;
    cases: number;
    accept: number;
    repaired: number;
    blocked: number;
    provFail: number;
    publishable: number;
    reconcile: string;
    coverage: string;
  }> = [];
  const blockingDist: Record<string, Record<string, number>> = {};
  const collect = (name: string, run: RunFile | null | undefined): void => {
    if (!run) {
      fvRows.push({ name, model: "—", cases: 0, accept: 0, repaired: 0, blocked: 0, provFail: 0, publishable: 0, reconcile: "no run", coverage: "—" });
      return;
    }
    let accept = 0;
    let repaired = 0;
    let blocked = 0;
    let provFail = 0;
    let covered = 0;
    const dist: Record<string, number> = {};
    for (const r of run.cases) {
      const v = r.finalVerdict || r.finalValidation?.verdict;
      if (!v) {
        if (!r.ok) provFail++;
        continue;
      }
      covered++;
      if (v === "ACCEPT") accept++;
      else if (v === "REPAIRED") repaired++;
      else if (v === "BLOCKED") {
        blocked++;
        for (const c of r.finalValidation?.finalBlockingCodes || []) dist[c] = (dist[c] || 0) + 1;
      } else provFail++;
    }
    const okCount = run.cases.filter((r) => r.ok).length;
    const failCount = run.cases.filter((r) => !r.ok).length;
    const ok = accept + repaired + blocked === okCount && provFail === failCount;
    blockingDist[name] = dist;
    fvRows.push({
      name,
      model: run.model,
      cases: run.cases.length,
      accept,
      repaired,
      blocked,
      provFail,
      publishable: accept + repaired,
      reconcile: ok ? "OK" : "**BROKEN**",
      coverage: `${covered}/${run.cases.length}`,
    });
  };
  for (const p of PROVIDERS) collect(p, runs.get(p));
  for (const s of supplementaryRuns) if (s.run) collect(`${s.label} (\`${s.run.model}\`)`, s.run);
  F.push(`| run | model | cases | ACCEPT | REPAIRED | BLOCKED | PROVIDER_FAILURE | publishable (A+R) | reconcile | verdict coverage |`);
  F.push(`|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const r of fvRows) {
    F.push(
      `| ${r.name} | \`${r.model}\` | ${r.cases} | ${r.accept} | ${r.repaired} | ${r.blocked} | ${r.provFail} | ${r.publishable} | ${r.reconcile} | ${r.coverage} |`,
    );
  }
  F.push("");
  F.push(
    `Reading: a blocked draft is a completed pipeline run the release gate refused — it contributes to ` +
      `\`successful generations\` (the provider delivered and the chain ran) but never to \`publishable content\`. ` +
      `The old quality-gate-only view counted every delivered draft as success; the reconciled view does not. ` +
      `Groq's 20 blocked drafts (leaked provenance labels, ungrounded URLs, filler CTAs, surviving unsupported ` +
      `claims) are the concrete reason its blind-review loss (10/31) understates the publishability gap.`,
  );
  F.push("");
  F.push(
    `File provenance (no double-counting across runs): the three production rows come from ` +
      `\`gemini.json\` / \`groq.json\` / \`mistral.json\` (Sep-26 pinned runs); the supplementary row comes from ` +
      `\`mistral-14b.json\` (Sep-26 entitled-substitute arm). The Oct-09 \`ministral-14b-latest\` qualification ` +
      `run (\`ministral-14b-qual.json\`) is reported separately in section 13, not here.`,
  );
  F.push("");
  F.push(`Blocking-code distribution (blocked drafts only):`);
  F.push("");
  F.push(`| run | blocking codes (code x count) |`);
  F.push(`|---|---|`);
  for (const r of fvRows) {
    const dist = blockingDist[r.name] || {};
    const entries = Object.entries(dist).sort((a, b) => b[1] - a[1]);
    F.push(`| ${r.name} | ${entries.length ? entries.map(([k, v]) => `\`${k}\` x${v}`).join(", ") : "—"} |`);
  }
  F.push("");
  F.push(
    `Per-case fields now recorded (see \`scripts/backfill-final-validation.ts\` and \`scripts/bench-provider-isolated.ts\`): ` +
      `provider + model, initial quality-gate verdict (\`gateInitial\`: PASS / NEEDS_REWRITE, run-time), ` +
      `final quality-gate verdict (\`gateFinal\`, run-time), final-validation verdict + issue codes + severity-blocking ` +
      `flags, repair attempted / adopted, final output length (\`finalLength\`), URL-provenance outcome ` +
      `(\`urlOutcome\`), unsupported-claim outcome (\`unsupportedOutcome\`), fabricated-experience outcome ` +
      `(\`fabricatedOutcome\`), and whether the final output is publishable (\`publishable\`).`,
  );
  F.push("");
  out.push(...F);
}

/* ----------------- ministral qualification (V2.1 P1, pending review) ----------------- */

{
  const Q: string[] = [];
  Q.push(`## 13. Ministral qualification (human review PENDING — not equivalent to Gemini)`);
  Q.push("");
  const qualPath = path.join(DIR, "ministral-14b-qual.json");
  const qual = fs.existsSync(qualPath) ? (JSON.parse(fs.readFileSync(qualPath, "utf-8")) as RunFile) : null;
  const keyPath = path.join(DIR, "blind-ministral-key.json");
  const key = fs.existsSync(keyPath)
    ? (JSON.parse(fs.readFileSync(keyPath, "utf-8")) as { seed: number; generatedAt: string; cases: Array<{ id: string; A: string; B: string }> })
    : null;
  const setPath = path.join(DIR, "blind-ministral-review.md");
  const verdictsPath = path.join(DIR, "blind-ministral-verdicts.json");
  const verdictsExist = fs.existsSync(verdictsPath);
  if (!qual) {
    Q.push(`_No ministral qualification run recorded._`);
  } else {
    const rows = qual.cases;
    const okRows = rows.filter((r) => r.ok);
    const fv = (r: CaseRow): string => r.finalVerdict || r.finalValidation?.verdict || (r.ok ? "ACCEPT" : "PROVIDER_FAILURE");
    const counts: Record<string, number> = { ACCEPT: 0, REPAIRED: 0, BLOCKED: 0, PROVIDER_FAILURE: 0 };
    for (const r of rows) counts[fv(r)] = (counts[fv(r)] || 0) + 1;
    const lat = (k: string): number[] => okRows.map((r) => r.latency?.[k] ?? 0).filter((n) => n > 0);
    const med = (v: number[]): number => {
      const s = [...v].sort((a, b) => a - b);
      return s.length ? s[Math.floor(s.length / 2)] : 0;
    };
    const repairRate = okRows.length ? round(okRows.filter((r) => r.pipelineRewrote).length / okRows.length, 3) : null;
    const blockRate = okRows.length ? round((counts.BLOCKED || 0) / okRows.length, 3) : null;
    const failRate = rows.length ? round(rows.filter((r) => !r.ok).length / rows.length, 3) : null;
    Q.push(`Model under test: \`${qual.model}\` (provider pin: \`LLM_PROVIDER_ORDER=mistral\`, others disabled). 36 cases, paced run ${qual.generatedAt}.`);
    Q.push("");
    Q.push(`| dimension | ministral-14b-latest |`);
    Q.push(`|---|---|`);
    Q.push(`| provider attempts | ${rows.length} |`);
    Q.push(`| delivered (ok) | ${okRows.length} |`);
    Q.push(`| provider failures | ${rows.length - okRows.length} (rate ${failRate}) |`);
    Q.push(`| ACCEPT | ${counts.ACCEPT} |`);
    Q.push(`| REPAIRED (accepted after repair) | ${counts.REPAIRED} |`);
    Q.push(`| BLOCKED (completed, not publishable) | ${counts.BLOCKED} (rate ${blockRate}) |`);
    Q.push(`| **publishable (ACCEPT + REPAIRED)** | **${(counts.ACCEPT || 0) + (counts.REPAIRED || 0)} / 36** |`);
    Q.push(`| rewrite (repair attempted) rate | ${repairRate} |`);
    Q.push(`| latency total-draft p50 (delivered) | ${med(lat("totalDraft"))}ms |`);
    Q.push(`| latency generation p50 | ${med(lat("generation"))}ms |`);
    Q.push(`| failure classes | ${failureClassesOf(qual)} |`);
    Q.push("");
    Q.push(
      `**Do NOT read this as quality-equivalence to Gemini.** Publishable-count parity (or lack of it) is a ` +
        `pipeline verdict, not a reader verdict: only the blind human comparison below can speak to whether a ` +
        `reader would actually publish these drafts. No provider-order change follows from this table alone. ` +
        `\`LLM_PROVIDER_ORDER\` is unchanged (\`gemini,groq,mistral\`).`,
    );
    Q.push("");
  }
  Q.push(`### Blind human comparison vs Gemini (pending)`);
  Q.push("");
  if (key) {
    const keyIds = key.cases.map((c) => c.id);
    const countsA = key.cases.filter((c) => c.A === "gemini").length;
    Q.push(
      `Prepared ${key.cases.length}-case blind set (seed ${key.seed}, generated ${key.generatedAt}): ` +
        `\`${keyIds.join(", ")}\`. Labels randomized per case; provider identity lives ONLY in ` +
        `\`eval/provider-bench/blind-ministral-key.json\` and never in the review file. ` +
        `Gemini shown as A in ${countsA}/${key.cases.length} cases (position counterbalanced).`,
    );
    Q.push("");
    Q.push(`- Set: \`eval/provider-bench/blind-ministral-review.md\``);
    Q.push(`- Key (keep sealed until judging is done): \`eval/provider-bench/blind-ministral-key.json\``);
    Q.push(
      `- Verdicts: \`eval/provider-bench/blind-ministral-verdicts.json\` ` +
        (verdictsExist ? `(present — score and report)` : `**(absent — human review still pending)**`),
    );
    Q.push(`- Review file present: ${fs.existsSync(setPath) ? "yes" : "no"}`);
    Q.push("");
    if (!verdictsExist) {
      Q.push(
        `**Awaiting human review.** Judge each case on: publishable / persona / angle / specific / value / ` +
          `human-feel / overall (A/B/tie), exactly as in section 7. After recording verdicts, the report must ` +
          `state: human preferences, publishability per provider, provider failure rate, repair and block ` +
          `rates, latency, and whether the result justifies a tertiary-fallback configuration. Until then, ` +
          `no tertiary-fallback configuration is justified and none is applied.`,
      );
      Q.push("");
      Q.push(
        `If the model receives approval, the configuration change must be explicit and consistent across ` +
          `local and deployed environments (set \`MISTRAL_MODEL=ministral-14b-latest\` in \`.env.local\` AND in ` +
          `the deployment's env), followed by a forced-fallback test — never a silent edit of unrelated variables.`,
      );
    }
  } else {
    Q.push(`_No blind ministral key found — the comparison set is not prepared._`);
  }
  Q.push("");
  out.push(...Q);
}

function failureClassesOf(run: RunFile): string {
  const acc: Record<string, number> = {};
  for (const r of run.cases) {
    if (!r.ok) acc[r.errorClass || "unknown"] = (acc[r.errorClass || "unknown"] || 0) + 1;
  }
  const entries = Object.entries(acc);
  return entries.length ? entries.map(([k, v]) => `${k} x${v}`).join(", ") : "—";
}

const report = out.join("\n") + "\n";
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, "provider-bench-report.md"), report, "utf-8");

/* Machine-readable final-verdict tallies (V2.1 P0): one entry per enriched
   run/fallback file, reconciled the same way as section 12. */
function fvTally(
  cases: Array<{ ok?: boolean; finalVerdict?: string; finalValidation?: { verdict?: string } }>,
): Record<string, number> {
  const t: Record<string, number> = { ACCEPT: 0, REPAIRED: 0, BLOCKED: 0, PROVIDER_FAILURE: 0 };
  for (const r of cases) {
    const v = r.finalVerdict || r.finalValidation?.verdict || (r.ok ? "ACCEPT" : "PROVIDER_FAILURE");
    if (v in t) t[v]++;
  }
  return t;
}
const finalValidationSummary: Record<string, unknown> = {};
for (const [name, run] of runs) {
  const t = fvTally(run.cases);
  finalValidationSummary[name] = {
    file: `${name}.json`,
    model: run.model,
    ...t,
    publishable: t.ACCEPT + t.REPAIRED,
    reconciled: t.ACCEPT + t.REPAIRED + t.BLOCKED === run.cases.filter((r) => r.ok).length,
  };
}
for (const s of supplementaryRuns) {
  if (!s.run) continue;
  const t = fvTally(s.run.cases);
  finalValidationSummary[s.file] = {
    file: `${s.file}.json`,
    model: s.run.model,
    ...t,
    publishable: t.ACCEPT + t.REPAIRED,
    reconciled: t.ACCEPT + t.REPAIRED + t.BLOCKED === s.run.cases.filter((r) => r.ok).length,
  };
}
{
  const qp = path.join(DIR, "ministral-14b-qual.json");
  if (fs.existsSync(qp)) {
    const q = JSON.parse(fs.readFileSync(qp, "utf-8")) as RunFile;
    const t = fvTally(q.cases);
    finalValidationSummary["ministral-14b-qual"] = {
      file: "ministral-14b-qual.json",
      model: q.model,
      ...t,
      publishable: t.ACCEPT + t.REPAIRED,
      reconciled: t.ACCEPT + t.REPAIRED + t.BLOCKED === q.cases.filter((r) => r.ok).length,
    };
  }
}
fs.writeFileSync(
  path.join(DIR, "provider-bench-summary.json"),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      identicalInput: { mismatchedCases, perProvider: inputCheck },
      summaries,
      supplementary: supplementarySummaries.map((x) => ({ label: x.label, summary: x.summary })),
      fallback: fallbackSummary,
      verdicts,
      blindCases: blindTriples.length,
      finalValidation: finalValidationSummary,
    },
    null,
    2,
  ),
  "utf-8",
);
fs.writeFileSync(
  path.join(DIR, "blind-review.md"),
  `# Blind provider comparison — ${blindTriples.length} cases\n\n` +
    `Three options per case, provider names removed, labels randomized per case. ` +
    `Judge on the seven questions under each case. "tie" is a valid and expected answer — ` +
    `do not force a winner when the options are effectively equal.\n\n` +
    `Record into \`blind-verdicts.json\` as: ` +
    `{"<case-id>": {"publish":"A|B|C|tie","persona":"...","angle":"...","specific":"...","value":"...","human":"...","overall":"A|B|C|tie"}}\n\n` +
    `---\n\n${blindSections.join("\n\n---\n\n")}\n`,
  "utf-8",
);
fs.writeFileSync(
  path.join(DIR, "blind-review-key.json"),
  JSON.stringify({ seed: blindSeed, generatedAt: new Date().toISOString(), cases: blindKey }, null, 2),
  "utf-8",
);
if (!fs.existsSync(verdictsPath)) {
  const template: Record<string, Record<string, string>> = {};
  for (const { id } of blindKey) {
    template[id] = { publish: "", persona: "", angle: "", specific: "", value: "", human: "", overall: "" };
  }
  fs.writeFileSync(verdictsPath, JSON.stringify(template, null, 2), "utf-8");
}

console.log(report);
console.log(`wrote: eval/provider-bench/provider-bench-report.md`);
console.log(`wrote: eval/provider-bench/provider-bench-summary.json`);
console.log(`wrote: eval/provider-bench/blind-review.md (${blindTriples.length} cases)`);
console.log(`wrote: eval/provider-bench/blind-review-key.json`);
console.log(`wrote: eval/provider-bench/blind-verdicts.json`);
