/**
 * Request-level provider failover (§8) with zero-cost routing.
 *
 * One logical generation walks the configured order exactly once:
 *
 *   try OpenCode Zen (free) → failover-eligible failure → try Gemini → Groq
 *   → Mistral → all failed: normalized SERVICE_UNAVAILABLE.
 *
 * Zero-cost policy: when the active order routes through an allowlisted
 * free Zen model and paid fallback is NOT explicitly authorized via
 * LLM_ALLOW_PAID_FALLBACK=true (or OPENCODE_ZEN_ALLOW_PAID_FALLBACK=true),
 * paid providers are SKIPPED with an auditable trace reason instead of being
 * attempted. A free-primary failure therefore never silently becomes a paid
 * bill; the call fails closed with its trace.
 *
 * Policy (§5, §6):
 * - RATE_LIMIT / QUOTA_EXHAUSTED / BILLING / MODEL_UNAVAILABLE: ZERO
 *   same-provider retries. Classify → record → hand off immediately.
 * - TIMEOUT / NETWORK / SERVER_ERROR / UNKNOWN: at most ONE same-provider
 *   retry after a short nap, then hand off.
 * - BAD_REQUEST: terminal immediately (invalid prompt/schema/programming
 *   error must surface, not migrate to another bill).
 * - AUTH: skip-with-record; if NOTHING else can serve, a configuration
 *   error names the broken providers instead of hiding them.
 *
 * Performance (§13): a healthy primary costs exactly one HTTP call. No
 * probing, no parallel fan-out. Fallback engages only on classified failure.
 */
import { attemptGemini } from "@/lib/llm/geminiProvider";
import { attemptGroq } from "@/lib/llm/groqProvider";
import { attemptMistral } from "@/lib/llm/mistralProvider";
import { attemptOpencode } from "@/lib/llm/opencodeProvider";
import {
  LLMConfigurationError,
  LLMInvalidRequestError,
  LLMModelUnavailableError,
  LLMServiceUnavailableError,
} from "@/lib/llm/errors";
import type { LLMGenerateResult, ProviderTraceEntry, AttemptTelemetry } from "@/lib/llm/failoverTypes";
import {
  allowsSingleRetry,
  ALL_PROVIDERS as ALL_PROVIDERS_NAMES,
  getLLMDisabledProviders,
  getLLMProviderOrder,
  getLLMTimeoutMs,
  getLLMMaxInflight,
  getOpenCircuit,
  getProviderApiKey,
  getProviderPricingTier,
  isFailoverEligible,
  isOpencodeModelAllowlisted,
  isPaidFallbackAllowed,
  isZeroCostEnforced,
  openCircuit,
  PAID_PROVIDERS,
  ProviderAttemptError,
  resolveProviderModel,
  type LLMFailureClass,
  type LLMProviderName,
} from "@/lib/llm/providers";

export type { LLMGenerateResult, ProviderTraceEntry };

