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

export type LLMProviderName = "gemini" | "groq" | "mistral";

export const ALL_PROVIDERS: readonly LLMProviderName[] = ["gemini", "groq", "mistral"];

export const DEFAULT_PROVIDER_ORDER: readonly LLMProviderName[] = [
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

/**
 * Provider order. Unknown names are ignored with a warning.
 */
export function getLLMProviderOrder(): LLMProviderName[] {
  const raw = process.env.LLM_PROVIDER_ORDER;
  let configured: LLMProviderName[];
  if (!raw || !raw.trim()) {
    configured = [...DEFAULT_PROVIDER_ORDER];
  } else {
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
    configured = deduped.length > 0 ? deduped : [...DEFAULT_PROVIDER_ORDER];
  }
  return configured;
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
  }
}

/**
 * Paid-PRIMARY authorization: a paid provider reached as the FIRST actual
 * attempt of a call. Defaults to DENIED. Set LLM_ALLOW_PAID_PRIMARY=true only
 * when the application owner explicitly authorizes paid spend as the opening
 * provider (e.g. a paid-only deployment).
 *
 * Separate from isPaidFallbackAllowed() on purpose: authorizing failover must
 * never also authorize a paid primary, and vice versa.
 */
export function isPaidPrimaryAllowed(): boolean {
  const flag = process.env.LLM_ALLOW_PAID_PRIMARY?.trim().toLowerCase();
  return flag === "true" || flag === "1";
}

/**
 * Paid-FALLBACK authorization: a paid provider reached AFTER an earlier
 * attempt. Defaults to DENIED. Set LLM_ALLOW_PAID_FALLBACK=true only when
 * the application owner explicitly authorizes paid spend.
 */
export function isPaidFallbackAllowed(): boolean {
  const generic = process.env.LLM_ALLOW_PAID_FALLBACK?.trim().toLowerCase();
  return generic === "true" || generic === "1";
}

/** Pricing tier for observability. Never inferred from the name alone. */
export function getProviderPricingTier(provider: LLMProviderName): "free" | "paid" | "unknown" {
  return "paid";
}

export interface LLMProviderStatus {
  name: LLMProviderName;
  /** Key present AND not disabled: the provider can be attempted. */
  available: boolean;
  keyPresent: boolean;
  /** True when LLM_DISABLED_PROVIDERS removes it. */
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
/* Provider-response sanitization (single choke point)                 */
/* ------------------------------------------------------------------ */

/** Hard cap for any provider-derived text retained in an error. */
export const MAX_PROVIDER_TEXT_LENGTH = 300;

/**
 * Credential-shaped substrings redacted from provider text. Deterministic,
 * dependency-free, and ordered: header values first (they must consume the
 * scheme word AND the token), then scheme-prefixed keys, then generic
 * assignments, then long opaque runs (hex / base64 / base64url).
 */
const CREDENTIAL_REDACTIONS: ReadonlyArray<readonly [RegExp, string]> = [
  // An Authorization header value starts after the colon and ends at the line
  // break. Control characters (including newlines) are stripped BEFORE this
  // rule runs, so the safe boundary is the remainder of the string: matching
  // only the first whitespace-delimited token left `token gsk_...` and
  // `Basic dXNlcjpwYXNz` intact. Proxy-Authorization is the same header class.
  [/\b((?:proxy-)?authorization)\s*[:=]\s*[^\r\n]*/gi, "$1=[REDACTED]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]"],
  // Accept BOTH separators. Real Groq keys use `gsk_` (underscore) and
  // OpenAI `sk_live_` / `sk_test_` keys use underscores, while `sk-`,
  // `gsk-`, `rk-`, and `pk-` remain valid; the old `-`-only rule let every
  // underscore form through.
  [/\b(sk|gsk|rk|pk)[-_][A-Za-z0-9_-]{3,}/g, "$1-[REDACTED]"],
  // Other high-confidence token formats that appear in provider errors.
  [/\bgithub_pat_[A-Za-z0-9_]{10,}/g, "github_pat_[REDACTED]"],
  [/\bghp_[A-Za-z0-9]{10,}/g, "ghp_[REDACTED]"],
  [/\b(xox[baprs])-[A-Za-z0-9-]{8,}/g, "$1-[REDACTED]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "AKIA[REDACTED]"],
  [/\bAIza[0-9A-Za-z_-]{8,}/g, "AIza[REDACTED]"],
  [
    /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|token|secret|password|key)\s*[:=]\s*["']?[^\s,;"'&]+["']?/gi,
    "$1=[REDACTED]",
  ],
  [/\b[0-9a-f]{20,}\b/gi, "[REDACTED_HEX]"],
  // Opaque runs include base64url's `-`/`_` alphabet. The 20-char floor keeps
  // ordinary prose words untouched.
  [/\b[A-Za-z0-9+/_-]{20,}={0,2}/g, "[REDACTED_B64]"],
];

/**
 * Sanitize provider-controlled text before it is stored or emitted.
 *
 * - strips control characters (newlines included) and collapses whitespace,
 * - redacts credential-shaped substrings (Bearer / Basic / token header
 *   values, sk-/sk_/sk_live_/gsk-/gsk_/rk-/pk-, ghp_, github_pat_, Slack
 *   xox[baprs]-, AWS AKIA, AIza, `key=`/`key:`, `token=`, `secret=`, long
 *   hex/base64/base64url),
 * - hard-caps the result (default 300 chars).
 *
 * TOTAL by contract: adapters may supply non-string fields straight from
 * provider JSON (`message: 123`, an object, an array), so any non-string
 * input returns "" and the caller's status-derived fallback is used. This
 * function never throws, for any input type.
 *
 * Used by ProviderAttemptError for BOTH `message` and `providerMessage`, so
 * adapters cannot accidentally store raw response bodies.
 */
export function sanitizeProviderText(
  raw: unknown,
  maxLength: number = MAX_PROVIDER_TEXT_LENGTH,
): string {
  if (typeof raw !== "string" || raw.length === 0) return "";
  let text = raw
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [pattern, replacement] of CREDENTIAL_REDACTIONS) {
    text = text.replace(pattern, replacement);
  }
  text = text.trim();
  if (maxLength > 0 && text.length > maxLength) {
    text = `${text.slice(0, Math.max(0, maxLength - 1))}…`;
  }
  return text;
}

