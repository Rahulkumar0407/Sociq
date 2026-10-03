/**
 * LIVE per-provider SOCIQ generation probe (§21 + §24 evidence).
 *
 * Runs ONE real content generation per provider through the unchanged
 * pipeline (context → angle → generate → quality gate → conditional
 * rewrite) against the in-memory backend, forcing each provider primary
 * via LLM_PROVIDER_ORDER in turn.
 *
 *   npx tsx scripts/test-llm-provider-generation.ts
 *
 * Generation only. NEVER publishes to LinkedIn. Consumes live quota
 * (3 generations); a throttled provider is itself a result — failover
 * should still deliver content, which is the entire point.
 */
import "./loadEnv";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { generateContentFromIdea } from "@/lib/content/generator";

const IDEA = "Small teams ship faster when they delete code instead of adding abstractions.";

async function runOnce(primary: string): Promise<Record<string, unknown>> {
  process.env.LLM_PROVIDER_ORDER =
    primary === "gemini" ? "gemini,groq,mistral" : `${primary},gemini,groq,mistral`;
  const backend = new MemoryBackend();
  await backend.init();
  const started = Date.now();
  try {
    const result = await generateContentFromIdea({
      workspaceId: "live-probe",
      request: { idea: IDEA, platforms: ["linkedin"] },
      backend,
    });
    const meta = (result.content.metadata || {}) as Record<string, unknown>;
    const latency = (meta.latencyMs || {}) as Record<string, unknown>;
    const quality = (meta.qualityGate || {}) as Record<string, unknown>;
    const linkedin = result.variants.linkedin;
    return {
      primary,
      ok: true,
      provider: meta.provider,
      model: meta.modelUsed,
      fallback: meta.fallbackTriggered,
      fallbackFrom: meta.fallbackFrom,
      fallbackReason: meta.fallbackReason,
      totalDraftMs: latency.totalDraft,
      generationMs: latency.generation,
      rewriteMs: latency.rewrite,
      rewriteTriggered: meta.rewriteTriggered,
      rewriteProvider: meta.rewriteProvider,
      gatePassed: quality.passed,
      gateIssues: quality.issueCodes,
      chars: linkedin?.text?.length ?? 0,
      wallMs: Date.now() - started,
    };
  } catch (error) {
    return {
      primary,
      ok: false,
      error: ((error as Error)?.constructor?.name || "Error") + ": " + String((error as Error)?.message || error).slice(0, 160),
      wallMs: Date.now() - started,
    };
  }
}

async function main(): Promise<void> {
  console.log("═".repeat(70));
  console.log("  LIVE PER-PROVIDER GENERATION (§21/§24)");
  console.log("═".repeat(70));
  for (const primary of ["gemini", "groq", "mistral"]) {
    const r = await runOnce(primary);
    console.log(`  [${primary}] ${JSON.stringify(r)}`);
  }
  console.log("═".repeat(70));
  delete process.env.LLM_PROVIDER_ORDER;
}

void main().catch((err) => {
  console.error("crashed:", (err as Error)?.message);
  process.exit(1);
});
