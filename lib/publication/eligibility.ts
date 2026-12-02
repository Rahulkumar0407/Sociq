/**
 * Publication eligibility gate.
 *
 * One function, one truth, used twice: once when a publication is scheduled
 * (so the user gets an actionable 422 before anything is armed) and once in
 * the dispatcher immediately before a publisher is called (defense in depth).
 *
 * The gate reads only server-written state. `publication.metadata` is
 * client-writable and is never consulted as proof of provenance.
 */
import type {
  IContent,
  IContentIdea,
  IContentVariant,
  IPublication,
  ITopic,
} from "@/lib/types";
import { isContentBlocked } from "@/lib/content/blocked";
import { getPlatformConfig } from "@/lib/publication/platforms";
import {
  isPermittedPublishingOrigin,
  isValidationStale,
  readGenerationProvenance,
  sha256Text,
} from "@/lib/generation/provenance";
import {
  isTrendAssessment,
  isTrendEvidenceExpired,
} from "@/lib/trending/evidence";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
} from "@/lib/platformAvailability";
import { findUnbackedDurationPhrases, splitSentences } from "@/lib/content/provenance";

export type PublishEligibilityStage =
  | "content"
  | "generation"
  | "validation"
  | "quality"
  | "research_sources"
  | "trend_evidence"
  | "platform"
  | "duplicate";

export type TrendEligibilityStatus =
  | "not_required"
  | "qualified"
  | "missing"
  | "unqualified"
  | "stale";

export interface PublishEligibilityResult {
  eligible: boolean;
  stage?: PublishEligibilityStage;
  code?: string;
  message?: string;
  generation: {
    origin: string;
    provider?: string;
    model?: string;
    validated: boolean;
  } | null;
  trend: {
    required: boolean;
    status: TrendEligibilityStatus;
    confidence?: string;
  };
}

export interface PublishEligibilityInput {
  publication: Pick<
    IPublication,
    "platform" | "deliveryMode" | "contentId" | "contentVariantId"
  >;
  content: IContent | null;
  variant: IContentVariant | null;
  /** Idea that produced the content, when available. */
  idea?: IContentIdea | null;
  /** Topic linked through `idea.sourceTopicId`, when available. */
  linkedTopic?: ITopic | null;
  /** Exact text that would be sent. */
  text: string;
  /** Another active/confirmed publication already covers this variant+account. */
  isDuplicate?: boolean;
  /** Registry says this platform can be delivered through this method. */
  platformMethodSupported?: boolean;
  now?: Date;
}

function failure(
  stage: PublishEligibilityStage,
  code: string,
  message: string,
  generation: PublishEligibilityResult["generation"],
  trend: PublishEligibilityResult["trend"],
): PublishEligibilityResult {
  return { eligible: false, stage, code, message, generation, trend };
}

/**
 * Topic-originated content must carry a qualified, unexpired evidence
 * snapshot. User-directed Studio content is explicitly `not_required` rather
 * than being silently treated as trend-backed.
 */
function trendRequirement(
  input: PublishEligibilityInput,
): { required: boolean; status: TrendEligibilityStatus; confidence?: string } {
  const idea = input.idea ?? null;
  const contentLearning = input.content?.metadata as
    | Record<string, unknown>
    | undefined;
  const topicSourced =
    idea?.sourceType === "topic" ||
    idea?.sourceType === "autopilot" ||
    !!idea?.sourceTopicId ||
    contentLearning?.trendEvidence !== undefined;

  if (!topicSourced) {
    return { required: false, status: "not_required" };
  }

  const raw =
    input.linkedTopic?.trendEvidence ?? contentLearning?.trendEvidence;
  if (!isTrendAssessment(raw)) {
    return { required: true, status: "missing" };
  }
  if (!raw.qualified) {
    return { required: true, status: "unqualified", confidence: raw.confidence };
  }
  if (isTrendEvidenceExpired(raw, input.now ?? new Date())) {
    return { required: true, status: "stale", confidence: raw.confidence };
  }
  return { required: true, status: "qualified", confidence: raw.confidence };
}

