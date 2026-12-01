/**
 * Shared transport for OpenAI-compatible chat-completion providers
 * (Groq, Mistral). One protocol implementation, provider-specific error
 * dialects supplied by each adapter. Same logical prompt as Gemini (§10):
 * only the wire syntax differs.
 */
import {
  ProviderAttemptError,
  parseRetryAfter,
  sniffJsonModeUnsupported,
  sniffModelUnavailable,
  sniffQuotaExhausted,
  type LLMFailureClass,
  type LLMProviderName,
} from "@/lib/llm/providers";
import type { AttemptTelemetry } from "@/lib/llm/failoverTypes";

export interface OpenAICompatibleRequest {
  provider: LLMProviderName;
  baseUrl: string;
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
  /** Receives transport timing (headers/body split) on success AND failure. */
  onTelemetry?: (t: AttemptTelemetry) => void;
}

interface ProviderErrorPayload {
  error?: {
    message?: string;
    type?: string;
    code?: string | number;
  };
}

/**
 * Parse an error body defensively. Only a JSON object can carry an error
 * envelope; an empty body, non-JSON text, a JSON primitive/array or literal
 * `null` all degrade to "no payload", so the status alone classifies. This
 * must be total: `JSON.parse` returns `null` for `"null"` and `payload.error`
 * on that value would otherwise throw a TypeError outside the request path.
 */
function parseErrorPayload(raw: string): ProviderErrorPayload {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as ProviderErrorPayload;
    }
  } catch {
    // Non-JSON body: status alone classifies.
  }
  return {};
}

interface ChatCompletionResponse extends ProviderErrorPayload {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
    finish_reason?: string;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

/** Secret-free rate-limit headers, when the provider sends any. */
function readRateLimitHeaders(headers: Headers): AttemptTelemetry["rateLimit"] {
  const pick = (k: string): string | undefined => headers.get(k) ?? undefined;
  const out = {
    limitTokens: pick("x-ratelimit-limit-tokens"),
    remainingTokens: pick("x-ratelimit-remaining-tokens"),
    resetTokens: pick("x-ratelimit-reset-tokens"),
    limitRequests: pick("x-ratelimit-limit-requests"),
    remainingRequests: pick("x-ratelimit-remaining-requests"),
  };
  return Object.values(out).some((v) => v !== undefined) ? out : undefined;
}

/** Provider-dialect hook: map (status, message, code) to a failure class. */
export type DialectClassifier = (
  status: number,
  message: string | undefined,
  code: string | number | undefined,
) => LLMFailureClass;

export function baseOpenAIClassifier(
  status: number,
  message: string | undefined,
  code: string | number | undefined,
): LLMFailureClass {
  const codeText = String(code ?? "");
  if (status === 401 || /invalid_api_key|unauthorized|authentication/i.test(`${message} ${codeText}`)) {
    return "AUTH";
  }
  // 403 is credential/scope/entitlement-level (valid key, forbidden model or
  // account): it will not heal on retry and must surface as a configuration
  // signal, while still allowing a healthy sibling provider to serve.
  if (status === 403) return "AUTH";
  // The single, status-agnostic model-unavailability decision point: a 404,
  // a `model_not_found` code, or model-gone text mean the same thing on any
  // status. It deliberately precedes the 400 block below, which therefore
  // must not repeat this check — a second `sniffModelUnavailable(message)`
  // there would be unreachable because this predicate already returned.
  if (status === 404 || codeText === "model_not_found" || sniffModelUnavailable(message)) {
    return "MODEL_UNAVAILABLE";
  }
  if (status === 429) {
    return sniffQuotaExhausted(message) ? "QUOTA_EXHAUSTED" : "RATE_LIMIT";
  }
  if (status === 402 || sniffQuotaExhausted(message)) return "QUOTA_EXHAUSTED";
  if (status === 400) {
    // A model that cannot honor response_format or fails JSON validation is a
    // failover/retry candidate, not a terminal programming error (§9).
    if (
      sniffJsonModeUnsupported(message) ||
      codeText === "json_validate_failed" ||
      /failed to generate json/i.test(message ?? "")
    ) {
      return "INVALID_OUTPUT";
    }
    // No model-unavailable check here: the single status-agnostic check
    // above already owns that decision and has returned for every model
    // signal, so repeating it at this point would be a dead branch.
    return "BAD_REQUEST";
  }
  if (status >= 500 || status === 408 || status === 425) return "SERVER_ERROR";
  return "UNKNOWN";
}

function toTransportError(provider: LLMProviderName, error: unknown): ProviderAttemptError {
  if (error instanceof ProviderAttemptError) return error;
  const name = (error as { name?: string })?.name || "";
  if (name === "TimeoutError" || name === "AbortError") {
    return new ProviderAttemptError(provider, "Provider request timed out.", {
      failureClass: "TIMEOUT",
      providerMessage: (error as Error)?.message,
      cause: error,
    });
  }
  if (error instanceof TypeError) {
    return new ProviderAttemptError(provider, "Could not reach the provider.", {
      failureClass: "NETWORK",
      providerMessage: (error as Error)?.message,
      cause: error,
    });
  }
  return new ProviderAttemptError(provider, "Provider request failed.", {
    failureClass: "UNKNOWN",
    providerMessage: (error as Error)?.message,
    cause: error,
  });
}

function extractContent(
  provider: LLMProviderName,
  data: ChatCompletionResponse,
): string {
  const raw = data.choices?.[0]?.message?.content;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (text) return text;
  } else if (Array.isArray(raw)) {
    const text = raw
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("")
      .trim();
    if (text) return text;
  }
  const finish = data.choices?.[0]?.finish_reason || "empty response";
  throw new ProviderAttemptError(provider, `Provider returned no usable text (${finish}).`, {
    failureClass: "INVALID_OUTPUT",
    httpStatus: 502,
    providerMessage: finish,
  });
}

