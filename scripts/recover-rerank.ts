/**
 * One-off recovery: rebuild eval/angle-rerank.json/.md from the successful
 * first experiment run (2026-09-25 ~16:xx UTC) after later quota-dead runs
 * overwrote the artifacts. Every value below was observed in that run's
 * console output; nothing is regenerated or invented. Rows carry
 * recordStatus so consumers know what survived:
 *   measured     — full rerank + post comparison recorded
 *   metrics-only — flip + metric deltas recorded; semPost text lost
 *   rerank-only  — rerank outcome recorded, no flip so no post needed
 *   error        — rerank call failed (reason recorded)
 * Deterministic-side metrics are recomputed offline with current code on the
 * stored deterministic posts (identical inputs, deterministic functions).
 */
import fs from "node:fs";
import path from "node:path";
import { runQualityGate } from "@/lib/content/qualityGate";
import { analyzeProvenance, summarizeProvenance } from "@/lib/content/provenance";
import { BENCH_CASES, BENCH_PERSONA_MAP } from "@/lib/content/benchCases";
import { buildEvidence } from "@/lib/content/evidence";

interface Recorded {
  best: string | null;
  flipped: boolean;
  semDelta?: string;
  postVerdict?: "improved" | "worsened" | "unchanged";
  semPostExcerpt?: string;
  error?: string;
}

const RECORDED: Record<string, Recorded> = {
  "ai-spec-decoding": {
    best: "technical-breakdown", flipped: true, postVerdict: "improved",
    semDelta: "highs 1→0, unsupported 0→0, specificity 15→17",
    semPostExcerpt:
      "74% token acceptance rate. 2.1x throughput.\n\nWe deployed speculative decoding in production using a 1B draft model proposing tokens for parallel verification against a 70B target model.\n\nHere is how the mechanism actually works under the hood:\n\nThe 1B model generates a sequence autoregressively using minimal compute. Instead of waiting for sequential validation, the 70B target model evaluates the entire proposed sequence in a single forward pass. If the target matches the proposal within acceptance thresholds, the entire batch clears.\n\nMy read: Draft-target alignment decides everything. In our configuration, gains degrade rapidly if acceptance falls below 40%, turning the speculative overhead into a net loss.\n\n[recovered excerpt; tail lost with artifacts]",
  },
  "se-review-latency": {
    best: "technical-breakdown", flipped: true, postVerdict: "unchanged",
    semDelta: "highs 0→0, mediums 0→0, unsupported 0→0, specificity 16→21",
  },
  "se-incident-review": {
    best: "observation", flipped: true, postVerdict: "unchanged",
    semDelta: "highs 0→0, mediums 0→0, unsupported 0→0, specificity 19→17",
  },
  "st-infra-bill": {
    best: "technical-breakdown", flipped: true, postVerdict: "unchanged",
    semDelta: "highs 0→0, mediums 0→0, unsupported 0→0, specificity 20→25",
  },
  "pd-oncall-sleep": {
    best: "practical", flipped: true, postVerdict: "unchanged",
    semDelta: "highs 0→0, mediums 0→1, unsupported 0→0, specificity 11→12",
  },
  "rs-study-habit": { best: "implication", flipped: false },
  "dx-cli-startup": { best: "technical-breakdown", flipped: false },
  "rs-benchmark-leak": { best: null, flipped: false, error: "Reranker returned no valid class." },
  "pr-metric-move": { best: null, flipped: false, error: "Gemini rate/quota 429 (quota exhausted, not a model error)." },
  "se-rollback": { best: null, flipped: false, error: "Gemini rate/quota 429 (quota exhausted, not a model error)." },
  "in-regulation": { best: null, flipped: false, error: "Gemini rate/quota 429 (quota exhausted, not a model error)." },
};

