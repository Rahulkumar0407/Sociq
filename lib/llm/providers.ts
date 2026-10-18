/**
 * Multi-provider LLM configuration, failure classification, and circuit
 * breaker (SOCIQ LLM failover).
 *
 * This module owns everything that is true about providers REGARDLESS of
 * protocol: order, models, key presence, what a failure MEANS, and which
 * providers are temporarily too sick to call. The HTTP for each provider
 * lives in its adapter (geminiProvider / groqProvider / mistralProvider);
 * the request walk lives in failover.ts. Nothing here performs I/O.
 *
 * Environment is read at CALL time (never cached at import), so tests can
 * reconfigure providers per case and operators can rely on process env.
 */

export type LLMProviderName = "gemini" | "groq" | "mistral" | "opencode";

export const ALL_PROVIDERS: readonly LLMProviderName[] = ["gemini", "groq", "mistral", "opencode"];

export const DEFAULT_PROVIDER_ORDER: readonly LLMProviderName[] = [
  "opencode",
  "gemini",
  "groq",
  "mistral",
];

/** Canonical model defaults. Overridable per provider; see §4. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
// Verified 2026-09-26 against the live Mistral models list for this key:
// mistral-large-latest is NOT entitled (403); mistral-medium-latest is
// accepted (chat + json_object verified, only rate-throttled under probe).
export const DEFAULT_MISTRAL_MODEL = "mistral-medium-latest";
/**
 * OpenCode Zen default free model.
 *
 * Verified 2026-10-16: present in live catalog
 * https://opencode.ai/zen/v1/models AND listed "Free" per 1M tokens in the
 * official pricing table, with endpoint
 * https://opencode.ai/inference/openai/v1/chat/completions (chat-completions
 * protocol, served identically via https://opencode.ai/zen/v1/chat/completions).
 * Override via OPENCODE_ZEN_MODEL without code changes when the catalog rotates.
 */
export const DEFAULT_OPENCODE_ZEN_MODEL = "mimo-v2.6-flash-free";
/**
 * Chat-completions free-model allowlist (pricing table "Free" + live-catalog
 * presence 2026-10-16). Responses-only (muse-spark-*-contributor-free) and
 * SystemOne (jev-*) models are intentionally excluded: this adapter speaks
 * only OpenAI-compatible chat completions. Override via
 * OPENCODE_ZEN_FREE_MODELS (comma-separated) without code changes.
 *
 * NOTE: mimo-v2.5-free and exo-free appeared in older docs but were ABSENT
 * from the live catalog on 2026-10-16, so they are NOT in this default.
 * big-pickle IS present + Free + chat endpoint, so it stays.
 */
export const DEFAULT_OPENCODE_ZEN_FREE_MODELS: readonly string[] = [
  "big-pickle",
  "mimo-v2.6-flash-free",
  "deepseek-v4.1-flash-free",
  "space-bunny-free",
  "cat-jam-free",
  "longcat-2.5-preview-free",
  "nemotron-3-ultra-free",
  "nemotron-3.5-lightning-free",
  "nemotron-3.5-super-vl-free",
];
/** Paid providers: every billable hop the zero-cost policy can block. */
export const PAID_PROVIDERS: readonly LLMProviderName[] = ["gemini", "groq", "mistral"];

export type LLMFailureClass =
  | "AUTH"
  | "BAD_REQUEST"
  | "RATE_LIMIT"
  | "QUOTA_EXHAUSTED"
  | "BILLING"
  | "TIMEOUT"
  | "NETWORK"
  | "SERVER_ERROR"
  | "MODEL_UNAVAILABLE"
  | "INVALID_OUTPUT"
  | "UNKNOWN";

/**
 * Which failure classes may hand the request to the next provider.
 * Deliberately EXCLUDES:
 * - BAD_REQUEST: invalid prompt / schema / programming error. Failing over
 *   would either repeat the same mistake on another bill or, worse, succeed
 *   and hide a bug the operator needs to see.
 * - AUTH: handled specially (skip-with-record; terminal config error only
 *   when NO provider can serve). Never silently absorbed.
 */
const FAILOVER_ELIGIBLE: ReadonlySet<LLMFailureClass> = new Set([
  "RATE_LIMIT",
  "QUOTA_EXHAUSTED",
  "BILLING",
  "TIMEOUT",
  "NETWORK",
  "SERVER_ERROR",
  "MODEL_UNAVAILABLE",
  "INVALID_OUTPUT",
  "UNKNOWN",
]);

