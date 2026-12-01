import crypto from "node:crypto";
import { attemptGemini } from "@/lib/llm/geminiProvider";
import { attemptGroq } from "@/lib/llm/groqProvider";
import {
  AIProviderRequiredError,
  LLMInvalidRequestError,
  LLMServiceUnavailableError,
} from "@/lib/llm/errors";
import type { GenerateStructuredOptions } from "@/lib/llm/failover";
import type {
  AttemptTelemetry,
  LLMGenerateResult,
  ProviderTraceEntry,
} from "@/lib/llm/failoverTypes";
import {
  allowsSingleRetry,
  isFailoverEligible,
  getLLMTimeoutMs,
  llmErrorCode,
  ProviderAttemptError,
  resolveProviderModel,
  type LLMFailureClass,
  type LLMProviderName,
} from "@/lib/llm/providers";

export interface UserLLMCredentials {
  groqApiKey?: string;
  geminiApiKey?: string;
}

type SupportedProvider = "groq" | "gemini";
type CredentialSet = Partial<Record<SupportedProvider, string>>;

const PROVIDER_ORDER: readonly SupportedProvider[] = ["groq", "gemini"];

// Credential-scoped rate-limit cooldowns keyed by sha256(provider + ":" + apiKey).
// Isolates rate-window state per user credential so one user's 429 never leaks to another.
const credentialCooldownUntilMs = new Map<string, number>();

function credentialScopeKey(provider: SupportedProvider, apiKey: string): string {
  return crypto.createHash("sha256").update(`${provider}:${apiKey}`).digest("hex");
}

function getCredentialCooldownUntil(provider: SupportedProvider, apiKey: string): number {
  const key = credentialScopeKey(provider, apiKey);
  const until = credentialCooldownUntilMs.get(key) ?? 0;
  if (until <= Date.now()) {
    credentialCooldownUntilMs.delete(key);
    return 0;
  }
  return until;
}

function setCredentialCooldown(
  provider: SupportedProvider,
  apiKey: string,
  failureClass: LLMFailureClass,
  retryAfterSec?: number,
): number | undefined {
  if (failureClass !== "RATE_LIMIT" && failureClass !== "QUOTA_EXHAUSTED") return undefined;
  const seconds =
    typeof retryAfterSec === "number" && Number.isFinite(retryAfterSec) && retryAfterSec > 0
      ? Math.min(retryAfterSec, 60)
      : 15;
  const until = Date.now() + seconds * 1000;
  credentialCooldownUntilMs.set(credentialScopeKey(provider, apiKey), until);
  return until;
}

export function clearCredentialRateLimitCooldowns(): void {
  credentialCooldownUntilMs.clear();
}

let activeOutboundBudget: { maxRequests: number; usedRequests: number } | null = null;

/**
 * Configures an in-process global cap on outbound LLM requests across all
 * retries, expansions, rewrites, and failovers. Pass `null` to clear.
 */
export function setOutboundLLMBudget(maxRequests: number | null): void {
  activeOutboundBudget =
    maxRequests === null ? null : { maxRequests: Math.max(0, maxRequests), usedRequests: 0 };
}

export function getOutboundLLMUsage(): { maxRequests: number; usedRequests: number } | null {
  return activeOutboundBudget ? { ...activeOutboundBudget } : null;
}

function extractJsonSlice(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  return start >= 0 && end > start ? candidate.slice(start, end + 1) : null;
}

