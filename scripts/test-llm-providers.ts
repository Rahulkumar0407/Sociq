/**
 * LIVE LLM provider diagnostics (§21).
 *
 * Tests each CONFIGURED provider against its real API (health ping), then
 * runs one real structured generation through the failover chain.
 *
 *   npx tsx scripts/test-llm-providers.ts
 *   LLM_DISABLED_PROVIDERS=gemini npx tsx scripts/test-llm-providers.ts  # force-failover live
 *
 * Consumes minimal quota (tiny prompts). NEVER publishes to LinkedIn —
 * generation only, no publishing code is touched.
 * Output never contains key material.
 */
import "./loadEnv";
import { checkProvidersHealth, getLLMConfigReport } from "@/lib/llm/diagnostics";
import { generateStructured } from "@/lib/llm/failover";

function redact(value: string): string {
  return value.replace(/(sk-|x-goog-|mstr-)[A-Za-z0-9_\-.]+/g, "$1[REDACTED]");
}

async function main(): Promise<void> {
  console.log("═".repeat(70));
  console.log("  SOCIQ LIVE LLM PROVIDER CHECK (§21)");
  console.log("═".repeat(70));

  const config = getLLMConfigReport();
  console.log(`  order: ${config.order.join(" → ")}`);
  for (const p of config.providers) {
    console.log(
      `  - ${p.name}: ${p.configured ? "configured" : "SKIPPED (" + (p.disabled ? "disabled" : "no key") + ")"} model=${p.model}`,
    );
  }
  if (config.noneConfigured) {
    console.error("  no provider configured; set at least one API key.");
    process.exit(1);
  }

  console.log("\n  health checks (sequential, tiny prompt):");
  const health = await checkProvidersHealth();
  let healthy = 0;
  for (const h of health.results) {
    console.log(
      `  - ${h.provider}: ${h.status}` +
        (h.latencyMs !== undefined ? ` latency=${h.latencyMs}ms` : "") +
        (h.errorCode ? ` code=${h.errorCode}` : "") +
        (h.message ? ` msg=${redact(h.message).slice(0, 120)}` : ""),
    );
    if (h.status === "ok") healthy++;
  }

  console.log("\n  one real structured generation through the chain:");
  try {
    const started = Date.now();
    const result = await generateStructured({
      systemPrompt: "You reply in JSON only.",
      userPrompt: 'Reply with JSON of the form {"status":"ok","echo":"failover-live"}.',
      jsonMode: true,
      operation: "llm.live-probe",
    });
    console.log(`  - provider=${result.provider} model=${result.model}`);
    console.log(`  - attempts=${result.attempts} fallback=${result.fallbackUsed}`);
    if (result.fallbackUsed) {
      console.log(`  - from=${result.fallbackFrom} reason=${result.fallbackReason}`);
    }
    console.log(`  - totalLatencyMs=${Date.now() - started}`);
    console.log(`  - text=${result.text.slice(0, 120)}`);
    console.log(
      `  - trace=${result.providerTrace.map((t) => `${t.provider}:${t.outcome}${t.errorCode ? `(${t.errorCode})` : ""}`).join(" ")}`,
    );
  } catch (error) {
    console.error(`  generation failed: ${redact((error as Error)?.message || String(error)).slice(0, 200)}`);
    const trace = (error as { providerTrace?: { provider?: string; errorCode?: string }[] })?.providerTrace;
    if (trace) {
      console.error(`  trace=${trace.map((t) => `${t.provider}:${t.errorCode}`).join(" ")}`);
    }
    process.exit(1);
  }

  console.log("═".repeat(70));
  console.log(`  healthy providers: ${healthy}/${health.results.filter((h) => h.configured).length}`);
  console.log("═".repeat(70));
}

void main().catch((err) => {
  console.error("Live provider check crashed:", redact((err as Error)?.message || String(err)).slice(0, 200));
  process.exit(1);
});
