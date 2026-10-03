/**
 * Request-level provider failover (§8).
 *
 * One logical generation walks the configured order exactly once:
 *
 *   try Gemini → failover-eligible failure → try Groq → … → try Mistral
 *   → all failed: normalized SERVICE_UNAVAILABLE (never a Gemini-only 503).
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
import {
  LLMConfigurationError,
  LLMInvalidRequestError,
  LLMModelUnavailableError,
  LLMServiceUnavailableError,
} from "@/lib/llm/errors";
import type { LLMGenerateResult, ProviderTraceEntry } from "@/lib/llm/failoverTypes";
import {
  allowsSingleRetry,
  ALL_PROVIDERS as ALL_PROVIDERS_NAMES,
  getLLMDisabledProviders,
  getLLMProviderOrder,
  getLLMTimeoutMs,
  getOpenCircuit,
  getProviderApiKey,
  isFailoverEligible,
  openCircuit,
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
): void {
  const status = error.httpStatus !== undefined ? ` status=${error.httpStatus}` : "";
  // Server-side only. errorCode is normalized; providerMessage is truncated
  // provider body text. Key material never reaches this line by construction
  // (adapters never copy headers/URLs into errors).
  console.error(
    `[llm] provider=${provider} model=${model} op=${operation} ` +
      `attempt=${attempt} ${error.errorCode}${status}` +
      (error.providerMessage ? ` detail=${error.providerMessage.slice(0, 160)}` : ""),
  );
}

async function runAttempt(
  provider: LLMProviderName,
  opts: Required<Pick<GenerateStructuredOptions, "systemPrompt" | "userPrompt">> &
    Pick<GenerateStructuredOptions, "jsonMode" | "temperature" | "fetchFn"> & {
      maxTokens: number;
      model: string;
      apiKey: string;
      timeoutMs: number;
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
  };
  switch (provider) {
    case "gemini":
      return attemptGemini(base);
    case "groq":
      return attemptGroq(base);
    case "mistral":
      return attemptMistral(base);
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
      "No LLM provider is configured. Set GEMINI_API_KEY (and optionally GROQ_API_KEY / MISTRAL_API_KEY) on the server.",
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
        : "No LLM provider is configured. Set GEMINI_API_KEY (and optionally GROQ_API_KEY / MISTRAL_API_KEY) on the server.",
      { errorCode: "LLM_NO_PROVIDER_CONFIGURED" },
    );
  }

  // Rewrite affinity (§12): the successful provider goes first when it can
  // serve. It is a rotation, not a reassignment — the default order is
  // untouched and a cooled-down preferred provider is still skipped.
  if (options.preferredProvider && order.includes(options.preferredProvider)) {
    order = [options.preferredProvider, ...order.filter((p) => p !== options.preferredProvider)];
  }

  const authFailures: ProviderTraceEntry[] = [];
  let totalAttempts = 0;
  let firstProvider: LLMProviderName | null = null;
  let fallbackFrom: LLMProviderName | null = null;
  let fallbackReason: LLMFailureClass | null = null;

  for (const provider of order) {
    const model = resolveProviderModel(provider);
    if (disabled.has(provider)) {
      trace.push({
        provider,
        model,
        attempt: 0,
        latencyMs: 0,
        outcome: "skipped",
        reason: "disabled by LLM_DISABLED_PROVIDERS",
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
        trace.push({ provider, model, attempt: attemptNo, latencyMs, outcome: "success" });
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
        };
      } catch (error) {
        const attemptError =
          error instanceof ProviderAttemptError
            ? error
            : new ProviderAttemptError(provider, (error as Error)?.message || "Request failed.", {
                failureClass: "UNKNOWN",
                cause: error,
              });
        const latencyMs = Date.now() - attemptStarted;
        logAttempt(provider, model, attemptError, attemptNo, operation);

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
  if (allModelUnavailable) {
    throw new LLMModelUnavailableError(
      "The configured LLM models are unavailable. Update the server-side model configuration and try again.",
      { errorCode: "LLM_MODEL_UNAVAILABLE" },
    );
  }

  const summary =
    failedCodes.length > 0
      ? ` All providers failed (${failedCodes.join(", ")}).`
      : " No provider could be attempted (missing keys, disabled, or cooling down).";
  throw new LLMServiceUnavailableError(
    `LLM generation is temporarily unavailable.${summary}`,
    trace,
    { errorCode: "LLM_SERVICE_UNAVAILABLE" },
  );
}

export { DEFAULT_MAX_TOKENS };
