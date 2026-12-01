/**
 * Central SOCIQ platform availability policy.
 *
 * Single source of truth for which social platforms are active, which are
 * visible-but-unavailable ("Coming Soon"), and what a controlled rejection
 * looks like. Safe to import from both server code and client components:
 * this module has no runtime dependencies on Next.js, databases or the LLM
 * stack (the `SocialPlatform` import is type-only and erased at build time).
 *
 * Product decision encoded here (explicit, not inferred):
 *   - LinkedIn : active for generation, scheduling and publishing.
 *   - X, Instagram : temporarily unavailable, visible as "Coming Soon".
 *   - All other enum values : unavailable (kept in the schema for legacy
 *     records and future extensibility; never activated automatically).
 *
 * Re-enabling a platform MUST be an explicit product decision: change the
 * constants in this file, then update the UI/tests. Nothing auto-detects
 * credentials or silently re-enables a platform.
 */
import type { SocialPlatform } from "@/lib/types";

/** The only platform SOCIQ actively generates/schedules/publishes today. */
export const ACTIVE_PLATFORMS: readonly SocialPlatform[] = ["linkedin"] as const;
export const ACTIVE_PLATFORM: SocialPlatform = "linkedin";

/** Planned integrations: visible in product surfaces, never executable. */
export const COMING_SOON_PLATFORMS = ["x", "instagram"] as const satisfies readonly SocialPlatform[];

export const PLATFORM_COMING_SOON_CODE = "PLATFORM_COMING_SOON";
export const PLATFORM_UNAVAILABLE_CODE = "PLATFORM_UNAVAILABLE";

export type ComingSoonPlatform = (typeof COMING_SOON_PLATFORMS)[number];

export interface ComingSoonCopy {
  /** Badge label. */
  label: "Coming Soon";
  /** Platform display name. */
  title: string;
  /** Roadmap copy. Deliberately promises no launch date. */
  description: string;
}

/** Shared copy for the two promoted planned integrations. */
export const COMING_SOON_COPY: Record<ComingSoonPlatform, ComingSoonCopy> = {
  instagram: {
    label: "Coming Soon",
    title: "Instagram",
    description: "Instagram publishing is on our roadmap.",
  },
  x: {
    label: "Coming Soon",
    title: "X (Twitter)",
    description: "X publishing is on our roadmap.",
  },
};

export type PlatformAvailability = "active" | "coming_soon" | "unsupported";

function normalize(value?: string | null): string {
  return (typeof value === "string" ? value : "").toLowerCase().trim();
}

export function getPlatformAvailability(platform?: string | null): PlatformAvailability {
  const p = normalize(platform);
  if ((ACTIVE_PLATFORMS as readonly string[]).includes(p)) return "active";
  if ((COMING_SOON_PLATFORMS as readonly string[]).includes(p)) return "coming_soon";
  return "unsupported";
}

export function isPlatformActive(platform?: string | null): boolean {
  return getPlatformAvailability(platform) === "active";
}

export function isPlatformComingSoon(platform?: string | null): boolean {
  return getPlatformAvailability(platform) === "coming_soon";
}

/** Returns the canonical Coming Soon copy, or null for other platforms. */
export function getComingSoonCopy(platform?: string | null): ComingSoonCopy | null {
  const p = normalize(platform) as ComingSoonPlatform;
  return p in COMING_SOON_COPY ? COMING_SOON_COPY[p] : null;
}

/* ------------------------------------------------------------------ */
/* Controlled errors                                                   */
/* ------------------------------------------------------------------ */

export interface PlatformErrorBody {
  success: false;
  error: string;
  code: string;
  platform: string;
}

/** Base class so every API boundary can catch one type and return one shape. */
export class PlatformAvailabilityError extends Error {
  readonly code: string;
  readonly httpStatus: number = 422;
  readonly platform: string;
  readonly action: string;

  constructor(code: string, platform: string | null | undefined, action: string, message: string) {
    super(message);
    this.name = "PlatformAvailabilityError";
    this.code = code;
    this.platform = normalize(platform);
    this.action = action;
  }
}

export class PlatformComingSoonError extends PlatformAvailabilityError {
  constructor(platform?: string | null, action = "this action") {
    const copy = getComingSoonCopy(platform);
    const name = copy?.title || normalize(platform) || "This platform";
    super(
      PLATFORM_COMING_SOON_CODE,
      platform,
      action,
      copy
        ? `${name} is coming soon. ${copy.description} ${action} is not available yet.`
        : `${name} is coming soon and cannot be used for ${action} yet.`,
    );
    this.name = "PlatformComingSoonError";
  }
}

export class PlatformUnavailableError extends PlatformAvailabilityError {
  constructor(platform?: string | null, action = "this action") {
    const name = normalize(platform) || "This platform";
    super(
      PLATFORM_UNAVAILABLE_CODE,
      platform,
      action,
      `${name} is not currently supported for ${action}. Only LinkedIn is active.`,
    );
    this.name = "PlatformUnavailableError";
  }
}

/** Stable JSON body for API routes. Never includes a stack trace or secret. */
export function platformErrorBody(error: PlatformAvailabilityError): PlatformErrorBody {
  return {
    success: false,
    error: error.message,
    code: error.code,
    platform: error.platform,
  };
}

/**
 * Throw unless `platform` is active. Use at every generation, scheduling,
 * publication and dispatch boundary. An explicitly requested unsupported
 * platform is NEVER silently discarded — it produces a controlled 422.
 */
export function enforcePlatformAvailable(
  platform?: string | null,
  action = "this action",
): void {
  if (isPlatformActive(platform)) return;
  if (isPlatformComingSoon(platform)) {
    throw new PlatformComingSoonError(platform, action);
  }
  throw new PlatformUnavailableError(platform, action);
}

/**
 * Normalize a generation request's platform list to the active set.
 * - omitted / empty -> `[linkedin]` (no more multi-platform default)
 * - explicit `x` / `instagram` -> throws `PlatformComingSoonError`
 * - explicit other unsupported value -> throws `PlatformUnavailableError`
 */
export function normalizeRequestedPlatforms(
  requested?: readonly (string | SocialPlatform)[] | null,
  action = "generate content",
): SocialPlatform[] {
  const values = (requested ?? [])
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    .map((p) => p.toLowerCase().trim());
  if (values.length === 0) return [...ACTIVE_PLATFORMS];
  for (const value of values) {
    enforcePlatformAvailable(value, action);
  }
  return [...new Set(values)] as SocialPlatform[];
}
