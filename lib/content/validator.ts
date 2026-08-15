import type {
  ContentFormat,
  IGenerateContentRequest,
  SocialPlatform,
} from "@/lib/types";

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
}

export interface ValidationResult<T> {
  isValid: boolean;
  data?: T;
  error?: string;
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

  const requestedPlatforms = (req.platforms && req.platforms.length > 0)
    ? req.platforms
    : ["linkedin", "x", "instagram"];

  if (requestedPlatforms.length > 5) {
    return { isValid: false, error: "Maximum 5 platforms may be requested at once." };
  }

  for (const p of requestedPlatforms) {
    if (!ALLOWED_PLATFORMS.includes(p as SocialPlatform)) {
      return { isValid: false, error: `Unsupported platform: '${p}'. Allowed: ${ALLOWED_PLATFORMS.join(", ")}` };
    }
  }

  return {
    isValid: true,
    data: {
      ...req,
      idea,
      title: req.title?.trim(),
      description: req.description?.trim(),
      platforms: requestedPlatforms as SocialPlatform[],
    },
  };
}

/**
 * Validates untrusted AI model output structure and content.
 */
export function validateGeneratedOutput(
  raw: unknown,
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

  for (let i = 0; i < obj.variants.length; i++) {
    const v = obj.variants[i];
    if (!v || typeof v !== "object") {
      return { isValid: false, error: `Variant at index ${i} is not an object.` };
    }

    const platform = (v.platform?.toLowerCase().trim() || "") as SocialPlatform;
    if (!ALLOWED_PLATFORMS.includes(platform)) {
      return { isValid: false, error: `Variant at index ${i} has invalid platform: '${v.platform}'.` };
    }

    // Assign default format if format is missing or invalid
    let format = (v.format?.toLowerCase().trim() || "") as ContentFormat;
    if (!ALLOWED_FORMATS.includes(format)) {
      format = defaultFormatForPlatform(platform);
    }

    const text = v.text?.trim();
    if (!text || text.length < 5) {
      return { isValid: false, error: `Variant for '${platform}' has empty or too short text.` };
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

  if (validatedVariants.length === 0) {
    return { isValid: false, error: "No valid variants could be parsed from AI response." };
  }

  return {
    isValid: true,
    data: {
      canonical: {
        title: canonicalTitle,
        text: canonicalText,
        summary: obj.canonical.summary?.trim() || undefined,
      },
      variants: validatedVariants,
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
