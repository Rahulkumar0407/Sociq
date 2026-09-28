/**
 * Centralized LinkedIn REST client configuration.
 *
 * Single source of truth for API version, base URL, headers, error
 * classification, user-facing messages, and permalink construction.
 * No OAuth secrets or access tokens are ever logged here.
 */
import {
  DEFAULT_VERIFY_TIMEOUT_MS,
  fetchWithHardTimeout,
} from "@/lib/publishing/http";

export const LINKEDIN_API_VERSION =
  (process.env.LINKEDIN_API_VERSION || "202609").trim() || "202609";

export const LINKEDIN_REST_BASE =
  (process.env.LINKEDIN_API_BASE_URL || "https://api.linkedin.com").trim() ||
  "https://api.linkedin.com";

export const LINKEDIN_POSTS_ENDPOINT = `${LINKEDIN_REST_BASE.replace(/\/$/, "")}/rest/posts`;

/** Refresh when fewer than 5 minutes of validity remain. Do not refresh on every request. */
export const TOKEN_EXPIRY_SAFETY_WINDOW_MS = 5 * 60 * 1000;

export interface ClassifiedLinkedInError {
  code: string;
  retryable: boolean;
  userMessage: string;
}

/**
 * Classify a LinkedIn HTTP failure into retryable / non-retryable with a
 * user-safe message. Never surfaces raw provider payloads to callers.
 */
export function classifyLinkedInStatus(
  status: number,
  providerMessage?: string,
): ClassifiedLinkedInError {
  if (status === 429) {
    return {
      code: "RATE_LIMITED",
      retryable: true,
      userMessage: "LinkedIn is rate-limiting requests right now. We'll retry automatically.",
    };
  }
  if (status === 401) {
    return {
      code: "AUTH_EXPIRED",
      retryable: false,
      userMessage: "LinkedIn needs to be reconnected.",
    };
  }
  if (status === 403) {
    return {
      code: "PERMISSION_DENIED",
      retryable: false,
      userMessage: "This content cannot be published with your current LinkedIn permissions.",
    };
  }
  if (status === 400 || status === 404 || status === 409 || status === 422) {
    return {
      code: `HTTP_${status}`,
      retryable: false,
      userMessage:
        status === 400
          ? "LinkedIn rejected this post as invalid. Please edit it and try again."
          : "LinkedIn rejected this request. Please review the content and try again.",
    };
  }
  if (status >= 500 && status <= 599) {
    return {
      code: `HTTP_${status}`,
      retryable: true,
      userMessage: "LinkedIn is temporarily unavailable. We'll retry.",
    };
  }
  return {
    code: `HTTP_${status}`,
    retryable: false,
    userMessage: "LinkedIn could not publish this post. Please try again.",
  };
}

export function buildLinkedInHeaders(accessToken: string): Record<string, string> {
  return {
    "LinkedIn-Version": LINKEDIN_API_VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };
}

/**
 * Build a best-effort LinkedIn permalink for a created post URN.
 * Format: https://www.linkedin.com/feed/update/<url-encoded-urn>
 */
export function buildLinkedInPermalink(postUrn: string): string {
  return `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`;
}

/**
 * Normalize a successful POST /rest/posts response into provider IDs.
 * LinkedIn returns the created URN in the `x-restli-id` response header.
 */
export function extractPostUrnFromHeaders(headers: Headers): string | null {
  return (
    headers.get("x-restli-id") ||
    headers.get("x-linkedin-id") ||
    headers.get("X-Restli-Id") ||
    null
  );
}

/**
 * Verify a created post where the API/access allows it.
 * Best-effort: returns null when verification is unavailable instead of failing.
 *
 * Bounded: this read happens AFTER a successful 201, inside the worker's job
 * lock. An unbounded read there can hang the worker exactly like an unbounded
 * publish, so it gets its own short ceiling.
 */
export async function verifyLinkedInPost(
  postUrn: string,
  accessToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ verified: boolean; status?: number }> {
  try {
    const encoded = encodeURIComponent(postUrn);
    const res = await fetchWithHardTimeout(
      fetchFn,
      `${LINKEDIN_POSTS_ENDPOINT}/${encoded}`,
      {
        method: "GET",
        headers: buildLinkedInHeaders(accessToken),
      },
      DEFAULT_VERIFY_TIMEOUT_MS,
    );
    if (res.status === 200) return { verified: true, status: 200 };
    // 403/404 on read often means the token lacks read scope — not a publish failure.
    return { verified: false, status: res.status };
  } catch {
    return { verified: false };
  }
}
