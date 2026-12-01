/**
 * URL safety helpers for SOCIQ transactional email.
 *
 * Email templates only ever receive absolute http(s) destinations. Anything
 * else (javascript:, data:, protocol-relative, credentials, whitespace, or an
 * over-long value) falls back to the SOCIQ dashboard.
 */

export const EMAIL_URL_MAX_LENGTH = 2048;
export const FALLBACK_APP_URL = "https://www.sociq.live";

/** Whitespace, C0/C1 controls, zero-width and bidi-control characters. */
const FORBIDDEN_URL_CHARS =
  /[\s\u0000-\u001f\u007f-\u009f\u200b-\u200d\u202a-\u202e\u2066-\u2069\ufeff]/;

/**
 * Returns a normalized absolute http(s) URL, or null when the value is not
 * safe to place inside an email link.
 */
export function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  if (value.length > EMAIL_URL_MAX_LENGTH) return null;
  if (FORBIDDEN_URL_CHARS.test(value)) return null;
  if (value.startsWith("//")) return null;
  if (!/^https?:\/\//i.test(value)) return null;

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!parsed.hostname) return null;
  if (parsed.username || parsed.password) return null;

  // Reject credentials in the raw authority even if the URL parser normalized
  // them away (for example `https://@sociq.live`).
  const authority = value.slice(value.indexOf("//") + 2).split(/[/?#]/)[0] ?? "";
  if (!authority || authority.includes("@")) return null;

  const normalized = parsed.toString();
  if (normalized.length > EMAIL_URL_MAX_LENGTH) return null;
  return normalized;
}

/**
 * Resolves the app origin from the environment, falling back to the public
 * production origin. Query strings, fragments and trailing slashes are
 * removed before paths such as `/dashboard` are appended.
 */
export function resolveAppUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  const safe = safeHttpUrl(raw);
  if (!safe) return FALLBACK_APP_URL;

  try {
    const parsed = new URL(safe);
    parsed.search = "";
    parsed.hash = "";
    const pathname = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${pathname === "/" ? "" : pathname}`;
  } catch {
    return FALLBACK_APP_URL;
  }
}

export function resolveDashboardUrl(): string {
  return `${resolveAppUrl()}/dashboard`;
}

/**
 * Resolves an optional candidate (for example a permalink) and falls back to
 * the dashboard when it is missing or unsafe.
 */
export function resolveEmailDestination(candidate: unknown): string {
  return safeHttpUrl(candidate) ?? resolveDashboardUrl();
}
