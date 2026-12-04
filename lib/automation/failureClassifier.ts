import type {
  AutomationFailureCategory,
  IAutomationJob,
  IFailedAutomationJobSummary,
  IPublication,
} from "@/lib/types";

const AMBIGUOUS_PATTERNS = [/AMBIGUOUS_PUBLISH/i];

const USER_ACTION_PATTERNS: Array<{ pattern: RegExp; code?: string }> = [
  { pattern: /AUTH_DECRYPTION_FAILED/i, code: "AUTH_DECRYPTION_FAILED" },
  { pattern: /TOKEN_EXPIRED/i, code: "TOKEN_EXPIRED" },
  { pattern: /AUTH_EXPIRED/i, code: "AUTH_EXPIRED" },
  { pattern: /PERMISSION_DENIED/i, code: "PERMISSION_DENIED" },
  { pattern: /MISSING_TOKEN/i, code: "MISSING_TOKEN" },
  { pattern: /LLM_NO_PROVIDER_CONFIGURED/i, code: "LLM_NO_PROVIDER_CONFIGURED" },
  { pattern: /NO_LINKEDIN_ACCOUNT/i, code: "NO_LINKEDIN_ACCOUNT" },
  { pattern: /reconnect LinkedIn/i, code: "RECONNECT_LINKEDIN" },
];

const TERMINAL_PATTERNS: Array<{ pattern: RegExp; code?: string }> = [
  { pattern: /Publication cancelled/i, code: "PUBLICATION_CANCELLED" },
  { pattern: /SAFETY_PARK/i, code: "SAFETY_PARK" },
  { pattern: /DEPLOYMENT_CHECKPOINT/i, code: "DEPLOYMENT_CHECKPOINT" },
  { pattern: /PLATFORM_COMING_SOON/i, code: "PLATFORM_COMING_SOON" },
  { pattern: /QUALITY_GATE_FAILED/i, code: "QUALITY_GATE_FAILED" },
  { pattern: /TREND_EVIDENCE_STALE/i, code: "TREND_EVIDENCE_STALE" },
  { pattern: /GENERATION_ORIGIN_UNKNOWN/i, code: "GENERATION_ORIGIN_UNKNOWN" },
];

const RETRYABLE_PATTERNS: Array<{ pattern: RegExp; code?: string }> = [
  { pattern: /RATE_LIMITED/i, code: "RATE_LIMITED" },
  { pattern: /SERVER_ERROR/i, code: "SERVER_ERROR" },
  { pattern: /NETWORK_ERROR/i, code: "NETWORK_ERROR" },
  { pattern: /\b503\b/, code: "HTTP_503" },
  { pattern: /timeout|timed out|ETIMEDOUT|ECONNRESET/i, code: "TIMEOUT" },
];

function sanitizeFailureReason(raw?: string): string {
  if (!raw || !raw.trim()) return "Unknown automation failure.";
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/(token|secret|password|api_key)=[^&\s]+/gi, "$1=[REDACTED]")
    .trim()
    .slice(0, 280);
}

function extractErrorCode(raw: string): string | undefined {
  const match = raw.match(/\b([A-Z][A-Z0-9_]{2,})\b/);
  return match ? match[1] : undefined;
}

/**
 * Classifies a failed or dead-letter automation job into a safe, actionable
 * summary so the UI and recovery endpoints never blindly retry ambiguous,
 * terminal, or user-action-required failures.
 */
export function classifyAutomationJobFailure(
  job: IAutomationJob,
  linkedPublication?: IPublication | null,
  acknowledgedIds?: Set<string>,
  newerCompletedSameType?: boolean,
): IFailedAutomationJobSummary {
  const rawError = job.lastError || "";
  const safeReason = sanitizeFailureReason(rawError);

  // Exhausted or dead-letter jobs must never be retried automatically.
  const isExhausted =
    job.status === "dead_letter" || (job.attempts ?? 0) >= (job.maxAttempts ?? 3);

  let category: AutomationFailureCategory = "retryable";
  let errorCode: string | undefined;
  let retryable = true;
  let recommendedAction = "Transient failure; eligible for safe retry.";

  if (isExhausted) {
    category = "terminal";
    errorCode = "EXHAUSTED";
    retryable = false;
    recommendedAction =
      "Exhausted historical job; acknowledge to clear without replaying.";
  } else if (
    AMBIGUOUS_PATTERNS.some((p) => p.test(rawError)) ||
    linkedPublication?.status === "reconciling"
  ) {
    category = "ambiguous";
    errorCode = "AMBIGUOUS_PUBLISH";
    retryable = false;
    recommendedAction =
      "Verify on LinkedIn whether the post appeared before taking action.";
  } else {
    const userActionMatch = USER_ACTION_PATTERNS.find((entry) =>
      entry.pattern.test(rawError),
    );
    if (userActionMatch) {
      category = "requires_user_action";
      errorCode = userActionMatch.code;
      retryable = false;
      recommendedAction =
        "Reconnect your LinkedIn account or update your AI provider key in Settings.";
    } else {
      const terminalMatch = TERMINAL_PATTERNS.find((entry) =>
        entry.pattern.test(rawError),
      );
      if (terminalMatch) {
        category = "terminal";
        errorCode = terminalMatch.code;
        retryable = false;
        recommendedAction =
          "Historical or cancelled job; acknowledge to clear the warning (history is preserved).";
      } else {
        const retryableMatch = RETRYABLE_PATTERNS.find((entry) =>
          entry.pattern.test(rawError),
        );
        category = "retryable";
        errorCode = retryableMatch?.code ?? extractErrorCode(rawError);
        retryable = true;
        recommendedAction = "Transient failure; eligible for safe retry.";
      }
    }
  }

  const jobId = job._id ?? "";
  const resolved =
    Boolean(jobId && acknowledgedIds?.has(jobId)) ||
    (category === "terminal" && newerCompletedSameType === true) ||
    linkedPublication?.status === "api_published";

  const lastAttemptDate = job.failedAt ?? job.updatedAt;

  return {
    id: jobId,
    jobType: job.jobType,
    status: job.status,
    attempts: job.attempts ?? 0,
    maxAttempts: job.maxAttempts ?? 3,
    createdAt: job.createdAt ? new Date(job.createdAt).toISOString() : undefined,
    lastAttemptAt: lastAttemptDate
      ? new Date(lastAttemptDate).toISOString()
      : undefined,
    category,
    errorCode,
    safeReason,
    recommendedAction,
    retryable,
    publicationId: job.publicationId,
    resolved,
  };
}
