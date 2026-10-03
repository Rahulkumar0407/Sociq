/**
 * Angle Engine Experiment v1 — offline evaluation harness.
 *
 * Uses the existing 36 benchmark cases. Rebuilds the exact angle-selection
 * inputs the writer benchmark uses, then for every case retains signal,
 * persona, audience, evidence, all candidates, deterministic scores, winner,
 * and the final post (joined from eval/linkedin-bench-v3.json).
 *
 * Focus: 5 zero-margin cases, 7 generic-fallback cases, lowest-confidence
 * winners (weak margin, ascending). No LLM calls. Production untouched.
 *
 *   npx tsx scripts/angle-eval.ts
 *
 * Outputs: eval/angle-eval.json + eval/angle-review.md
 */
import fs from "node:fs";
import path from "node:path";
import { selectAngle, jaccardSimilarity, type AngleCandidate } from "@/lib/content/angles";
import { buildEvidence, evidenceFactCount } from "@/lib/content/evidence";
import { BENCH_CASES, BENCH_PERSONA_MAP, type BenchCase } from "@/lib/content/benchCases";

/* ------------------------------------------------------------------ */
/* Angle audit (same rules as the writer benchmark)                     */
/* ------------------------------------------------------------------ */

const SPECIFIC_CLASSES = new Set([
  "experience", "technical-breakdown", "contrarian", "lesson",
  "practical", "trend-interpretation", "framework", "question",
]);
const GENERIC_CLASSES = new Set(["observation", "implication"]);

interface AngleAudit {
  margin: number;
  weakMargin: boolean;
  genericFallback: boolean;
  restatesSignal: boolean;
  audienceDecided: boolean;
}

function auditAngle(signal: string, candidates: AngleCandidate[]): AngleAudit {
  if (candidates.length < 2) {
    return { margin: 0, weakMargin: true, genericFallback: false, restatesSignal: false, audienceDecided: false };
  }
  const [winner, runnerUp] = candidates;
  const core = (c: AngleCandidate) => c.scores.personaRelevance * 3 + c.scores.evidenceAvailable * 3 + c.scores.signalStrength * 2;
  const bestOtherCore = Math.max(...candidates.slice(1).map(core));
  return {
    margin: Math.round((winner.scores.total - runnerUp.scores.total) * 10) / 10,
    weakMargin: winner.scores.total - runnerUp.scores.total < 3,
    genericFallback:
      GENERIC_CLASSES.has(winner.class) &&
      candidates.some((c) => SPECIFIC_CLASSES.has(c.class)),
    restatesSignal: jaccardSimilarity(winner.thesis, signal) > 0.6,
    audienceDecided: core(winner) < bestOtherCore,
  };
}

/* ------------------------------------------------------------------ */
/* Review schema + heuristic pre-labels                                 */
/*                                                                     */
/* Labels are deterministic pre-labels for human review, NOT ground    */
/* truth. Rules are deliberately transparent so a reviewer can         */
/* disagree with them case by case in angle-review.md.                 */
/* ------------------------------------------------------------------ */

export type AngleLabel =
  | "STRONG"
  | "GOOD"
  | "GENERIC"
  | "MISALIGNED"
  | "WEAK_EVIDENCE"
  | "LOW_NOVELTY"
  | "WRONG_FOR_PERSONA";

function labelCandidate(
  c: AngleCandidate,
  all: AngleCandidate[],
  isWinner: boolean,
  margin: number,
): { primary: AngleLabel; all: AngleLabel[] } {
  const flags: AngleLabel[] = [];
  const maxPersona = Math.max(...all.map((o) => o.scores.personaRelevance));
  const maxAudience = Math.max(...all.map((o) => o.scores.audienceUsefulness));
  if (c.scores.personaRelevance <= 1.5 && maxPersona >= 3.5) flags.push("WRONG_FOR_PERSONA");
  if (c.scores.evidenceAvailable <= 1) flags.push("WEAK_EVIDENCE");
  if (c.scores.novelty <= 2) flags.push("LOW_NOVELTY");
  if (c.scores.audienceUsefulness <= 2 && maxAudience >= 4) flags.push("MISALIGNED");
  if (GENERIC_CLASSES.has(c.class)) flags.push("GENERIC");
  if (
    isWinner && SPECIFIC_CLASSES.has(c.class) && margin >= 3 &&
    c.scores.evidenceAvailable >= 3 && c.scores.novelty >= 3
  ) flags.push("STRONG");
  if (flags.length === 0) flags.push("GOOD");

  // Primary = most decision-relevant flag (persona fit first, strength last).
  const priority: AngleLabel[] = [
    "WRONG_FOR_PERSONA", "WEAK_EVIDENCE", "MISALIGNED", "LOW_NOVELTY",
    "GENERIC", "STRONG", "GOOD",
  ];
  const primary = priority.find((p) => flags.includes(p))!;
  return { primary, all: flags };
}

