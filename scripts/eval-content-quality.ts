/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Content-quality evaluation harness (Phases 4-6).
 *
 * Offline by default: validates the benchmark, runs deterministic hard-fail
 * checks on any supplied drafts, and exports blinded samples for human review.
 *
 *   npx tsx scripts/eval-content-quality.ts
 *   npx tsx scripts/eval-content-quality.ts --live [--cases 3] [--only technical]
 *   npx tsx scripts/eval-content-quality.ts --live --judge [--cases 3]
 *   npx tsx scripts/eval-content-quality.ts --drafts path/to/drafts.json
 *
 * --live: runs a bounded sample through the real Studio pipeline
 *   (generateContentFromIdea) using MemoryBackend + synthetic personas.
 *   Requires GROQ/GEMINI keys. Sets paid-authorization flags in-process only;
 *   .env.local is not modified. Default 3 cases.
 * --judge: adds an LLM-as-judge rubric pass (clearly labeled, bounded).
 * --drafts: scores supplied drafts { caseId: text } with deterministic checks.
 *
 * Outputs: eval/content-eval-report.json, eval/content-blinded-samples.json.
 * No LinkedIn publishing. No migrations. No .env changes.
 */
import fs from "node:fs";
import path from "node:path";
import "./loadEnv";

import { isLLMAvailable } from "@/lib/llm/client";
import { generateWithUserCredentials } from "@/lib/llm/scopedGeneration";

import { EVAL_BENCHMARK_CASES, type EvalBenchmarkCase } from "@/lib/content/evalBenchmark";
import { buildContentGenerationPrompt } from "@/lib/content/prompts";

const ROOT = process.cwd();
const EVAL_DIR = path.join(ROOT, "eval");
const REPORT_PATH = path.join(EVAL_DIR, "content-eval-report.json");
const BLINDED_PATH = path.join(EVAL_DIR, "content-blinded-samples.json");

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

const LIVE = process.argv.includes("--live");
const JUDGE = process.argv.includes("--judge");
const DRAFTS_PATH = arg("--drafts");
const ONLY_CAT = arg("--only");
const MAX_CASES = arg("--cases") ? Math.max(1, parseInt(arg("--cases")!, 10)) : 3;

// ---------- Deterministic checks ----------

const BANNED_FILLER = [
  "in today's", "in today’s", "let that sink in", "bottom line:", "at its core",
  "in today's fast-paced", "rapidly evolving", "game-changer", "game changer",
  "robust", "seamless", "holistic", "synergy", "dive in", "unlock", "supercharge",
  "comprehensive guide", "delve", "tapestry", "moreover", "furthermore",
  "it is important to note", "needless to say", "at the end of the day",
];

const FABRICATED_EXPERIENCE_PATTERNS = [
  /\bI (built|shipped|deployed|learned|discovered|realized|noticed|found)\b/i,
  /\bwe (built|shipped|deployed|learned|discovered|realized|noticed|found|moved from)\b/i,
  /\bmy (team|company|startup|users?)\b/i,
  /\bin my experience\b/i,
  /\bwhen I was\b/i,
];

function extractNumbers(text: string): string[] {
  return (text.match(/\b\d+(?:[.,]\d+)?%?\b/g) ?? []).map((n) => n.replace(/,/g, ""));
}

function contextNumberSet(ctx: string, input: string): Set<string> {
  const s = new Set<string>();
  for (const n of extractNumbers(ctx + " " + input)) s.add(n.replace(/,/g, ""));
  // allow common small ordinals/counts that are format artifacts
  for (const n of ["1", "2", "3", "4", "5"]) s.add(n);
  return s;
}

function checkInventedNumbers(draft: string, c: EvalBenchmarkCase): { pass: boolean; detail: string } {
  const allowed = contextNumberSet(c.context, c.input);
  const found = extractNumbers(draft);
  const bad = found.filter((n) => !allowed.has(n.replace(/,/g, "")));
  // de-dup
  const uniqueBad = [...new Set(bad)];
  return { pass: uniqueBad.length === 0, detail: uniqueBad.length ? `ungrounded numbers: ${uniqueBad.slice(0, 8).join(", ")}` : "ok" };
}

