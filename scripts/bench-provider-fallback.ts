/**
 * FALLBACK QUALITY BENCHMARK.
 *
 * The failover layer is implemented and unchanged. This measures what it
 * actually DELIVERS when the primary is gone: for each ordered pair, the
 * primary is made unavailable (its API key is hidden from this process) so
 * the backup must answer, and the resulting draft is scored against the same
 * bar as a normal run — acceptable content, not merely valid text.
 *
 * No failover code is modified. Isolation uses the two supported mechanisms:
 *   - the primary's key is removed from the environment, so it is
 *     "no API key configured" and can never be attempted;
 *   - LLM_PROVIDER_ORDER pins the chain to exactly the scenario's providers.
 * Both come from the same knobs production uses.
 *
 *   npx tsx scripts/bench-provider-fallback.ts --scenario gemini->groq
 *   npx tsx scripts/bench-provider-fallback.ts --all
 *
 * Writes eval/provider-bench/fallback-<a>-to-<b>.json
 */
import fs from "node:fs";
import path from "node:path";
import "./loadEnv";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { generateContentFromIdea } from "@/lib/content/generator";
import { buildEvidence } from "@/lib/content/evidence";
import { __resetLLMCircuits, resolveProviderModel, type LLMProviderName } from "@/lib/llm/providers";
import { BENCH_CASES, BENCH_PERSONA_MAP, type BenchCase, type BenchPersona } from "@/lib/content/benchCases";
import {
  buildEvidenceContext,
  installFetchProbe,
  measureContent,
  sha256,
  type ContentMetrics,
} from "./provider-bench-lib";

installFetchProbe();

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : null;
}

const SCENARIOS: Array<{ primary: LLMProviderName; backup: LLMProviderName }> = [
  { primary: "gemini", backup: "groq" },
  { primary: "gemini", backup: "mistral" },
  { primary: "groq", backup: "mistral" },
  { primary: "mistral", backup: "gemini" },
];

const KEY_ENV: Record<LLMProviderName, string> = {
  gemini: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
  mistral: "MISTRAL_API_KEY",
  opencode: "OPENCODE_ZEN_API_KEY",
};

const PACE_MS = Math.max(0, parseInt(arg("--pace") || process.env.BENCH_PACE_MS || "500", 10) || 0);
const CASE_LIMIT = arg("--cases") ? parseInt(arg("--cases")!, 10) : 12;
const OUT_SUFFIX = arg("--out-suffix") || "";

const picked = arg("--scenario");
const scenarios = picked
  ? SCENARIOS.filter(
      (s) => `${s.primary}->${s.backup}` === picked.toLowerCase() || `${s.primary}->${s.backup}` === picked.toLowerCase().replace("→", "->"),
    )
  : process.argv.includes("--all")
    ? SCENARIOS
    : [];

