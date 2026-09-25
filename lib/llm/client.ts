const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 60_000;
const RETRYABLE_STATUS_CODES = new Set([408, 425, 429, 500, 502, 503, 504]);

/**
 * Server-side Gemini model selection. `GEMINI_MODEL` may override this for a
 * controlled rollback, but it is never exposed to the browser.
 *
 * Gemini 3.5 Flash-Lite is the verified default for this project: it supports
 * structured output, minimal thinking, and the required text-generation flow.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const MINIMAL_THINKING_MODELS = new Set([
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
]);

function thinkingLevelForModel(model: string): "minimal" | "low" {
  return MINIMAL_THINKING_MODELS.has(model) ? "minimal" : "low";
}

interface LLMErrorOptions {
  status?: number;
  apiCode?: string | number;
  model?: string;
  retryable?: boolean;
  cause?: unknown;
}

export class LLMUnavailableError extends Error {
  readonly status?: number;
  readonly apiCode?: string | number;
  readonly model?: string;
  readonly retryable: boolean;

  constructor(message = "Gemini is not available.", options: LLMErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "LLMUnavailableError";
    this.status = options.status;
    this.apiCode = options.apiCode;
    this.model = options.model;
    this.retryable = options.retryable ?? false;
  }
}

/** A model-level 404 that should not be hidden behind a deterministic fallback. */
export class LLMModelUnavailableError extends LLMUnavailableError {
  constructor(options: LLMErrorOptions = {}) {
    super(
      "The configured Gemini model is unavailable for this API project. Update the server-side GEMINI_MODEL setting and try again.",
      options,
    );
    this.name = "LLMModelUnavailableError";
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

class GeminiRequestError extends Error {
  readonly status?: number;
  readonly apiCode?: string | number;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      apiCode?: string | number;
      retryable?: boolean;
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "GeminiRequestError";
    this.status = options.status;
    this.apiCode = options.apiCode;
    this.retryable = options.retryable ?? false;
  }
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

export function isLLMAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function validateModelId(model: string): void {
  if (!/^gemini-[a-z0-9][a-z0-9._-]*$/i.test(model)) {
    throw new LLMUnavailableError(
      "The server-side Gemini model configuration is invalid. GEMINI_MODEL must be a bare model ID such as gemini-3.5-flash-lite.",
      { model },
    );
  }
}

function statusFromApiCode(code: string | number | undefined): number | undefined {
  if (typeof code === "number") return code;
  if (typeof code === "string" && /^\d+$/.test(code)) return Number(code);
  return undefined;
}

async function requestErrorFromResponse(response: Response): Promise<GeminiRequestError> {
  const raw = await response.text();
  let payload: GeminiErrorPayload = {};
  try {
    payload = raw ? (JSON.parse(raw) as GeminiErrorPayload) : {};
  } catch {
    // The status remains sufficient for safe classification and retry behavior.
  }

  const apiCode = payload.error?.code;
  const status = statusFromApiCode(apiCode) ?? response.status;
  return new GeminiRequestError(payload.error?.message || `Gemini HTTP ${response.status}`, {
    status,
    apiCode,
    retryable: RETRYABLE_STATUS_CODES.has(status),
  });
}

function toPublicLLMError(error: unknown, model: string, attempts: number): LLMUnavailableError {
  if (error instanceof LLMUnavailableError) return error;

  if (error instanceof GeminiRequestError) {
    const options = {
      status: error.status,
      apiCode: error.apiCode,
      model,
      retryable: error.retryable,
      cause: error,
    };

    if (error.status === 404) {
      return new LLMModelUnavailableError(options);
    }
    if (error.status === 401 || error.status === 403) {
      return new LLMUnavailableError(
        "Gemini authentication failed. Verify the server-side API key and project access.",
        options,
      );
    }
    if (error.status === 402) {
      return new LLMUnavailableError(
        "The Gemini API balance is exhausted. Add credits or enable automatic reload.",
        options,
      );
    }
    if (error.status === 429) {
      return new LLMUnavailableError(
        "Gemini rate or quota limits were reached. Try again later.",
        options,
      );
    }
    if (error.status && error.status >= 500) {
      return new LLMUnavailableError(
        `Gemini is temporarily unavailable (HTTP ${error.status}). Try again shortly.`,
        options,
      );
    }
    if (error.status === 400) {
      const thinkingLevelMismatch = /thinking level/i.test(error.message);
      return new LLMUnavailableError(
        thinkingLevelMismatch
          ? "Gemini rejected the configured thinking level. Check the server-side model configuration."
          : "Gemini rejected the generation request. Check the server-side model and generation configuration.",
        { ...options, retryable: false },
      );
    }
  }

  if (error instanceof TypeError) {
    return new LLMUnavailableError(
      "Could not reach Gemini. Check the server's network connection and try again.",
      { model, retryable: true, cause: error },
    );
  }

  return new LLMUnavailableError(
    `Gemini generation failed after ${attempts} attempt${attempts === 1 ? "" : "s"}.`,
    { model, retryable: true, cause: error },
  );
}

export async function generateLLMResponse(
  prompt: string,
  systemInstruction?: string,
  jsonMode = false,
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new LLMUnavailableError("GEMINI_API_KEY is not set on the server.");
  }

  const model = getGeminiModel();
  validateModelId(model);

  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      thinkingConfig: { thinkingLevel: thinkingLevelForModel(model) },
      maxOutputTokens: 2048,
      ...(jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };
  if (systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  let lastError: unknown;
  let attemptsMade = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    attemptsMade = attempt;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw await requestErrorFromResponse(response);
      }

      let data: GeminiGenerateResponse;
      try {
        data = (await response.json()) as GeminiGenerateResponse;
      } catch (error) {
        throw new GeminiRequestError("Gemini returned an unreadable response.", {
          status: 502,
          retryable: true,
          cause: error,
        });
      }

      if (data.error) {
        const status = statusFromApiCode(data.error.code) ?? 502;
        throw new GeminiRequestError(data.error.message || "Gemini returned an error payload.", {
          status,
          apiCode: data.error.code,
          retryable: RETRYABLE_STATUS_CODES.has(status),
        });
      }

      const candidate = data.candidates?.[0];
      const text = (candidate?.content?.parts ?? [])
        .filter((part) => !part.thought)
        .map((part) => part.text || "")
        .join("")
        .trim();

      if (!text) {
        const reason =
          data.promptFeedback?.blockReason ||
          candidate?.finishReason ||
          "empty response";
        throw new GeminiRequestError(`Gemini returned no usable text (${reason}).`, {
          status: 502,
          retryable: candidate?.finishReason === "MAX_TOKENS",
        });
      }

      return text;
    } catch (error) {
      lastError = error;

      const retryable =
        error instanceof GeminiRequestError
          ? error.retryable
          : error instanceof TypeError;
      if (!retryable || attempt === MAX_ATTEMPTS) break;

      const backoffMs = 2 ** (attempt - 1) * 800;
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }

  const publicError = toPublicLLMError(lastError, model, attemptsMade);
  const status = publicError.status ? ` status=${publicError.status}` : "";
  console.error(
    `[Gemini] model=${model} failed after ${attemptsMade} attempt(s)${status}.`,
  );
  throw publicError;
}
