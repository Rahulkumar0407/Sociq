/**
 * PROVIDER-ISOLATED QUALITY + LATENCY BENCHMARK.
 *
 * Runs the existing 36-case x 6-persona LinkedIn benchmark with the pipeline
 * 100% unchanged, pinned to ONE provider per run, so provider is the only
 * variable. Identical signal / persona / audience / evidence / angle / memory
 * / prompt / output constraints come from BENCH_CASES via the real
 * generateContentFromIdea path.
 *
 * Isolation is enforced with the production configuration knobs only:
 *   LLM_PROVIDER_ORDER=<provider>              (that provider leads)
 *   LLM_DISABLED_PROVIDERS=<the other two>     (no substitution is possible)
 * A pinned failure therefore surfaces as a recorded failure, never as another
 * provider's output. The failover architecture, prompts, quality gate,
 * scheduler, and publishing code are untouched.
 *
 * Per-process circuit state is reset before every case so one rate-limit does
 * not silently mark the remaining 35 cases as failures; each case makes a real
 * attempt and its own outcome is recorded.
 *
 *   npx tsx scripts/bench-provider-isolated.ts --provider gemini
 *   npx tsx scripts/bench-provider-isolated.ts --provider groq --pace 800
 *
 * Writes eval/provider-bench/<provider>.json
 */
import fs from "node:fs";
import path from "node:path";
import "./loadEnv";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { generateContentFromIdea } from "@/lib/content/generator";
import { buildEvidence } from "@/lib/content/evidence";
import { categorizeIssue, type RewriteCategory } from "@/lib/content/qualityGate";
import {
  ALL_PROVIDERS,
  __resetLLMCircuits,
  resolveProviderModel,
  type LLMProviderName,
} from "@/lib/llm/providers";
import {
  BENCH_CASES,
  BENCH_PERSONA_MAP,
  VOICE_TEST_GROUPS,
  type BenchCase,
  type BenchPersona,
} from "@/lib/content/benchCases";
import {
  beginCapture,
  bigrams,
  buildEvidenceContext,
  buildFinalValidationRecord,
  capturedAttempts,
  endCapture,
  installFetchProbe,
  jaccard,
  measureContent,
  rewriteCategoryMap,
  sha256,
  type ContentMetrics,
  type FinalValidationRecord,
  type HttpAttempt,
} from "./provider-bench-lib";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")
    ? process.argv[i + 1]
    : null;
}

const PROVIDER = (arg("--provider") || "gemini").toLowerCase() as LLMProviderName;
if (!ALL_PROVIDERS.includes(PROVIDER)) {
  console.error(`--provider must be one of ${ALL_PROVIDERS.join(", ")}`);
  process.exit(2);
}
const PACE_MS = Math.max(0, parseInt(arg("--pace") || process.env.BENCH_PACE_MS || "0", 10) || 0);
const CASE_LIMIT = arg("--cases") ? parseInt(arg("--cases")!, 10) : Infinity;
const SKIP_VOICE = process.argv.includes("--no-voice");
const FRESH = process.argv.includes("--fresh");

const OTHERS = ALL_PROVIDERS.filter((p) => p !== PROVIDER);
process.env.LLM_PROVIDER_ORDER = PROVIDER;
process.env.LLM_DISABLED_PROVIDERS = OTHERS.join(",");

installFetchProbe();

const OUT_DIR = path.join(process.cwd(), "eval", "provider-bench");
/** `--out <name>` lets a supplementary arm (e.g. an entitled substitute model)
 *  be recorded beside the primary arm instead of overwriting it. */
const OUT_NAME = arg("--out") || PROVIDER;
const OUT_FILE = path.join(OUT_DIR, `${OUT_NAME}.json`);

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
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
  // Final-validation verdict (V2.1 P0). Exactly one of
  // ACCEPT | REPAIRED | BLOCKED | PROVIDER_FAILURE per case; BLOCKED is a
  // completed run but never a successful content result.
  finalVerdict?: FinalValidationRecord["verdict"];
  finalValidation?: FinalValidationRecord;
  providerLatencyMs?: number;
  latency?: {
    contextAssembly: number;
    angleSelection: number;
    generation: number;
    qualityGate: number;
    rewrite: number;
    shadowRerank: number;
    totalDraft: number;
  };
  http?: HttpAttempt[];
  promptSha?: string;
  promptChars?: number;
  usage?: HttpAttempt["usage"];
  similarityToPrev?: number;
}

