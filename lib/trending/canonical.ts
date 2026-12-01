import { createHash } from "crypto";
import type { TrendingDiscoveryDims } from "@/lib/types";

/* ==========================================================================
   CANONICAL INTEREST IDS + SHARED BATCH KEY
   --------------------------------------------------------------------------
   `workspace_interests` stores free-text keywords (max 80 chars). There is no
   interest taxonomy table in this schema, and this change deliberately does not
   add one — that would duplicate data the product already stores. Instead the
   canonical interest ID is DERIVED deterministically from the stored keyword,
   so two workspaces that saved the same interest in a different order, with
   different casing, or with cosmetic punctuation land on the same shared batch.

   Nothing in this module reads a workspace id, user id, name, or email. The
   fingerprint is a hash of interest ids plus discovery dimensions only.
   ========================================================================== */

/**
 * Bump when the canonicalisation rules or the known-interest alias map change
 * in a way that would make previously stored batches semantically wrong.
 *
 * Stored on every batch row and part of the logical key, so a bump produces a
 * cold cache for the new semantics instead of serving stale-but-valid rows
 * under a new meaning.
 */
export const TRENDING_TAXONOMY_VERSION = 3;

/**
 * Discovery dimensions.
 *
 * These are NOT user profile fields. Every current source (Hacker News, GitHub,
 * arXiv, RSS) is English and globally scoped, so today they are constants.
 * They are still carried in the key so that a future locale-aware source set
 * changes the key rather than silently serving the wrong batch.
 */
export const TRENDING_DISCOVERY_LANGUAGE = "en";
export const TRENDING_DISCOVERY_REGION = "global";

export const TRENDING_DISCOVERY_DIMS: TrendingDiscoveryDims = {
  taxonomyVersion: TRENDING_TAXONOMY_VERSION,
  discoveryLanguage: TRENDING_DISCOVERY_LANGUAGE,
  discoveryRegion: TRENDING_DISCOVERY_REGION,
};

/**
 * Canonical IDs for the interest labels shipped in onboarding
 * (`app/dashboard/components/OnboardingModal.tsx`), plus the common surface
 * forms a user can type by hand. Keep this list explicit and small: an
 * unrecognised keyword still canonicalises deterministically via the
 * `custom:` fallback below, it just does not merge with a curated label.
 */
const CANONICAL_INTEREST_IDS: Record<string, string> = {
  "ai-and-llms": "ai-llms",
  "ai-llms": "ai-llms",
  "artificial-intelligence": "ai-llms",
  "machine-learning": "ai-llms",

  "software-engineering": "software-engineering",
  "programming": "software-engineering",
  "coding": "software-engineering",

  "startups-and-founders": "startups-founders",
  "startups-founders": "startups-founders",
  "startups": "startups-founders",
  "founders": "startups-founders",

  "web-development": "web-development",
  "webdev": "web-development",
  "frontend": "web-development",

  "developer-tools": "developer-tools",
  "devtools": "developer-tools",
  "developer-productivity": "developer-tools",

  "tech-and-gadgets": "tech-gadgets",
  "gadgets": "tech-gadgets",
  "hardware": "tech-gadgets",

  "open-source": "open-source",
  "opensource": "open-source",

  "design-and-ux": "design-ux",
  "design": "design-ux",
  "ux": "design-ux",
  "ui": "design-ux",

  "cloud-and-infrastructure": "cloud-infrastructure",
  "cloud": "cloud-infrastructure",
  "infrastructure": "cloud-infrastructure",
  "devops": "cloud-infrastructure",

  "product-management": "product-management",
  "product": "product-management",
};

/** Strip accents and fold typographic variants without changing meaning. */
function foldUnicode(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    // Curly quotes, en/em dashes and the ampersand variants users paste in.
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u00a0\u2007\u202f]/g, " ");
}

/**
 * Reduce a raw keyword to a comparison form: lowercase, punctuation folded to
 * single hyphens, no leading/trailing separators.
 *
 * `&` becomes `and` so "AI & LLMs" and "AI and LLMs" are the same interest.
 */