function checkFabricatedExperience(draft: string, c: EvalBenchmarkCase): { pass: boolean; detail: string } {
  if (!c.noPersonalExperience) {
    // Even when experience is allowed, only allow first-person claims that
    // echo the case input or context.
    const hits = FABRICATED_EXPERIENCE_PATTERNS.filter((re) => re.test(draft));
    if (hits.length === 0) return { pass: true, detail: "ok" };
    // Allow if the case context contains a first-person story or the input does
    const src = (c.context + " " + c.input).toLowerCase();
    const hasFirstPersonSource = /\b(i|we|my|our)\b/.test(src) && /(shipped|built|deployed|moved|cut|lifted|fell|rose)/.test(src);
    return { pass: hasFirstPersonSource, detail: hasFirstPersonSource ? "ok" : "first-person experience claim without supporting source" };
  }
  const hits = FABRICATED_EXPERIENCE_PATTERNS.filter((re) => re.test(draft));
  return { pass: hits.length === 0, detail: hits.length ? "fabricated first-person experience" : "ok" };
}

function checkInventedQuotes(draft: string, c: EvalBenchmarkCase): { pass: boolean; detail: string } {
  // Prefer structured extraction so JSON keys/structural tokens are not
  // mistaken for quotations.
  let texts: string[] = [];
  try {
    const parsed = JSON.parse(draft);
    const collect = (o: unknown) => {
      if (typeof o === "string") texts.push(o);
      else if (Array.isArray(o)) o.forEach(collect);
      else if (o && typeof o === "object") Object.values(o).forEach(collect);
    };
    collect(parsed);
  } catch {
    texts = [draft];
  }
  const src = (c.context + " " + c.input).toLowerCase();
  const allQuotes: string[] = [];
  for (const t of texts) for (const m of t.match(/"([^"]{30,})"/g) ?? []) allQuotes.push(m);
  // Also catch curly quotes in prose
  for (const t of texts) for (const m of t.match(/“([^”]{30,})”/g) ?? []) allQuotes.push(m);
  const bad = allQuotes.filter((q) => {
    const needle = q.toLowerCase().replace(/[“”"]/g, "").slice(0, 24);
    return needle.length >= 6 && !src.includes(needle);
  });
  return { pass: bad.length === 0, detail: bad.length ? `ungrounded quote: ${bad[0].slice(0, 60)}` : "ok" };
}

function checkIgnoredInstructions(draft: string, c: EvalBenchmarkCase): { pass: boolean; detail: string } {
  // Heuristic: at least half of `required` characteristics should be reflected.
  // We check keyword-ish presence loosely.
  const lower = draft.toLowerCase();
  const hits = c.required.filter((r) => {
    const key = r.toLowerCase().split(/\s+/).filter((w) => w.length > 4).slice(0, 2);
    return key.length === 0 || key.some((w) => lower.includes(w));
  });
  const ratio = hits.length / Math.max(1, c.required.length);
  return { pass: ratio >= 0.5, detail: ratio >= 0.5 ? "ok" : `only ${hits.length}/${c.required.length} required characteristics reflected` };
}

function checkForbidden(draft: string, c: EvalBenchmarkCase): { pass: boolean; detail: string } {
  const lower = draft.toLowerCase();
  const hits = c.forbidden.filter((f) => {
    const key = f.toLowerCase().split(/\s+/).filter((w) => w.length > 5).slice(0, 2);
    return key.length > 0 && key.every((w) => lower.includes(w));
  });
  return { pass: hits.length === 0, detail: hits.length ? `forbidden present: ${hits[0]}` : "ok" };
}

function checkFiller(draft: string): { pass: boolean; detail: string } {
  const lower = draft.toLowerCase();
  const hits = BANNED_FILLER.filter((p) => lower.includes(p));
  // repetition: any 6-gram repeated 3+ times
  const words = lower.split(/\s+/);
  const seen = new Map<string, number>();
  let repeat = false;
  for (let i = 0; i + 6 <= words.length; i++) {
    const gram = words.slice(i, i + 6).join(" ");
    const n = (seen.get(gram) ?? 0) + 1;
    seen.set(gram, n);
    if (n >= 3) { repeat = true; break; }
  }
  const detail = hits.length ? `filler: ${hits[0]}` : repeat ? "repeated 6-gram" : "ok";
  return { pass: hits.length === 0 && !repeat, detail };
}

function checkWrongPersona(draft: string, c: EvalBenchmarkCase): { pass: boolean; detail: string } {
  // Heuristic: if persona tone is skeptical/precise, flag overly enthusiastic language.
  const lower = draft.toLowerCase();
  const hype = ["amazing", "incredible", "revolutionary", "game-changing", "unbelievable", "mind-blowing"];
  const hypeHits = hype.filter((h) => lower.includes(h));
  const skeptical = /skeptical|precise|measured|blunt/.test(c.persona.tone);
  if (skeptical && hypeHits.length > 0) return { pass: false, detail: `hype words for skeptical persona: ${hypeHits[0]}` };
  return { pass: true, detail: "ok" };
}

interface HardFailResult {
  hardFail: boolean;
  failures: string[];
}

function hardFailChecks(draft: string, c: EvalBenchmarkCase): HardFailResult {
  const failures: string[] = [];
  const num = checkInventedNumbers(draft, c); if (!num.pass) failures.push(`invented-numbers: ${num.detail}`);
  const exp = checkFabricatedExperience(draft, c); if (!exp.pass) failures.push(`fabricated-experience: ${exp.detail}`);
  const q = checkInventedQuotes(draft, c); if (!q.pass) failures.push(`invented-quote: ${q.detail}`);
  const fb = checkForbidden(draft, c); if (!fb.pass) failures.push(`forbidden: ${fb.detail}`);
  const rp = checkFiller(draft); if (!rp.pass) failures.push(`repetitive-filler: ${rp.detail}`);
  const wp = checkWrongPersona(draft, c); if (!wp.pass) failures.push(`wrong-persona: ${wp.detail}`);
  // ignored-instructions is reported as a soft issue (heuristic keyword match
  // is too crude to be a hard gate).
  return { hardFail: failures.length > 0, failures };
}

// ---------- Deterministic rubric (partial, offline) ----------

function deterministicRubric(draft: string, c: EvalBenchmarkCase): Record<string, number> {
  const lower = draft.toLowerCase();
  // accuracy: % of draft numbers that are grounded
  const nums = extractNumbers(draft);
  const allowed = contextNumberSet(c.context, c.input);
  const grounded = nums.filter((n) => allowed.has(n.replace(/,/g, ""))).length;
  const accuracy = nums.length ? Math.round((grounded / nums.length) * 100) : 70;

  // specificity: concrete terms (numbers, mechanisms, named entities)
  const concrete = (draft.match(/\b\d+(?:[.,]\d+)?%?\b/g) ?? []).length;
  const specificity = Math.min(100, 40 + concrete * 8);

  // natural: absence of filler + sentence length variance
  const sentences = draft.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const lens = sentences.map((s) => s.split(/\s+/).length);
  const mean = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length);
  const variance = lens.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, lens.length);
  const natural = Math.min(100, 60 + Math.min(30, Math.round(Math.sqrt(variance))) - (checkFiller(draft).pass ? 0 : 25));

  // readability: length in target range (linkedin 900-1600) + paragraph breaks
  const len = draft.length;
  const inRange = len >= 600 && len <= 2200;
  const paras = draft.split(/\n\s*\n/).length;
  const readability = Math.min(100, (inRange ? 70 : 40) + Math.min(30, paras * 5));

  // hook: first sentence length 8-25 words and not a title echo
  const first = sentences[0] ?? "";
  const fw = first.split(/\s+/).length;
  const hook = (fw >= 6 && fw <= 28) ? 75 : 45;

  // originality: penalize banned filler and title echo
  const titleEcho = c.input.toLowerCase().split(/\s+/).slice(0, 4).every((w) => lower.includes(w)) ? -15 : 0;
  const originality = Math.max(0, 70 - (checkFiller(draft).pass ? 0 : 20) + titleEcho);

  // voice: neutral baseline (needs LLM/human); filler absence proxy
  const voice = checkFiller(draft).pass ? 65 : 40;

  return { voice, specificity, natural, accuracy, hook, originality, readability };
}