export interface GenerateStructuredOptions {
  systemPrompt: string;
  userPrompt: string;
  /** Ask the provider for JSON and verify parseability before accepting. */
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  /** Telemetry label (e.g. "content-generation", "quality-rewrite"). */
  operation?: string;
  /** Rotate this provider to the front when it can serve (rewrite affinity). */
  preferredProvider?: LLMProviderName;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

const DEFAULT_MAX_TOKENS = 2048;

function retryNapMs(): number {
  const raw = Number(process.env.LLM_RETRY_BACKOFF_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 500;
}

/** Fence-strip + slice the first {...}, mirroring the generator's parser. */
function extractJsonSlice(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonStr = fenced ? fenced[1] : text;
  const start = jsonStr.indexOf("{");
  const end = jsonStr.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  return jsonStr.slice(start, end + 1);
}

function logAttempt(
  provider: LLMProviderName,
  model: string,
  error: ProviderAttemptError,
  attempt: number,
  operation: string,
  telemetry?: AttemptTelemetry,
): void {
  const status = error.httpStatus !== undefined ? ` status=${error.httpStatus}` : "";
  const rateLimit = error.rateLimit ?? telemetry?.rateLimit;
  const quota =
    rateLimit && (rateLimit.remainingTokens !== undefined || rateLimit.limitTokens !== undefined)
      ? ` quota=tokens:${rateLimit.remainingTokens ?? "?"}/${rateLimit.limitTokens ?? "?"}`
      : "";
  const usage =
    telemetry?.usage && telemetry.usage.totalTokens !== undefined
      ? ` tokens=${telemetry.usage.totalTokens}`
      : "";
  // Server-side only. errorCode is normalized; providerMessage is truncated
  // provider body text. Key material never reaches this line by construction
  // (adapters never copy headers/URLs into errors).
  console.error(
    `[llm] provider=${provider} model=${model} op=${operation} ` +
      `attempt=${attempt} ${error.errorCode}${status}${quota}${usage}` +
      (error.providerMessage ? ` detail=${error.providerMessage.slice(0, 160)}` : ""),
  );
}

/**
 * Per-process in-flight limiter (P1-6). Normal traffic (<= max concurrent
 * generations) passes untouched; a burst queues FIFO behind it instead of
 * stampeding a per-minute token budget into a cascade of 429s. Module
 * state = this process only; no global protection is claimed.
 */
let inflightGenerations = 0;
const inflightWaiters: Array<() => void> = [];

async function acquireGenerationSlot(): Promise<void> {
  const max = getLLMMaxInflight();
  if (max > 0 && inflightGenerations >= max) {
    await new Promise<void>((resolve) => {
      inflightWaiters.push(resolve);
    });
    return; // slot ownership transferred by the releaser
  }
  inflightGenerations += 1;
}

function releaseGenerationSlot(): void {
  const next = inflightWaiters.shift();
  if (next) {
    next();
    return;
  }
  inflightGenerations = Math.max(0, inflightGenerations - 1);
}

/** Defined-valued telemetry fields only (keeps trace entries clean). */
function telemetryFields(tele: AttemptTelemetry): Partial<ProviderTraceEntry> {
  const out: Partial<ProviderTraceEntry> = {};
  if (tele.headersMs !== undefined) out.headersMs = tele.headersMs;
  if (tele.bodyMs !== undefined) out.bodyMs = tele.bodyMs;
  if (tele.usage !== undefined) out.usage = tele.usage;
  if (tele.rateLimit !== undefined) out.rateLimit = tele.rateLimit;
  return out;
}

async function runAttempt(
  provider: LLMProviderName,
  opts: Required<Pick<GenerateStructuredOptions, "systemPrompt" | "userPrompt">> &
    Pick<GenerateStructuredOptions, "jsonMode" | "temperature" | "fetchFn"> & {
      maxTokens: number;
      model: string;
      apiKey: string;
      timeoutMs: number;
      /** Mutated by the adapter with transport timing/usage/rate-limit data. */
      telemetry: AttemptTelemetry;
    },
): Promise<string> {
  const base = {
    systemPrompt: opts.systemPrompt,
    userPrompt: opts.userPrompt,
    jsonMode: opts.jsonMode ?? false,
    temperature: opts.temperature,
    maxTokens: opts.maxTokens,
    model: opts.model,
    apiKey: opts.apiKey,
    timeoutMs: opts.timeoutMs,
    fetchFn: opts.fetchFn ?? fetch,
    onTelemetry: (t: AttemptTelemetry) => {
      Object.assign(opts.telemetry, t);
    },
  };
  switch (provider) {
    case "gemini":
      return attemptGemini(base);
    case "groq":
      return attemptGroq(base);
    case "mistral":
      return attemptMistral(base);
    case "opencode":
      return attemptOpencode(base);
  }
}

/**
 * Provider-neutral generation. The content layer learns the provider only
 * from the returned telemetry — never from SDK shapes or error dialects.
 */
export async function generateStructured(
  options: GenerateStructuredOptions,
): Promise<LLMGenerateResult> {
  const operation = options.operation || "llm.generate";
  const timeoutMs = options.timeoutMs ?? getLLMTimeoutMs();
  const maxTokens = options.maxTokens ?? 2048;
  const started = Date.now();

  let order = getLLMProviderOrder();
  const disabled = getLLMDisabledProviders();
  const trace: ProviderTraceEntry[] = [];

  if (order.length === 0) {
    throw new LLMConfigurationError(
      "No LLM provider is configured. Set OPENCODE_ZEN_API_KEY for zero-cost routing (and optionally GEMINI_API_KEY / GROQ_API_KEY / MISTRAL_API_KEY when paid fallback is authorized) on the server.",
      { errorCode: "LLM_NO_PROVIDER_CONFIGURED" },
    );
  }

  // Fail fast on permanent config state (§17): no key anywhere, or everything
  // disabled. Cooling-down providers are NOT a config error — they may heal.
  const attemptable = order.filter((p) => !disabled.has(p) && getProviderApiKey(p));
  if (attemptable.length === 0) {
    const anyKeySomewhere = ALL_PROVIDERS_NAMES.some((p) => getProviderApiKey(p));
    throw new LLMConfigurationError(
      anyKeySomewhere
        ? "All configured LLM providers are disabled by LLM_DISABLED_PROVIDERS. Enable at least one provider."
        : "No LLM provider is configured. Set OPENCODE_ZEN_API_KEY for zero-cost routing (and optionally GEMINI_API_KEY / GROQ_API_KEY / MISTRAL_API_KEY when paid fallback is authorized) on the server.",
      { errorCode: "LLM_NO_PROVIDER_CONFIGURED" },
    );
  }

  // Rewrite affinity (§12): the successful provider goes first when it can
  // serve. It is a rotation, not a reassignment — the default order is
  // untouched and a cooled-down preferred provider is still skipped.
  if (options.preferredProvider && order.includes(options.preferredProvider)) {
    order = [options.preferredProvider, ...order.filter((p) => p !== options.preferredProvider)];
  }

  // Zero-cost enforcement is computed AFTER affinity rotation so a rewrite
  // pinned to a paid provider cannot silently re-enable billing: enforcement
  // follows the effective walk, not the configured default.
  const zeroCostEnforced = isZeroCostEnforced(order);

  const authFailures: ProviderTraceEntry[] = [];
  let totalAttempts = 0;
  let firstProvider: LLMProviderName | null = null;
  let fallbackFrom: LLMProviderName | null = null;
  let fallbackReason: LLMFailureClass | null = null;

  // Burst guard (P1-6): one in-flight slot for the whole provider walk.
  // Released on every exit path via the finally at the end of this function.
  const queueStart = Date.now();
  await acquireGenerationSlot();
  const queuedMs = Date.now() - queueStart;
  try {
  for (const provider of order) {
    const model = resolveProviderModel(provider);
    const pricingTier = getProviderPricingTier(provider);
    if (disabled.has(provider)) {
      trace.push({
        provider,
        model,
        attempt: 0,
        latencyMs: 0,
        outcome: "skipped",
        reason: "disabled by LLM_DISABLED_PROVIDERS",
        pricingTier,
      });
      continue;
    }
    const apiKey = getProviderApiKey(provider);
    if (!apiKey) {
      trace.push({
        provider,
        model,
        attempt: 0,
        latencyMs: 0,
        outcome: "skipped",
        reason: "no API key configured",
        pricingTier,
      });
      continue;
    }
    // Unapproved Zen model: never bill a paid fallback to hide a config
    // error. Paid continuation requires explicit authorization; otherwise
    // fail closed here with an auditable trace. This holds even when the
    // model is unallowlisted (zeroCostEnforced is false by definition there),
    // because "no eligible free model" must not silently become paid spend.
    if (provider === "opencode" && !isOpencodeModelAllowlisted(model)) {
      trace.push({
        provider,
        model,
        attempt: 0,
        latencyMs: 0,
        outcome: "failed",
        errorCode: "LLM_OPENCODE_MODEL_UNAVAILABLE",
        failureClass: "MODEL_UNAVAILABLE",
        reason: `model ${model} is not on the verified free allowlist (OPENCODE_ZEN_FREE_MODELS)`,
        pricingTier: "unknown",
      });
      if (!isPaidFallbackAllowed()) {
        break;
      }
      if (!firstProvider) firstProvider = provider;
      fallbackFrom = fallbackFrom ?? provider;
      fallbackReason = fallbackReason ?? "MODEL_UNAVAILABLE";
      continue;
    }
    // Zero-cost guard: paid hops are skipped, never attempted, while
    // enforced. The trace reason names the authorizing knob.
    if (zeroCostEnforced && (PAID_PROVIDERS as readonly string[]).includes(provider)) {
      trace.push({
        provider,
        model,
        attempt: 0,
        latencyMs: 0,
        outcome: "skipped",
        reason: "paid fallback disabled by zero-cost policy (set LLM_ALLOW_PAID_FALLBACK=true to authorize)",
        pricingTier,
      });
      continue;
    }
    const circuit = getOpenCircuit(provider);
    if (circuit) {
      trace.push({
        provider,
        model,
        attempt: 0,
        latencyMs: 0,
        outcome: "skipped",
        errorCode: circuit.errorCode,
        failureClass: circuit.reason as LLMFailureClass,
        cooldownUntilMs: circuit.retryAtMs,
        reason: `cooling down until ${new Date(circuit.retryAtMs).toISOString()}`,
        pricingTier,
      });
      continue;
    }

    if (!firstProvider) firstProvider = provider;

    // At most two passes: the attempt, plus ONE retry for transient classes.
    let retried = false;
    for (;;) {
      totalAttempts += 1;
      const attemptNo = totalAttempts;
      const attemptStarted = Date.now();
      const telemetry: AttemptTelemetry = {};
      try {
        const text = await runAttempt(provider, {
          systemPrompt: options.systemPrompt,
          userPrompt: options.userPrompt,
          jsonMode: options.jsonMode,
          temperature: options.temperature,
          maxTokens,
          model: resolveProviderModel(provider),
          apiKey,
          timeoutMs,
          fetchFn: options.fetchFn,
          telemetry,
        });

        // Structured-output parity (§9): never trust without validation.
        // Parseability is checked here (failover signal); the application's
        // schema validation still runs downstream in the generator.
        if (options.jsonMode) {
          const slice = extractJsonSlice(text);
          if (slice === null) {
            throw new ProviderAttemptError(provider, "Provider returned non-JSON output.", {
              failureClass: "INVALID_OUTPUT",
            });
          }
          try {
            JSON.parse(slice);
          } catch {
            throw new ProviderAttemptError(provider, "Provider returned malformed JSON.", {
              failureClass: "INVALID_OUTPUT",
            });
          }
        }

        const latencyMs = Date.now() - attemptStarted;
        trace.push({ provider, model, attempt: attemptNo, latencyMs, outcome: "success", pricingTier: getProviderPricingTier(provider), ...telemetryFields(telemetry) });
        const fallbackUsed = fallbackFrom !== null;
        return {
          text,
          provider,
          model,
          latencyMs: Date.now() - started,
          attempts: totalAttempts,
          fallbackUsed,
          ...(fallbackUsed && fallbackFrom ? { fallbackFrom } : {}),
          ...(fallbackUsed && fallbackReason ? { fallbackReason } : {}),
          providerTrace: trace,
          queuedMs,
        };
      } catch (error) {
        const attemptError =
          error instanceof ProviderAttemptError
            ? error
            : new ProviderAttemptError(provider, (error as Error)?.message || "Request failed.", {
                failureClass: "UNKNOWN",
                cause: error,
              });
        // Transport timing observed even on failure (a header-timeout still
        // reports how long headers were awaited); error-carried rate-limit
        // headers win when the telemetry tap did not see the response.
        const observed: AttemptTelemetry = { ...telemetry };
        if (!observed.rateLimit && attemptError.rateLimit) {
          observed.rateLimit = attemptError.rateLimit;
        }
        const latencyMs = Date.now() - attemptStarted;
        logAttempt(provider, model, attemptError, attemptNo, operation, observed);

        // BAD_REQUEST surfaces immediately: same prompt, same schema, same
        // bug on every provider. Failover would only move the invoice.
        if (attemptError.failureClass === "BAD_REQUEST") {
          trace.push({
            provider,
            model,
            attempt: attemptNo,
            latencyMs,
            outcome: "failed",
            errorCode: attemptError.errorCode,
            failureClass: "BAD_REQUEST",
            httpStatus: attemptError.httpStatus,
            pricingTier: getProviderPricingTier(provider),
            ...telemetryFields(observed),
          });
          throw new LLMInvalidRequestError(
            "The generation request was rejected. Check the server-side prompt and model configuration.",
            {
              provider,
              model,
              errorCode: attemptError.errorCode,
              status: attemptError.httpStatus,
              cause: attemptError,
            },
          );
        }

        // AUTH skips with a record. It only becomes terminal when NOTHING
        // else can serve — broken credentials must surface, not vanish.
        if (attemptError.failureClass === "AUTH") {
          const entry: ProviderTraceEntry = {
            provider,
            model,
            attempt: attemptNo,
            latencyMs,
            outcome: "failed",
            errorCode: attemptError.errorCode,
            failureClass: "AUTH",
            httpStatus: attemptError.httpStatus,
            pricingTier: getProviderPricingTier(provider),
            ...telemetryFields(observed),
          };
          trace.push(entry);
          authFailures.push(entry);
          openCircuit(provider, "AUTH");
          // An AUTH skip IS a handoff when someone else answers: record the
          // summary so fallbackUsed/from/reason stay truthful.
          if (fallbackFrom === null) {
            fallbackFrom = firstProvider ?? provider;
            fallbackReason = "AUTH";
          }
          break; // next provider
        }

        if (!isFailoverEligible(attemptError.failureClass)) {
          trace.push({
            provider,
            model,
            attempt: attemptNo,
            latencyMs,
            outcome: "failed",
            errorCode: attemptError.errorCode,
            failureClass: attemptError.failureClass,
            httpStatus: attemptError.httpStatus,
            pricingTier: getProviderPricingTier(provider),
            ...telemetryFields(observed),
          });
          throw new LLMServiceUnavailableError(
            `LLM request failed (${attemptError.errorCode}).`,
            trace,
            { provider, model, errorCode: attemptError.errorCode },
          );
        }

        if (allowsSingleRetry(attemptError.failureClass) && !retried) {
          retried = true;
          trace.push({
            provider,
            model,
            attempt: attemptNo,
            latencyMs,
            outcome: "failed",
            errorCode: attemptError.errorCode,
            failureClass: attemptError.failureClass,
            httpStatus: attemptError.httpStatus,
            retryAfterSec: attemptError.retryAfterSec,
            pricingTier: getProviderPricingTier(provider),
            ...telemetryFields(observed),
            reason: "transient: one retry before handoff",
          });
          const nap = retryNapMs();
          if (nap > 0) await new Promise((resolve) => setTimeout(resolve, nap));
          continue;
        }

        // Hand off: record, cool the provider down, move on (§6: no 3× wait).
        const circuit = openCircuit(provider, attemptError.failureClass, {
          retryAfterSec: attemptError.retryAfterSec,
        });
        if (fallbackFrom === null && firstProvider !== null && provider !== firstProvider) {
          // First handoff away from the opening provider.
          fallbackFrom = firstProvider;
          fallbackReason = attemptError.failureClass;
        } else if (fallbackFrom === null && firstProvider === provider) {
          // The opening provider itself failed: the NEXT success records it.
          fallbackFrom = provider;
          fallbackReason = attemptError.failureClass;
        }
        trace.push({
          provider,
          model,
          attempt: attemptNo,
          latencyMs,
          outcome: "failed",
          errorCode: attemptError.errorCode,
          failureClass: attemptError.failureClass,
          httpStatus: attemptError.httpStatus,
          retryAfterSec: attemptError.retryAfterSec,
          cooldownUntilMs: circuit?.retryAtMs,
          pricingTier: getProviderPricingTier(provider),
          ...telemetryFields(observed),
          reason: "handing off to next provider",
        });
        break; // next provider
      }
    }
  }

  // Exhausted. Prefer the most actionable terminal error.
  if (authFailures.length > 0 && trace.every((t) => t.outcome !== "success")) {
    const allAuth = trace
      .filter((t) => t.outcome === "failed")
      .every((t) => t.failureClass === "AUTH");
    if (allAuth) {
      const names = authFailures.map((t) => t.provider).join(", ");
      throw new LLMConfigurationError(
        `LLM authentication failed for every configured provider (${names}). Verify the server-side API keys.`,
        { errorCode: "LLM_PROVIDER_AUTH" },
      );
    }
  }

  const failedCodes = trace
    .filter((t) => t.outcome === "failed" && t.errorCode)
    .map((t) => t.errorCode as string);
  const allModelUnavailable =
    failedCodes.length > 0 && failedCodes.every((c) => c.endsWith("_MODEL_UNAVAILABLE"));
  const paidNotAuthorized = !isPaidFallbackAllowed();
  const unapprovedZen = trace.some((t) => t.errorCode === "LLM_OPENCODE_MODEL_UNAVAILABLE");
  const paidWasBlocked = zeroCostEnforced || (unapprovedZen && paidNotAuthorized);
  if (allModelUnavailable) {
    const paidBlocked = paidWasBlocked
      ? " Paid fallback was blocked by the zero-cost policy (LLM_ALLOW_PAID_FALLBACK is not enabled)."
      : "";
    throw new LLMModelUnavailableError(
      `The configured LLM models are unavailable. Update the server-side model configuration and try again.${paidBlocked}`,
      { errorCode: "LLM_MODEL_UNAVAILABLE" },
    );
  }

  const paidBlockedNote = paidWasBlocked
    ? " Paid fallback is disabled by the zero-cost policy (set LLM_ALLOW_PAID_FALLBACK=true to authorize paid spend)."
    : "";
  const summary =
    failedCodes.length > 0
      ? ` All providers failed (${failedCodes.join(", ")}).${paidBlockedNote}`
      : ` No provider could be attempted (missing keys, disabled, or cooling down).${paidBlockedNote}`;
  throw new LLMServiceUnavailableError(
    `LLM generation is temporarily unavailable.${summary}`,
    trace,
    { errorCode: "LLM_SERVICE_UNAVAILABLE" },
  );
  } finally {
    releaseGenerationSlot();
  }
}

export { DEFAULT_MAX_TOKENS };