export type WinnerVerdict = "correct" | "questionable" | "wrong";

function dominates(a: AngleCandidate, b: AngleCandidate): boolean {
  return (
    a.scores.personaRelevance > b.scores.personaRelevance &&
    a.scores.evidenceAvailable > b.scores.evidenceAvailable &&
    a.scores.audienceUsefulness > b.scores.audienceUsefulness
  );
}

function verdictWinner(
  winner: AngleCandidate,
  rest: AngleCandidate[],
  audit: AngleAudit,
): { verdict: WinnerVerdict; reason: string } {
  const dominatedBy = rest.filter((o) => dominates(o, winner));
  if (GENERIC_CLASSES.has(winner.class) && dominatedBy.length > 0) {
    return {
      verdict: "wrong",
      reason: `Generic winner strictly dominated on persona+evidence+audience by ${dominatedBy.map((o) => o.class).join(", ")}.`,
    };
  }
  const twoOfThree = rest.filter((o) => {
    const dims = [
      o.scores.personaRelevance > winner.scores.personaRelevance,
      o.scores.evidenceAvailable > winner.scores.evidenceAvailable,
      o.scores.audienceUsefulness > winner.scores.audienceUsefulness,
    ].filter(Boolean).length;
    return dims >= 2;
  });
  if (audit.margin === 0 && GENERIC_CLASSES.has(winner.class)) {
    return { verdict: "questionable", reason: "Zero-margin win by a generic fallback; tie-break, not evidence, decided." };
  }
  if (audit.genericFallback) {
    return { verdict: "questionable", reason: `Generic winner while specific alternative(s) exist (${rest.filter((o) => SPECIFIC_CLASSES.has(o.class)).map((o) => o.class).join(", ")}).` };
  }
  if (audit.margin < 3) {
    return { verdict: "questionable", reason: `Weak margin (${audit.margin}); ${twoOfThree.length > 0 ? `runner-up beats winner on 2+ core dims (${twoOfThree[0].class}).` : "no dominant alternative, but no decisive win either."}` };
  }
  if (audit.restatesSignal) {
    return { verdict: "questionable", reason: "Winning thesis restates the signal (Jaccard > 0.6)." };
  }
  return { verdict: "correct", reason: `Decisive margin (${audit.margin}) for a specific, evidenced angle.` };
}

/* ------------------------------------------------------------------ */
/* Harness                                                             */
/* ------------------------------------------------------------------ */

function buildInput(c: BenchCase) {
  const persona = BENCH_PERSONA_MAP[c.personaId];
  const evidence = buildEvidence(
    { title: c.sourceTitle, url: c.sourceUrl, text: c.research }, c.idea,
  );
  return {
    persona,
    evidence,
    evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
    angleInput: {
      idea: c.idea, title: c.title, expertise: persona.expertise,
      audience: persona.targetAudience, rules: persona.rules,
      stories: c.story ? [{ workspaceId: "bench", category: c.story.category, title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, tags: [] }] : [],
      evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
      hasSource: true,
      recentTitles: BENCH_CASES.filter((o) => o.id !== c.id).map((o) => o.title),
      recentTexts: [],
    },
  };
}

function loadFinalPosts(): Record<string, string> {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "eval", "linkedin-bench-v3.json"), "utf-8"));
    const out: Record<string, string> = {};
    for (const row of raw.cases || []) {
      if (typeof row.post === "string" && row.post.length > 0) out[row.id] = row.post;
    }
    return out;
  } catch {
    return {};
  }
}