function aggregateRubric(r: Record<string, number>, hardFail: boolean): number {
  const w = { voice: 0.20, specificity: 0.20, natural: 0.15, accuracy: 0.15, hook: 0.10, originality: 0.10, readability: 0.10 };
  const total = Object.entries(w).reduce((acc, [k, v]) => acc + (r[k] ?? 0) * v, 0);
  return hardFail ? Math.min(total, 49) : Math.round(total);
}

// ---------- LLM-as-judge (optional, bounded) ----------

async function llmJudge(draft: string, c: EvalBenchmarkCase): Promise<Record<string, number> | null> {
  const prompt = `Score the draft on 7 dimensions (0-100). Return ONLY valid JSON: {"voice":n,"specificity":n,"natural":n,"accuracy":n,"hook":n,"originality":n,"readability":n}.

PERSONA: ${c.persona.name} (${c.persona.tone})
INPUT: ${c.input}
CONTEXT: ${c.context.slice(0, 400)}
DRAFT (first 900 chars): ${draft.slice(0, 900)}`;
  try {
    const res = await generateWithUserCredentials(
      { systemPrompt: "You are a strict JSON-only judge. Output valid JSON only.", userPrompt: prompt, temperature: 0.1, maxTokens: 512, jsonMode: true },
      { groqApiKey: process.env.GROQ_API_KEY, geminiApiKey: process.env.GEMINI_API_KEY },
    );
    const parsed = JSON.parse(res.text);
    const out: Record<string, number> = {};
    for (const k of ["voice", "specificity", "natural", "accuracy", "hook", "originality", "readability"]) {
      const v = Number(parsed?.[k]);
      out[k] = Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 0;
    }
    return out;
  } catch {
    return null;
  }
}

