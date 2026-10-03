/**
 * Angle Engine v2 — semantic rerank SHADOW TRIAL runner (experiment only).
 *
 * Production is untouched: this script drives the shadow module directly.
 * For each case it records the deterministic winner + confidence, runs the
 * blind semantic reranker, and for flips generates BOTH posts fresh with the
 * current prompt (fair comparison) + gate/metrics each side identically.
 *
 * Coverage:
 *   default: full 36-case matrix (triggered AMBIGUOUS + HIGH controls).
 *   --only <id> / --ids a,b,c: subset; writes sidecars, never canonical.
 *   --merge-sidecars: fold angle-rerank-*.json sidecars into canonical files.
 *
 *   BENCH_PACE_MS=45000 npx tsx scripts/angle-rerank.ts --live [--all]
 *
 * Outputs: eval/angle-rerank.json + eval/angle-rerank.md (+ sidecars)
 */
import fs from "node:fs";
import path from "node:path";
import "./loadEnv";
import { selectAngle, jaccardSimilarity, type AngleCandidate } from "@/lib/content/angles";
import {
  buildPersonaProfile,
  scorePersonaRelevance,
  type PersonaProfile,
} from "@/lib/content/personaProfile";
import { classifyAngleConfidence, GENERIC_ANGLE_CLASSES } from "@/lib/content/angleConfidence";
import { buildEvidence, formatEvidenceForPrompt } from "@/lib/content/evidence";
import { buildContentGenerationPrompt, CONTENT_GENERATOR_SYSTEM_PROMPT } from "@/lib/content/prompts";
import { selectHookFormula } from "@/lib/content/hookFormulas";
import { runQualityGate } from "@/lib/content/qualityGate";
import { analyzeProvenance, summarizeProvenance } from "@/lib/content/provenance";
import { validateGeneratedOutput } from "@/lib/content/validator";
import { sanitizeModelJson } from "@/lib/content/generator";
import {
  runSemanticRerank,
  type ShadowRerankInput,
} from "@/lib/content/semanticRerank";
import { generateLLMResponse, getGeminiModel, isLLMAvailable } from "@/lib/llm/client";
import { BENCH_CASES, BENCH_PERSONA_MAP, type BenchCase, type BenchPersona } from "@/lib/content/benchCases";

/** Flash-Lite list pricing (Sep 2026 aggregators): $0.30 / $2.50 per 1M
 *  in/out tokens. Tokens estimated as chars/4 — labeled estimates. */
const PRICE_IN_PER_M = 0.3;
const PRICE_OUT_PER_M = 2.5;

const PACE_MS = Math.max(0, parseInt(process.env.BENCH_PACE_MS || "0", 10) || 0);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

interface EvalCase {
  id: string;
  bench: BenchCase;
  persona: BenchPersona;
  evidenceFacts: string[];
  evidenceBlock: string;
  candidates: AngleCandidate[];
  detWinner: string;
  detMargin: number;
  detConfidence: string;
  detReasons: string[];
  caseType: "triggered" | "control";
}

function buildEvalCase(c: BenchCase): EvalCase {
  const persona = BENCH_PERSONA_MAP[c.personaId];
  const evidence = buildEvidence(
    { title: c.sourceTitle, url: c.sourceUrl, text: c.research }, c.idea,
  );
  const evidenceFacts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];
  const selection = selectAngle({
    idea: c.idea, title: c.title, expertise: persona.expertise,
    audience: persona.targetAudience, rules: persona.rules,
    stories: c.story ? [{ workspaceId: "bench", category: c.story.category, title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, tags: [] }] : [],
    evidenceFacts, hasSource: true,
    recentTitles: BENCH_CASES.filter((o) => o.id !== c.id).map((o) => o.title),
    recentTexts: [],
  } as never);
  const sorted = selection.candidates;
  const margin = sorted.length > 1
    ? Math.round((sorted[0].scores.total - sorted[1].scores.total) * 10) / 10
    : 0;
  const conf = classifyAngleConfidence(selection, `${c.title} ${c.idea}`);
  return {
    id: c.id, bench: c, persona, evidenceFacts,
    evidenceBlock: formatEvidenceForPrompt(evidence),
    candidates: sorted, detWinner: sorted[0].class, detMargin: margin,
    detConfidence: conf.level, detReasons: conf.reasons,
    caseType: conf.level === "AMBIGUOUS" ? "triggered" : "control",
  };
}