/** Single chat-completion attempt. Throws ProviderAttemptError on failure. */
export async function attemptChatCompletion(
  request: OpenAICompatibleRequest,
  classify: DialectClassifier = baseOpenAIClassifier,
): Promise<string> {
  const {
    provider,
    baseUrl,
    systemPrompt,
    userPrompt,
    jsonMode,
    jsonSchema,
    temperature,
    maxTokens,
    model,
    apiKey,
    timeoutMs,
    fetchFn,
    onTelemetry,
  } = request;

  if (!model.trim()) {
    throw new ProviderAttemptError(provider, "No model is configured for this provider.", {
      failureClass: "BAD_REQUEST",
    });
  }

  const messages: Array<{ role: string; content: string }> = [];
  if (systemPrompt.trim()) messages.push({ role: "system", content: systemPrompt });
  messages.push({ role: "user", content: userPrompt });

  const body: Record<string, unknown> = {
    model,
    messages,
    max_tokens: maxTokens,
    // No sampling overrides unless explicitly requested (mirrors Gemini).
    ...(temperature !== undefined ? { temperature } : {}),
    // Native JSON Schema or JSON mode where supported; the failover layer
    // still validates parseability and the app still validates schema (§9).
    ...(jsonMode
      ? jsonSchema
        ? {
            response_format: {
              type: "json_schema",
              json_schema: {
                name: jsonSchema.name,
                strict: jsonSchema.strict ?? true,
                schema: jsonSchema.schema,
              },
            },
          }
        : { response_format: { type: "json_object" } }
      : {}),
  };

  let response: Response;
  const startedAt = Date.now();
  try {
    response = await fetchFn(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    onTelemetry?.({ headersMs: Date.now() - startedAt });
    throw toTransportError(provider, error);
  }
  const headersMs = Date.now() - startedAt;

  if (!response.ok) {
    const raw = await response.text().catch(() => "");
    const payload = parseErrorPayload(raw);
    const message = payload.error?.message || `Provider HTTP ${response.status}`;
    const code = payload.error?.code ?? payload.error?.type;
    const rateLimit = readRateLimitHeaders(response.headers);
    onTelemetry?.({ headersMs, rateLimit });
    throw new ProviderAttemptError(provider, message, {
      failureClass: classify(response.status, message, code),
      httpStatus: response.status,
      apiCode: code,
      providerMessage: message,
      retryAfterSec: parseRetryAfter(response.headers.get("retry-after")),
      rateLimit,
    });
  }

  let data: ChatCompletionResponse;
  const bodyStart = Date.now();
  try {
    data = (await response.json()) as ChatCompletionResponse;
  } catch (error) {
    onTelemetry?.({ headersMs, bodyMs: Date.now() - bodyStart });
    throw new ProviderAttemptError(provider, "Provider returned an unreadable response.", {
      failureClass: "SERVER_ERROR",
      httpStatus: 502,
      cause: error,
    });
  }
  onTelemetry?.({
    headersMs,
    bodyMs: Date.now() - bodyStart,
    usage: data.usage
      ? {
          promptTokens: data.usage.prompt_tokens,
          completionTokens: data.usage.completion_tokens,
          totalTokens: data.usage.total_tokens,
        }
      : undefined,
    rateLimit: readRateLimitHeaders(response.headers),
    finishReason: data.choices?.[0]?.finish_reason ?? undefined,
  });

  if (data.error) {
    const message = data.error.message || "Provider returned an error payload.";
    const code = data.error.code ?? data.error.type;
    throw new ProviderAttemptError(provider, message, {
      failureClass: classify(502, message, code),
      httpStatus: 502,
      apiCode: code,
      providerMessage: message,
    });
  }

  return extractContent(provider, data);
}