async function main(): Promise<void> {
  const finalPosts = loadFinalPosts();
  const rows: Record<string, unknown>[] = [];
  const labelHist: Record<string, number> = {};
  const verdictHist: Record<WinnerVerdict, number> = { correct: 0, questionable: 0, wrong: 0 };

  for (const c of BENCH_CASES) {
    const { persona, evidence, angleInput } = buildInput(c);
    const t0 = Date.now();
    const selection = selectAngle(angleInput as never);
    const latencyMs = Date.now() - t0;
    const signal = `${c.title} ${c.idea}`;
    const audit = auditAngle(signal, selection.candidates);
    const [winner, ...rest] = selection.candidates;

    const labeled = selection.candidates.map((cand) => {
      const lab = labelCandidate(cand, selection.candidates, cand === winner, audit.margin);
      for (const l of lab.all) labelHist[l] = (labelHist[l] || 0) + 1;
      return {
        class: cand.class,
        thesis: cand.thesis,
        whyItFits: cand.whyItFits,
        scores: cand.scores,
        labels: lab.all,
        primaryLabel: lab.primary,
      };
    });

    const v = verdictWinner(winner, rest, audit);
    verdictHist[v.verdict]++;

    rows.push({
      id: c.id, category: c.category, persona: persona.id,
      signal, audience: persona.targetAudience,
      userExpertise: (persona.expertise || []).join(", "),
      evidenceFacts: evidenceFactCount(evidence),
      hasStory: Boolean(c.story),
      storyCategory: c.story?.category || null,
      candidates: labeled,
      winnerClass: winner.class,
      winnerScore: winner.scores.total,
      margin: audit.margin,
      audit,
      verdict: v.verdict,
      verdictReason: v.reason,
      angleLatencyMs: latencyMs,
      finalPost: finalPosts[c.id] || null,
    });
  }

  // Target set: zero-margin + generic fallback + all weak-margin (ascending),
  // deduplicated. This is the "lowest-confidence winners" cohort.
  const targeted: string[] = [];
  const push = (id: string) => { if (!targeted.includes(id)) targeted.push(id); };
  for (const r of rows as { id: string; margin: number }[]) if (r.margin === 0) push(r.id);
  for (const r of rows as { id: string; audit: AngleAudit }[]) if (r.audit.genericFallback) push(r.id);
  const weakSorted = (rows as { id: string; audit: AngleAudit; margin: number }[])
    .filter((r) => r.audit.weakMargin)
    .sort((a, b) => a.margin - b.margin);
  for (const r of weakSorted) push(r.id);

  const payload = {
    generatedAt: new Date().toISOString(),
    caseCount: rows.length,
    targetedIds: targeted,
    labelHistogram: labelHist,
    verdictHistogram: verdictHist,
    cases: rows,
  };

  const outDir = path.join(process.cwd(), "eval");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "angle-eval.json"), JSON.stringify(payload, null, 2), "utf-8");

  // Human-reviewable comparison for the targeted cohort.
  const sections: string[] = [];
  for (const id of targeted) {
    const r = rows.find((x) => (x as { id: string }).id === id) as unknown as {
      id: string; category: string; persona: string; signal: string; audience: string;
      userExpertise: string; evidenceFacts: number; hasStory: boolean; storyCategory: string | null;
      candidates: { class: string; thesis: string; whyItFits: string; scores: Record<string, number>; labels: string[]; primaryLabel: string }[];
      winnerClass: string; winnerScore: number; margin: number; audit: AngleAudit;
      verdict: string; verdictReason: string; finalPost: string | null;
    };
    const letters = ["A", "B", "C", "D"];
    const candBlocks = r.candidates.map((cand, i) => [
      `Candidate ${letters[i]} [${cand.class}] — deterministic ${cand.scores.total} — labels: ${cand.labels.join(", ")}`,
      `  Thesis: ${cand.thesis}`,
      `  Why it fits: ${cand.whyItFits}`,
      `  Scores: persona=${cand.scores.personaRelevance} audience=${cand.scores.audienceUsefulness} evidence=${cand.scores.evidenceAvailable} novelty=${cand.scores.novelty} voice=${cand.scores.voiceCompatibility} signal=${cand.scores.signalStrength}`,
    ].join("\n")).join("\n");
    sections.push([
      `## ${r.id} — ${r.category} / ${r.persona} (verdict: ${r.verdict.toUpperCase()})`,
      `SIGNAL: ${r.signal}`,
      `PERSONA: ${r.userExpertise} → AUDIENCE: ${r.audience}`,
      `EVIDENCE: ${r.evidenceFacts} bounded facts${r.hasStory ? ` + story [${r.storyCategory}]` : " (no story)"}`,
      `WINNER: ${r.winnerClass} (${r.winnerScore}, margin ${r.margin}) — ${r.verdictReason}`,
      `AUDIT: weakMargin=${r.audit.weakMargin} genericFallback=${r.audit.genericFallback} restatesSignal=${r.audit.restatesSignal} audienceDecided=${r.audit.audienceDecided}`,
      candBlocks,
      `FINAL POST (deterministic winner):\n${r.finalPost ? r.finalPost.slice(0, 700) : "(no stored post — run bench --live)"}`,
      `REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___`,
    ].join("\n\n"));
  }
  fs.writeFileSync(
    path.join(outDir, "angle-review.md"),
    `# Angle review set (${targeted.length} targeted cases: zero-margin, generic fallback, weak margin)\n\n` +
    `Labels are deterministic pre-labels (STRONG/GOOD/GENERIC/MISALIGNED/WEAK_EVIDENCE/LOW_NOVELTY/WRONG_FOR_PERSONA), not ground truth — disagree where wrong.\n\n---\n\n${sections.join("\n\n---\n\n")}\n`,
    "utf-8",
  );

  console.log("=== Angle eval (offline) ===");
  console.log(`cases=${rows.length} targeted=${targeted.length}`);
  console.log(`verdicts: ${JSON.stringify(verdictHist)}`);
  console.log(`labels: ${JSON.stringify(labelHist)}`);
  console.log("results: eval/angle-eval.json + eval/angle-review.md");
}

main().catch((err) => {
  console.error("Angle eval failed:", (err as Error).message);
  process.exit(1);
});
