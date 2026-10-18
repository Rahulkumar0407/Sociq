/**
 * OpenCode Zen provider adapter (OpenAI-compatible chat completions).
 *
 * Official docs (verified 2026-10-16 via https://opencode.ai/docs/zen/ and
 * live catalog https://opencode.ai/zen/v1/models):
 * - Chat-completions free models use POST {baseUrl}/chat/completions with
 *   OpenAI-compatible body {model, messages, max_tokens, temperature?,
 *   response_format?} and `Authorization: Bearer <OPENCODE_ZEN_API_KEY>`.
 * - Default base URL: https://opencode.ai/zen/v1 (override via
 *   OPENCODE_ZEN_BASE_URL). The documented inference equivalent
 *   https://opencode.ai/inference/openai/v1 is accepted as an override, not
 *   as a second code path.
 * - Only chat-completions models are supported here. Responses-only models
 *   (e.g. muse-spark-1.3-contributor-free) and SystemOne models (jev-1.13*)
 *   use different protocols and are intentionally NOT in the free allowlist.
 *
 * Pricing uncertainty: the /models catalog exposes only id/object/created/
 * owned_by — NO pricing metadata. Free status is therefore established by
 * the docs pricing table ("Free" per 1M tokens) PLUS live-catalog presence,
 * enforced in code as an explicit allowlist (see providers.ts). Never infer
 * price from the model name alone.
 *
 * Known restriction (verified 2026-10-16 with unauthenticated probes):
 * free-tier requests from outside the OpenCode client receive HTTP 403
 * {"type":"FreeTierError","message":"OpenCode's free tier can only be used
 * from within OpenCode."}. This adapter classifies that as
 * MODEL_UNAVAILABLE (not AUTH) so diagnostics name the restriction instead
 * of misleadingly reporting bad credentials, and the zero-cost routing
 * policy blocks paid fallback rather than silently billing.
 */
import { attemptChatCompletion, baseOpenAIClassifier } from "@/lib/llm/openaiCompatible";
import { DEFAULT_OPENCODE_ZEN_MODEL } from "@/lib/llm/providers";
import type { LLMFailureClass } from "@/lib/llm/providers";

export { DEFAULT_OPENCODE_ZEN_MODEL };

export const OPENCODE_ZEN_API_BASE_DEFAULT = "https://opencode.ai/zen/v1";

export function getOpencodeBaseUrl(): string {
  const raw = process.env.OPENCODE_ZEN_BASE_URL?.trim();
  return raw || OPENCODE_ZEN_API_BASE_DEFAULT;
}

function classifyZenStatus(
  status: number,
  message: string | undefined,
  code: string | number | undefined,
): LLMFailureClass {
  const haystack = `${message ?? ""} ${String(code ?? "")}`;
  // Free-tier gated outside the OpenCode client: entitlement/context
  // restriction, not bad credentials. MODEL_UNAVAILABLE keeps the terminal
  // error truthful ("model unavailable/restricted") and earns the standard
  // model cooldown instead of the auth cooldown.
  if (/FreeTierError|free tier can only be used from within OpenCode/i.test(haystack)) {
    return "MODEL_UNAVAILABLE";
  }
  return baseOpenAIClassifier(status, message, code);
}

export interface OpencodeAttemptOptions {
  systemPrompt: string;
  userPrompt: string;
  jsonMode: boolean;
  temperature?: number;
  maxTokens: number;
  model: string;
  apiKey: string;
  timeoutMs: number;
  fetchFn: typeof fetch;
  onTelemetry?: (t: import("@/lib/llm/failoverTypes").AttemptTelemetry) => void;
}

/** Single OpenCode Zen attempt. Throws ProviderAttemptError on any failure. */
export async function attemptOpencode(options: OpencodeAttemptOptions): Promise<string> {
  return attemptChatCompletion(
    {
      provider: "opencode",
      baseUrl: getOpencodeBaseUrl(),
      ...options,
    },
    classifyZenStatus,
  );
}
