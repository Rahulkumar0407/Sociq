/**
 * Shared result/trace types for the failover layer.
 * Split out so errors.ts (imported by adapters' callers) never creates an
 * import cycle with failover.ts.
 */
import type { LLMFailureClass, LLMProviderName, RateLimitHeaders, AttemptTokenUsage } from "@/lib/llm/providers";

export type ProviderAttemptOutcome = "success" | "failed" | "skipped";

/**
 * Per-attempt transport telemetry collected by adapters (Resilience V2
 * P0-3/P1-7). headersMs isolates server-side think time (the Gemini tail
 * lives here); bodyMs isolates local stream reading (single-digit ms).
 */
export interface AttemptTelemetry {
  headersMs?: number;
  bodyMs?: number;
  usage?: AttemptTokenUsage;
  rateLimit?: RateLimitHeaders;
  finishReason?: string;
}

export interface ProviderTraceEntry {
  provider: LLMProviderName;
  model: string;
  /** 1-based HTTP attempt number within this provider (0 when skipped). */
  attempt: number;
  latencyMs: number;
  outcome: ProviderAttemptOutcome;
  errorCode?: string;
  failureClass?: LLMFailureClass;
  httpStatus?: number;
  retryAfterSec?: number;
  /** Cooldown expiry when this failure opened (or found) a circuit. */
  cooldownUntilMs?: number;
  /** Human-readable, secret-free reason (e.g. "no API key", "cooling down"). */
  reason?: string;
  /** Time to response headers (server-side think + queue + first byte). */
  headersMs?: number;
  /** Time spent reading the body after headers arrived. */
  bodyMs?: number;
  /** Provider-reported token usage for this attempt, when exposed. */
  usage?: AttemptTokenUsage;
  /** Rate-limit headers observed on this attempt's response, when sent. */
  rateLimit?: RateLimitHeaders;
  /** Model completion finish reason (e.g. "stop", "length", "STOP", "MAX_TOKENS"). */
  finishReason?: string;
  /**
   * Provider pricing classification. Missing usage metadata never implies
   * zero cost — this field names the policy tier, not the billed outcome.
   */
  pricingTier?: "free" | "paid" | "unknown";
}

export interface LLMGenerateResult {
  text: string;
  provider: LLMProviderName;
  model: string;
  /** Total provider-layer latency for this call (attempts + one retry nap). */
  latencyMs: number;
  /** Total HTTP attempts across every provider tried. */
  attempts: number;
  fallbackUsed: boolean;
  fallbackFrom?: LLMProviderName;
  /** Normalized class that forced the handoff (e.g. QUOTA_EXHAUSTED). */
  fallbackReason?: LLMFailureClass;
  providerTrace: ProviderTraceEntry[];
  /** Time spent queued behind the per-process in-flight limiter (P1-6). */
  queuedMs?: number;
}