export function isFailoverEligible(failureClass: LLMFailureClass): boolean {
  return FAILOVER_ELIGIBLE.has(failureClass);
}

/**
 * Classes that earn at most ONE same-provider retry before failover.
 * Quota / rate-limit / billing / model-availability / auth / bad-request /
 * invalid-output are NEVER retried on the same provider: retrying an
 * exhausted provider is the exact waste this pass eliminates (§6).
 */
const SINGLE_RETRY_ELIGIBLE: ReadonlySet<LLMFailureClass> = new Set([
  "TIMEOUT",
  "NETWORK",
  "SERVER_ERROR",
  "UNKNOWN",
]);

export function allowsSingleRetry(failureClass: LLMFailureClass): boolean {
  return SINGLE_RETRY_ELIGIBLE.has(failureClass);
}

/** Normalized telemetry code. Never contains secrets or raw provider text. */
export function llmErrorCode(provider: LLMProviderName, failureClass: LLMFailureClass): string {
  return `LLM_${provider.toUpperCase()}_${failureClass}`;
}

/* ------------------------------------------------------------------ */
/* Configuration (env-driven, read live)                               */
/* ------------------------------------------------------------------ */

function parseList(raw: string | undefined): string[] {
  return (raw || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Provider order. Unknown names are ignored (warned once per process). */
export function getLLMProviderOrder(): LLMProviderName[] {
  const raw = process.env.LLM_PROVIDER_ORDER;
  if (!raw || !raw.trim()) return [...DEFAULT_PROVIDER_ORDER];
  const order = parseList(raw).filter(
    (name): name is LLMProviderName => (ALL_PROVIDERS as readonly string[]).includes(name),
  );
  const unknown = parseList(raw).filter(
    (name) => !(ALL_PROVIDERS as readonly string[]).includes(name),
  );
  if (unknown.length > 0) {
    console.warn(`[llm] ignoring unknown provider(s) in LLM_PROVIDER_ORDER: ${unknown.join(", ")}`);
  }
  // De-duplicate while preserving the operator's precedence.
  const seen = new Set<LLMProviderName>();
  const deduped = order.filter((name) => (seen.has(name) ? false : (seen.add(name), true)));
  return deduped.length > 0 ? deduped : [...DEFAULT_PROVIDER_ORDER];
}

/** Operators / force-failover tests can remove providers from rotation. */
export function getLLMDisabledProviders(): Set<LLMProviderName> {
  return new Set(
    parseList(process.env.LLM_DISABLED_PROVIDERS).filter(
      (name): name is LLMProviderName => (ALL_PROVIDERS as readonly string[]).includes(name),
    ),
  );
}

function envModel(key: string, fallback: string): string {
  const raw = process.env[key]?.trim();
  return raw || fallback;
}

/** Configured model per provider. Gemini keeps its existing validated path. */
export function getProviderModel(provider: LLMProviderName): string {
  switch (provider) {
    case "gemini":
      return envModel("GEMINI_MODEL", "");
    case "groq":
      return envModel("GROQ_MODEL", DEFAULT_GROQ_MODEL);
    case "mistral":
      return envModel("MISTRAL_MODEL", DEFAULT_MISTRAL_MODEL);
    case "opencode":
      return envModel("OPENCODE_ZEN_MODEL", DEFAULT_OPENCODE_ZEN_MODEL);
  }
}

export function getProviderApiKey(provider: LLMProviderName): string | undefined {
  switch (provider) {
    case "gemini":
      return process.env.GEMINI_API_KEY?.trim() || undefined;
    case "groq":
      return process.env.GROQ_API_KEY?.trim() || undefined;
    case "mistral":
      return process.env.MISTRAL_API_KEY?.trim() || undefined;
    case "opencode":
      return process.env.OPENCODE_ZEN_API_KEY?.trim() || undefined;
  }
}

/* ------------------------------------------------------------------ */
/* Zero-cost routing policy (OpenCode Zen free tier)                     */
/* ------------------------------------------------------------------ */

/**
 * Explicit free-model allowlist. Env override keeps the catalog rotation a
 * config change, never a code change. Comparison is exact (case-sensitive):
 * model IDs are opaque provider strings.
 */
export function getOpencodeFreeModels(): string[] {
  const raw = process.env.OPENCODE_ZEN_FREE_MODELS;
  if (raw !== undefined && raw.trim() !== "") {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [...DEFAULT_OPENCODE_ZEN_FREE_MODELS];
}

/** True when the configured Zen model is on the explicit free allowlist. */
export function isOpencodeModelAllowlisted(model?: string): boolean {
  const candidate = (model ?? getProviderModel("opencode")).trim();
  if (!candidate) return false;
  return getOpencodeFreeModels().includes(candidate);
}

/**
 * Zen provider switch. Disabled when OPENCODE_ZEN_ENABLED is explicitly
 * false/0/no/off, when no API key is present, or when disabled via
 * LLM_DISABLED_PROVIDERS. Missing model config falls back to the verified
 * default (still allowlisted), so a key alone is enough to go zero-cost.
 */
export function isOpencodeEnabled(): boolean {
  const flag = process.env.OPENCODE_ZEN_ENABLED?.trim().toLowerCase();
  if (flag === "false" || flag === "0" || flag === "no" || flag === "off") return false;
  if (getLLMDisabledProviders().has("opencode")) return false;
  return Boolean(getProviderApiKey("opencode"));
}

/**
 * Paid-fallback authorization. Defaults to DENIED: a free-primary failure
 * must never silently become a paid bill. Set LLM_ALLOW_PAID_FALLBACK=true
 * (or OPENCODE_ZEN_ALLOW_PAID_FALLBACK=true) only when the application owner
 * explicitly authorizes paid spend.
 */
export function isPaidFallbackAllowed(): boolean {
  const generic = process.env.LLM_ALLOW_PAID_FALLBACK?.trim().toLowerCase();
  const scoped = process.env.OPENCODE_ZEN_ALLOW_PAID_FALLBACK?.trim().toLowerCase();
  return generic === "true" || generic === "1" || scoped === "true" || scoped === "1";
}

/**
 * Zero-cost enforcement for one provider walk: the active order routes
 * through an allowlisted free Zen model AND paid fallback is not authorized.
 * While enforced, paid providers are skipped with an auditable trace reason
 * instead of being attempted. Returns false when Zen is absent from the
 * order, unconfigured, non-allowlisted, or when paid fallback is authorized.
 */
export function isZeroCostEnforced(activeOrder: readonly LLMProviderName[]): boolean {
  if (!activeOrder.includes("opencode")) return false;
  if (!isOpencodeEnabled()) return false;
  if (!isOpencodeModelAllowlisted()) return false;
  return !isPaidFallbackAllowed();
}

/** Pricing tier for observability. Never inferred from the name alone. */
export function getProviderPricingTier(provider: LLMProviderName): "free" | "paid" | "unknown" {
  if (provider === "opencode") {
    return isOpencodeModelAllowlisted() ? "free" : "unknown";
  }
  return "paid";
}

export interface LLMProviderStatus {
  name: LLMProviderName;
  /** Key present AND not disabled: the provider can be attempted. */
  available: boolean;
  keyPresent: boolean;
  disabled: boolean;
  model: string;
}

export function getLLMProviderStatus(): LLMProviderStatus[] {
  const order = getLLMProviderOrder();
  const disabled = getLLMDisabledProviders();
  // Report in canonical order with the operator's order first for readability:
  // status is informational, rotation uses getLLMProviderOrder().
  const names = [...order, ...ALL_PROVIDERS.filter((n) => !order.includes(n))];
  return names.map((name) => {
    const keyPresent = Boolean(getProviderApiKey(name));
    const isDisabled = disabled.has(name);
    return {
      name,
      available: keyPresent && !isDisabled,
      keyPresent,
      disabled: isDisabled,
      model: getProviderModel(name) || "(gemini default)",
    };
  });
}

/** True when at least one provider can be attempted right now. */
export function hasUsableProvider(): boolean {
  return getLLMProviderStatus().some((p) => p.available);
}

function envMs(key: string, fallback: number): number {
  const raw = Number(process.env[key]);
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
}

/** Per-attempt HTTP ceiling. Kept at the historical 60s default. */
export function getLLMTimeoutMs(): number {
  return envMs("LLM_PROVIDER_TIMEOUT_MS", 60_000);
}

/**
 * Response-headers deadline for Gemini (Resilience V2 P0-3).
 *
 * The benchmark proved Gemini's tail is server-side time-to-first-header
 * (23% of attempts never received headers before the 60s abort), not
 * payload size, response size, or body parsing. A stalled request therefore
 * hands off after this deadline instead of occupying the full per-attempt
 * timeout — and the one permitted same-provider retry is bounded by the
 * same short deadline, so two full 60s windows can never block fallback.
 *
 * Default 12s: 2.8x the measured healthy p90 (4.3s), so normal responses
 * (p50 3.4s) are untouched while stalls fail fast. Fixture evaluation over
 * 33 healthy + 10 stalled Gemini attempts: an 8s deadline would prematurely
 * fail 2/33 would-succeed primaries (6.1%), 12s the same 2/33 (6.1%), 15s
 * 1/33 (3.0%) — while every extra 3s of deadline is paid on ALL stalls
 * (23% of attempts) and the one permitted retry. 12s is the knee: same
 * premature rate as 8s with 1.5x more headroom over healthy jitter, and a
 * materially faster handoff than 15s. Not the shortest — the reasoned one.
 * Set to 0 or a negative value to disable (total deadline only).
 */
export function getGeminiHeadersTimeoutMs(): number {
  const raw = process.env.LLM_GEMINI_HEADERS_TIMEOUT_MS;
  if (raw === undefined || raw.trim() === "") return 12_000;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 12_000;
}

/**
 * Max concurrent in-flight LLM generations per process (Resilience V2
 * P1-6). A burst of simultaneous requests is serialized past this point
 * with a short FIFO queue instead of hitting a token-per-minute ceiling
 * all at once and cascading every request into fallback. Per-process only
 * (see the circuit-breaker limitation note on openCircuit): this bounds a
 * single instance, not the fleet. 0 or negative = unlimited.
 */
export function getLLMMaxInflight(): number {
  const raw = process.env.LLM_MAX_INFLIGHT;
  if (raw === undefined || raw.trim() === "") return 8;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.floor(n) : 8;
}

/**
 * Effective model: configured value, or the provider default when unset.
 * Gemini's default lives with its adapter (importing it here would cycle:
 * geminiProvider imports this module).
 */
export function resolveProviderModel(provider: LLMProviderName): string {
  const configured = getProviderModel(provider);
  if (configured) return configured;
  if (provider === "gemini") return DEFAULT_GEMINI_MODEL;
  if (provider === "groq") return DEFAULT_GROQ_MODEL;
  if (provider === "opencode") return DEFAULT_OPENCODE_ZEN_MODEL;
  return DEFAULT_MISTRAL_MODEL;
}

/** Cooldown (circuit-open) durations per failure class. */
export function getCooldownMs(
  failureClass: LLMFailureClass,
  retryAfterSec?: number,
): number {
  switch (failureClass) {
    case "QUOTA_EXHAUSTED":
    case "BILLING":
      return envMs("LLM_QUOTA_COOLDOWN_MS", 10 * 60_000);
    case "MODEL_UNAVAILABLE":
      return envMs("LLM_MODEL_COOLDOWN_MS", 30 * 60_000);
    case "RATE_LIMIT":
      if (retryAfterSec !== undefined && Number.isFinite(retryAfterSec)) {
        // Honor Retry-After as a cooldown (never as a sleep — §6 hands off
        // instead of blocking the user's request), capped at 5 minutes.
        const capped = Math.min(Math.max(retryAfterSec, 1), 300);
        return capped * 1000;
      }
      return envMs("LLM_RATE_LIMIT_COOLDOWN_MS", 60_000);
    case "AUTH":
      return envMs("LLM_AUTH_COOLDOWN_MS", 5 * 60_000);
    case "TIMEOUT":
    case "NETWORK":
    case "SERVER_ERROR":
    case "UNKNOWN":
      return envMs("LLM_ERROR_COOLDOWN_MS", 30_000);
    case "BAD_REQUEST":
    case "INVALID_OUTPUT":
      return 0;
  }
}

/* ------------------------------------------------------------------ */
/* Circuit breaker (in-memory; see limitation note on openCircuit)      */
/* ------------------------------------------------------------------ */

export interface CircuitState {
  provider: LLMProviderName;
  reason: string;
  errorCode: string;
  openedAtMs: number;
  retryAtMs: number;
}

const circuits = new Map<LLMProviderName, CircuitState>();

/**
 * Open (or refresh) a cooldown for a provider after a classified failure.
 *
 * LIMITATION (§7): this state is per-process memory. On serverless / multi-
 * instance deployments each instance learns independently, so a quota-hit
 * provider still pays one discovery call per instance per cooldown window.
 * Request-level fallback is always correct regardless; only the AVOIDANCE
 * is per-instance. Persist to shared storage (DB/cache) if that discovery
 * cost ever matters — the record shape above is designed to be portable.
 */
export function openCircuit(
  provider: LLMProviderName,
  failureClass: LLMFailureClass,
  opts?: { retryAfterSec?: number; nowMs?: number },
): CircuitState | null {
  const cooldownMs = getCooldownMs(failureClass, opts?.retryAfterSec);
  if (cooldownMs <= 0) return null;
  const nowMs = opts?.nowMs ?? Date.now();
  const state: CircuitState = {
    provider,
    reason: failureClass,
    errorCode: llmErrorCode(provider, failureClass),
    openedAtMs: nowMs,
    retryAtMs: nowMs + cooldownMs,
  };
  circuits.set(provider, state);
  return state;
}

/** Non-null while the provider must be skipped (expired entries are purged). */
export function getOpenCircuit(
  provider: LLMProviderName,
  nowMs: number = Date.now(),
): CircuitState | null {
  const state = circuits.get(provider);
  if (!state) return null;
  if (state.retryAtMs <= nowMs) {
    circuits.delete(provider);
    return null;
  }
  return state;
}

/** Test-only hook: drop all circuit state between harness cases. */
export function __resetLLMCircuits(): void {
  circuits.clear();
}

/* ------------------------------------------------------------------ */
/* Normalized attempt failure (thrown by adapters, read by failover)    */
/* ------------------------------------------------------------------ */

export interface AttemptFailureOptions {
  failureClass: LLMFailureClass;
  httpStatus?: number;
  apiCode?: string | number;
  /** Provider's own message: server-side diagnostics ONLY, truncated. */
  providerMessage?: string;
  /** Seconds from a Retry-After header, when the provider sent one. */
  retryAfterSec?: number;
  /** Rate-limit headers observed on the failing response (secret-free). */
  rateLimit?: RateLimitHeaders;
  cause?: unknown;
}

/**
 * Rate-limit / quota headers observed on a provider response (Resilience
 * V2 P1-6/P1-7). Raw header strings only — never credentials, never bodies.
 * Groq reports per-minute token/request budgets here (`x-ratelimit-*`);
 * other providers may send a subset or nothing at all.
 */
export interface RateLimitHeaders {
  limitTokens?: string;
  remainingTokens?: string;
  resetTokens?: string;
  limitRequests?: string;
  remainingRequests?: string;
}

/** Provider-reported token usage for one attempt (cost accounting). */
export interface AttemptTokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

/**
 * One failed provider attempt, already classified. `providerMessage` must
 * NEVER contain key material: adapters only copy the provider's response
 * body text (truncated), never request headers or URLs with credentials.
 */
export class ProviderAttemptError extends Error {
  readonly provider: LLMProviderName;
  readonly failureClass: LLMFailureClass;
  readonly httpStatus?: number;
  readonly apiCode?: string | number;
  readonly providerMessage?: string;
  readonly retryAfterSec?: number;
  readonly rateLimit?: RateLimitHeaders;

  constructor(provider: LLMProviderName, message: string, options: AttemptFailureOptions) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ProviderAttemptError";
    this.provider = provider;
    this.failureClass = options.failureClass;
    this.httpStatus = options.httpStatus;
    this.apiCode = options.apiCode;
    this.providerMessage = options.providerMessage?.slice(0, 300);
    this.retryAfterSec = options.retryAfterSec;
    this.rateLimit = options.rateLimit;
  }

  get errorCode(): string {
    return llmErrorCode(this.provider, this.failureClass);
  }
}

/** Quota / billing / credit-exhaustion signals across provider dialects. */
const QUOTA_SIGNALS = /quota|billing|credit|balance|allowance|rate_limit_exceeded/i;

/** Model-identity failures that will not heal on retry. */
const MODEL_SIGNALS = /model_not_found|model_not_supported|does not exist|no longer available|deprecated|not_found_for_model|invalid_model/i;

/** JSON-mode unsupported on this model: fail OVER, not out (§9). */
const JSON_MODE_SIGNALS = /response_format|json mode|json_object/i;

export function sniffQuotaExhausted(message: string | undefined): boolean {
  return Boolean(message && QUOTA_SIGNALS.test(message));
}

export function sniffModelUnavailable(message: string | undefined): boolean {
  return Boolean(message && MODEL_SIGNALS.test(message));
}

export function sniffJsonModeUnsupported(message: string | undefined): boolean {
  return Boolean(message && JSON_MODE_SIGNALS.test(message));
}

export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const dateMs = Date.parse(value);
  if (!Number.isNaN(dateMs)) return Math.max(0, Math.round((dateMs - Date.now()) / 1000));
  return undefined;
}
