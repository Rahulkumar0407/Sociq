/**
 * Mistral provider adapter (chat completions with JSON mode).
 *
 * Default model mistral-large-latest; overridable via MISTRAL_MODEL.
 * Uses the documented response_format json_object capability; output is
 * still validated by the failover layer (parseability) and the application
 * (schema) — never trusted blindly (§9).
 */
import { attemptChatCompletion } from "@/lib/llm/openaiCompatible";
import { DEFAULT_MISTRAL_MODEL } from "@/lib/llm/providers";

export { DEFAULT_MISTRAL_MODEL };

export const MISTRAL_API_BASE = "https://api.mistral.ai/v1";

export interface MistralAttemptOptions {
  systemPrompt: string;
  userPrompt: string;
  jsonMode: boolean;
  temperature?: number;
  maxTokens: number;
  model: string;
  apiKey: string;
  timeoutMs: number;
  fetchFn: typeof fetch;
}

/** Single Mistral attempt. Throws ProviderAttemptError on any failure. */
export async function attemptMistral(options: MistralAttemptOptions): Promise<string> {
  return attemptChatCompletion({
    provider: "mistral",
    baseUrl: process.env.MISTRAL_API_BASE_URL?.trim() || MISTRAL_API_BASE,
    ...options,
  });
}
