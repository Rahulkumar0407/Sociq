/**
 * Angle Engine v2 — consolidated audit report (§11).
 *
 * One place that answers every question the promotion decision depends on,
 * computed from three sources so each number is traceable:
 *
 *   1. THIS script, offline and deterministic: the full 36-case matrix run
 *      through the real angle engine — confidence classification, trigger
 *      rate, candidate coverage, persona-relevance distribution, winner
 *      diversity, and measured deterministic latency (p50/p95).
 *   2. eval/linkedin-bench-v3.json, if present: question-ending rate and
 *      closing-type distribution for GENERATED posts (needs a --live run).
 *   3. eval/angle-rerank.json, if present: the live shadow trial — flips,
 *      false flips on controls, reranker invalid-output and failure rates,
 *      rerank/generation latency.
 *
 * Plus eval/angle-v2-review-verdicts.json, if present: reviewer labels for
 * the deterministic winners and the flipped pairs. Those labels are the only
 * place "wrong selection" and "human-preferred flip" can come from — they are
 * NEVER inferred. Missing labels report as `null`, not as a guess.
 *
 *   npx tsx scripts/angle-audit.ts
 *
 * Outputs: eval/angle-audit.json + eval/angle-audit.md
 */
import fs from "node:fs";
import path from "node:path";
import "./loadEnv";
import { selectAngle } from "@/lib/content/angles";
import { classifyAngleConfidence, GENERIC_ANGLE_CLASSES } from "@/lib/content/angleConfidence";
import { buildEvidence } from "@/lib/content/evidence";
import { isLLMAvailable } from "@/lib/llm/client";
import { BENCH_CASES, BENCH_PERSONA_MAP } from "@/lib/content/benchCases";

const EVAL_DIR = path.join(process.cwd(), "eval");

type Verdict = "correct" | "wrong" | "tie" | "coverage-failure";

interface CaseRow {
  id: string;
  persona: string;
  winner: string;
  candidates: string[];
  eligibleSpecific: string[];
  coverageFailure: boolean;
  dominantTrait: string | null;
  evidenceLevel: string;
  audienceKind: string;
  expertiseMatch: boolean;
  confidence: "HIGH" | "AMBIGUOUS";
  margin: number;
  tie: boolean;
  winnerSpecific: boolean;
  winnerQuality: string;
  winnerEvidence: number;
  personaRelevance: number;
  maxPersonaRelevance: number;
  reasons: string[];
  latencyMs: number;
  reviewerVerdict: Verdict | null;
  reviewerPreferred: string | null;
}

function pct(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  return Math.round(s[Math.max(0, Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1))] * 100) / 100;
}

function readJson<T>(file: string): T | null {
  const p = path.join(EVAL_DIR, file);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
  } catch {
    return null;
  }
}

/**
 * Newest mtime across the files that define engine behaviour. An artifact
 * older than this was produced by a DIFFERENT engine, and reporting its
 * numbers as current evidence would be fabrication — the previous
 * question-ending rate in eval/linkedin-bench-v3.json predated the prompt
 * change that removed the mandatory discussion prompt, so it measures the
 * old prompt, not this one.
 */
function engineMtime(): number {
  const files = [
    "lib/content/angles.ts",
    "lib/content/signalProfile.ts",
    "lib/content/personaProfile.ts",
    "lib/content/angleConfidence.ts",
    "lib/content/semanticRerank.ts",
    "lib/content/prompts.ts",
    "lib/content/structure.ts",
    "lib/content/generator.ts",
  ];
  let newest = 0;
  for (const f of files) {
    const p = path.join(process.cwd(), f);
    if (fs.existsSync(p)) newest = Math.max(newest, fs.statSync(p).mtimeMs);
  }
  return newest;
}

/** null when absent; `{ stale: true }` when older than the engine. */
function freshness<T extends { generatedAt?: string }>(doc: T | null): "ok" | "missing" | "stale" {
  if (!doc) return "missing";
  if (!doc.generatedAt) return "stale";
  const t = Date.parse(doc.generatedAt);
  if (Number.isNaN(t)) return "stale";
  return t >= engineMtime() ? "ok" : "stale";
}