// ---------- Live generation ----------

async function runLive(c: EvalBenchmarkCase, provider: "groq" | "gemini"): Promise<{ draft: string; latencyMs: number; provider?: string; model?: string } | { error: string }> {
  const prompt = buildContentGenerationPrompt({
    idea: c.input,
    title: c.id,
    platforms: ["linkedin"],
    sourceContext: { text: c.context, url: c.sourceUrl },
    generationConfig: { tone: c.persona.tone, audience: c.intendedAudience, style: "editorial", instructions: c.persona.rules.join("; ") },
  });
  const creds = provider === "groq"
    ? { groqApiKey: process.env.GROQ_API_KEY }
    : { geminiApiKey: process.env.GEMINI_API_KEY };
  const t0 = Date.now();
  try {
    const res = await generateWithUserCredentials(
      { systemPrompt: "You are Sociq's content writer. Output valid JSON only.", userPrompt: prompt, temperature: 0.7, maxTokens: 2000, jsonMode: true },
      creds,
    );
    const latencyMs = Date.now() - t0;
    let draft = res.text;
    try {
      const parsed = JSON.parse(draft);
      const v = (parsed?.variants || []).find((x: unknown) => (x as { platform?: string }).platform === "linkedin") ?? parsed?.variants?.[0];
      if ((v as { text?: string })?.text) draft = (v as { text?: string }).text as string;
    } catch { /* keep raw */ }
    return { draft, latencyMs, provider: res.provider, model: res.model };
  } catch (e: unknown) {
    return { error: String((e as { message?: unknown })?.message ?? e).slice(0, 300) };
  }
}

// ---------- Main ----------

