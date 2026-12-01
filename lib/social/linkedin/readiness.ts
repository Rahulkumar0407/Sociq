import type { ISocialAccount } from "@/lib/types";
import { resolveAuthorUrn } from "./identity";

export type LinkedInReadinessReason =
  | "not_linkedin"
  | "not_connected"
  | "missing_token"
  | "unreadable_token"
  | "token_expired"
  | "reconnect_unavailable"
  | "missing_w_member_social"
  | "missing_author_identity";

export interface LinkedInPublishingReadiness {
  ready: boolean;
  reasons: LinkedInReadinessReason[];
  hasToken: boolean;
  /** True only when the stored ciphertext was proven readable with the
   *  configured key. Null when the caller could not probe it. */
  tokenReadable: boolean | null;
  tokenExpired: boolean;
  canRefreshToken: boolean;
  scopeRecorded: boolean;
  authorUrnResolvable: boolean;
  reconnectAvailable: boolean;
}

type ReadinessAccount = Pick<
  ISocialAccount,
  | "platform"
  | "status"
  | "encryptedAccessToken"
  | "encryptedRefreshToken"
  | "tokenExpiresAt"
  | "scopes"
  | "accountId"
  | "username"
  | "metadata"
>;

/**
 * A connected token is not enough to call the publishing API. The recorded
 * OAuth scopes and a resolvable member identity are part of the capability.
 * Missing evidence is reported as not ready; it is never assumed.
 */
export function assessLinkedInPublishingReadiness(
  account: ReadinessAccount,
  options: { now?: number; oauthConfigured?: boolean; tokenReadable?: boolean } = {},
): LinkedInPublishingReadiness {
  const now = options.now ?? Date.now();
  const reconnectAvailable = Boolean(options.oauthConfigured);
  const hasToken = Boolean(account.encryptedAccessToken);
  // A stored ciphertext proves only that bytes exist. When the caller can prove
  // it decrypts under the configured key it passes `tokenReadable`; otherwise
  // the capability stays unknown (null) and is reported as such.
  const tokenReadable = hasToken ? (options.tokenReadable ?? null) : false;
  const expiresAt = account.tokenExpiresAt
    ? new Date(account.tokenExpiresAt).getTime()
    : null;
  const tokenExpired =
    expiresAt !== null && !Number.isNaN(expiresAt) && expiresAt <= now;
  const canRefreshToken = Boolean(account.encryptedRefreshToken) && reconnectAvailable;
  // Normalize defensively: rows written before the delimiter fix may hold a
  // single comma-joined element. The stored value is evidence of what LinkedIn
  // granted, so flattening it reports the real capability instead of forcing a
  // needless reconnect.
  const grantedScopes = Array.isArray(account.scopes)
    ? account.scopes
        .flatMap((scope) => String(scope ?? "").split(/[,\s]+/))
        .map((scope) => scope.trim())
        .filter(Boolean)
    : [];
  const scopeRecorded = grantedScopes.includes("w_member_social");

  let authorUrnResolvable = false;
  try {
    resolveAuthorUrn({
      accountId: account.accountId,
      username: account.username,
      metadata: account.metadata,
    });
    authorUrnResolvable = true;
  } catch {
    authorUrnResolvable = false;
  }

  const reasons: LinkedInReadinessReason[] = [];
  if (account.platform !== "linkedin") reasons.push("not_linkedin");
  if (account.status !== "connected") reasons.push("not_connected");
  if (!hasToken) reasons.push("missing_token");
  // A token that cannot be decrypted with this environment's key fails at
  // AUTH_DECRYPTION_FAILED before any request is sent. Reporting it as ready
  // invites a publish that is guaranteed to fail, so it is a blocking reason.
  if (hasToken && tokenReadable === false) reasons.push("unreadable_token");
  if (tokenExpired && !canRefreshToken) {
    reasons.push("token_expired");
    if (!reconnectAvailable) reasons.push("reconnect_unavailable");
  }
  if (!scopeRecorded) reasons.push("missing_w_member_social");
  if (!authorUrnResolvable) reasons.push("missing_author_identity");

  return {
    ready: reasons.length === 0,
    reasons,
    hasToken,
    tokenReadable,
    tokenExpired,
    canRefreshToken,
    scopeRecorded,
    authorUrnResolvable,
    reconnectAvailable,
  };
}