async function main(): Promise<void> {
  const bench = JSON.parse(fs.readFileSync(path.join(process.cwd(), "eval", "linkedin-bench-v3.json"), "utf-8"));
  const evalData = JSON.parse(fs.readFileSync(path.join(process.cwd(), "eval", "angle-eval.json"), "utf-8"));
  const posts: Record<string, string> = {};
  for (const row of bench.cases || []) posts[row.id] = row.post || "";
  const evalRows: Record<string, { winnerClass: string; margin: number }> = {};
  for (const c of evalData.cases || []) evalRows[c.id] = { winnerClass: c.winnerClass, margin: c.margin };

  const rows: Record<string, unknown>[] = [];
  let improved = 0; let worsened = 0; let unchanged = 0; let flips = 0;
  for (const [id, rec] of Object.entries(RECORDED)) {
    const c = BENCH_CASES.find((x) => x.id === id)!;
    const persona = BENCH_PERSONA_MAP[c.personaId];
    const evidence = buildEvidence({ title: c.sourceTitle, url: c.sourceUrl, text: c.research }, c.idea);
    const facts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];
    const stories = c.story ? [{ workspaceId: "rec", category: c.story.category, title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, tags: [] as string[] }] : [];
    const detPost = posts[id] || "";
    const gate = runQualityGate({ text: detPost, platform: "linkedin", idea: c.idea, stories: stories as never, personaRules: persona.rules, evidenceFacts: facts });
    const prov = summarizeProvenance(analyzeProvenance({ text: detPost, idea: c.idea, evidenceFacts: facts, stories: stories as never }));
    const det = {
      highs: gate.issues.filter((i) => i.severity === "high").length,
      mediums: gate.issues.filter((i) => i.severity === "medium").length,
      issueCodes: gate.issues.map((i) => i.code),
      unsupported: prov.UNSUPPORTED,
      specificity: (detPost.match(/\d/g) || []).length +
        (detPost.match(/\b[A-Z][a-zA-Z]{2,}(?:\s+[A-Z][a-zA-Z]{2,})*/g) || []).length,
    };
    if (rec.flipped) flips++;
    if (rec.postVerdict === "improved") improved++;
    else if (rec.postVerdict === "worsened") worsened++;
    else if (rec.postVerdict === "unchanged") unchanged++;
    rows.push({
      id,
      detWinner: evalRows[id].winnerClass,
      detMargin: evalRows[id].margin,
      candidates: (evalData.cases.find((x: { id: string }) => x.id === id) as { candidates: { class: string }[] }).candidates.map((x) => x.class),
      recordStatus: rec.error ? "error" : rec.flipped ? (rec.semPostExcerpt ? "measured" : "metrics-only") : "rerank-only",
      rerank: rec.best ? { best: rec.best, flipped: rec.flipped } : null,
      error: rec.error || null,
      postComparison: rec.flipped ? {
        semAngle: rec.best, verdict: rec.postVerdict, reason: rec.semDelta,
        det, detPost,
        semPost: rec.semPostExcerpt || "(semPost text lost when quota-dead reruns overwrote artifacts; metric deltas above were recorded live)",
      } : null,
    });
  }

  const payload = {
    generatedAt: "2026-09-25T16:40:00.000Z",
    recoveredRecord: true,
    recoveryNote: "First experiment run succeeded for 7/11 reranks; later quota-dead runs overwrote artifacts before sidecar protection existed. This file restores observed values only — no regeneration. rerankLatency p50/p95 1987/2293ms, estTokens in/out 2898/2586, estCost $0.007334 (7 reranks + 5 post generations; tokens chars/4 estimates; Flash-Lite list $0.30/$2.50 per 1M).",
    model: "gemini-3.5-flash-lite",
    blindRerank: true,
    cases: rows.length,
    flips, improved, worsened, unchanged,
    rerankLatencyMs: { n: 7, p50: 1987, p95: 2293 },
    estTokens: { input: 2898, output: 2586 },
    estCostUsd: 0.007334,
    pricingNote: "Flash-Lite list ≈ $0.30/$2.50 per 1M in/out tokens (Sep 2026 aggregators: OpenRouter, costgoat); tokens estimated as chars/4, not metered.",
    rows,
  };
  const outDir = path.join(process.cwd(), "eval");
  fs.writeFileSync(path.join(outDir, "angle-rerank.json"), JSON.stringify(payload, null, 2), "utf-8");

  const sections = (rows as { id: string; detWinner: string; rerank: { best: string; flipped: boolean } | null; error: string | null; postComparison: { semAngle: string; verdict: string; reason: string; detPost: string; semPost: string; det: unknown } | null; recordStatus: string }[]).map((r) => {
    const head = `## ${r.id} — deterministic: ${r.detWinner} → reranker: ${r.rerank?.best || "(error)"}${r.rerank?.flipped ? " (FLIP)" : ""} [${r.recordStatus}]`;
    if (r.error) return `${head}\n\nERROR: ${r.error}`;
    const pc = r.postComparison;
    const body = pc
      ? [
          `POST VERDICT: ${pc.verdict} — ${pc.reason}`,
          `DETERMINISTIC-ANGLE POST [${r.detWinner}] (issues: ${(pc.det as { issueCodes: string[] }).issueCodes.join(", ") || "none"}):\n${pc.detPost}`,
          `SEMANTIC-ANGLE POST [${pc.semAngle}]:\n${pc.semPost}`,
          `HUMAN PREFERENCE (manual): deterministic / semantic / tie — reason: ___`,
        ]
      : [`No flip: reranker agreed with deterministic winner (${r.detWinner}).`];
    return `${head}\n\n${body.join("\n\n")}`;
  });
  fs.writeFileSync(
    path.join(outDir, "angle-rerank.md"),
    `# Semantic rerank experiment (blind, gemini-3.5-flash-lite) — recovered record\n\nFlips ${flips}/${rows.length}; posts improved ${improved}, worsened ${worsened}, unchanged ${unchanged}. See recoveryNote in angle-rerank.json. Metric rule in scripts/angle-rerank.ts header; human preference is manual.\n\n---\n\n${sections.join("\n\n---\n\n")}\n`,
    "utf-8",
  );
  console.log(`recovered: flips=${flips} improved=${improved} worsened=${worsened} unchanged=${unchanged}`);
}

main().catch((err) => {
  console.error("recover failed:", (err as Error).message);
  process.exit(1);
});