async function seedStore(c: BenchCase, persona: BenchPersona, ws: string): Promise<MemoryBackend> {
  const store = new MemoryBackend();
  await store.init();
  await store.savePersona(ws, {
    workspaceId: ws,
    name: persona.name,
    expertise: persona.expertise,
    targetAudience: persona.targetAudience,
    tone: persona.tone,
    writingStyle: persona.writingStyle,
    rules: persona.rules,
  });
  if (c.story) {
    await store.createStory(ws, {
      workspaceId: ws,
      category: c.story.category,
      title: c.story.title,
      detail: c.story.detail,
      metrics: c.story.metrics,
      tags: [],
    });
  }
  return store;
}

function failureClassOf(err: unknown): string {
  const e = err as { errorCode?: string; failureClass?: string; constructor?: { name?: string } };
  return e.errorCode || e.failureClass || e.constructor?.name || "Error";
}

async function main(): Promise<void> {
  const started = Date.now();
  console.log("═".repeat(78));
  console.log(`  PROVIDER-ISOLATED BENCHMARK — provider=${PROVIDER} model=${resolveProviderModel(PROVIDER)}`);
  console.log(`  LLM_PROVIDER_ORDER=${process.env.LLM_PROVIDER_ORDER}  LLM_DISABLED_PROVIDERS=${process.env.LLM_DISABLED_PROVIDERS}`);
  console.log("═".repeat(78));

  const cases = Number.isFinite(CASE_LIMIT) ? BENCH_CASES.slice(0, CASE_LIMIT) : BENCH_CASES;

  // Resume: a full run is ~40 live generations and can be interrupted. Reuse
  // rows already recorded for this provider so a restart never re-bills or
  // re-times a case. `--fresh` discards them.
  const prior = new Map<string, CaseRow>();
  const priorVoice = new Map<string, Record<string, unknown>>();
  if (!FRESH && fs.existsSync(OUT_FILE)) {
    try {
      const old = JSON.parse(fs.readFileSync(OUT_FILE, "utf-8")) as {
        provider?: string;
        cases?: CaseRow[];
        voice?: Record<string, unknown>[];
      };
      if (old.provider === PROVIDER) {
        for (const r of old.cases || []) prior.set(r.id, r);
        for (const v of old.voice || []) priorVoice.set(String(v.signalId), v);
        if (prior.size > 0) {
          console.log(`  resuming: ${prior.size} case(s) + ${priorVoice.size} voice group(s) already recorded`);
        }
      }
    } catch {
      /* corrupt checkpoint: start clean */
    }
  }

  const rows: CaseRow[] = [];
  const rewriteCats: Record<RewriteCategory, number> = rewriteCategoryMap();
  // Cross-case self-similarity inside ONE provider run: the repetition
  // fingerprint. High mean similarity = formulaic convergence.
  const priorSets: Array<{ id: string; set: Set<string> }> = [];
  let ok = 0;
  let failed = 0;
  let rewrites = 0;
  let contaminated = 0;
  let idx = 0;

  const checkpoint = (voiceRows: Record<string, unknown>[]): void => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(
      OUT_FILE,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          provider: PROVIDER,
          model: resolveProviderModel(PROVIDER),
          isolation: {
            LLM_PROVIDER_ORDER: process.env.LLM_PROVIDER_ORDER,
            LLM_DISABLED_PROVIDERS: process.env.LLM_DISABLED_PROVIDERS,
            paceMs: PACE_MS,
            caseCount: cases.length,
          },
          totals: {
            ok: rows.filter((r) => r.ok).length,
            failed: rows.filter((r) => !r.ok).length,
            contaminated: rows.filter((r) => r.contaminated).length,
            rewrites: rows.filter((r) => r.pipelineRewrote).length,
            wallMs: Date.now() - started,
          },
          rewriteByCategory: rewriteCats,
          cases: rows,
          voice: voiceRows,
        },
        null,
        2,
      ),
      "utf-8",
    );
  };

  const voiceRows: Record<string, unknown>[] = [];

  for (const c of cases) {
    idx++;
    const cached = prior.get(c.id);
    if (cached) {
      // Pre-V2.1 rows lack the final-validation record: synthesize the
      // verdict from the stored pipeline outcome so resumed runs still
      // reconcile (the offline backfill script later replaces these with
      // recomputed validator verdicts). A completed run with an empty post
      // is a blocked pipeline result (variants are empty by design); a
      // completed run with text follows the rewrite flag.
      if (!cached.finalValidation) {
        const synth = buildFinalValidationRecord({
          ok: cached.ok,
          post: cached.post || "",
          gatePassed: cached.gatePassed,
          gateIssueCodes: cached.gateIssueCodes || [],
          rewriteTriggered: cached.pipelineRewrote,
          rewriteAdopted: Boolean(cached.pipelineRewrote && cached.gatePassed),
          finalBlocked: cached.ok && !(cached.post || "") ? true : undefined,
          finalAccepted: cached.ok && !(cached.post || "") ? false : undefined,
        });
        cached.finalVerdict = synth.verdict;
        cached.finalValidation = synth;
      }
      rows.push(cached);
      if (cached.ok && cached.post) priorSets.push({ id: c.id, set: bigrams(cached.post) });
      if (cached.ok) ok++;
      else failed++;
      if (cached.pipelineRewrote) {
        rewrites++;
        for (const code of cached.rewriteReasons || []) rewriteCats[categorizeIssue(code)]++;
      }
      if (cached.contaminated) contaminated++;
      console.log(`  [${idx}/${cases.length}] ${c.id} = cached`);
      continue;
    }
    const persona = BENCH_PERSONA_MAP[c.personaId];
    const evidence = buildEvidence(
      { title: c.sourceTitle, url: c.sourceUrl, text: c.research },
      c.idea,
    );
    const evidenceFacts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];

    const row: CaseRow = {
      id: c.id,
      category: c.category,
      persona: persona.id,
      personaName: persona.name,
      angleClass: "",
      angleScore: 0,
      angleNovelty: 0,
      evidenceFacts: evidenceFacts.length,
      // The evidence block is the ONLY research the writer sees; hashing it
      // proves every provider run was fed identical grounding.
      evidenceBlockSha: sha256(evidenceFacts.join("|") + "::" + c.idea + "::" + c.sourceUrl),
      ok: false,
    };

    process.stdout.write(`  [${idx}/${cases.length}] ${c.id} `);
    __resetLLMCircuits();
    beginCapture();
    const ws = `pb-${PROVIDER}-${c.id}`;
    try {
      const store = await seedStore(c, persona, ws);
      const res = await generateContentFromIdea({
        workspaceId: ws,
        request: {
          idea: c.idea,
          title: c.title,
          platforms: ["linkedin"],
          sourceContext: { title: c.sourceTitle, url: c.sourceUrl, text: c.research },
        },
        backend: store,
      });
      const attempts = capturedAttempts();
      endCapture();

      const meta = (res.content.metadata || {}) as Record<string, unknown>;
      const lat = (meta.latencyMs || {}) as Record<string, number>;
      const gate = (meta.qualityGate || {}) as { passed?: boolean; issueCodes?: string[] };
      const selectedAngle = (meta.selectedAngle || {}) as {
        class?: string;
        score?: number;
      };
      const draft = res.variants.linkedin?.text || "";

      row.ok = true;
      ok++;
      row.servedBy = meta.provider as string;
      row.servedModel = meta.modelUsed as string;
      // Contamination guard: a pinned run must never be answered elsewhere.
      if (row.servedBy !== PROVIDER) row.contaminated = true;
      if (row.contaminated) contaminated++;

      row.angleClass = selectedAngle.class || "";
      row.angleScore = selectedAngle.score || 0;
      row.gatePassed = gate.passed;
      row.gateIssueCodes = gate.issueCodes || [];
      row.gateIssueCount = (gate.issueCodes || []).length;
      row.pipelineRewrote = Boolean(meta.rewriteTriggered);
      row.rewriteReasons = (meta.rewriteReason as string[] | undefined) || [];
      row.rewriteProvider = meta.rewriteProvider as string | undefined;
      if (row.pipelineRewrote) {
        rewrites++;
        for (const code of row.rewriteReasons) rewriteCats[categorizeIssue(code)]++;
      }
      // Final-validation record (V2.1 P0): the decisive verdict on the exact
      // final text. A blocked run completes the pipeline (ok=true) but is
      // never a successful content result — variants are empty by design.
      const fv = (meta.finalValidation || {}) as {
        accepted?: boolean;
        repaired?: boolean;
        blocked?: boolean;
        issueCodes?: string[];
        blockingCodes?: string[];
        initialIssueCodes?: string[];
      };
      const fvRecord = buildFinalValidationRecord({
        ok: true,
        post: draft,
        gatePassed: gate.passed,
        gateIssueCodes: gate.issueCodes || [],
        rewriteTriggered: Boolean(meta.rewriteTriggered),
        rewriteAdopted: Boolean(meta.rewriteTriggered),
        finalAccepted: fv.accepted,
        // REPAIRED = accepted after repair by either mechanism: the
        // validator's bounded deterministic repair, or the adopted rewrite.
        // meta.rewriteTriggered is set only when the rewrite was adopted.
        finalRepaired: Boolean(fv.repaired || meta.rewriteTriggered),
        finalBlocked: fv.blocked,
        finalIssueCodes: fv.issueCodes || [],
        finalBlockingCodes: fv.blockingCodes || [],
        finalInitialCodes: fv.initialIssueCodes || [],
      });
      row.finalVerdict = fvRecord.verdict;
      row.finalValidation = fvRecord;
      row.providerLatencyMs = meta.providerLatencyMs as number;
      row.latency = {
        contextAssembly: lat.contextAssembly || 0,
        angleSelection: lat.angleSelection || 0,
        generation: lat.generation || 0,
        qualityGate: lat.qualityGate || 0,
        rewrite: lat.rewrite || 0,
        shadowRerank: lat.shadowRerank || 0,
        totalDraft: lat.totalDraft || 0,
      };
      row.http = attempts;
      const gen = attempts.find((a) => a.readAs === "json") ?? attempts[0];
      if (gen) {
        row.promptSha = gen.promptSha;
        row.promptChars = gen.promptChars;
        row.usage = gen.usage;
      }
      row.post = draft;
      const set = bigrams(draft);
      if (priorSets.length > 0) {
        let best = 0;
        for (const p of priorSets) best = Math.max(best, jaccard(set, p.set));
        row.similarityToPrev = Math.round(best * 1000) / 1000;
      }
      priorSets.push({ id: c.id, set });
      row.metrics = measureContent(
        draft,
        buildEvidenceContext(
          c.idea,
          evidenceFacts,
          c.story
            ? [{ title: c.story.title, detail: c.story.detail, category: c.story.category }]
            : [],
        ),
        persona.rules,
        meta.hookFormulaId as string | undefined,
      );
      console.log(
        `OK ${row.latency.totalDraft}ms gen=${row.latency.generation}ms ` +
          `gate=${row.gatePassed ? "pass" : "FAIL"} rw=${row.pipelineRewrote ? "y" : "n"} ` +
          `final=${row.finalVerdict} chars=${draft.length} issues=[${(row.gateIssueCodes || []).join(",") || "none"}]`,
      );
    } catch (err) {
      endCapture();
      failed++;
      row.ok = false;
      row.error = ((err as Error)?.message || "generation failed").slice(0, 300);
      row.errorClass = failureClassOf(err);
      row.http = capturedAttempts();
      const gen = row.http.find((a) => a.readAs === "json") ?? row.http[0];
      if (gen) {
        row.promptSha = gen.promptSha;
        row.promptChars = gen.promptChars;
      }
      const fvRecord = buildFinalValidationRecord({ ok: false, post: "" });
      row.finalVerdict = fvRecord.verdict;
      row.finalValidation = fvRecord;
      console.log(`FAIL ${row.errorClass} (${row.http.length} http attempt(s))`);
    }
    rows.push(row);
    checkpoint(voiceRows);
    if (PACE_MS > 0) await sleep(PACE_MS);
  }

  /* ---- Voice groups: same signal, different personas, same provider ---- */
  if (!SKIP_VOICE) {
    for (const g of VOICE_TEST_GROUPS) {
      const cachedVoice = priorVoice.get(g.signalId);
      if (cachedVoice) {
        voiceRows.push(cachedVoice);
        console.log(`  voice[${g.signalId}]: cached`);
        continue;
      }
      const base = BENCH_CASES.find((c) => c.id === g.signalId)!;
      const drafts: string[] = [];
      const entries: Record<string, unknown>[] = [];
      for (const pid of g.personaIds) {
        const p = BENCH_PERSONA_MAP[pid];
        const ws = `pb-voice-${PROVIDER}-${g.signalId}-${pid}`;
        __resetLLMCircuits();
        beginCapture();
        try {
          const store = await seedStore(base, p, ws);
          const res = await generateContentFromIdea({
            workspaceId: ws,
            request: {
              idea: base.idea,
              title: base.title,
              platforms: ["linkedin"],
              sourceContext: { title: base.sourceTitle, url: base.sourceUrl, text: base.research },
            },
            backend: store,
          });
          const meta = (res.content.metadata || {}) as Record<string, unknown>;
          const d = res.variants.linkedin?.text || "";
          drafts.push(d);
          entries.push({
            persona: pid,
            provider: meta.provider,
            chars: d.length,
            draft: d,
            draftSha: sha256(d),
          });
        } catch (err) {
          entries.push({ persona: pid, provider: PROVIDER, error: failureClassOf(err) });
        }
        endCapture();
        if (PACE_MS > 0) await sleep(PACE_MS);
      }
      // Cross-persona divergence: how different are the SAME signal's posts
      // when only the persona changes? High = persona is really driving voice.
      let dist = 0;
      let pairs = 0;
      const sets = drafts.map((d) => bigrams(d));
      for (let i = 0; i < sets.length; i++) {
        for (let j = i + 1; j < sets.length; j++) {
          dist += 1 - jaccard(sets[i], sets[j]);
          pairs++;
        }
      }
      voiceRows.push({
        signalId: g.signalId,
        provider: PROVIDER,
        successfulDrafts: drafts.length,
        meanDraftDistance: pairs ? Math.round((dist / pairs) * 100) / 100 : null,
        entries,
      });
      checkpoint(voiceRows);
      console.log(
        `  voice[${g.signalId}]: ${drafts.length}/${g.personaIds.length} drafts, divergence=${voiceRows[voiceRows.length - 1].meanDraftDistance}`,
      );
    }
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    provider: PROVIDER,
    model: resolveProviderModel(PROVIDER),
    isolation: {
      LLM_PROVIDER_ORDER: process.env.LLM_PROVIDER_ORDER,
      LLM_DISABLED_PROVIDERS: process.env.LLM_DISABLED_PROVIDERS,
      paceMs: PACE_MS,
      caseCount: cases.length,
    },
    totals: {
      ok,
      failed,
      contaminated,
      rewrites,
      wallMs: Date.now() - started,
    },
    rewriteByCategory: rewriteCats,
    cases: rows,
    voice: voiceRows,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), "utf-8");

  console.log("─".repeat(78));
  console.log(`  ${PROVIDER}: ok=${ok} failed=${failed} contaminated=${contaminated} rewrites=${rewrites}`);
  console.log(`  wall=${((Date.now() - started) / 1000).toFixed(1)}s -> eval/provider-bench/${OUT_NAME}.json`);
  console.log("═".repeat(78));
}

void main().catch((err) => {
  console.error("benchmark crashed:", (err as Error)?.message);
  process.exit(1);
});
