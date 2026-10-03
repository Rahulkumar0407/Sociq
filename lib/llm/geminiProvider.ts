/**
 * Gemini provider adapter.
 *
 * Protocol owner for `generativelanguage.googleapis.com`: request shape,
 * thinking config, response extraction, and Gemini-dialect error mapping.
 * Returns plain text or throws a classified ProviderAttemptError — never a
 * raw Response, never a Gemini SDK shape.
 */
import {
  DEFAULT_GEMINI_MODEL,
  ProviderAttemptError,
  sniffModelUnavailable,
  sniffQuotaExhausted,
  type LLMProviderName,
} from "@/lib/llm/providers";

export { DEFAULT_GEMINI_MODEL };

export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const MINIMAL_THINKING_MODELS = new Set([
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
]);

function thinkingLevelForModel(model: string): "minimal" | "low" {
  return MINIMAL_THINKING_MODELS.has(model) ? "minimal" : "low";
}

export function validateGeminiModelId(model: string): void {
  if (!/^gemini-[a-z0-9][a-z0-9._-]*$/i.test(model)) {
    throw new ProviderAttemptError(
      "gemini",
      "The server-side Gemini model configuration is invalid.",
      { failureClass: "BAD_REQUEST", providerMessage: `model=${model}` },
    );
  }
}

interface GeminiErrorPayload {
  error?: {
    code?: string | number;
    message?: string;
    status?: string;
  };
}

interface GeminiGenerateResponse extends GeminiErrorPayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
}

export interface GeminiAttemptOptions {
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

function statusFromApiCode(code: string | number | undefined): number | undefined {
  if (typeof code === "number") return code;
  if (typeof code === "string" && /^\d+$/.test(code)) return Number(code);
  return undefined;
}

function classifyGeminiStatus(
  status: number,
  message: string | undefined,
): ProviderAttemptError["failureClass"] {
  if (status === 429) {
    // Gemini 429s are usually quota, sometimes rate. Sniff: quota signals
    // (and all 429s without a Retry-After-friendly profile) fail over
    // immediately either way — the class only tunes cooldown + telemetry.
    return sniffQuotaExhausted(message) ? "QUOTA_EXHAUSTED" : "RATE_LIMIT";
  }
  if (status === 402 || sniffQuotaExhausted(message)) return "QUOTA_EXHAUSTED";
  if (status === 401 || status === 403) return "AUTH";
  if (status === 404 || sniffModelUnavailable(message)) return "MODEL_UNAVAILABLE";
  if (status === 400) return "BAD_REQUEST";
  if (status >= 500 || status === 408 || status === 425) return "SERVER_ERROR";
  return "UNKNOWN";
}

async function geminiErrorFromResponse(response: Response): Promise<ProviderAttemptError> {
  const provider: LLMProviderName = "gemini";
  const raw = await response.text().catch(() => "");
  let payload: GeminiErrorPayload = {};
  try {
    payload = raw ? (JSON.parse(raw) as GeminiErrorPayload) : {};
  } catch {
    // Status alone is sufficient for classification.
  }
  const message = payload.error?.message || `Gemini HTTP ${response.status}`;
  const status = statusFromApiCode(payload.error?.code) ?? response.status;
  const retryAfterSec = parseRetryAfterHeader(response.headers.get("retry-after"));
  if (status === 404 || sniffModelUnavailable(message)) {
    return new ProviderAttemptError(provider, "The configured Gemini model is unavailable.", {
      failureClass: "MODEL_UNAVAILABLE",
      httpStatus: status,
      apiCode: payload.error?.code,
      providerMessage: message,
    });
  }
  return new ProviderAttemptError(provider, message, {
    failureClass: classifyGeminiStatus(status, message),
    httpStatus: status,
    apiCode: payload.error?.code,
    providerMessage: message,
    retryAfterSec,
  });
}

function parseRetryAfterHeader(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const dateMs = Date.parse(value);
  if (!Number.isNaN(dateMs)) return Math.max(0, Math.round((dateMs - Date.now()) / 1000));
  return undefined;
}

/** Single Gemini attempt. Throws ProviderAttemptError on any failure. */
export async function attemptGemini(options: GeminiAttemptOptions): Promise<string> {
  const {
    systemPrompt,
    userPrompt,
    jsonMode,
    temperature,
    maxTokens,
    model,
    apiKey,
    timeoutMs,
    fetchFn,
  } = options;

  validateGeminiModelId(model);
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    generationConfig: {
      thinkingConfig: { thinkingLevel: thinkingLevelForModel(model) },
      maxOutputTokens: maxTokens,
      // Preserve the historical contract: no sampling overrides are sent
      // unless the caller explicitly passes a temperature.
      ...(temperature !== undefined ? { temperature } : {}),
      ...(jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };
  if (systemPrompt.trim()) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw toTransportError(error);
  }

  if (!response.ok) {
    throw await geminiErrorFromResponse(response);
  }

  let data: GeminiGenerateResponse;
  try {
    data = (await response.json()) as GeminiGenerateResponse;
  } catch (error) {
    throw new ProviderAttemptError("gemini", "Gemini returned an unreadable response.", {
      failureClass: "SERVER_ERROR",
      httpStatus: 502,
      cause: error,
    });
  }

  if (data.error) {
    const status = statusFromApiCode(data.error.code) ?? 502;
    const message = data.error.message || "Gemini returned an error payload.";
    if (status === 404 || sniffModelUnavailable(message)) {
      throw new ProviderAttemptError("gemini", "The configured Gemini model is unavailable.", {
        failureClass: "MODEL_UNAVAILABLE",
        httpStatus: status,
        apiCode: data.error.code,
        providerMessage: message,
      });
    }
    throw new ProviderAttemptError("gemini", message, {
      failureClass: classifyGeminiStatus(status, message),
      httpStatus: status,
      apiCode: data.error.code,
      providerMessage: message,
    });
  }

  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text || "")
    .join("")
    .trim();

  if (!text) {
    // Empty text (safety block, MAX_TOKENS, unknown) is INVALID_OUTPUT: the
    // next provider's filters/limits differ, so hand off rather than retry.
    const reason =
      data.promptFeedback?.blockReason || candidate?.finishReason || "empty response";
    throw new ProviderAttemptError("gemini", `Gemini returned no usable text (${reason}).`, {
      failureClass: "INVALID_OUTPUT",
      httpStatus: 502,
      providerMessage: reason,
    });
  }

  return text;
}

function toTransportError(error: unknown): ProviderAttemptError {
  if (error instanceof ProviderAttemptError) return error;
  const name = (error as { name?: string })?.name || "";
  if (name === "TimeoutError" || name === "AbortError") {
    return new ProviderAttemptError("gemini", "Gemini request timed out.", {
      failureClass: "TIMEOUT",
      providerMessage: (error as Error)?.message,
      cause: error,
    });
  }
  if (error instanceof TypeError) {
    return new ProviderAttemptError("gemini", "Could not reach Gemini.", {
      failureClass: "NETWORK",
      providerMessage: (error as Error)?.message,
      cause: error,
    });
  }
  return new ProviderAttemptError("gemini", "Gemini request failed.", {
    failureClass: "UNKNOWN",
    providerMessage: (error as Error)?.message,
    cause: error,
  });
}