/* ------------------------------------------------------------------ */
/* Normalized attempt failure (thrown by adapters, read by failover)    */
/* ------------------------------------------------------------------ */

export interface AttemptFailureOptions {
  failureClass: LLMFailureClass;
  httpStatus?: number;
  apiCode?: string | number;
  /**
   * Provider's own message: server-side diagnostics ONLY, truncated.
   * Typed `unknown` because adapters pass provider JSON straight through and
   * the field is not guaranteed to be a string at runtime.
   */
  providerMessage?: unknown;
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
 * One failed provider attempt, already classified.
 *
 * `message`, `providerMessage`, and any string `apiCode` are provider-
 * controlled, so they pass through sanitizeProviderText() at construction.
 * The stored text is therefore whitespace-normalized, credential-redacted,
 * and length-capped even if an adapter forgets.
 *
 * Non-string `message` values (`{"error":{"message":123}}`) are legal
 * provider JSON: the sanitizer returns "", so the status-derived fallback
 * keeps the attempt classified as the HTTP status implied (e.g. a 400 stays
 * a BAD_REQUEST with message "Provider HTTP 400") instead of throwing a
 * TypeError that reclassifies a deterministic failure as UNKNOWN.
 *
 * `cause` is transport-internal (fetch/JSON errors) and is NOT copied onto
 * any surfaced error by failover.ts.
 */
export class ProviderAttemptError extends Error {
  readonly provider: LLMProviderName;
  readonly failureClass: LLMFailureClass;
  readonly httpStatus?: number;
  readonly apiCode?: string | number;
  readonly providerMessage?: string;
  readonly retryAfterSec?: number;
  readonly rateLimit?: RateLimitHeaders;

  constructor(provider: LLMProviderName, message: unknown, options: AttemptFailureOptions) {
    super(
      sanitizeProviderText(message) ||
        (options.httpStatus !== undefined
          ? `Provider HTTP ${options.httpStatus}`
          : "Provider request failed."),
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "ProviderAttemptError";
    this.provider = provider;
    this.failureClass = options.failureClass;
    this.httpStatus = options.httpStatus;
    this.apiCode =
      typeof options.apiCode === "string"
        ? sanitizeProviderText(options.apiCode, 120) || undefined
        : options.apiCode;
    this.providerMessage =
      options.providerMessage === undefined
        ? undefined
        : sanitizeProviderText(options.providerMessage) || undefined;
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

/** JSON-mode unsupported or rejected on this model: fail OVER, not out (§9).
 * Groq can return provider text like "Failed to validate JSON..." when the
 * model is willing to accept the request but cannot honor the structured-output
 * contract; this is still a format problem, not a malformed app request.
 */
const JSON_MODE_SIGNALS = /response_format|json mode|json_object|failed to validate json|validate json|invalid json|json schema/i;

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