function safeTelemetry(telemetry: AttemptTelemetry): Partial<ProviderTraceEntry> {
  const trace: Partial<ProviderTraceEntry> = {};
  if (typeof telemetry.headersMs === "number" && Number.isFinite(telemetry.headersMs)) {
    trace.headersMs = telemetry.headersMs;
  }
  if (typeof telemetry.bodyMs === "number" && Number.isFinite(telemetry.bodyMs)) {
    trace.bodyMs = telemetry.bodyMs;
  }
  if (telemetry.usage) {
    const usage = Object.fromEntries(
      Object.entries(telemetry.usage).filter(
        ([, value]) => typeof value === "number" && Number.isFinite(value),
      ),
    );
    trace.usage = usage;
  }
  if (telemetry.rateLimit) {
    const rateLimit = Object.fromEntries(
      Object.entries(telemetry.rateLimit).filter(
        ([, value]) =>
          typeof value === "string" &&
          /^[0-9]+(?:\.[0-9]+)?(?:ms|s|m|h|d)?$/.test(value.trim()),
      ),
    );
    if (Object.keys(rateLimit).length > 0) trace.rateLimit = rateLimit;
  }
  if (typeof telemetry.finishReason === "string" && telemetry.finishReason.trim()) {
    trace.finishReason = telemetry.finishReason;
  }
  return trace;
}

