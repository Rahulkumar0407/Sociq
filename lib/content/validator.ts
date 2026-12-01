import type {
  ContentDepth,
  ContentFormat,
  IGenerationConfig,
  IGenerateContentRequest,
  LengthAdvisory,
  SocialPlatform,
} from "@/lib/types";
import { DEPTH_CONFIGS } from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
// The frozen availability contract is the single source of truth for which
// platforms an incoming generation request may target. It throws a controlled
// PlatformAvailabilityError (422) on x/instagram/unsupported values instead of
// letting them flow into prompts, variants or publications.
import { normalizeRequestedPlatforms } from "@/lib/platformAvailability";

export const ALLOWED_PLATFORMS: readonly SocialPlatform[] = [
  "linkedin",
  "x",
  "instagram",
  "facebook",
  "threads",
  "generic",
] as const;

export const ALLOWED_FORMATS: readonly ContentFormat[] = [
  "linkedin_post",
  "x_post",
  "x_thread",
  "instagram_caption",
  "facebook_post",
  "generic",
] as const;

export interface RawGeneratedOutput {
  canonical?: {
    title?: string;
    text?: string;
    summary?: string;
  };
  variants?: Array<{
    platform?: string;
    format?: string;
    title?: string;
    text?: string;
    metadata?: Record<string, unknown>;
  }>;
}

export interface ValidatedVariant {
  platform: SocialPlatform;
  format: ContentFormat;
  title?: string;
  text: string;
  characterCount: number;
  metadata?: Record<string, unknown>;
}

export interface ValidatedGeneratedOutput {
  canonical: {
    title: string;
    text: string;
    summary?: string;
  };
  variants: ValidatedVariant[];
  platformErrors?: Record<string, string>;
  lengthAdvisory?: LengthAdvisory;
}

export interface ValidationResult<T> {
  isValid: boolean;
  data?: T;
  error?: string;
}

export interface GeneratedOutputConstraints {
  platforms: readonly SocialPlatform[];
  generationConfig?: IGenerationConfig;
  allowPartial?: boolean;
  /**
   * When true, normal depth presets (quick/standard/detailed/deep_dive) treat
   * min/max bounds as advisory and only enforce the hard platform limit
   * (e.g. 3,000 chars for LinkedIn). Custom depth preserves explicit user bounds.
   */
  advisoryDepthBounds?: boolean;
}

export function assessLengthCompliance(
  platform: SocialPlatform,
  actualChars: number,
  config?: IGenerationConfig,
): LengthAdvisory {
  const depth: ContentDepth = config?.contentDepth ?? "detailed";
  const platformLimit = getPlatformConfig(platform).charLimit;
  const targets = resolveContentTargets(platform, config);

  if (actualChars > platformLimit) {
    return {
      platform,
      status: "above_platform_limit",
      actualChars,
      preferredMinChars: targets.minChars,
      preferredMaxChars: targets.maxChars,
      platformLimit,
      depth,
      message: `${actualChars.toLocaleString()} chars exceeds LinkedIn's ${platformLimit.toLocaleString()}-character platform limit.`,
    };
  }
  if (targets.minChars !== undefined && actualChars < targets.minChars) {
    return {
      platform,
      status: "below_preferred",
      actualChars,
      preferredMinChars: targets.minChars,
      preferredMaxChars: targets.maxChars,
      platformLimit,
      depth,
      message: `${actualChars.toLocaleString()} chars is below the preferred ${DEPTH_CONFIGS[depth]?.label ?? depth} range (${targets.minChars.toLocaleString()}–${targets.maxChars.toLocaleString()} chars).`,
    };
  }
  if (actualChars > targets.maxChars) {
    return {
      platform,
      status: "above_preferred",
      actualChars,
      preferredMinChars: targets.minChars,
      preferredMaxChars: targets.maxChars,
      platformLimit,
      depth,
      message: `${actualChars.toLocaleString()} chars exceeds the preferred ${DEPTH_CONFIGS[depth]?.label ?? depth} range (${targets.minChars ? `${targets.minChars.toLocaleString()}–` : ""}${targets.maxChars.toLocaleString()} chars), within LinkedIn's ${platformLimit.toLocaleString()}-character limit.`,
    };
  }
  return {
    platform,
    status: "within_preferred",
    actualChars,
    preferredMinChars: targets.minChars,
    preferredMaxChars: targets.maxChars,
    platformLimit,
    depth,
  };
}