function tally<T extends string>(items: T[]): Record<string, number> {
  return items.reduce<Record<string, number>>((acc, x) => {
    acc[x] = (acc[x] || 0) + 1;
    return acc;
  }, {});
}

/**
 * Why are the live metrics missing? Distinguishes "not run yet" from "cannot
 * run": a present-but-exhausted API key looks identical to a fresh one until
 * a call is made, and a report that silently shows `null` is indistinguishable
 * from one that hides a broken key.
 *
 *   npx tsx scripts/angle-audit.ts --probe
 */
async function probeLlm(): Promise<{ available: boolean; status: string; detail: string }> {
  if (!isLLMAvailable()) {
    return { available: false, status: "no-key", detail: "GEMINI_API_KEY is not set" };
  }
  const key = (process.env.GEMINI_API_KEY || "").trim();
  const model = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: "ok" }] }],
          generationConfig: { maxOutputTokens: 8 },
        }),
      },
    );
    if (res.ok) return { available: true, status: "ok", detail: `${model} responded` };
    const body = (await res.text()).replace(/\s+/g, " ").slice(0, 200);
    return {
      available: false,
      status: `http-${res.status}`,
      detail: body,
    };
  } catch (err) {
    return { available: false, status: "network-error", detail: String((err as Error)?.message || err).slice(0, 200) };
  }
}

