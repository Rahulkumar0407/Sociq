/**
 * Shared result/trace types for the failover layer.
 * Split out so errors.ts (imported by adapters' callers) never creates an
 * import cycle with failover.ts.
 */
import type { LLMFailureClass, LLMProviderName } from "@/lib/llm/providers";

export type ProviderAttemptOutcome = "success" | "failed" | "skipped";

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
}
