/**
 * LLM client façade (back-compatible).
 *
 * Historical entry point for all SOCIQ generation paths (content generator,
 * agent writer/research/judge, semantic rerank, generate route, scripts).
 * The signature contract is unchanged:
 *
 *   generateLLMResponse(prompt, systemInstruction?, jsonMode?) -> string
 *
 * Failover now happens INSIDE this layer: the same call walks
 * OpenCode Zen (verified-free) → Gemini → Groq → Mistral on classified
 * failures and returns plain text. When zero-cost routing is enforced
 * (allowlisted Zen model, no paid-fallback authorization), paid providers
 * are skipped instead of billed. Callers that need provider telemetry use
 * generateStructured() instead. No caller needs to know which provider
 * answered.
 */
import { generateStructured } from "@/lib/llm/failover";
import {
  DEFAULT_GEMINI_MODEL as CANONICAL_GEMINI_MODEL,
  DEFAULT_OPENCODE_ZEN_MODEL,
  getProviderModel,
  hasUsableProvider,
} from "@/lib/llm/providers";

export {
  LLMConfigurationError,
  LLMInvalidRequestError,
  LLMModelUnavailableError,
  LLMServiceUnavailableError,
  LLMUnavailableError,
} from "@/lib/llm/errors";
export { generateStructured } from "@/lib/llm/failover";
export type { LLMGenerateResult, ProviderTraceEntry } from "@/lib/llm/failoverTypes";
export { DEFAULT_GEMINI_MODEL, DEFAULT_OPENCODE_ZEN_MODEL } from "@/lib/llm/providers";

/** Server-side Gemini model (override via GEMINI_MODEL; never browser). */
export function getGeminiModel(): string {
  return getProviderModel("gemini") || CANONICAL_GEMINI_MODEL;
}

/** Server-side OpenCode Zen model (override via OPENCODE_ZEN_MODEL; never browser). */
export function getOpencodeModel(): string {
  return getProviderModel("opencode") || DEFAULT_OPENCODE_ZEN_MODEL;
}

/**
 * True when at least one LLM provider can serve (key present, not disabled).
 * Previously Gemini-only; now any configured provider keeps generation
 * online. Deterministic fallbacks engage only when NOTHING is configured.
 */
export function isLLMAvailable(): boolean {
  return hasUsableProvider();
}

/**
 * Plain-text generation with automatic provider failover.
 * Throws LLMUnavailableError (subclass) only when no provider can serve.
 */
export async function generateLLMResponse(
  prompt: string,
  systemInstruction?: string,
  jsonMode = false,
): Promise<string> {
  const result = await generateStructured({
    systemPrompt: systemInstruction ?? "",
    userPrompt: prompt,
    jsonMode,
    operation: "llm.generate",
  });
  return result.text;
}
