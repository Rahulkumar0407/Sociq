/**
 * Writer v3 real-world benchmark: 36 signals × 9 categories × 6 personas.
 *
 * Offline (default): angle selection, evidence, angle-quality audit, and
 * offline voice comparison across the full matrix — no LLM calls.
 *
 * Live (--live, needs GEMINI_API_KEY): one candidate post per case through
 * the real pipeline (angle → evidence → one LLM call → gate → conditional
 * rewrite), plus voice-test generations. No LinkedIn publishing, ever.
 *
 *   npx tsx scripts/bench-linkedin-writer-v3.ts
 *   npx tsx scripts/bench-linkedin-writer-v3.ts --live [--cases 12] [--only ai]
 *
 * Outputs: eval/linkedin-bench-v3.json + eval/linkedin-human-review.md
 */
import fs from "node:fs";
import path from "node:path";
import "./loadEnv";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { selectAngle, jaccardSimilarity } from "@/lib/content/angles";
import { buildEvidence, evidenceFactCount } from "@/lib/content/evidence";
import { runQualityGate, categorizeIssue, type RewriteCategory } from "@/lib/content/qualityGate";
import { analyzeStructure, summarizeStructures, type StructureFeatures } from "@/lib/content/structure";
import { generateContentFromIdea } from "@/lib/content/generator";
import { isLLMAvailable } from "@/lib/llm/client";
import {
  BENCH_CASES, BENCH_PERSONA_MAP, VOICE_TEST_GROUPS,
  type BenchCase, type BenchPersona,
} from "@/lib/content/benchCases";