function toShadowInput(e: EvalCase): ShadowRerankInput {
  const c = e.bench;
  return {
    signalTitle: c.title,
    idea: c.idea,
    personaName: e.persona.name,
    expertise: e.persona.expertise || [],
    audience: e.persona.targetAudience,
    tone: e.persona.tone,
    rules: e.persona.rules || [],
    evidenceFacts: e.evidenceFacts,
    story: c.story ? {
      category: c.story.category, title: c.story.title,
      detail: c.story.detail, metrics: c.story.metrics,
    } : null,
    recentTitles: BENCH_CASES.filter((o) => o.id !== c.id).map((o) => o.title),
    candidates: e.candidates.map((x) => ({ class: x.class, thesis: x.thesis, whyItFits: x.whyItFits })),
    deterministicWinner: e.detWinner,
  };
}

interface PostMetrics {
  highs: number;
  mediums: number;
  issueCodes: string[];
  unsupported: number;
  numbers: number;
  properNouns: number;
  chars: number;
  hashtags: number;
  questionEnding: boolean;
  /** §7 comparison axes, all deterministic. */
  axes: {
    /** Concrete anchors the reader could reuse. */
    specificity: number;
    /** Overlap with the persona's expanded topic vocabulary. */
    personaFit: number;
    /** Actionable content: anchors plus directive/imperative phrasing. */
    usefulness: number;
    /** Claims the bounded evidence does not support (lower is better). */
    evidenceGrounding: number;
    /** 1 when the angle class is a generic fallback. */
    genericness: number;
    /** Similarity to the other arm's post (lower = more differentiated). */
    noveltyVsPair: number;
  };
}

const ACTION_PHRASES = [
  /\b(you|your team|we|i) (should|can|need to|must|have to|start|stop|try|use|measure|check|ship|write|read|keep)\b/i,
  /\b(start|stop|try|measure|check|ship|adopt|migrate|instrument|budget|alert on)\b/i,
  /\b(the fix|the rule|the test|the default|the first step|the ask)\b/i,
];

