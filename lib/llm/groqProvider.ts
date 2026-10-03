/**
 * Groq provider adapter (OpenAI-compatible chat completions).
 *
 * Default model openai/gpt-oss-120b: current production model with
 * structured-output support. Overridable via GROQ_MODEL; never hardcoded
 * at call sites.
 */
import { attemptChatCompletion } from "@/lib/llm/openaiCompatible";
import { DEFAULT_GROQ_MODEL } from "@/lib/llm/providers";

export { DEFAULT_GROQ_MODEL };

export const GROQ_API_BASE = "https://api.groq.com/openai/v1";

export interface GroqAttemptOptions {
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

/** Single Groq attempt. Throws ProviderAttemptError on any failure. */
export async function attemptGroq(options: GroqAttemptOptions): Promise<string> {
  return attemptChatCompletion({
    provider: "groq",
    baseUrl: process.env.GROQ_API_BASE_URL?.trim() || GROQ_API_BASE,
    ...options,
  });
}