export function resolveContentTargets(
  platform: SocialPlatform,
  config?: IGenerationConfig,
): { minChars?: number; maxChars: number } {
  const platformLimit = getPlatformConfig(platform).charLimit;
  if (platform !== "linkedin") return { maxChars: platformLimit };

  const depth = config?.contentDepth ?? "detailed";
  const defaults = DEPTH_CONFIGS[depth];
  const minChars = depth === "custom"
    ? config?.targetMinChars ?? defaults.minChars
    : defaults.minChars;
  const maxChars = depth === "custom"
    ? config?.targetMaxChars ?? defaults.maxChars
    : defaults.maxChars;

  return {
    minChars: Math.min(minChars, platformLimit),
    maxChars: Math.min(maxChars, platformLimit),
  };
}

/**
 * Validates incoming client generation request parameters and bounds.
 */
export function validateGenerationRequest(
  req: IGenerateContentRequest,
): ValidationResult<IGenerateContentRequest & { platforms: SocialPlatform[] }> {
  if (!req || typeof req !== "object") {
    return { isValid: false, error: "Invalid request payload: must be an object." };
  }

  const idea = req.idea?.trim();
  if (!idea || idea.length < 3) {
    return { isValid: false, error: "Idea is required and must be at least 3 characters long." };
  }
  if (idea.length > 3000) {
    return { isValid: false, error: "Idea exceeds maximum length of 3000 characters." };
  }

  if (req.title && req.title.trim().length > 200) {
    return { isValid: false, error: "Title exceeds maximum length of 200 characters." };
  }

  if (req.description && req.description.trim().length > 2000) {
    return { isValid: false, error: "Description exceeds maximum length of 2000 characters." };
  }

  // Omitted/empty -> ["linkedin"]; explicit x/instagram or any other
  // non-active platform throws PlatformAvailabilityError, which the API layer
  // maps to a controlled 422 (never a 500, never a silent discard).
  // ALLOWED_PLATFORMS below stays intact for legacy parsing/validation only.
  const requestedPlatforms = normalizeRequestedPlatforms(req.platforms, "generate content");

  if (requestedPlatforms.length > 5) {
    return { isValid: false, error: "Maximum 5 platforms may be requested at once." };
  }

  for (const p of requestedPlatforms) {
    if (!ALLOWED_PLATFORMS.includes(p)) {
      return { isValid: false, error: `Unsupported platform: '${p}'. Allowed: ${ALLOWED_PLATFORMS.join(", ")}` };
    }
  }

  const generationConfig = req.generationConfig;
  if (
    generationConfig?.contentDepth !== undefined &&
    !Object.prototype.hasOwnProperty.call(DEPTH_CONFIGS, generationConfig.contentDepth)
  ) {
    return { isValid: false, error: "Unsupported content depth." };
  }
  if (generationConfig?.targetMinChars !== undefined &&
      (!Number.isInteger(generationConfig.targetMinChars) || generationConfig.targetMinChars < 1)) {
    return { isValid: false, error: "Custom minimum character target must be a positive whole number." };
  }
  if (generationConfig?.targetMaxChars !== undefined &&
      (!Number.isInteger(generationConfig.targetMaxChars) || generationConfig.targetMaxChars < 1)) {
    return { isValid: false, error: "Custom maximum character target must be a positive whole number." };
  }
  if (
    generationConfig?.contentDepth === "custom" &&
    [generationConfig.targetMinChars, generationConfig.targetMaxChars]
      .some((value) => value !== undefined && value > getPlatformConfig("linkedin").charLimit)
  ) {
    return {
      isValid: false,
      error: `Custom character targets cannot exceed the LinkedIn ${getPlatformConfig("linkedin").charLimit}-character limit.`,
    };
  }
  if (
    generationConfig?.contentDepth !== "custom" &&
    (generationConfig?.targetMinChars !== undefined ||
      generationConfig?.targetMaxChars !== undefined)
  ) {
    return {
      isValid: false,
      error: "Custom character targets require custom content depth.",
    };
  }
  if (generationConfig?.contentDepth === "custom" &&
      generationConfig.targetMinChars !== undefined &&
      generationConfig.targetMaxChars !== undefined &&
      generationConfig.targetMinChars > generationConfig.targetMaxChars) {
    return { isValid: false, error: "Custom minimum character target cannot exceed its maximum." };
  }

  const customTargets = generationConfig?.contentDepth === "custom"
    ? resolveContentTargets("linkedin", generationConfig)
    : undefined;
  if (customTargets?.minChars !== undefined && customTargets.minChars > customTargets.maxChars) {
    return {
      isValid: false,
      error: "Custom minimum character target cannot exceed its maximum.",
    };
  }

  return {
    isValid: true,
    data: {
      ...req,
      idea,
      title: req.title?.trim(),
      description: req.description?.trim(),
      platforms: requestedPlatforms as SocialPlatform[],
      generationConfig: customTargets
        ? {
            ...generationConfig,
            targetMinChars: customTargets.minChars,
            targetMaxChars: customTargets.maxChars,
          }
        : generationConfig,
    },
  };
}