async function generateWithCredentials(
  request: GenerateStructuredOptions,
  credentials: CredentialSet,
): Promise<LLMGenerateResult> {
  const available = PROVIDER_ORDER.flatMap((provider) => {
    const apiKey = credentials[provider]?.trim();
    return apiKey ? [{ provider, apiKey }] : [];
  });
  if (available.length === 0) {
    throw new AIProviderRequiredError(
      "Add a Groq or Gemini API key in Settings to use AI features.",
      { errorCode: "AI_PROVIDER_REQUIRED" },
    );
  }

  const started = Date.now();
  const trace: ProviderTraceEntry[] = [];
  let attempts = 0;
  let fallbackFrom: LLMProviderName | undefined;
  let fallbackReason: LLMFailureClass | undefined;

  // Skip providers currently in a rate-limit cooldown for this exact credential,
  // unless all configured providers are cooling down (in which case try the earliest).
  const nowMs = Date.now();
  const readyProviders = available.filter(
    ({ provider, apiKey }) => getCredentialCooldownUntil(provider, apiKey) <= nowMs,
  );
  const orderedProviders =
    readyProviders.length > 0
      ? readyProviders
      : [...available].sort(
          (a, b) =>
            getCredentialCooldownUntil(a.provider, a.apiKey) -
            getCredentialCooldownUntil(b.provider, b.apiKey),
        );

  for (const { provider, apiKey } of orderedProviders) {
    const model = resolveProviderModel(provider);
    let providerAttempt = 0;

    while (providerAttempt < 2) {
      if (activeOutboundBudget && activeOutboundBudget.usedRequests >= activeOutboundBudget.maxRequests) {
        throw new LLMServiceUnavailableError(
          `Global outbound LLM request budget (${activeOutboundBudget.maxRequests}) exhausted.`,
          trace,
          {
            provider,
            model,
            errorCode: "LLM_BUDGET_EXHAUSTED",
            retryable: false,
          },
        );
      }
      if (activeOutboundBudget) {
        activeOutboundBudget.usedRequests += 1;
      }
      providerAttempt += 1;
      attempts += 1;
      const telemetry: AttemptTelemetry = {};
      const attemptStarted = Date.now();
      try {
        const options = {
          systemPrompt: request.systemPrompt,
          userPrompt: request.userPrompt,
          jsonMode: request.jsonMode ?? false,
          jsonSchema: request.jsonSchema,
          temperature: request.temperature,
          maxTokens: request.maxTokens ?? 2048,
          model,
          apiKey,
          timeoutMs: request.timeoutMs ?? getLLMTimeoutMs(),
          fetchFn: request.fetchFn ?? fetch,
          onTelemetry: (value: AttemptTelemetry) => Object.assign(telemetry, value),
        };
        const text =
          provider === "groq"
            ? await attemptGroq(options)
            : await attemptGemini(options);

        if (request.jsonMode) {
          const json = extractJsonSlice(text);
          if (json === null) {
            throw new ProviderAttemptError(provider, "Provider returned non-JSON output.", {
              failureClass: "INVALID_OUTPUT",
            });
          }
          try {
            JSON.parse(json);
          } catch {
            throw new ProviderAttemptError(provider, "Provider returned malformed JSON.", {
              failureClass: "INVALID_OUTPUT",
            });
          }
        }

        trace.push({
          provider,
          model,
          attempt: attempts,
          latencyMs: Date.now() - attemptStarted,
          outcome: "success",
          pricingTier: "paid",
          ...safeTelemetry(telemetry),
        });
        return {
          text,
          provider,
          model,
          latencyMs: Date.now() - started,
          attempts,
          fallbackUsed: fallbackFrom !== undefined,
          ...(fallbackFrom ? { fallbackFrom } : {}),
          ...(fallbackReason ? { fallbackReason } : {}),
          providerTrace: trace,
        };
      } catch (error) {
        const failure =
          error instanceof ProviderAttemptError
            ? error
            : new ProviderAttemptError(provider, "Provider request failed.", {
                failureClass: "UNKNOWN",
              });
        const failureClass = failure.failureClass;
        const cooldownUntilMs = setCredentialCooldown(
          provider,
          apiKey,
          failureClass,
          failure.retryAfterSec,
        );
        trace.push({
          provider,
          model,
          attempt: attempts,
          latencyMs: Date.now() - attemptStarted,
          outcome: "failed",
          errorCode: llmErrorCode(provider, failureClass),
          failureClass,
          ...(typeof failure.httpStatus === "number" ? { httpStatus: failure.httpStatus } : {}),
          ...(typeof failure.retryAfterSec === "number" &&
          Number.isFinite(failure.retryAfterSec)
            ? { retryAfterSec: failure.retryAfterSec }
            : {}),
          ...(typeof cooldownUntilMs === "number" ? { cooldownUntilMs } : {}),
          pricingTier: "paid",
          ...safeTelemetry(telemetry),
        });

        if (failureClass === "BAD_REQUEST") {
          throw new LLMInvalidRequestError(
            "The LLM provider rejected the generation request.",
            { provider, model, errorCode: llmErrorCode(provider, failureClass) },
          );
        }

        // Allow at most 1 same-provider retry for transient 503 / timeout / network failures
        if (providerAttempt === 1 && allowsSingleRetry(failureClass)) {
          const delayMs =
            typeof failure.retryAfterSec === "number" && failure.retryAfterSec > 0
              ? Math.min(failure.retryAfterSec * 1000, 3000)
              : 800;
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        if (!isFailoverEligible(failureClass) && failureClass !== "AUTH") {
          break;
        }
        if (!fallbackFrom) fallbackFrom = provider;
        if (!fallbackReason) fallbackReason = failureClass;
        break; // Advance to next provider in failover chain
      }
    }
  }

  throw new LLMServiceUnavailableError(
    "All supported LLM providers failed to generate a response.",
    trace,
    {
      errorCode: trace.at(-1)?.errorCode || "LLM_SERVICE_UNAVAILABLE",
      provider: trace.at(-1)?.provider,
      model: trace.at(-1)?.model,
    },
  );
}

/** Platform-owned credentials are removed; always requires user BYOK credentials. */
export function generateWithPlatformCredentials(
  _request: GenerateStructuredOptions,
): Promise<LLMGenerateResult> {
  return Promise.reject(
    new AIProviderRequiredError(
      "Platform-owned AI keys are disabled. Add your Groq or Gemini API key in Settings.",
      { errorCode: "AI_PROVIDER_REQUIRED" },
    ),
  );
}

/** Descriptive alias for discovery callers. */
export const generateForDiscovery = generateWithPlatformCredentials;

/** Personalized generation: explicit user credentials only; never platform keys. */
export function generateWithUserCredentials(
  request: GenerateStructuredOptions,
  credentials: UserLLMCredentials,
): Promise<LLMGenerateResult> {
  return generateWithCredentials(request, {
    groq: credentials.groqApiKey,
    gemini: credentials.geminiApiKey,
  });
}