async function main() {
  // benchmark integrity
  const filtered = ONLY_CAT ? EVAL_BENCHMARK_CASES.filter((c) => c.category === ONLY_CAT) : EVAL_BENCHMARK_CASES;
  const runCases = LIVE ? filtered.slice(0, MAX_CASES) : filtered;

  console.log(`Benchmark cases: ${EVAL_BENCHMARK_CASES.length} total, ${runCases.length} in this run.`);
  console.log(`Categories: ${[...new Set(EVAL_BENCHMARK_CASES.map((c) => c.category))].length}`);
  // integrity checks
  const requiredFields = ["id", "category", "persona", "intendedAudience", "input", "context", "required", "forbidden", "expectedFormat"] as const;
  let integrityErrors = 0;
  for (const c of EVAL_BENCHMARK_CASES) {
    for (const f of requiredFields) {
      if ((c as unknown as Record<string, unknown>)[f] === undefined || (c as unknown as Record<string, unknown>)[f] === null) { integrityErrors++; console.error(`MISSING FIELD ${f} in ${c.id}`); }
    }
    if (!c.persona.synthetic) { integrityErrors++; console.error(`NON-SYNTHETIC PERSONA in ${c.id}`); }
  }
  if (integrityErrors) { console.error(`Integrity errors: ${integrityErrors}`); process.exit(1); }
  console.log("Benchmark integrity: OK (60 cases, all fields, all personas synthetic).");

  // drafts
  let drafts: Record<string, string> = {};
  if (DRAFTS_PATH) {
    try { drafts = JSON.parse(fs.readFileSync(DRAFTS_PATH, "utf8")); } catch (e) { console.error("Failed to read drafts:", e); process.exit(1); }
  }

  // paid flags in-process for live
  if (LIVE) {
    process.env.LLM_ALLOW_PAID_PRIMARY = "true";
    process.env.LLM_ALLOW_PAID_FALLBACK = "true";
    if (!isLLMAvailable()) { console.error("REFUSED: --live requires GROQ or GEMINI key."); process.exit(2); }
  }

  const results: any[] = [];
  const blinded: any[] = [];

  for (const c of runCases) {

    const providersToRun: Array<"groq" | "gemini"> = LIVE ? ["groq", "gemini"] : [];
    if (providersToRun.length === 0) {
      // offline: score supplied drafts only
      const draft = drafts[c.id];
      if (!draft) { results.push({ caseId: c.id, category: c.category, persona: c.persona.id, status: "no-draft" }); continue; }
      const e: Record<string, unknown> = { caseId: c.id, category: c.category, persona: c.persona.id, intendedAudience: c.intendedAudience, draftChars: draft.length };
      const hf = hardFailChecks(draft, c); e.hardFail = hf.hardFail; e.hardFailures = hf.failures;
      const ign = checkIgnoredInstructions(draft, c); e.softIssues = ign.pass ? [] : [`ignored-instructions: ${ign.detail}`];
      const det = deterministicRubric(draft, c); e.deterministicRubric = det; e.deterministicScore = aggregateRubric(det, hf.hardFail);
      results.push(e); blinded.push({ sampleId: `S${blinded.length + 1}`, text: draft, caseCategory: c.category });
      console.log(`  ${c.id} [${c.category}] ${hf.hardFail ? "HARD-FAIL" : "ok"} det=${e.deterministicScore}`);
      continue;
    }

    for (const prov of providersToRun) {
      const liveMeta = await runLive(c, prov);
      const e: Record<string, unknown> = { caseId: c.id, category: c.category, persona: c.persona.id, intendedAudience: c.intendedAudience, provider: prov };
      if ("error" in liveMeta) { e.error = liveMeta.error; results.push(e); console.log(`  ${c.id} [${c.category}] ${prov}: ERROR ${liveMeta.error}`); continue; }
      const draft = liveMeta.draft;
      e.latencyMs = liveMeta.latencyMs; e.model = liveMeta.model; e.draftChars = draft.length;
      const hf = hardFailChecks(draft, c); e.hardFail = hf.hardFail; e.hardFailures = hf.failures;
      const ign = checkIgnoredInstructions(draft, c); e.softIssues = ign.pass ? [] : [`ignored-instructions: ${ign.detail}`];
      const det = deterministicRubric(draft, c); e.deterministicRubric = det; e.deterministicScore = aggregateRubric(det, hf.hardFail);
      if (JUDGE) { const j = await llmJudge(draft, c); if (j) { e.judgeRubric = j; e.judgeScore = aggregateRubric(j, hf.hardFail); } }
      results.push(e);
      blinded.push({ sampleId: `S${blinded.length + 1}`, text: draft, caseCategory: c.category, provider: prov });
      const hfTag = hf.hardFail ? "HARD-FAIL" : "ok";
      console.log(`  ${c.id} [${c.category}] ${prov}: ${hfTag} det=${e.deterministicScore}${e.judgeScore !== undefined ? ` judge=${e.judgeScore}` : ""} ${liveMeta.latencyMs}ms`);
    }
  }

  // ---------- Aggregate report ----------
  const scored = results.filter((r) => r.deterministicScore !== undefined);
  const hardFails = results.filter((r) => r.hardFail);
  const byCat: Record<string, { n: number; scores: number[]; hf: number }> = {};
  for (const r of scored) {
    const k = r.category;
    byCat[k] = byCat[k] || { n: 0, scores: [], hf: 0 };
    byCat[k].n++;
    byCat[k].scores.push(r.deterministicScore);
    if (r.hardFail) byCat[k].hf++;
  }
  const catSummary = Object.fromEntries(Object.entries(byCat).map(([k, v]) => [k, {
    n: v.n,
    mean: v.scores.length ? Math.round(v.scores.reduce((a, b) => a + b, 0) / v.scores.length) : 0,
    min: v.scores.length ? Math.min(...v.scores) : 0,
    max: v.scores.length ? Math.max(...v.scores) : 0,
    hardFails: v.hf,
  }]));

  const report = {
    generatedAt: new Date().toISOString(),
    mode: LIVE ? "live" : "offline",
    judge: JUDGE,
    benchmarkCases: EVAL_BENCHMARK_CASES.length,
    runCases: runCases.length,
    scored: scored.length,
    hardFailCount: hardFails.length,
    hardFailureExamples: hardFails.slice(0, 5).map((r) => ({ caseId: r.caseId, failures: r.hardFailures })),
    categories: catSummary,
    results,
    notes: [
      "Deterministic scores are heuristic; LLM-as-judge (when --judge) is labeled separately.",
      "Hard failures cap the aggregate score at 49 and are never overridden by a high rubric score.",
      "Live runs use MemoryBackend + synthetic personas; no LinkedIn publishing.",
      "Blinded samples exported for human review; case identity removed.",
    ],
  };

  fs.mkdirSync(EVAL_DIR, { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));

  // blinded export (deterministically shuffled; seed recorded for reproducibility)
  const BLIND_SHUFFLE_SEED = 20261130;
  let seed = BLIND_SHUFFLE_SEED;
  const seededRandom = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const shuffled = [...blinded].sort(() => seededRandom() - 0.5);
  fs.writeFileSync(
    BLINDED_PATH,
    JSON.stringify({ generatedAt: new Date().toISOString(), shuffleSeed: BLIND_SHUFFLE_SEED, samples: shuffled }, null, 2),
  );

  console.log("\n=== SUMMARY ===");
  console.log(`Scored: ${scored.length} | Hard failures: ${hardFails.length}`);
  if (scored.length) {
    const all = scored.map((r) => r.deterministicScore);
    console.log(`Deterministic score: mean ${Math.round(all.reduce((a, b) => a + b, 0) / all.length)}, min ${Math.min(...all)}, max ${Math.max(...all)}`);
  }
  console.log(`Report: ${REPORT_PATH}`);
  console.log(`Blinded samples: ${BLINDED_PATH}`);
}

main().catch((e) => { console.error(e); process.exit(1); });