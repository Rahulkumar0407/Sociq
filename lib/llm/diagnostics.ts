/**
 * LLM provider diagnostics (§16) + startup validation (§17).
 *
 * checkProvidersHealth() tests each CONFIGURED provider independently with
 * a trivial prompt — never during a user request; only via the diagnostics
 * script or an explicit ops call. Output never contains key material: only
 * booleans, model names, latencies, and normalized codes.
 */
import { generateStructured } from "@/lib/llm/failover";
import {
  ALL_PROVIDERS,
  getLLMDisabledProviders,
  getLLMProviderOrder,
  getProviderApiKey,
  hasUsableProvider,
  resolveProviderModel,
  type LLMProviderName,
} from "@/lib/llm/providers";
import { LLMConfigurationError } from "@/lib/llm/errors";

export interface ProviderHealth {
  provider: LLMProviderName;
  configured: boolean;
  keyPresent: boolean;
  disabled: boolean;
  model: string;
  status: "ok" | "failed" | "skipped";
  latencyMs?: number;
  errorCode?: string;
  message?: string;
}

export interface LLMConfigReport {
  order: LLMProviderName[];
  providers: Array<{
    name: LLMProviderName;
    configured: boolean;
    keyPresent: boolean;
    disabled: boolean;
    model: string;
  }>;
  noneConfigured: boolean;
}

/** Startup/configuration snapshot. Never throws, never leaks keys. */
export function getLLMConfigReport(): LLMConfigReport {
  const order = getLLMProviderOrder();
  const disabled = getLLMDisabledProviders();
  const names: LLMProviderName[] = [
    ...order,
    ...ALL_PROVIDERS.filter((n) => !order.includes(n)),
  ];
  const providers = names.map((name) => {
    const keyPresent = Boolean(getProviderApiKey(name));
    const isDisabled = disabled.has(name);
    return {
      name,
      configured: keyPresent && !isDisabled,
      keyPresent,
      disabled: isDisabled,
      model: resolveProviderModel(name),
    };
  });
  return {
    order,
    providers,
    noneConfigured: !providers.some((p) => p.configured),
  };
}

/**
 * Fail fast when NO provider can serve (§17). Call at request entry (the
 * failover layer does this on every call) — NOT at process boot, where a
 * throw would take down the whole app in serverless. A missing Gemini with
 * a healthy Groq/Mistral/Zen is a warning, never fatal.
 */
export function assertLLMConfigured(): void {
  if (hasUsableProvider()) return;
  throw new LLMConfigurationError(
    "No LLM provider is configured. Set OPENCODE_ZEN_API_KEY for zero-cost routing (and optionally GEMINI_API_KEY / GROQ_API_KEY / MISTRAL_API_KEY when paid fallback is authorized) on the server.",
    { errorCode: "LLM_NO_PROVIDER_CONFIGURED" },
  );
}

const HEALTH_PROMPT = "Reply with exactly this word and nothing else: ok";
const HEALTH_TIMEOUT_MS = 20_000;
// Reasoning models (e.g. gpt-oss) spend tokens before emitting; a 16-token
// budget strangles the answer into finish_reason "length" with empty content.
// 256 is still negligible quota for a liveness probe.
const HEALTH_MAX_TOKENS = 256;

/**
 * Test each configured provider independently, sequentially (no fan-out).
 * Unconfigured/disabled providers report "skipped", never attempted.
 */
export async function checkProvidersHealth(opts?: {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}): Promise<{ checkedAt: string; results: ProviderHealth[] }> {
  const report = getLLMConfigReport();
  const results: ProviderHealth[] = [];
  for (const info of report.providers) {
    if (!info.configured) {
      results.push({
        provider: info.name,
        configured: false,
        keyPresent: info.keyPresent,
        disabled: info.disabled,
        model: info.model,
        status: "skipped",
        message: info.disabled ? "disabled by LLM_DISABLED_PROVIDERS" : "no API key configured",
      });
      continue;
    }
    const started = Date.now();
    try {
      const result = await generateStructured({
        systemPrompt: "",
        userPrompt: HEALTH_PROMPT,
        jsonMode: false,
        maxTokens: HEALTH_MAX_TOKENS,
        operation: "llm.health",
        // Force THIS provider: rotation would otherwise mask a broken one.
        preferredProvider: info.name,
        fetchFn: opts?.fetchFn,
        timeoutMs: opts?.timeoutMs ?? HEALTH_TIMEOUT_MS,
      });
      // preferredProvider rotates to front but another provider could still
      // answer if this one is cooling down — report who ACTUALLY answered.
      const ownTrace = result.providerTrace.find((t) => t.provider === info.name);
      const servedElsewhere = result.provider !== info.name;
      results.push({
        provider: info.name,
        configured: true,
        keyPresent: true,
        disabled: false,
        model: info.model,
        status: servedElsewhere ? "failed" : "ok",
        latencyMs: Date.now() - started,
        errorCode: servedElsewhere ? ownTrace?.errorCode : undefined,
        message: servedElsewhere
          ? `request was served by ${result.provider} instead (${ownTrace?.errorCode || "no attempt recorded"})`
          : `answered in ${Date.now() - started}ms`,
      });
    } catch (error) {
      results.push({
        provider: info.name,
        configured: true,
        keyPresent: true,
        disabled: false,
        model: info.model,
        status: "failed",
        latencyMs: Date.now() - started,
        errorCode:
          (error as { errorCode?: string })?.errorCode ||
          (error as { code?: string })?.code ||
          "LLM_HEALTH_FAILED",
        // Safe message only: error classes are secret-free by construction.
        message: (error as Error)?.message?.slice(0, 200),
      });
    }
  }
  return { checkedAt: new Date().toISOString(), results };
}