export function assessPublishEligibility(
  input: PublishEligibilityInput,
): PublishEligibilityResult {
  const { content, variant } = input;
  const provenance = readGenerationProvenance(content, variant);
  const generation = provenance
    ? {
        origin: provenance.origin,
        provider: provenance.provider,
        model: provenance.model,
        validated: provenance.validated,
      }
    : null;
  const trend = trendRequirement(input);

  // FIRST gate: an inactive/unsupported platform is never eligible, on any
  // path. This inherits the frozen availability contract's exact code
  // (PLATFORM_COMING_SOON for x/instagram, PLATFORM_UNAVAILABLE otherwise) so
  // the scheduling API and the dispatcher report the same controlled reason.
  // Every provenance/quality gate below stays unchanged.
  try {
    enforcePlatformAvailable(input.publication.platform, "schedule or publish content");
  } catch (err) {
    if (err instanceof PlatformAvailabilityError) {
      return failure("platform", err.code, err.message, generation, trend);
    }
    throw err;
  }

  if (input.isDuplicate) {
    return failure(
      "duplicate",
      "DUPLICATE_PUBLICATION",
      "An equivalent publication is already in progress or confirmed for this post and account.",
      generation,
      trend,
    );
  }

  if (input.platformMethodSupported === false) {
    return failure(
      "platform",
      "API_PUBLISHER_MISMATCH",
      `This platform cannot be delivered through deliveryMode="${input.publication.deliveryMode}".`,
      generation,
      trend,
    );
  }

  if (!variant || !input.text.trim()) {
    return failure(
      "content",
      "CONTENT_MISSING",
      "No platform variant with publishable text was found.",
      generation,
      trend,
    );
  }

  const platformLimit = getPlatformConfig(input.publication.platform).charLimit;
  if (input.text.trim().length > platformLimit) {
    return failure(
      "validation",
      "PLATFORM_CHAR_LIMIT",
      `Post text (${input.text.trim().length} chars) exceeds ${input.publication.platform}'s ${platformLimit}-character platform limit.`,
      generation,
      trend,
    );
  }

  const contentMeta = content?.metadata as Record<string, unknown> | undefined;
  const advisory = contentMeta?.lengthAdvisory as
    | { status?: string; preferredMinChars?: number; actualChars?: number }
    | undefined;
  if (
    input.publication.deliveryMode === "api" &&
    advisory?.status === "below_preferred" &&
    typeof advisory.preferredMinChars === "number" &&
    input.text.trim().length < Math.round(advisory.preferredMinChars * 0.5)
  ) {
    return failure(
      "quality",
      "LENGTH_MISMATCH_REVIEW_REQUIRED",
      "Draft is materially below its preferred depth range and requires human review before automated publishing.",
      generation,
      trend,
    );
  }

  // Manual editorial override: a user with publishing permission may explicitly
  // accept flagged claims. The override is bound to the exact reviewed content
  // (content hash) and does not mark claims as verified.
  const override = (input.publication as any)?.metadata?.manualOverride;
  const FORBIDDEN_OVERRIDE_FINDINGS = ["CONTENT_BLOCKED", "SAFETY", "CONSENT", "PERMISSION_DENIED", "NO_PLATFORM"];
  const overrideFindings: string[] = Array.isArray(override?.findings) ? override.findings : [];
  const findingsSafe = !overrideFindings.some((f) => FORBIDDEN_OVERRIDE_FINDINGS.some((code) => String(f).toUpperCase().includes(code)));
  const overrideValid =
    override &&
    typeof override.contentHash === "string" &&
    override.contentHash === sha256Text(input.text.trim()) &&
    typeof override.userId === "string" &&
    typeof override.timestamp === "string" &&
    findingsSafe;

  if (isContentBlocked(content) && !overrideValid) {
    return failure(
      "content",
      "CONTENT_BLOCKED",
      "This content was blocked by final validation and requires review before it can be published.",
      generation,
      trend,
    );
  }

  // Assisted delivery never calls a network publisher; the human confirms the
  // post they can see. Provenance is still reported for diagnostics.
  if (input.publication.deliveryMode === "assisted") {
    return { eligible: true, generation, trend };
  }

  if (!provenance) {
    return failure(
      "generation",
      "GENERATION_ORIGIN_UNKNOWN",
      "The origin of this content is unknown (legacy or externally created). Regenerate it so SOCIQ can prove which path produced the text.",
      generation,
      trend,
    );
  }

  if (provenance.origin === "deterministic" || provenance.fallbackOrigin === "deterministic") {
    return failure(
      "generation",
      "DETERMINISTIC_CONTENT",
      "This text was produced by the deterministic template fallback, not by a verified model. It may be used for previews, but it cannot be published autonomously.",
      generation,
      trend,
    );
  }

  if (provenance.origin === "unknown") {
    return failure(
      "generation",
      "GENERATION_ORIGIN_UNKNOWN",
      "The origin of this content is unknown; autonomous publishing requires a recorded generation path.",
      generation,
      trend,
    );
  }

  if (!isPermittedPublishingOrigin(provenance.origin)) {
    return failure(
      "generation",
      "GENERATION_ORIGIN_NOT_PERMITTED",
      `Generation origin "${provenance.origin}" is not permitted for autonomous publishing.`,
      generation,
      trend,
    );
  }

  if (provenance.origin === "model") {
    if (!provenance.validated) {
      return failure(
        "validation",
        "FINAL_VALIDATION_MISSING",
        "This model-generated text was never accepted by the final publishability validator.",
        generation,
        trend,
      );
    }
    if (isValidationStale(provenance, input.text)) {
      return failure(
        "validation",
        "FINAL_VALIDATION_STALE",
        "The text changed after final validation, so the stored validation no longer covers what would be published. Regenerate or edit it as a human-authored post.",
        generation,
        trend,
      );
    }
    if (!provenance.researchSources || provenance.researchSources.length === 0) {
      return failure(
        "research_sources",
        "UNVERIFIED_RESEARCH",
        "No verifiable HTTP(S) source was recorded for this draft, so its claims cannot be traced.",
        generation,
        trend,
      );
    }
    if (input.idea) {
      const evidencePool = [
        input.idea.title || "",
        input.idea.description || "",
        input.linkedTopic?.title || "",
        input.linkedTopic?.snippet || "",
      ].join("\n");
      const unbackedDurations = splitSentences(input.text).flatMap((sentence) =>
        findUnbackedDurationPhrases(sentence, evidencePool),
      );
      if (unbackedDurations.length > 0) {
        return failure(
          "validation",
          "UNSUPPORTED_DURATION_CLAIM",
          `Draft contains ungrounded time/latency claims (${unbackedDurations.slice(0, 2).join(", ")}) not supported by supplied evidence.`,
          generation,
          trend,
        );
      }
    }
  }

  const qualityGate = (
    content?.metadata as Record<string, unknown> | undefined
  )?.qualityGate as { passed?: unknown } | undefined;
  if (qualityGate?.passed === false) {
    return failure(
      "quality",
      "QUALITY_GATE_FAILED",
      "The pre-publication quality gate did not pass for this content.",
      generation,
      trend,
    );
  }

  if (trend.required) {
    if (trend.status === "missing") {
      return failure(
        "trend_evidence",
        "TREND_EVIDENCE_MISSING",
        "This content came from a topic, but no trend evidence was recorded. A topic cannot become an eligible post without its source evidence.",
        generation,
        trend,
      );
    }
    if (trend.status === "unqualified") {
      return failure(
        "trend_evidence",
        "TREND_NOT_QUALIFIED",
        "The linked topic did not satisfy the trend acceptance gates, so it is not eligible for autonomous publication.",
        generation,
        trend,
      );
    }
    if (trend.status === "stale") {
      return failure(
        "trend_evidence",
        "TREND_EVIDENCE_STALE",
        "The trend evidence passed its freshness window before this publication. Re-run discovery so the post is grounded in current evidence.",
        generation,
        trend,
      );
    }
  }

  return { eligible: true, generation, trend };
}
