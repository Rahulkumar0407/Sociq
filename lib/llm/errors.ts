/**
 * Public LLM error hierarchy (failover-aware).
 *
 * Everything extends LLMUnavailableError so existing catch sites
 * (generator, agent writer/judge, generate route) keep working: a failover
 * that succeeds never throws, and a total failure still surfaces as an
 * LLMUnavailableError with a normalized, secret-free message.
 */
import type { ProviderTraceEntry } from "@/lib/llm/failoverTypes";

export interface LLMErrorOptions {
  status?: number;
  apiCode?: string | number;
  model?: string;
  provider?: string;
  errorCode?: string;
  retryable?: boolean;
  cause?: unknown;
}

export class LLMUnavailableError extends Error {
  readonly status?: number;
  readonly apiCode?: string | number;
  readonly model?: string;
  readonly provider?: string;
  readonly errorCode?: string;
  readonly retryable: boolean;

  constructor(message: string, options: LLMErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "LLMUnavailableError";
    this.status = options.status;
    this.apiCode = options.apiCode;
    this.model = options.model;
    this.provider = options.provider;
    this.errorCode = options.errorCode;
    this.retryable = options.retryable ?? false;
  }
}

/** Every configured model is unavailable (or was never usable). */
export class LLMModelUnavailableError extends LLMUnavailableError {
  constructor(message: string, options: LLMErrorOptions = {}) {
    super(message, options);
    this.name = "LLMModelUnavailableError";
  }
}

/** No provider can serve: none configured, all disabled, or all AUTH-broken. */
export class LLMConfigurationError extends LLMUnavailableError {
  constructor(message: string, options: LLMErrorOptions = {}) {
    super(message, { ...options, retryable: false });
    this.name = "LLMConfigurationError";
  }
}

/** User BYOK credentials are missing or unusable; HTTP 422 AI_PROVIDER_REQUIRED. */
export class AIProviderRequiredError extends LLMConfigurationError {
  constructor(
    message = "Add a Groq or Gemini API key in Settings to use AI features.",
    options: LLMErrorOptions = {},
  ) {
    super(message, {
      ...options,
      status: options.status ?? 422,
      errorCode: options.errorCode ?? "AI_PROVIDER_REQUIRED",
    });
    this.name = "AIProviderRequiredError";
  }
}

/** The request is invalid at the application level: never failed over. */
export class LLMInvalidRequestError extends LLMUnavailableError {
  constructor(message: string, options: LLMErrorOptions = {}) {
    super(message, { ...options, retryable: false });
    this.name = "LLMInvalidRequestError";
  }
}

/** All providers failed with failover-eligible errors. */
export class LLMServiceUnavailableError extends LLMUnavailableError {
  readonly providerTrace: ProviderTraceEntry[];

  constructor(message: string, providerTrace: ProviderTraceEntry[], options: LLMErrorOptions = {}) {
    super(message, { ...options, status: options.status ?? 503, retryable: false });
    this.name = "LLMServiceUnavailableError";
    this.providerTrace = providerTrace;
  }
}