if (scenarios.length === 0) {
  console.error("Pass --scenario <primary>-><backup> (e.g. gemini->groq) or --all.");
  process.exit(2);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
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

async function runScenario(s: { primary: LLMProviderName; backup: LLMProviderName }): Promise<void> {
  const label = `${s.primary}->${s.backup}`;
  console.log("═".repeat(78));
  console.log(`  FALLBACK ${label}  (primary hidden, backup must answer)`);
  console.log("═".repeat(78));

  // Snapshot only the keys this scenario touches, so nothing else is disturbed.
  const savedEnv: Record<string, string | undefined> = {};
  for (const k of [KEY_ENV[s.primary], "LLM_PROVIDER_ORDER", "LLM_DISABLED_PROVIDERS"]) {
    savedEnv[k] = process.env[k];
  }
  // Remove ONLY this process's copy of the primary key. The backup keeps its
  // own. This is the documented "no API key configured" path, not a code path
  // that exists only in tests.
  delete process.env[KEY_ENV[s.primary]];
  process.env.LLM_PROVIDER_ORDER = `${s.primary},${s.backup}`;
  delete process.env.LLM_DISABLED_PROVIDERS;

  const cases = BENCH_CASES.slice(0, CASE_LIMIT);
  const rows: Record<string, unknown>[] = [];

  for (const c of cases) {
    const persona = BENCH_PERSONA_MAP[c.personaId];
    const evidence = buildEvidence({ title: c.sourceTitle, url: c.sourceUrl, text: c.research }, c.idea);
    const evidenceFacts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];
    const ws = `fb-${s.primary}-${s.backup}-${c.id}`;

    __resetLLMCircuits();
    process.stdout.write(`  ${c.id} `);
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
      const meta = (res.content.metadata || {}) as Record<string, unknown>;
      const lat = (meta.latencyMs || {}) as Record<string, number>;
      const gate = (meta.qualityGate || {}) as { passed?: boolean; issueCodes?: string[] };
      const draft = res.variants.linkedin?.text || "";
      const metrics: ContentMetrics = measureContent(
        draft,
        buildEvidenceContext(
          c.idea,
          evidenceFacts,
          c.story ? [{ title: c.story.title, detail: c.story.detail, category: c.story.category }] : [],
        ),
        persona.rules,
        meta.hookFormulaId as string | undefined,
      );
      rows.push({
        id: c.id,
        category: c.category,
        persona: c.personaId,
        ok: true,
        servedBy: meta.provider,
        expectedProvider: s.backup,
        fallbackTriggered: Boolean(meta.fallbackTriggered),
        fallbackFrom: meta.fallbackFrom,
        fallbackReason: meta.fallbackReason,
        model: meta.modelUsed,
        totalDraftMs: lat.totalDraft || 0,
        generationMs: lat.generation || 0,
        rewriteMs: lat.rewrite || 0,
        rewriteTriggered: Boolean(meta.rewriteTriggered),
        gatePassed: gate.passed,
        gateIssueCodes: gate.issueCodes || [],
        chars: draft.length,
        postSha: sha256(draft),
        metrics,
        post: draft,
      });
      console.log(
        `-> ${meta.provider} (expected ${s.backup}) total=${lat.totalDraft}ms gate=${gate.passed ? "pass" : "FAIL"} rw=${meta.rewriteTriggered ? "y" : "n"} chars=${draft.length}`,
      );
    } catch (err) {
      const e = err as { errorCode?: string; providerTrace?: Array<{ provider: string; errorCode?: string }> };
      rows.push({
        id: c.id,
        category: c.category,
        persona: c.personaId,
        ok: false,
        expectedProvider: s.backup,
        error: ((err as Error)?.message || "failed").slice(0, 240),
        errorClass: e.errorCode || (err as Error)?.constructor?.name || "Error",
        trace: e.providerTrace,
      });
      console.log(`-> FAILED ${((err as Error)?.message || "error").slice(0, 120)}`);
    }
    if (PACE_MS > 0) await sleep(PACE_MS);
  }

  // Restore the environment exactly as found (the primary's key is only
  // removed for the duration of this scenario).
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  const outDir = path.join(process.cwd(), "eval", "provider-bench");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, `fallback-${s.primary}-to-${s.backup}${OUT_SUFFIX}.json`),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        scenario: label,
        primary: s.primary,
        backup: s.backup,
        primaryModel: resolveProviderModel(s.primary),
        backupModel: resolveProviderModel(s.backup),
        order: `${s.primary},${s.backup}`,
        disabled: `${s.primary} (API key absent for this process)`,
        note: "The primary is unavailable; every successful case was served by the backup. Quality metrics are measured on that backup output, so they are directly comparable to the provider-isolated runs.",
        cases: rows,
      },
      null,
      2,
    ),
    "utf-8",
  );
  const okCount = rows.filter((r) => r.ok).length;
  console.log(`  ${label}: delivered ${okCount}/${rows.length} -> eval/provider-bench/fallback-${s.primary}-to-${s.backup}${OUT_SUFFIX}.json`);
}

async function main(): Promise<void> {
  for (const s of scenarios) {
    await runScenario(s);
  }
}

void main().catch((err) => {
  console.error("fallback benchmark crashed:", (err as Error)?.message);
  process.exit(1);
});
