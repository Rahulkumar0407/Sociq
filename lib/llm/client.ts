/**
 * LLM client façade (back-compatible).
 *
 * Historical entry point for all SOCIQ generation paths (content generator,
 * agent writer/research/judge, semantic rerank, generate route, scripts).
 * The signature contract is unchanged:
 *
 *   generateLLMResponse(prompt, systemInstruction?, jsonMode?) -> string
 *
 * Failover now happens INSIDE this layer across the configured Gemini,
 * Groq, and Mistral providers. Callers that need provider telemetry use
 * generateStructured() instead. No caller needs to know which provider
 * answered.
 */
import { generateStructured } from "@/lib/llm/failover";
import type { LLMGenerateResult } from "@/lib/llm/failoverTypes";
import {
  DEFAULT_GEMINI_MODEL as CANONICAL_GEMINI_MODEL,
  getProviderModel,
  hasUsableProvider,
} from "@/lib/llm/providers";

export {
  AIProviderRequiredError,
  LLMConfigurationError,
  LLMInvalidRequestError,
  LLMModelUnavailableError,
  LLMServiceUnavailableError,
  LLMUnavailableError,
} from "@/lib/llm/errors";
export { generateStructured } from "@/lib/llm/failover";
export type { LLMGenerateResult, ProviderTraceEntry } from "@/lib/llm/failoverTypes";
export {
  generateForDiscovery,
  generateWithPlatformCredentials,
  generateWithUserCredentials,
} from "@/lib/llm/scopedGeneration";
export type { UserLLMCredentials } from "@/lib/llm/scopedGeneration";
export { DEFAULT_GEMINI_MODEL } from "@/lib/llm/providers";

/** Server-side Gemini model (override via GEMINI_MODEL; never browser). */
export function getGeminiModel(): string {
  return getProviderModel("gemini") || CANONICAL_GEMINI_MODEL;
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
 * Plain-text generation with automatic provider failover, plus the provider
 * telemetry the plain `generateLLMResponse` facade discards.
 *
 * Callers that must record provenance (agent writer, judge) use this. The
 * returned provider/model are the ones that actually served the text.
 */
export async function generateLLMResponseWithMeta(
  prompt: string,
  systemInstruction?: string,
  jsonMode = false,
  operation = "llm.generate",
): Promise<LLMGenerateResult> {
  return generateStructured({
    systemPrompt: systemInstruction ?? "",
    userPrompt: prompt,
    jsonMode,
    operation,
  });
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
  const result = await generateLLMResponseWithMeta(
    prompt,
    systemInstruction,
    jsonMode,
  );
  return result.text;
}