async function main(): Promise<void> {
  const verdictsDoc = readJson<{ verdicts?: Record<string, { verdict: string; preferred: string | null }> }>(
    "angle-v2-review-verdicts.json",
  );
  const verdicts = verdictsDoc?.verdicts || {};
  const benchDoc = readJson<{
    generatedAt?: string;
    live?: boolean;
    summary?: {
      liveRuns?: number;
      angleDiversity?: number;
      angleAudit?: Record<string, unknown>;
      diversity?: { questionEndingRate?: number; bulletRate?: number } | null;
      structuralDiversity?: { closingTypes?: Record<string, number>; ctaRate?: number; n?: number } | null;
      latency?: Record<string, { n?: number; mean?: number; p50?: number; p95?: number }>;
    };
  }>("linkedin-bench-v3.json");
  const rerankDoc = readJson<{
    generatedAt?: string;
    model?: string;
    cases?: number;
    triggered?: number;
    controls?: number;
    flips?: number;
    falseFlips?: number;
    improved?: number;
    worsened?: number;
    unchanged?: number;
    rerankAttempts?: number;
    invalidOutputRate?: number;
    invalidOutput?: number;
    invalidClass?: number;
    timeouts?: number;
    quotaFailures?: number;
    rerankFailureRate?: number;
    detLatencyMs?: { n?: number; p50?: number; p95?: number };
    rerankLatencyMs?: { n?: number; p50?: number; p95?: number };
    generationLatencyMs?: { n?: number; p50?: number; p95?: number };
    overhead?: Record<string, number>;
    estCostUsd?: number;
    rows?: {
      id: string;
      caseType: string;
      detWinner: string;
      detConfidence: string;
      postComparison?: { semAngle: string; verdict: string };
    }[];
  }>("angle-rerank.json");

  const benchFresh = freshness(benchDoc);
  const rerankFresh = freshness(rerankDoc);
  const probe = process.argv.includes("--probe") ? await probeLlm() : null;
  const liveNeeded = !(
    (rerankDoc && rerankFresh === "ok") &&
    benchDoc && benchFresh === "ok" && benchDoc.live
  );
  const blockedNote = liveNeeded
    ? [
      "Live metrics are ABSENT and are reported as `null`, never estimated.",
      probe && !probe.available
        ? `A live probe FAILED (${probe.status}): ${probe.detail}`
        : probe
          ? "A live probe succeeded, so the runs simply have not been executed yet."
          : "Run with --probe to distinguish an exhausted key from an un-run benchmark.",
      "To produce them: `npx tsx scripts/bench-linkedin-writer-v3.ts --live` then `npx tsx scripts/angle-rerank.ts --live`.",
    ].join(" ")
    : null;
  const benchStaleNote = benchFresh === "stale"
    ? `eval/linkedin-bench-v3.json predates the current engine (generated ${benchDoc?.generatedAt}); its numbers describe the previous prompt and are EXCLUDED.`
    : "";

  // ── 1. Deterministic pass over the full matrix ───────────────────
  // Reported twice: COLD is the first call per case (includes regex-cache and
  // JIT warmup, and is what a very first draft pays), WARM is steady state
  // across repeated passes. A single cold sample makes p95 look like a
  // latency regression when it is really one-time initialisation.
  const rows: CaseRow[] = [];
  const latCold: number[] = [];
  const latWarm: number[] = [];
  for (const c of BENCH_CASES) {
    const persona = BENCH_PERSONA_MAP[c.personaId];
    const evidence = buildEvidence(
      { title: c.sourceTitle, url: c.sourceUrl, text: c.research },
      c.idea,
    );
    const evidenceFacts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];
    const input = {
      // No `description`: the research text is SOURCE material, and passing
      // it as description would score persona relevance against text the
      // angle engine never sees in production.
      idea: c.idea, title: c.title,
      expertise: persona.expertise, audience: persona.targetAudience, rules: persona.rules,
      stories: c.story
        ? [{ workspaceId: "bench", category: c.story.category, title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, tags: [] }]
        : [],
      evidenceFacts, hasSource: true,
      recentTitles: BENCH_CASES.filter((o) => o.id !== c.id).map((o) => o.title),
      recentTexts: [],
    };
    const t0 = process.hrtime.bigint();
    const selection = selectAngle(input);
    const elapsed = Math.round((Number(process.hrtime.bigint() - t0) / 1e6) * 100) / 100;
    latCold.push(elapsed);
    const signal = `${c.title || ""} ${c.idea}`.trim();
    const conf = classifyAngleConfidence(selection, signal);
    const v = verdicts[c.id];
    rows.push({
      id: c.id,
      persona: persona.id,
      winner: selection.winner.class,
      candidates: selection.candidates.map((x) => x.class),
      eligibleSpecific: selection.coverage.eligibleSpecific,
      coverageFailure: selection.coverage.coverageFailure,
      dominantTrait: selection.coverage.profile.dominantTrait,
      evidenceLevel: selection.coverage.profile.evidenceLevel,
      audienceKind: selection.coverage.profile.audienceKind,
      expertiseMatch: selection.coverage.profile.expertiseMatch,
      confidence: conf.level,
      margin: conf.facts.margin,
      tie: conf.facts.tie,
      winnerSpecific: conf.facts.winnerSpecific,
      winnerQuality: conf.facts.winnerQuality,
      winnerEvidence: conf.facts.winnerEvidence,
      personaRelevance: selection.winner.scores.personaRelevance,
      maxPersonaRelevance: Math.max(...selection.candidates.map((x) => x.scores.personaRelevance)),
      reasons: conf.reasons,
      latencyMs: elapsed,
      reviewerVerdict: (v?.verdict as Verdict) ?? null,
      reviewerPreferred: v?.preferred ?? null,
    });
  }

  // Warm pass: same inputs, 5 repeats, all selections discarded.
  const warmInputs = BENCH_CASES.map((c) => {
    const persona = BENCH_PERSONA_MAP[c.personaId];
    const evidence = buildEvidence({ title: c.sourceTitle, url: c.sourceUrl, text: c.research }, c.idea);
    return {
      idea: c.idea, title: c.title,
      expertise: persona.expertise, audience: persona.targetAudience, rules: persona.rules,
      stories: c.story
        ? [{ workspaceId: "bench", category: c.story.category, title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, tags: [] }]
        : [],
      evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
      hasSource: true,
      recentTitles: BENCH_CASES.filter((o) => o.id !== c.id).map((o) => o.title),
      recentTexts: [] as string[],
    };
  });
  for (let i = 0; i < 5; i++) {
    for (const input of warmInputs) {
      const t = process.hrtime.bigint();
      selectAngle(input);
      latWarm.push(Math.round((Number(process.hrtime.bigint() - t) / 1e6) * 1000) / 1000);
    }
  }

  const total = rows.length;
  const triggered = rows.filter((r) => r.confidence === "AMBIGUOUS").length;
  const controls = rows.filter((r) => r.confidence === "HIGH").length;
  const coverageFailures = rows.filter((r) => r.coverageFailure);
  const genericWinners = rows.filter((r) => GENERIC_ANGLE_CLASSES.has(r.winner));
  const zeroPersona = rows.filter((r) => r.maxPersonaRelevance === 0);
  const labelled = rows.filter((r) => r.reviewerVerdict !== null);
  const detWrong = labelled.filter((r) => r.reviewerVerdict === "wrong");
  const detWrongTriggered = detWrong.filter((r) => r.confidence === "AMBIGUOUS");

  // v1 reviewer labels, re-evaluated against the v2 winner. The label says
  // "the winner at the time was worse than class X". If v2 now picks X, the
  // v1 objection is resolved — that is a scoped, mechanical inference, not a
  // new human judgment, and it is labelled as such.
  const v1Doc = readJson<{ verdicts?: Record<string, { verdict: string; preferred: string | null; rationale: string }> }>(
    "angle-human-verdicts.json",
  );
  const v1Verdicts = v1Doc?.verdicts || {};
  const v1WrongCases = Object.entries(v1Verdicts)
    .filter(([, v]) => v.verdict === "wrong")
    .map(([id, v]) => {
      const row = rows.find((r) => r.id === id);
      return {
        id,
        v1Preferred: v.preferred,
        v2Winner: row?.winner ?? null,
        v2Resolves: row ? row.winner === v.preferred : null,
        v2Confidence: row?.confidence ?? null,
      };
    });

  // Persona relevance is a signal-level, case-level score: one value per case.
  const personaDist = tally(rows.map((r) => String(r.personaRelevance)));

  // ── 2. Fold in the shadow trial ──────────────────────────────────
  const useShadow = Boolean(rerankDoc) && rerankFresh === "ok";
  const shadowNote = !rerankDoc
    ? "no live shadow trial yet — run scripts/angle-rerank.ts --live"
    : rerankFresh === "stale"
      ? `eval/angle-rerank.json predates the current engine (generated ${rerankDoc.generatedAt}); EXCLUDED. Re-run scripts/angle-rerank.ts --live.`
      : null;
  const shadow = useShadow && rerankDoc
    ? {
        present: true,
        generatedAt: rerankDoc.generatedAt ?? null,
        model: rerankDoc.model ?? null,
        cases: rerankDoc.cases ?? null,
        triggered: rerankDoc.triggered ?? null,
        highConfidenceControls: rerankDoc.controls ?? null,
        flips: rerankDoc.flips ?? null,
        falseFlipsOnControls: rerankDoc.falseFlips ?? null,
        gateImproved: rerankDoc.improved ?? null,
        gateWorsened: rerankDoc.worsened ?? null,
        gateUnchanged: rerankDoc.unchanged ?? null,
        rerankAttempts: rerankDoc.rerankAttempts ?? null,
        invalidOutputRate: rerankDoc.invalidOutputRate ?? null,
        invalidOutput: rerankDoc.invalidOutput ?? null,
        invalidClass: rerankDoc.invalidClass ?? null,
        timeouts: rerankDoc.timeouts ?? null,
        quotaFailures: rerankDoc.quotaFailures ?? null,
        failureRate: rerankDoc.rerankFailureRate ?? null,
        detLatencyMs: rerankDoc.detLatencyMs ?? null,
        rerankLatencyMs: rerankDoc.rerankLatencyMs ?? null,
        generationLatencyMs: rerankDoc.generationLatencyMs ?? null,
        overhead: rerankDoc.overhead ?? null,
        estCostUsd: rerankDoc.estCostUsd ?? null,
        flipsByCase: (rerankDoc.rows || [])
          .filter((r) => r.postComparison)
          .map((r) => ({
            id: r.id,
            caseType: r.caseType,
            deterministicWinner: r.detWinner,
            semanticWinner: r.postComparison!.semAngle,
            detConfidence: r.detConfidence,
            deterministicVerdict: r.postComparison!.verdict,
          })),
      }
    : { present: false, note: shadowNote };

  // Human/reviewer preference for flips comes only from the verdicts file.
  const flipRows = (useShadow && rerankDoc ? rerankDoc.rows || [] : []).filter((r) => r.postComparison);
  const flipPrefs = flipRows.map((r) => ({
    id: r.id,
    caseType: r.caseType,
    preference: verdicts[`flip:${r.id}`]?.verdict ?? null,
  }));
  const preferredSemantic = flipPrefs.filter((p) => p.preference === "semantic").length;
  const preferredDeterministic = flipPrefs.filter((p) => p.preference === "deterministic").length;
  const flipTies = flipPrefs.filter((p) => p.preference === "tie").length;

  const closing = benchFresh === "ok" ? benchDoc?.summary?.structuralDiversity : null;
  const audit = {
    generatedAt: new Date().toISOString(),
    engine: "angle-engine-v2",
    matrix: `${total} cases x ${new Set(BENCH_CASES.map((c) => c.personaId)).size} personas`,
    liveMetricsBlocked: blockedNote,
    counts: {
      totalCases: total,
      triggeredCases: triggered,
      highConfidenceControls: controls,
      triggerRate: Math.round((triggered / total) * 1000) / 1000,
      semanticFlips: shadow.present ? shadow.flips : null,
      reviewerPreferredFlips: flipPrefs.some((p) => p.preference) ? {
        semantic: preferredSemantic,
        deterministic: preferredDeterministic,
        tie: flipTies,
        labelled: flipPrefs.filter((p) => p.preference).length,
      } : null,
      falseFlips: shadow.present ? shadow.falseFlipsOnControls : null,
      deterministicWrongSelections: labelled.length ? detWrong.length : null,
      deterministicWrongSelectionsLabelled: labelled.length,
      // Of the labelled wrong selections, how many would the confidence gate
      // have sent to the reranker? This is trigger RECALL: a trigger that never
      // fires on the cases the engine gets wrong is useless for promotion.
      deterministicWrongSelectionsTriggered: labelled.length
        ? { total: detWrong.length, triggered: detWrongTriggered.length }
        : null,
      // v1 labels reused, v2 winners re-evaluated (scoped inference, not a
      // new review). Null when the v1 verdict file is absent.
      v1WrongResolved: v1WrongCases.length
        ? {
            cases: v1WrongCases.length,
            resolved: v1WrongCases.filter((c) => c.v2Resolves).length,
            detail: v1WrongCases,
          }
        : null,
      candidateCoverageFailures: coverageFailures.length,
      candidateCoverageFailureIds: coverageFailures.map((r) => r.id),
      genericFallbackWinners: genericWinners.length,
    },
    personaRelevance: {
      note: "One value per case: personaRelevance is a signal-level, case-level score.",
      distribution: personaDist,
      zeroCases: zeroPersona.length,
      zeroCaseIds: zeroPersona.map((r) => r.id),
      mean: Math.round((rows.reduce((a, r) => a + r.personaRelevance, 0) / total) * 100) / 100,
    },
    structure: {
      note: benchStaleNote || "Requires a live writer benchmark: npx tsx scripts/bench-linkedin-writer-v3.ts --live",
      live: benchFresh === "ok" ? (benchDoc?.live ?? false) : false,
      generatedPosts: benchFresh === "ok" ? (benchDoc?.summary?.liveRuns ?? 0) : 0,
      questionEndingRate: benchFresh === "ok" ? (benchDoc?.summary?.diversity?.questionEndingRate ?? null) : null,
      closingTypes: closing?.closingTypes ?? null,
      ctaRate: closing?.ctaRate ?? null,
    },
    confidence: {
      levels: tally(rows.map((r) => r.confidence)),
      ambiguousReasons: tally(
        rows.filter((r) => r.confidence === "AMBIGUOUS").flatMap((r) =>
          r.reasons.filter((x) => !x.startsWith("decisive")).map((x) => x.replace(/[\d.]+/g, "N")),
        ),
      ),
      highConfidenceReasons: null,
    },
    coverage: {
      distinctWinnerClasses: new Set(rows.map((r) => r.winner)).size,
      winnerDistribution: tally(rows.map((r) => r.winner)),
      distinctCandidateSets: new Set(rows.map((r) => r.candidates.join("+"))).size,
      dominantTraits: tally(rows.map((r) => r.dominantTrait ?? "none")),
      audienceKinds: tally(rows.map((r) => r.audienceKind)),
      evidenceLevels: tally(rows.map((r) => r.evidenceLevel)),
      expertiseMatch: rows.filter((r) => r.expertiseMatch).length,
    },
    latency: {
      deterministicAngleMs: {
        cold: { n: latCold.length, p50: pct(latCold, 50), p95: pct(latCold, 95) },
        warm: { n: latWarm.length, p50: pct(latWarm, 50), p95: pct(latWarm, 95) },
      },
      shadow: shadow.present ? {
        rerankMs: shadow.rerankLatencyMs,
        generationMs: shadow.generationLatencyMs,
        overhead: shadow.overhead,
      } : null,
      note: "Deterministic is measured here in-process. Rerank/generation come from the live shadow trial.",
    },
    shadow,
    cost: shadow.present ? { estCostUsd: shadow.estCostUsd, note: "chars/4 token estimate, not metered." } : null,
    cases: rows,
  };

  fs.writeFileSync(path.join(EVAL_DIR, "angle-audit.json"), JSON.stringify(audit, null, 2), "utf-8");

  // ── 3. Human-readable report ─────────────────────────────────────
  const n = (x: number | null | undefined): string => (x === null || x === undefined ? "n/a" : String(x));
  const pctS = (x: number | null | undefined): string => (x === null || x === undefined ? "n/a" : `${Math.round(x * 1000) / 10}%`);
  const flipTable = shadow.present && (shadow.flipsByCase?.length ?? 0) > 0
    ? [
      `| case | type | deterministic | semantic | gate rule |`,
      `| --- | --- | --- | --- | --- |`,
      ...(shadow.flipsByCase || []).map((f) =>
        `| ${f.id} | ${f.caseType} | ${f.deterministicWinner} | ${f.semanticWinner} | ${f.deterministicVerdict} |`),
      ``,
      `The \`gate rule\` column is a deterministic proxy (high-severity gate issues, unsupported claims, specificity). It is not a human preference — see the reviewer-labelled counts above, which stay \`null\` until a reviewer fills them in.`,
    ].join("\n")
    : `- no flips recorded${shadow.present ? "" : " (no fresh live shadow trial)"}.`;

  const lines: string[] = [
    `# Angle Engine v2 — audit report`,
    ``,
    `Generated ${audit.generatedAt} · matrix ${audit.matrix} · engine \`angle-engine-v2\``,
    ``,
    ...(audit.liveMetricsBlocked
      ? [`> **Live metrics absent.** ${audit.liveMetricsBlocked}`, ``]
      : []),
    `## §11 counts`,
    ``,
    `| metric | value |`,
    `| --- | --- |`,
    `| total cases | ${audit.counts.totalCases} |`,
    `| triggered cases (AMBIGUOUS) | ${audit.counts.triggeredCases} (${pctS(audit.counts.triggerRate)}) |`,
    `| high-confidence controls (HIGH) | ${audit.counts.highConfidenceControls} |`,
    `| semantic flips | ${n(audit.counts.semanticFlips)} |`,
    `| reviewer-preferred flips (semantic / deterministic / tie) | ${
      audit.counts.reviewerPreferredFlips
        ? `${audit.counts.reviewerPreferredFlips.semantic} / ${audit.counts.reviewerPreferredFlips.deterministic} / ${audit.counts.reviewerPreferredFlips.tie} (${audit.counts.reviewerPreferredFlips.labelled} labelled)`
        : "n/a — no reviewer labels yet"
    } |`,
    `| false flips (flips on HIGH controls) | ${n(audit.counts.falseFlips)} |`,
    `| deterministic wrong selections | ${n(audit.counts.deterministicWrongSelections)} of ${audit.counts.deterministicWrongSelectionsLabelled} labelled |`,
    ...(audit.counts.deterministicWrongSelectionsTriggered
      ? [`| …of which the trigger would catch | ${audit.counts.deterministicWrongSelectionsTriggered.triggered} of ${audit.counts.deterministicWrongSelectionsTriggered.total} (trigger recall) |`]
      : []),
    `| candidate coverage failures | ${audit.counts.candidateCoverageFailures}${audit.counts.candidateCoverageFailureIds.length ? ` (${audit.counts.candidateCoverageFailureIds.join(", ")})` : ""} |`,
    `| generic fallback winners | ${audit.counts.genericFallbackWinners} |`,
    ...(audit.counts.v1WrongResolved
      ? [
        `| v1 reviewer "wrong" cases now resolved by v2 | ${audit.counts.v1WrongResolved.resolved} of ${audit.counts.v1WrongResolved.cases} |`,
        ``,
        `### v1 reviewer labels, re-evaluated against the v2 winner`,
        ``,
        `The v1 label means "the winner at the time was worse than class X". Resolved means the v2 engine now picks X. This reuses the v1 reviewer's labels and re-checks them mechanically against the v2 winner; it is **not** a fresh review, and a "no" means the engine now prefers a DIFFERENT specific class than the reviewer did — which may or may not be an improvement.`,
        ``,
        `| case | v1 reviewer preferred | v2 winner | resolved | v2 confidence |`,
        `| --- | --- | --- | --- | --- |`,
        ...audit.counts.v1WrongResolved.detail.map((c) =>
          `| ${c.id} | ${c.v1Preferred} | ${c.v2Winner} | ${c.v2Resolves ? "yes" : "no"} | ${c.v2Confidence} |`),
      ]
      : []),
    ``,
    `## Persona relevance (§1)`,
    ``,
    `One value per case. \`zeroCases\` are signals where the persona has no standing on the topic — zero is the honest score there, not a miss.`,
    ``,
    `| value | cases |`,
    `| --- | --- |`,
    ...Object.entries(audit.personaRelevance.distribution).sort((a, b) => Number(a[0]) - Number(b[0])).map(([k, v]) => `| ${k} | ${v} |`),
    ``,
    `mean ${audit.personaRelevance.mean} · zero-relevance cases ${audit.personaRelevance.zeroCases} (${audit.personaRelevance.zeroCaseIds.join(", ") || "none"})`,
    ``,
    `## Confidence (§4)`,
    ``,
    `HIGH ${audit.confidence.levels.HIGH || 0} · AMBIGUOUS ${audit.confidence.levels.AMBIGUOUS || 0}`,
    ``,
    `Most common reasons a case is AMBIGUOUS (numbers normalized):`,
    ``,
    ...Object.entries(audit.confidence.ambiguousReasons).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `- \`${k}\` × ${v}`),
    ``,
    `## Candidate coverage (§2)`,
    ``,
    `- distinct winner classes: ${audit.coverage.distinctWinnerClasses}`,
    `- distinct candidate sets: ${audit.coverage.distinctCandidateSets} of ${total} cases`,
    `- expertise match fired on: ${audit.coverage.expertiseMatch} cases`,
    ``,
    `| winner class | cases |`,
    `| --- | --- |`,
    ...Object.entries(audit.coverage.winnerDistribution).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`),
    ``,
    `| dominant signal trait | cases |`,
    `| --- | --- |`,
    ...Object.entries(audit.coverage.dominantTraits).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`),
    ``,
    `## Structure telemetry (§3)`,
    ``,
    audit.structure.live
      ? `- generated posts: ${audit.structure.generatedPosts}\n- question-ending rate: ${pctS(audit.structure.questionEndingRate)}\n- CTA rate: ${pctS(audit.structure.ctaRate)}\n\n| closing type | posts |\n| --- | --- |\n${
        Object.entries(audit.structure.closingTypes || {}).sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `| ${k} | ${v} |`).join("\n") || "| (none) | 0 |"
      }`
      : `- ${audit.structure.note}\n- no live generation run recorded, so the question-ending rate is **not** yet re-measured with the new prompt.`,
    ``,
    `## Reranker reliability (§6, §9)`,
    ``,
    shadow.present
      ? [
        `- attempts: ${n(shadow.rerankAttempts)}`,
        `- invalid-output rate (malformed JSON or invalid class id): ${pctS(shadow.invalidOutputRate)} (${n(shadow.invalidOutput)} malformed, ${n(shadow.invalidClass)} invalid class)`,
        `- operational failure rate (timeout / quota): ${pctS(shadow.failureRate)} (${n(shadow.timeouts)} timeouts, ${n(shadow.quotaFailures)} quota)`,
        `- every fallback returns the deterministic winner: guaranteed by \`runSemanticRerank\`, asserted in \`scripts/test-angle-v2.ts\``,
      ].join("\n")
      : `- no live shadow trial recorded (${(shadow as { note: string }).note}).`,
    ``,
    `## Latency (§10)`,
    ``,
    `| stage | n | p50 (ms) | p95 (ms) |`,
    `| --- | --- | --- | --- |`,
    `| deterministic angle selection (cold, 1st call per case) | ${audit.latency.deterministicAngleMs.cold.n} | ${audit.latency.deterministicAngleMs.cold.p50} | ${audit.latency.deterministicAngleMs.cold.p95} |`,
    `| deterministic angle selection (warm, steady state) | ${audit.latency.deterministicAngleMs.warm.n} | ${audit.latency.deterministicAngleMs.warm.p50} | ${audit.latency.deterministicAngleMs.warm.p95} |`,
    ...(shadow.present && shadow.rerankLatencyMs ? [
      `| semantic rerank | ${shadow.rerankLatencyMs.n} | ${shadow.rerankLatencyMs.p50} | ${shadow.rerankLatencyMs.p95} |`,
    ] : []),
    ...(shadow.present && shadow.generationLatencyMs ? [
      `| post generation | ${shadow.generationLatencyMs.n} | ${shadow.generationLatencyMs.p50} | ${shadow.generationLatencyMs.p95} |`,
    ] : []),
    ``,
    shadow.overhead
      ? [
        `Overhead model:`,
        ``,
        `- always-on (deterministic only): **${shadow.overhead.alwaysOnMs} ms** per draft`,
        `- triggered (deterministic + rerank on AMBIGUOUS): **${shadow.overhead.triggeredMs} ms**`,
        `- trigger rate: ${pctS(shadow.overhead.triggerRate)}`,
        `- expected ADDED wall-clock per draft at today's trigger rate: **${shadow.overhead.expectedAddedMsPerDraft} ms**`,
        ``,
      ].join("\n")
      : ``,
    `## Shadow flips (§7)`,
    ``,
    flipTable,
    ``,
    `## Per-case detail`,
    ``,
    `| case | persona | winner | conf | margin | persona | evidence | quality | coverage | trait |`,
    `| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
    ...rows.map((r) =>
      `| ${r.id} | ${r.persona} | ${r.winner} | ${r.confidence} | ${r.margin} | ${r.personaRelevance} | ${r.winnerEvidence} | ${r.winnerQuality} | ${r.coverageFailure ? "FAIL" : "ok"} | ${r.dominantTrait ?? "—"} |`),
    ``,
  ];
  fs.writeFileSync(path.join(EVAL_DIR, "angle-audit.md"), lines.join("\n"), "utf-8");

  console.log("=== Angle Engine v2 audit ===");
  console.log(`cases=${audit.counts.totalCases} triggered=${audit.counts.triggeredCases} controls=${audit.counts.highConfidenceControls} triggerRate=${pctS(audit.counts.triggerRate)}`);
  console.log(`coverageFailures=${audit.counts.candidateCoverageFailures} genericWinners=${audit.counts.genericFallbackWinners} zeroPersona=${audit.personaRelevance.zeroCases} meanPersona=${audit.personaRelevance.mean}`);
  console.log(`deterministic latency cold p50/p95=${audit.latency.deterministicAngleMs.cold.p50}/${audit.latency.deterministicAngleMs.cold.p95}ms warm p50/p95=${audit.latency.deterministicAngleMs.warm.p50}/${audit.latency.deterministicAngleMs.warm.p95}ms`);
  console.log(`flips=${n(audit.counts.semanticFlips)} falseFlips=${n(audit.counts.falseFlips)} invalidOutputRate=${pctS(shadow.present ? shadow.invalidOutputRate : null)} failureRate=${pctS(shadow.present ? shadow.failureRate : null)}`);
  console.log(`questionEndingRate=${pctS(audit.structure.questionEndingRate)} (live=${audit.structure.live})`);
  console.log("results: eval/angle-audit.json + eval/angle-audit.md");
}

void main();
