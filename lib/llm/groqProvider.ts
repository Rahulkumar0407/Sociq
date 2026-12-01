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

function isOpenAIGptOssModel(model: string): boolean {
  return /(^|\/)(?:openai\/)?gpt-oss-/i.test(model);
}

function normalizeGroqRequestBody(model: string, body: Record<string, unknown>): Record<string, unknown> {
  const next = { ...body };
  if (!isOpenAIGptOssModel(model)) {
    // Non-gpt-oss Groq models may not support strict json_schema; fall back to json_object.
    if (
      next.response_format &&
      typeof next.response_format === "object" &&
      (next.response_format as { type?: unknown }).type === "json_schema"
    ) {
      next.response_format = { type: "json_object" };
    }
    return next;
  }

  // Groq docs prefer `max_completion_tokens` for gpt-oss; keep the
  // structured-output `response_format` field intact because the model
  // supports `json_schema` (strict: true) on the current API.
  if (typeof next.max_tokens === "number") {
    next.max_completion_tokens = next.max_tokens;
    delete next.max_tokens;
  }

  return next;
}

export interface GroqAttemptOptions {
  systemPrompt: string;
  userPrompt: string;
  jsonMode: boolean;
  jsonSchema?: {
    name: string;
    schema: Record<string, unknown>;
    strict?: boolean;
  };
  temperature?: number;
  maxTokens: number;
  model: string;
  apiKey: string;
  timeoutMs: number;
  fetchFn: typeof fetch;
  onTelemetry?: (t: import("@/lib/llm/failoverTypes").AttemptTelemetry) => void;
}

/** Single Groq attempt. Throws ProviderAttemptError on any failure. */
export async function attemptGroq(options: GroqAttemptOptions): Promise<string> {
  const originalFetch = options.fetchFn;
  const patchedFetch: typeof fetch = (async (input, init) => {
    if (typeof init?.body === "string") {
      try {
        const parsed = JSON.parse(init.body) as Record<string, unknown>;
        return originalFetch(input, {
          ...init,
          body: JSON.stringify(normalizeGroqRequestBody(options.model, parsed)),
        });
      } catch {
        // Fall through to the original payload for non-JSON or malformed bodies.
      }
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  return attemptChatCompletion({
    provider: "groq",
    baseUrl: process.env.GROQ_API_BASE_URL?.trim() || GROQ_API_BASE,
    ...options,
    fetchFn: patchedFetch,
  });
}