const SPECIFIC_CLASSES = new Set([
  "experience", "technical-breakdown", "contrarian", "lesson",
  "practical", "trend-interpretation", "framework", "question",
]);

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1))];
}
function stats(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const mean = s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10 : 0;
  return { n: s.length, mean, p50: percentile(s, 50), p95: percentile(s, 95) };
}
function firstLine(text: string): string {
  for (const l of (text || "").split("\n")) { const t = l.trim(); if (t) return t; }
  return "";
}
function hashtagCount(text: string): number {
  return (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
}
function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

/** Pacing between live LLM calls (ms, via BENCH_PACE_MS). Sleeps sit between
 *  cases — outside every measured latency stage — so rate limits don't kill
 *  full runs and stage metrics stay unpolluted. */
const PACE_MS = Math.max(0, parseInt(process.env.BENCH_PACE_MS || "0", 10) || 0);
function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

interface AngleAudit {
  margin: number;
  weakMargin: boolean;
  genericFallback: boolean;
  restatesSignal: boolean;
  audienceDecided: boolean;
}

function auditAngle(
  signal: string,
  candidates: { class: string; thesis: string; scores: { total: number; personaRelevance: number; audienceUsefulness: number; evidenceAvailable: number; novelty: number; voiceCompatibility: number; signalStrength: number } }[],
): AngleAudit {
  if (candidates.length < 2) {
    return { margin: 0, weakMargin: true, genericFallback: false, restatesSignal: false, audienceDecided: false };
  }
  const [winner, runnerUp] = candidates;
  const core = (c: typeof winner) => c.scores.personaRelevance * 3 + c.scores.evidenceAvailable * 3 + c.scores.signalStrength * 2;
  const bestOtherCore = Math.max(...candidates.slice(1).map(core));
  return {
    margin: Math.round((winner.scores.total - runnerUp.scores.total) * 10) / 10,
    weakMargin: winner.scores.total - runnerUp.scores.total < 3,
    genericFallback:
      (winner.class === "observation" || winner.class === "implication") &&
      candidates.some((c) => SPECIFIC_CLASSES.has(c.class)),
    restatesSignal: jaccardSimilarity(winner.thesis, signal) > 0.6,
    audienceDecided: core(winner) < bestOtherCore,
  };
}

async function seedStore(c: BenchCase, persona: BenchPersona, ws: string): Promise<MemoryBackend> {
  const store = new MemoryBackend();
  await store.init();
  await store.savePersona(ws, {
    workspaceId: ws, name: persona.name, expertise: persona.expertise,
    targetAudience: persona.targetAudience, tone: persona.tone,
    writingStyle: persona.writingStyle, rules: persona.rules,
  });
  if (c.story) {
    await store.createStory(ws, {
      workspaceId: ws, category: c.story.category, title: c.story.title,
      detail: c.story.detail, metrics: c.story.metrics, tags: [],
    });
  }
  return store;
}

async function main(): Promise<void> {
  const live = process.argv.includes("--live");
  if (live && !isLLMAvailable()) {
    console.error("REFUSED: --live requires GEMINI_API_KEY on the server.");
    process.exit(2);
  }
  const onlyCat = arg("--only");
  const maxCases = arg("--cases") ? parseInt(arg("--cases")!, 10) : Infinity;
  let cases = BENCH_CASES.filter((c) => !onlyCat || c.category === onlyCat);
  if (!Number.isFinite(maxCases)) void 0; else cases = cases.slice(0, maxCases);
  if (cases.length === 0) { console.error("No cases selected."); process.exit(2); }

  const angleLat: number[] = [];
  const gateLat: number[] = [];
  const lat: Record<string, number[]> = {
    contextAssembly: [], angleSelection: [], generation: [],
    qualityGate: [], rewrite: [], totalDraft: [],
  };
  const caseRows: Record<string, unknown>[] = [];
  const winnerClasses: string[] = [];
  const hookIds: string[] = [];
  const audits: { id: string; audit: AngleAudit; winner: string }[] = [];
  const rewriteCats: Record<RewriteCategory, number> = {
    genericness: 0, voice: 0, "unsupported-claim": 0, "fabricated-experience": 0,
    repetition: 0, structure: 0, "platform-fit": 0, other: 0,
  };
  let rewrites = 0;
  let unsupportedDrafts = 0;
  let fabricatedDrafts = 0;
  let repetitiveDrafts = 0;
  let liveRuns = 0;
  let liveErrors = 0;
  const openings: string[] = [];
  let bulletPosts = 0;
  let questionEndings = 0;
  const structures: StructureFeatures[] = [];
  const priorDrafts: string[] = [];
  const humanSections: string[] = [];

  for (const c of cases) {
    const persona = BENCH_PERSONA_MAP[c.personaId];
    const evidence = buildEvidence(
      { title: c.sourceTitle, url: c.sourceUrl, text: c.research }, c.idea,
    );
    const evidenceFacts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];
    const signal = `${c.title} ${c.idea}`;

    const t0 = Date.now();
    const selection = selectAngle({
      idea: c.idea, title: c.title, expertise: persona.expertise,
      audience: persona.targetAudience, rules: persona.rules,
      stories: c.story ? [{ workspaceId: "bench", category: c.story.category, title: c.story.title, detail: c.story.detail, metrics: c.story.metrics, tags: [] }] : [],
      evidenceFacts, hasSource: true,
      recentTitles: cases.filter((o) => o.id !== c.id).map((o) => o.title),
      recentTexts: [],
    });
    angleLat.push(Date.now() - t0);
    winnerClasses.push(selection.winner.class);
    const audit = auditAngle(signal, selection.candidates as never);
    audits.push({ id: c.id, audit, winner: selection.winner.class });

    const row: Record<string, unknown> = {
      id: c.id, category: c.category, persona: persona.id,
      candidateCount: selection.candidates.length,
      winnerClass: selection.winner.class,
      winnerScore: selection.winner.scores.total,
      winnerNovelty: selection.winner.scores.novelty,
      evidenceFacts: evidenceFactCount(evidence),
      angleAudit: audit,
      relevance: selection.relevance,
    };

    if (live) {
      try {
      const ws = `bench-${c.id}`;
      const store = await seedStore(c, persona, ws);
      const res = await generateContentFromIdea({
        workspaceId: ws,
        request: {
          idea: c.idea, title: c.title, platforms: ["linkedin"],
          sourceContext: { title: c.sourceTitle, url: c.sourceUrl, text: c.research },
        },
        backend: store,
      });
      liveRuns++;
      const meta = (res.content.metadata || {}) as Record<string, unknown>;
      const latMs = (meta.latencyMs || {}) as Record<string, number>;
      for (const k of Object.keys(lat)) lat[k].push(latMs[k] || 0);
      const draft = res.variants.linkedin?.text || "";
      const issueCodes = ((meta.qualityGate || {}) as Record<string, unknown>).issueCodes as string[] || [];
      const rewrote = Boolean(meta.rewriteTriggered);
      if (rewrote) {
        rewrites++;
        for (const code of (meta.rewriteReason as string[] || [])) rewriteCats[categorizeIssue(code)]++;
      }
      const prov = (meta.claimProvenance || {}) as Record<string, number>;
      if ((prov.UNSUPPORTED || 0) > 0) unsupportedDrafts++;
      if (issueCodes.includes("possible-fabricated-experience")) fabricatedDrafts++;

      // Post-hoc repetition check against earlier bench drafts in this run.
      const g0 = Date.now();
      const repGate = runQualityGate({ text: draft, platform: "linkedin", recentTexts: priorDrafts });
      gateLat.push(Date.now() - g0);
      if (repGate.issues.some((i) => i.code === "repetitive-angle")) repetitiveDrafts++;
      priorDrafts.push(draft.slice(0, 600));

      openings.push(firstLine(draft).toLowerCase().slice(0, 60));
      if (/^(\d+[.)]|[-•*])\s+/m.test(draft)) bulletPosts++;
      if (/\?\s*(#\w+\s*)*$/.test(draft.trim())) questionEndings++;
      const hookId = meta.hookFormulaId as string | undefined;
      if (hookId) hookIds.push(hookId);
      const struct = analyzeStructure(draft);
      structures.push(struct);

      row.live = {
        modelUsed: meta.modelUsed,
        selectedAngle: (meta.selectedAngle as Record<string, unknown> | undefined)?.class,
        angleScore: (meta.selectedAngle as Record<string, unknown> | undefined)?.score,
        generationLatency: latMs.generation, qualityGateLatency: latMs.qualityGate,
        rewriteTriggered: rewrote, rewriteReason: meta.rewriteReason,
        rewriteLatency: latMs.rewrite, totalDraftLatency: latMs.totalDraft,
        novelty: selection.winner.scores.novelty,
        claimProvenance: prov,
        contentLength: draft.length, hashtagCount: hashtagCount(draft),
        issueCodes,
      };
      row.post = draft;
      row.structure = struct;

      if (PACE_MS > 0) await sleep(PACE_MS);

      humanSections.push([
        `## ${c.id} — ${c.title} [${c.category} / ${persona.name}]`,
        `SIGNAL: ${c.idea}`,
        `WHY USER: ${selection.relevance.whyRelevant} (expertise: ${selection.relevance.userExpertise}; audience: ${selection.relevance.likelyAudience})`,
        `ANGLE [${selection.winner.class}, score ${selection.winner.scores.total}]: ${selection.winner.thesis}`,
        `POST:\n${draft}`,
        `RESEARCH BASIS: ${evidenceFacts.join(" | ") || "(idea only)"} — ${c.sourceUrl}`,
        `QUALITY FLAGS: issues=[${issueCodes.join(", ") || "none"}] rewrite=${rewrote ? `yes (${(meta.rewriteReason as string[] || []).join(",")})` : "no"} provenance=${JSON.stringify(prov)}`,
        `Review: would a real person post this? Does the user recognize their perspective? Specific point beyond the trend? Earns attention?`,
      ].join("\n\n"));
      } catch (err) {
        // One bad model response must never nuke the other cases' results.
        liveErrors++;
        const msg = ((err as Error)?.message || "live generation failed").slice(0, 200);
        row.live = { error: msg };
        humanSections.push([
          `## ${c.id} — ${c.title} [${c.category} / ${persona.name}]`,
          `SIGNAL: ${c.idea}`,
          `POST: (live generation failed: ${msg})`,
          `RESEARCH BASIS: ${evidenceFacts.join(" | ") || "(idea only)"} — ${c.sourceUrl}`,
        ].join("\n\n"));
      }
    } else {
      humanSections.push([
        `## ${c.id} — ${c.title} [${c.category} / ${persona.name}]`,
        `SIGNAL: ${c.idea}`,
        `WHY USER: ${selection.relevance.whyRelevant} (expertise: ${selection.relevance.userExpertise}; audience: ${selection.relevance.likelyAudience})`,
        `ANGLE [${selection.winner.class}, score ${selection.winner.scores.total}]: ${selection.winner.thesis}`,
        `POST: (pending --live run)`,
        `RESEARCH BASIS: ${evidenceFacts.join(" | ") || "(idea only)"} — ${c.sourceUrl}`,
        `QUALITY FLAGS: angle-audit=${JSON.stringify(audit)}`,
      ].join("\n\n"));
    }
    caseRows.push(row);
  }

  // ── Voice test: same signal, different personas ──────────────────
  const voiceResults: Record<string, unknown>[] = [];
  for (const g of VOICE_TEST_GROUPS) {
    const base = BENCH_CASES.find((c) => c.id === g.signalId)!;
    const thumbs: { persona: string; winnerClass: string; thesis: string; liveDraft?: string }[] = [];
    for (const pid of g.personaIds) {
      const p = BENCH_PERSONA_MAP[pid];
      const s = selectAngle({
        idea: base.idea, title: base.title, expertise: p.expertise,
        audience: p.targetAudience, rules: p.rules, stories: [],
        evidenceFacts: [], hasSource: true, recentTitles: [], recentTexts: [],
      });
      const entry: { persona: string; winnerClass: string; thesis: string; liveDraft?: string } = {
        persona: pid, winnerClass: s.winner.class, thesis: s.winner.thesis,
      };
      if (live) {
        try {
        const store = await seedStore(base, p, `bench-voice-${g.signalId}-${pid}`);
        const res = await generateContentFromIdea({
          workspaceId: `bench-voice-${g.signalId}-${pid}`,
          request: { idea: base.idea, title: base.title, platforms: ["linkedin"], sourceContext: { title: base.sourceTitle, url: base.sourceUrl, text: base.research } },
          backend: store,
        });
        const d = res.variants.linkedin?.text || "";
        entry.liveDraft = d;
        const meta = (res.content.metadata || {}) as Record<string, unknown>;
        const latMs = (meta.latencyMs || {}) as Record<string, number>;
        for (const k of Object.keys(lat)) lat[k].push(latMs[k] || 0);
        liveRuns++;
        } catch (err) {
          liveErrors++;
          entry.liveDraft = `(failed: ${((err as Error)?.message || "error").slice(0, 120)})`;
        }
        if (PACE_MS > 0) await sleep(PACE_MS);
      }
      thumbs.push(entry);
    }
    const theses = thumbs.map((t) => t.thesis);
    let dist = 0; let pairs = 0;
    for (let i = 0; i < theses.length; i++) {
      for (let j = i + 1; j < theses.length; j++) {
        dist += 1 - jaccardSimilarity(theses[i], theses[j]); pairs++;
      }
    }
    let draftDist: number | null = null;
    const drafts = (thumbs.map((t) => t.liveDraft).filter(Boolean) as string[]).filter((d) => !d.startsWith("(failed:"));
    if (drafts.length >= 2) {
      let dd = 0; let dp = 0;
      for (let i = 0; i < drafts.length; i++) {
        for (let j = i + 1; j < drafts.length; j++) { dd += 1 - jaccardSimilarity(drafts[i], drafts[j]); dp++; }
      }
      draftDist = Math.round((dd / dp) * 100) / 100;
      humanSections.push([
        `## voice:${g.signalId}`,
        `SIGNAL: ${base.idea}`,
        ...thumbs.map((t) => `VOICE [${t.persona} → ${t.winnerClass}]: ${t.thesis}\nPOST:\n${t.liveDraft}`),
        `Review: do argument framing, vocabulary, detail, rhythm, POV, and audience assumptions actually change — beyond adjectives?`,
      ].join("\n\n"));
    }
    voiceResults.push({
      signalId: g.signalId,
      personas: g.personaIds,
      classesDiffer: new Set(thumbs.map((t) => t.winnerClass)).size > 1,
      meanThesisDistance: pairs ? Math.round((dist / pairs) * 100) / 100 : null,
      meanDraftDistance: draftDist,
      thumbs: thumbs.map((t) => ({ persona: t.persona, winnerClass: t.winnerClass, thesis: t.thesis, draftChars: t.liveDraft?.length ?? null })),
    });
  }

  const n = liveRuns;
  const summary = {
    benchmarkSize: cases.length,
    categories: [...new Set(cases.map((c) => c.category))],
    personas: [...new Set(cases.map((c) => c.personaId))],
    liveRuns: n,
    liveErrors,
    angleDiversity: new Set(winnerClasses).size,
    hookDiversity: new Set(hookIds).size,
    hookDistribution: hookIds.reduce<Record<string, number>>((acc, id) => {
      acc[id] = (acc[id] || 0) + 1;
      return acc;
    }, {}),
    angleAudit: {
      weakMargin: audits.filter((a) => a.audit.weakMargin).length,
      genericFallback: audits.filter((a) => a.audit.genericFallback).length,
      restatesSignal: audits.filter((a) => a.audit.restatesSignal).length,
      audienceDecided: audits.filter((a) => a.audit.audienceDecided).length,
      worstMargins: audits.map((a) => ({ id: a.id, winner: a.winner, margin: a.audit.margin }))
        .sort((x, y) => x.margin - y.margin).slice(0, 5),
    },
    rewriteRate: n ? rewrites / n : null,
    rewriteByCategory: rewriteCats,
    unsupportedClaimRate: n ? unsupportedDrafts / n : null,
    fabricatedExperienceRate: n ? fabricatedDrafts / n : null,
    repetitionRate: n ? repetitiveDrafts / n : null,
    diversity: n ? {
      openingDiversity: new Set(openings).size / Math.max(1, openings.length),
      bulletRate: bulletPosts / n,
      questionEndingRate: questionEndings / n,
    } : null,
    structuralDiversity: n ? summarizeStructures(structures) : null,
    voice: voiceResults,
    latency: {
      angleSelection: stats(angleLat),
      qualityGate: stats(gateLat),
      ...(n ? {
        contextAssembly: stats(lat.contextAssembly),
        generation: stats(lat.generation),
        rewrite: stats(lat.rewrite),
        totalDraft: stats(lat.totalDraft),
      } : {}),
    },
  };

  const payload = { generatedAt: new Date().toISOString(), llmAvailable: isLLMAvailable(), live: live && isLLMAvailable(), cases: caseRows, summary };
  const outDir = path.join(process.cwd(), "eval");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "linkedin-bench-v3.json"), JSON.stringify(payload, null, 2), "utf-8");
  fs.writeFileSync(
    path.join(outDir, "linkedin-human-review.md"),
    `# LinkedIn human review set (${cases.length} cases${live ? ", live drafts" : ", offline — POST pending live run"})\n\n` +
    `Evaluate each: would a real person post this? Does the user recognize their perspective? ` +
    `Beyond a trend summary? A specific point? Earns attention?\n\n---\n\n${humanSections.join("\n\n---\n\n")}\n`,
    "utf-8",
  );

  console.log("=== LinkedIn writer v3 benchmark ===");
  console.log(`cases=${summary.benchmarkSize} categories=${summary.categories.length} personas=${summary.personas.join(",")}`);
  console.log(`angleDiversity=${summary.angleDiversity}/${cases.length} hookDiversity=${summary.hookDiversity || "n/a (offline)"}`);
  const aa = summary.angleAudit;
  console.log(`angleAudit: weakMargin=${aa.weakMargin} genericFallback=${aa.genericFallback} restatesSignal=${aa.restatesSignal} audienceDecided=${aa.audienceDecided}`);
  console.log(`worstMargins: ${aa.worstMargins.map((w) => `${w.id}(${w.winner}:${w.margin})`).join(" ")}`);
  if (n) {
    console.log(`rewriteRate=${summary.rewriteRate} unsupported=${summary.unsupportedClaimRate} fabricated=${summary.fabricatedExperienceRate} repetition=${summary.repetitionRate}`);
    console.log(`rewriteByCategory=${JSON.stringify(summary.rewriteByCategory)}`);
    console.log(`diversity=${JSON.stringify(summary.diversity)}`);
    for (const v of voiceResults) {
      console.log(`voice[${v.signalId}]: classesDiffer=${v.classesDiffer} thesisDist=${v.meanThesisDistance} draftDist=${v.meanDraftDistance}`);
    }
    const L = summary.latency as Record<string, { p50: number; p95: number }>;
    console.log(`lat p50/p95: ctx=${L.contextAssembly.p50}/${L.contextAssembly.p95} angle=${L.angleSelection.p50}/${L.angleSelection.p95} gen=${L.generation.p50}/${L.generation.p95} gate=${L.qualityGate.p50}/${L.qualityGate.p95} rewrite=${L.rewrite.p50}/${L.rewrite.p95} total=${L.totalDraft.p50}/${L.totalDraft.p95}ms`);
  } else {
    console.log(`(offline) angle p50/p95=${summary.latency.angleSelection.p50}/${summary.latency.angleSelection.p95}ms gate p50/p95=${summary.latency.qualityGate.p50}/${summary.latency.qualityGate.p95}ms — re-run with --live for draft metrics`);
  }
  console.log("results: eval/linkedin-bench-v3.json + eval/linkedin-human-review.md");
}

main().catch((err) => {
  console.error("Benchmark failed:", (err as Error).message);
  process.exit(1);
});
