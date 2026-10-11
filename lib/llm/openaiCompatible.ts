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
  if (status === 404 || codeText === "model_not_found" || sniffModelUnavailable(message)) {
    return "MODEL_UNAVAILABLE";
  }
  if (status === 429) {
    return sniffQuotaExhausted(message) ? "QUOTA_EXHAUSTED" : "RATE_LIMIT";
  }
  if (status === 402 || sniffQuotaExhausted(message)) return "QUOTA_EXHAUSTED";
  if (status === 400) {
    // A model that cannot honor response_format is a failover candidate,
    // not a programming error (§9): the next provider may support it.
    if (sniffJsonModeUnsupported(message)) return "INVALID_OUTPUT";
    if (sniffModelUnavailable(message)) return "MODEL_UNAVAILABLE";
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
    // Native JSON mode where the model supports it; the failover layer
    // still validates parseability and the app still validates schema (§9).
    ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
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
    let payload: ProviderErrorPayload = {};
    try {
      payload = raw ? (JSON.parse(raw) as ProviderErrorPayload) : {};
    } catch {
      // Status alone classifies.
    }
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