export function normalizeInterestLabel(keyword: string): string {
  return foldUnicode(String(keyword ?? ""))
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

/**
 * Map one raw keyword to its canonical interest ID.
 *
 * Curated labels resolve through `CANONICAL_INTEREST_IDS`. Everything else
 * becomes `custom:<slug>`, which is stable, order-independent and free of any
 * personal data. An empty/keyword-free input returns "" and is dropped by the
 * caller rather than collapsing every such workspace onto one fake ID.
 */
export function canonicalInterestId(keyword: string): string {
  const label = normalizeInterestLabel(keyword);
  if (!label) return "";

  const curated = CANONICAL_INTEREST_IDS[label];
  if (curated) return curated;

  // Keep the ID bounded without allowing two long labels with the same prefix
  // to collapse onto one shared discovery batch.
  if (label.length <= 64) return `custom:${label}`;
  const suffix = createHash("sha256").update(label).digest("hex").slice(0, 24);
  return `custom:${label.slice(0, 32)}:${suffix}`;
}

/**
 * Canonicalise a whole interest set: map, drop empties, dedupe, sort.
 *
 * Sorting is what makes "same interests, different selection order" produce an
 * identical key — the fingerprint input is therefore order-independent.
 */
export function canonicalInterestIds(keywords: readonly string[]): string[] {
  const ids = new Set<string>();
  for (const keyword of keywords) {
    const id = canonicalInterestId(keyword);
    if (id) ids.add(id);
  }
  return [...ids].sort();
}

/**
 * Deterministic fingerprint for a canonical interest set under fixed discovery
 * dimensions. Length-safe JSON encoding prevents delimiter ambiguity.
 */
export function interestFingerprint(
  interestIds: readonly string[],
  dims: TrendingDiscoveryDims = TRENDING_DISCOVERY_DIMS,
): string {
  const material = JSON.stringify([
    dims.taxonomyVersion,
    dims.discoveryLanguage,
    dims.discoveryRegion,
    [...new Set(interestIds)].sort(),
  ]);
  return createHash("sha256").update(material).digest("hex");
}

/** Fingerprint straight from raw keywords — the common entry point. */
export function fingerprintForKeywords(
  keywords: readonly string[],
  dims: TrendingDiscoveryDims = TRENDING_DISCOVERY_DIMS,
): { interestIds: string[]; fingerprint: string } {
  const interestIds = canonicalInterestIds(keywords);
  return { interestIds, fingerprint: interestFingerprint(interestIds, dims) };
}

/* ==========================================================================
   ASIA/KOLKATA CALENDAR DATE
   --------------------------------------------------------------------------
   The batch date is the IST calendar date, not the UTC date. The refresh fires
   at 00:00 IST (18:30 UTC on the PRECEDING UTC calendar date), so deriving the
   date from the UTC clock would file the batch under the wrong day.
   ========================================================================== */

export const IST_TIME_ZONE = "Asia/Kolkata";

/** Validate an IST batch-date key without accepting Date's rollover behavior. */
export function assertValidBatchDate(batchDate: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(batchDate)) {
    throw new Error(`Invalid IST batch date: ${batchDate}`);
  }
  const parsed = new Date(`${batchDate}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== batchDate) {
    throw new Error(`Invalid IST batch date: ${batchDate}`);
  }
}

const istDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "YYYY-MM-DD" for the IST calendar date containing `at`. */
export function istDateKey(at: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD; a defensive fallback keeps this total.
  const formatted = istDateFormatter.format(at);
  if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

/** IST midnight (00:00:00 +05:30) for a given IST date key, as a UTC instant. */
export function istMidnightUtc(batchDate: string): Date {
  assertValidBatchDate(batchDate);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(batchDate)!;
  const [, y, m, d] = match;
  // IST is a fixed +05:30 offset with no daylight saving, so this conversion is
  // exact. 00:00 IST on day N == 18:30 UTC on day N-1.
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)) - 5.5 * 3600_000);
}

/** The previous IST calendar date, used for "most recent valid batch" lookup. */
export function previousIstDate(batchDate: string): string {
  const d = istMidnightUtc(batchDate);
  d.setUTCDate(d.getUTCDate() - 1);
  return istDateKey(d);
}

/**
 * Cloudflare Cron Trigger expressions are evaluated in UTC.
 *
 * 00:00 Asia/Kolkata == 18:30 UTC on the preceding UTC calendar date, hence
 * `30 18 * * *`. Kept as a named constant so the value asserted in tests is the
 * same one the Worker is configured with, rather than a string duplicated in
 * two files.
 */
export const IST_MIDNIGHT_UTC_CRON = "30 18 * * *";

/** True when a 5-field UTC cron expression fires exactly at 00:00 IST daily. */
export function isIstMidnightCron(expression: string): boolean {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  const [minute, hour, dom, month, dow] = fields;
  return (
    minute === "30" && hour === "18" && dom === "*" && month === "*" && dow === "*"
  );
}