function measurePost(
  text: string, idea: string, stories: { title: string; detail: string; metrics?: string; category: string }[],
  personaRules: string[], evidenceFacts: string[],
  angleClass: string, profile?: PersonaProfile,
): PostMetrics {
  const gate = runQualityGate({
    text, platform: "linkedin", idea,
    stories: stories as never, personaRules, evidenceFacts,
  });
  const prov = summarizeProvenance(analyzeProvenance({
    text, idea, evidenceFacts, stories: stories as never,
  }));
  const numbers = (text.match(/\d/g) || []).length;
  const properNouns = (text.match(/\b[A-Z][a-zA-Z]{2,}(?:\s+[A-Z][a-zA-Z]{2,})*/g) || []).length;
  const actionHits = ACTION_PHRASES.filter((re) => re.test(text)).length;
  return {
    highs: gate.issues.filter((i) => i.severity === "high").length,
    mediums: gate.issues.filter((i) => i.severity === "medium").length,
    issueCodes: gate.issues.map((i) => i.code),
    unsupported: prov.UNSUPPORTED,
    numbers,
    properNouns,
    chars: text.length,
    hashtags: (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length,
    questionEnding: /\?\s*(#[\p{L}\p{N}_]+\s*)*$/u.test(text.trim()),
    axes: {
      specificity: numbers + properNouns,
      // Persona fit is measured on the POST, not the signal: the question is
      // whether the finished draft reads like this user, which is what the
      // reranker was asked to optimize.
      personaFit: profile ? scorePersonaRelevance(text, profile) : 0,
      usefulness: numbers + properNouns + actionHits * 2,
      evidenceGrounding: prov.UNSUPPORTED,
      genericness: GENERIC_ANGLE_CLASSES.has(angleClass) ? 1 : 0,
      noveltyVsPair: 0, // filled in by comparePosts, needs both arms
    },
  };
}

/** Production-identical prompt construction, forced angle. Gate only, no
 *  rewrite — both arms measured identically. */
async function generateForcedAngle(e: EvalCase, angleClass: string): Promise<{ text: string; latencyMs: number; promptChars: number }> {
  const c = e.bench;
  const p = e.persona;
  const stories = c.story ? [{
    title: c.story.title, detail: c.story.detail,
    metrics: c.story.metrics, category: c.story.category,
  }] : [];
  const hook = selectHookFormula({
    idea: `${c.title} ${c.idea}`, expertise: p.expertise,
    storyCategories: stories.map((s) => s.category),
  });
  const thesis = e.candidates.find((x) => x.class === angleClass)?.thesis || angleClass;
  const prompt = buildContentGenerationPrompt({
    idea: c.idea, title: c.title, platforms: ["linkedin"],
    sourceContext: { title: c.sourceTitle, url: c.sourceUrl, text: c.research },
    generationConfig: {
      tone: p.tone, audience: p.targetAudience, style: p.writingStyle,
      instructions: (p.rules || []).join("; "),
    } as never,
    stories,
    hookFormula: { name: hook.name, openingPattern: hook.openingPattern, progression: hook.progression },
    angle: { class: angleClass, thesis },
    relevance: {
      signal: c.title, whyRelevant: "experiment", userExpertise: (p.expertise || []).join(", "),
      likelyAudience: p.targetAudience, bestAngle: `${angleClass}: ${thesis}`,
    } as never,
    evidenceBlock: e.evidenceBlock,
  });
  const system = `${CONTENT_GENERATOR_SYSTEM_PROMPT}\n\nCreator Persona Context: You are writing on behalf of ${p.name}. Tone: ${p.tone}. Audience: ${p.targetAudience || "builders"}.`;
  const t0 = Date.now();
  const raw = await generateLLMResponse(prompt, system, true);
  const latencyMs = Date.now() - t0;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Writer returned non-JSON.");
  const parsed = JSON.parse(sanitizeModelJson(raw.slice(start, end + 1)));
  const out = validateGeneratedOutput(parsed);
  if (!out.isValid || !out.data) throw new Error(`Writer output invalid: ${out.error}`);
  const li = out.data.variants.find((v) => v.platform === "linkedin") ?? out.data.variants[0];
  return { text: li.text, latencyMs, promptChars: prompt.length };
}

type PostVerdict = "improved" | "worsened" | "unchanged";

/** Deterministic per-axis comparison across the six §7 dimensions. The
 *  `improved`/`worsened` label stays on the GATE + grounding rule (a post
 *  with more high-severity gate failures is worse no matter how pretty it
 *  is); the axes are reported alongside so a reviewer can see WHY, and can
 *  disagree with the label. `noveltyVsPair` is symmetric per pair. */
function comparePosts(
  det: PostMetrics, sem: PostMetrics, detText: string, semText: string,
): {
  verdict: PostVerdict;
  reason: string;
  axes: Record<string, "det" | "sem" | "tie">;
  axisDelta: Record<string, number>;
} {
  const sim = jaccardSimilarity(detText, semText);
  det.axes.noveltyVsPair = Math.round(sim * 100) / 100;
  sem.axes.noveltyVsPair = Math.round(sim * 100) / 100;

  const pairs: [string, number, number, boolean][] = [
    // label, det value, sem value, higherIsBetter
    ["specificity", det.axes.specificity, sem.axes.specificity, true],
    ["personaFit", det.axes.personaFit, sem.axes.personaFit, true],
    ["usefulness", det.axes.usefulness, sem.axes.usefulness, true],
    ["evidenceGrounding", det.axes.evidenceGrounding, sem.axes.evidenceGrounding, false],
    ["genericness", det.axes.genericness, sem.axes.genericness, false],
  ];
  const axes: Record<string, "det" | "sem" | "tie"> = {};
  const axisDelta: Record<string, number> = {};
  for (const [label, d, s, higherBetter] of pairs) {
    axisDelta[label] = Math.round((s - d) * 100) / 100;
    axes[label] = d === s ? "tie" : (higherBetter ? (s > d ? "sem" : "det") : (s < d ? "sem" : "det"));
  }

  const specDet = det.numbers + det.properNouns;
  const specSem = sem.numbers + sem.properNouns;
  let verdict: PostVerdict;
  let reason: string;
  if (sem.highs < det.highs && sem.mediums <= det.mediums && sem.unsupported <= det.unsupported && specSem >= specDet) {
    verdict = "improved";
    reason = `highs ${det.highs}→${sem.highs}, unsupported ${det.unsupported}→${sem.unsupported}, specificity ${specDet}→${specSem}`;
  } else if (sem.highs > det.highs || sem.unsupported > det.unsupported || (sem.highs === det.highs && sem.mediums > det.mediums + 1)) {
    verdict = "worsened";
    reason = `highs ${det.highs}→${sem.highs}, mediums ${det.mediums}→${sem.mediums}, unsupported ${det.unsupported}→${sem.unsupported}`;
  } else {
    verdict = "unchanged";
    reason = `highs ${det.highs}→${sem.highs}, mediums ${det.mediums}→${sem.mediums}, unsupported ${det.unsupported}→${sem.unsupported}, specificity ${specDet}→${specSem}`;
  }
  return { verdict, reason, axes, axisDelta };
}

function mergeSidecars(outDir: string): void {
  const files = fs.readdirSync(outDir).filter((f) => /^angle-rerank-.+\.json$/.test(f) && f !== "angle-rerank.json");
  if (files.length === 0) {
    console.log("merge-sidecars: no sidecar files found.");
    return;
  }
  const merged: Record<string, Record<string, unknown>> = {};
  for (const f of files.sort()) {
    const payload = JSON.parse(fs.readFileSync(path.join(outDir, f), "utf-8")) as { rows?: Record<string, unknown>[] };
    for (const row of payload.rows || []) {
      const r = row as { id: string };
      merged[r.id] = row;
    }
  }
  const rows = Object.values(merged);
  const flips = rows.filter((r) => (r.rerank as { flipped?: boolean } | undefined)?.flipped).length;
  const payload = {
    generatedAt: new Date().toISOString(),
    mergedFrom: files,
    model: getGeminiModel(),
    blindRerank: true,
    cases: rows.length,
    flips,
    rows,
  };
  fs.writeFileSync(path.join(outDir, "angle-rerank.json"), JSON.stringify(payload, null, 2), "utf-8");
  console.log(`merge-sidecars: ${rows.length} rows from ${files.length} files -> eval/angle-rerank.json (flips=${flips})`);
}

async function main(): Promise<void> {
  if (process.argv.includes("--merge-sidecars")) {
    mergeSidecars(path.join(process.cwd(), "eval"));
    return;
  }
  const live = process.argv.includes("--live");
  if (!live || !isLLMAvailable()) {
    console.error("REFUSED: shadow trial requires --live with GEMINI_API_KEY. Offline analysis lives in scripts/angle-eval.ts.");
    process.exit(2);
  }
  const only = arg("--only");
  const idsArg = arg("--ids");
  const idsFilter = only ? [only] : idsArg ? idsArg.split(",").map((s) => s.trim()).filter(Boolean) : null;
  const ids = (idsFilter || BENCH_CASES.map((c) => c.id)).filter((id) => BENCH_CASES.some((c) => c.id === id));
  if (ids.length === 0) { console.error("No cases selected."); process.exit(2); }
  const filtered = idsFilter !== null;

  const rows: Record<string, unknown>[] = [];
  let flips = 0; let improved = 0; let worsened = 0; let unchanged = 0;
  let triggered = 0; let controls = 0; let falseFlips = 0;
  let rerankAttempts = 0; let rerankFallbacks = 0;
  let invalidOutput = 0; let invalidClass = 0; let timeouts = 0; let quotaFailures = 0;
  const rerankLat: number[] = [];
  const detLat: number[] = [];
  const genLat: number[] = [];
  let inTokens = 0; let outTokens = 0;

  for (const id of ids) {
    const c = BENCH_CASES.find((x) => x.id === id)!;
    const t0 = Date.now();
    const e = buildEvalCase(c);
    detLat.push(Date.now() - t0);
    if (e.caseType === "triggered") triggered++; else controls++;
    const stories = c.story ? [{
      title: c.story.title, detail: c.story.detail,
      metrics: c.story.metrics, category: c.story.category,
    }] : [];
    const row: Record<string, unknown> = {
      id, detWinner: e.detWinner, detMargin: e.detMargin,
      detConfidence: e.detConfidence, detReasons: e.detReasons,
      caseType: e.caseType,
      candidates: e.candidates.map((x) => x.class),
    };
    try {
      const r = await runSemanticRerank(toShadowInput(e));
      rerankAttempts++;
      rerankLat.push(r.latencyMs);
      inTokens += r.estInputTokens;
      outTokens += r.estOutputTokens;
      row.rerank = {
        best: r.selectedAngle, rationale: r.rationale, confidence: r.confidence,
        latencyMs: r.latencyMs, fallback: r.fallback, error: r.error,
        estInputTokens: r.estInputTokens, estOutputTokens: r.estOutputTokens,
        flipped: r.didFlip,
      };
      // Failure taxonomy, kept separate: a malformed OUTPUT is a different
      // defect from an operational FAILURE, and both differ from a valid pick
      // that simply disagreed with the deterministic winner.
      if (r.fallback) {
        rerankFallbacks++;
        const err = r.error || "";
        if (/invalid class/i.test(err)) invalidClass++;
        else if (/timed out/i.test(err)) timeouts++;
        else if (/non-JSON|unparseable/i.test(err)) invalidOutput++;
        else if (/quota|rate|429/i.test(err)) quotaFailures++;
        else if (err) quotaFailures++;
      }
      if (r.didFlip && !r.fallback) {
        flips++;
        if (e.caseType === "control") falseFlips++;
        // Both arms fresh with the current prompt: fair comparison.
        const detGen = await generateForcedAngle(e, e.detWinner);
        genLat.push(detGen.latencyMs);
        outTokens += Math.round(detGen.text.length / 2);
        const semGen = await generateForcedAngle(e, r.selectedAngle);
        genLat.push(semGen.latencyMs);
        outTokens += Math.round(semGen.text.length / 2);
        const profile = buildPersonaProfile({
          expertise: e.persona.expertise,
          audience: e.persona.targetAudience,
          rules: e.persona.rules,
          stories: c.story ? [{ workspaceId: "bench", ...c.story, tags: [] }] : [],
        });
        const detMetrics = measurePost(detGen.text, c.idea, stories, e.persona.rules || [], e.evidenceFacts, e.detWinner, profile);
        const semMetrics = measurePost(semGen.text, c.idea, stories, e.persona.rules || [], e.evidenceFacts, r.selectedAngle, profile);
        const cmp = comparePosts(detMetrics, semMetrics, detGen.text, semGen.text);
        if (cmp.verdict === "improved") improved++;
        else if (cmp.verdict === "worsened") worsened++;
        else unchanged++;
        row.postComparison = {
          semAngle: r.selectedAngle, verdict: cmp.verdict, reason: cmp.reason,
          axes: cmp.axes, axisDelta: cmp.axisDelta,
          det: detMetrics, sem: semMetrics,
          detPost: detGen.text, semPost: semGen.text,
          detGenLatencyMs: detGen.latencyMs, semGenLatencyMs: semGen.latencyMs,
        };
      }
    } catch (err) {
      row.error = ((err as Error)?.message || "shadow trial failed").slice(0, 200);
    }
    rows.push(row);
    if (PACE_MS > 0) await sleep(PACE_MS);
  }

  const rerankCost = (inTokens / 1e6) * PRICE_IN_PER_M + (outTokens / 1e6) * PRICE_OUT_PER_M;
  const lat = [...rerankLat].sort((a, b) => a - b);
  const pct = (p: number): number => lat.length ? lat[Math.min(lat.length - 1, Math.ceil(p * lat.length) - 1)] : 0;
  const det = [...detLat].sort((a, b) => a - b);
  const detPct = (p: number): number => det.length ? det[Math.min(det.length - 1, Math.ceil(p * det.length) - 1)] : 0;
  const gen = [...genLat].sort((a, b) => a - b);
  const genPct = (p: number): number => gen.length ? gen[Math.min(gen.length - 1, Math.ceil(p * gen.length) - 1)] : 0;
  // Operational failure = anything the operator would have to look at
  // (transport error, quota, timeout). A malformed output is counted
  // separately because it is a prompt/schema defect, not an outage.
  const rerankFailures = timeouts + quotaFailures;
  const rate = (n: number): number => (rerankAttempts ? Math.round((n / rerankAttempts) * 1000) / 1000 : 0);
  const payload = {
    generatedAt: new Date().toISOString(),
    model: getGeminiModel(),
    blindRerank: true,
    shadowOnly: true,
    cases: rows.length,
    triggered, controls,
    flips, falseFlips, improved, worsened, unchanged,
    rerankAttempts,
    rerankFallbacks,
    invalidOutputRate: rate(invalidOutput + invalidClass),
    invalidOutput,
    invalidClass,
    timeouts,
    quotaFailures,
    rerankFailureRate: rate(rerankFailures),
    detLatencyMs: { n: det.length, p50: detPct(0.5), p95: detPct(0.95) },
    rerankLatencyMs: { n: lat.length, p50: pct(0.5), p95: pct(0.95) },
    generationLatencyMs: { n: gen.length, p50: genPct(0.5), p95: genPct(0.95) },
    // §10 overhead model. Always-on = deterministic only (it runs on every
    // draft). Triggered = deterministic + rerank on the share of drafts the
    // confidence gate marks AMBIGUOUS. The reranker's ~2s is added to the
    // draft pipeline, which is asynchronous, so the relevant number is the
    // ADDED share of wall-clock, not the total.
    overhead: {
      alwaysOnMs: detPct(0.5),
      triggeredMs: detPct(0.5) + pct(0.5),
      triggerRate: rows.length ? Math.round((triggered / rows.length) * 1000) / 1000 : 0,
      expectedAddedMsPerDraft: rows.length
        ? Math.round(pct(0.5) * (triggered / rows.length) * 100) / 100
        : 0,
    },
    estTokens: { input: inTokens, output: outTokens },
    estCostUsd: Math.round(rerankCost * 1e6) / 1e6,
    pricingNote: `Flash-Lite list ≈ $${PRICE_IN_PER_M}/$${PRICE_OUT_PER_M} per 1M in/out tokens (Sep 2026 aggregators); tokens estimated as chars/4, not metered.`,
    rows,
  };
  const outDir = path.join(process.cwd(), "eval");
  fs.mkdirSync(outDir, { recursive: true });
  const suffix = filtered ? `-${ids.length === 1 ? ids[0] : `${ids.length}cases`}` : "";
  fs.writeFileSync(path.join(outDir, `angle-rerank${suffix}.json`), JSON.stringify(payload, null, 2), "utf-8");

  const sections = (rows as { id: string; detWinner: string; caseType: string; detConfidence: string; detReasons: string[]; rerank?: { best: string; rationale: string; confidence: string; flipped: boolean; fallback: boolean; error?: string }; postComparison?: { semAngle: string; verdict: string; reason: string; axes: Record<string, string>; axisDelta: Record<string, number>; detPost: string; semPost: string }; error?: string }[])
    .map((r) => {
      const head = `## ${r.id} [${r.caseType}] — deterministic: ${r.detWinner} → reranker: ${r.rerank?.best || "(error)"}${r.rerank?.flipped ? " (FLIP)" : ""}`;
      if (r.error) return `${head}\n\nERROR: ${r.error}`;
      const pc = r.postComparison;
      const body = [
        `DETERMINISTIC CONFIDENCE: ${r.detConfidence} — ${(r.detReasons || []).join("; ")}`,
        `RERANKER: ${r.rerank?.rationale || ""} (confidence: ${r.rerank?.confidence}${r.rerank?.fallback ? `; FALLBACK: ${r.rerank?.error}` : ""})`,
        pc ? `POST VERDICT (deterministic rule): ${pc.verdict} — ${pc.reason}` : `No flip: no post generated.`,
      ];
      if (pc) {
        const axisRows = Object.entries(pc.axes || {})
          .map(([k, v]) => `  - ${k}: ${v} (sem−det ${pc.axisDelta[k] >= 0 ? "+" : ""}${pc.axisDelta[k]})`)
          .join("\n");
        body.push(`§7 AXES:\n${axisRows}`);
        body.push(`DETERMINISTIC-ANGLE POST [${r.detWinner}]:\n${pc.detPost}`);
        body.push(`SEMANTIC-ANGLE POST [${pc.semAngle}]:\n${pc.semPost}`);
        body.push(`REVIEWER PREFERENCE (fill in): deterministic / semantic / tie — reason: ___`);
      }
      return `${head}\n\n${body.join("\n\n")}`;
    });
  fs.writeFileSync(
    path.join(outDir, `angle-rerank${suffix}.md`),
    `# Semantic rerank shadow trial (blind, ${getGeminiModel()})${filtered ? ` — filtered: ${ids.join(",")}` : ""}\n\nFlips ${flips}/${rows.length} (false flips on controls: ${falseFlips}); posts improved ${improved}, worsened ${worsened}, unchanged ${unchanged}. Metric rule in script header; human preference is manual.\n\n---\n\n${sections.join("\n\n---\n\n")}\n`,
    "utf-8",
  );

  console.log("=== Angle rerank shadow trial ===");
  console.log(`cases=${rows.length} triggered=${triggered} controls=${controls} flips=${flips} falseFlips=${falseFlips} improved=${improved} worsened=${worsened} unchanged=${unchanged}`);
  console.log(`rerank p50/p95=${pct(0.5)}/${pct(0.95)}ms estTokens in/out=${inTokens}/${outTokens} estCost=$${payload.estCostUsd}`);
  console.log(`results: eval/angle-rerank${suffix}.json + eval/angle-rerank${suffix}.md`);
}

main().catch((err) => {
  console.error("Shadow trial failed:", (err as Error).message);
  process.exit(1);
});