/**
 * Validates untrusted AI model output structure and content.
 */
export function validateGeneratedOutput(
  raw: unknown,
  constraints?: GeneratedOutputConstraints,
): ValidationResult<ValidatedGeneratedOutput> {
  if (!raw || typeof raw !== "object") {
    return { isValid: false, error: "AI output is not a valid JSON object." };
  }

  const obj = raw as RawGeneratedOutput;

  // 1. Validate Canonical
  if (!obj.canonical || typeof obj.canonical !== "object") {
    return { isValid: false, error: "AI output missing 'canonical' object." };
  }

  const canonicalTitle = obj.canonical.title?.trim() || "Untitled Content";
  const canonicalText = obj.canonical.text?.trim();
  if (!canonicalText || canonicalText.length < 15) {
    return { isValid: false, error: "Canonical text is missing or too short (<15 characters)." };
  }

  // 2. Validate Variants
  if (!Array.isArray(obj.variants) || obj.variants.length === 0) {
    return { isValid: false, error: "AI output must contain at least one variant in 'variants'." };
  }

  const validatedVariants: ValidatedVariant[] = [];
  const seenPlatforms = new Set<string>();
  const requestedPlatforms = constraints
    ? new Set(constraints.platforms)
    : undefined;
  const allowPartial = constraints?.allowPartial ?? false;
  const platformErrors: Record<string, string> = {};

  for (let i = 0; i < obj.variants.length; i++) {
    const v = obj.variants[i];
    if (!v || typeof v !== "object") {
      return { isValid: false, error: `Variant at index ${i} is not an object.` };
    }

    const platform = (v.platform?.toLowerCase().trim() || "") as SocialPlatform;
    if (!ALLOWED_PLATFORMS.includes(platform)) {
      return { isValid: false, error: `Variant at index ${i} has invalid platform: '${v.platform}'.` };
    }
    if (requestedPlatforms && !requestedPlatforms.has(platform)) {
      return { isValid: false, error: `AI returned an unrequested '${platform}' variant.` };
    }

    // Assign default format if format is missing or invalid
    let format = (v.format?.toLowerCase().trim() || "") as ContentFormat;
    if (!ALLOWED_FORMATS.includes(format)) {
      format = defaultFormatForPlatform(platform);
    }

    const text = v.text?.trim();
    if (!text || text.length < 5) {
      if (allowPartial) {
        platformErrors[platform] = `Variant for '${platform}' has empty or too short text.`;
        continue;
      }
      return { isValid: false, error: `Variant for '${platform}' has empty or too short text.` };
    }
    if (constraints) {
      const platformLimit = getPlatformConfig(platform).charLimit;
      const depth = constraints.generationConfig?.contentDepth ?? "detailed";
      const enforcePreferredStrictly =
        !constraints.advisoryDepthBounds || depth === "custom";
      const bounds = resolveContentTargets(platform, constraints.generationConfig);
      const maxAllowed = enforcePreferredStrictly ? bounds.maxChars : platformLimit;

      if (text.length > maxAllowed) {
        if (allowPartial) {
          platformErrors[platform] = `Variant for '${platform}' exceeds its ${maxAllowed}-character limit.`;
          continue;
        }
        return {
          isValid: false,
          error: `Variant for '${platform}' exceeds its ${maxAllowed}-character limit.`,
        };
      }
      if (enforcePreferredStrictly && bounds.minChars !== undefined && text.length < bounds.minChars) {
        if (allowPartial) {
          platformErrors[platform] = `Variant for '${platform}' is below its ${bounds.minChars}-character minimum.`;
          continue;
        }
        return {
          isValid: false,
          error: `Variant for '${platform}' is below its ${bounds.minChars}-character minimum.`,
        };
      }
    }

    // Avoid duplicate variants for the same platform in a single generation response
    if (seenPlatforms.has(platform)) {
      continue;
    }
    seenPlatforms.add(platform);

    validatedVariants.push({
      platform,
      format,
      title: v.title?.trim() || undefined,
      text,
      characterCount: text.length,
      metadata: v.metadata && typeof v.metadata === "object" ? v.metadata : undefined,
    });
  }

  if (requestedPlatforms) {
    const missing = [...requestedPlatforms].filter((platform) => !seenPlatforms.has(platform));
    if (missing.length > 0) {
      if (allowPartial) {
        for (const m of missing) {
          if (!platformErrors[m]) {
            platformErrors[m] = `AI response is missing requested variant for '${m}'.`;
          }
        }
      } else {
        return {
          isValid: false,
          error: `AI response is missing requested variants: ${missing.join(", ")}.`,
        };
      }
    }
  }

  if (validatedVariants.length === 0) {
    const errorDetails = Object.entries(platformErrors)
      .map(([plat, err]) => `${plat}: ${err}`)
      .join("; ");
    return {
      isValid: false,
      error: errorDetails
        ? `No valid variants could be generated: ${errorDetails}`
        : "No valid variants could be parsed from AI response.",
    };
  }

  const primaryVariant = validatedVariants.find((v) => v.platform === "linkedin") ?? validatedVariants[0];
  const lengthAdvisory =
    constraints && primaryVariant
      ? assessLengthCompliance(
          primaryVariant.platform,
          primaryVariant.characterCount,
          constraints.generationConfig,
        )
      : undefined;

  return {
    isValid: true,
    data: {
      canonical: {
        title: canonicalTitle,
        text: canonicalText,
        summary: obj.canonical.summary?.trim() || undefined,
      },
      variants: validatedVariants,
      ...(Object.keys(platformErrors).length > 0 ? { platformErrors } : {}),
      ...(lengthAdvisory ? { lengthAdvisory } : {}),
    },
  };
}

export function defaultFormatForPlatform(platform: SocialPlatform): ContentFormat {
  switch (platform) {
    case "linkedin":
      return "linkedin_post";
    case "x":
      return "x_post";
    case "instagram":
      return "instagram_caption";
    case "facebook":
      return "facebook_post";
    default:
      return "generic";
  }
}
