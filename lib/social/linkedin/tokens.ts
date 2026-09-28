/**
 * Single server-side LinkedIn token service.
 *
 * Load encrypted credentials -> refresh when inside the expiry safety window
 * -> rotate stored token data safely -> return a valid access token.
 *
 * Guarantees:
 * - never refreshes on every request (5-minute safety window)
 * - in-flight refreshes for the same account are coalesced (no refresh race)
 * - secrets are never logged
 */
import { decryptSecret, encryptSecret } from "@/lib/security/encryption";
import { refreshLinkedInToken } from "@/lib/social/oauth/linkedin";
import { TOKEN_EXPIRY_SAFETY_WINDOW_MS } from "@/lib/social/linkedin/client";
import type { ISocialAccount } from "@/lib/types";

export interface TokenServiceResult {
  accessToken: string;
  refreshed: boolean;
  expiresAt?: Date;
}

export class LinkedInTokenError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.name = "LinkedInTokenError";
    this.code = code;
    this.retryable = retryable;
  }
}

// Coalesce concurrent refreshes per account id so N parallel publish
// attempts trigger at most one upstream refresh.
const inflightRefreshes = new Map<string, Promise<TokenServiceResult>>();

function needsRefresh(account: ISocialAccount, now: number): boolean {
  if (!account.tokenExpiresAt) return false;
  const expires = new Date(account.tokenExpiresAt).getTime();
  if (Number.isNaN(expires)) return false;
  return expires - now <= TOKEN_EXPIRY_SAFETY_WINDOW_MS;
}

function isExpired(account: ISocialAccount, now: number): boolean {
  if (!account.tokenExpiresAt) return false;
  const expires = new Date(account.tokenExpiresAt).getTime();
  if (Number.isNaN(expires)) return false;
  return expires <= now;
}

export async function getValidLinkedInAccessToken(
  store: {
    updateSocialAccount?: (workspaceId: string, id: string, update: Partial<ISocialAccount>) => Promise<ISocialAccount>;
  },
  workspaceId: string,
  account: ISocialAccount,
  opts?: { fetchFn?: typeof fetch; now?: number },
): Promise<TokenServiceResult> {
  const now = opts?.now ?? Date.now();

  if (!account.encryptedAccessToken) {
    throw new LinkedInTokenError("MISSING_TOKEN", "LinkedIn needs to be reconnected.", false);
  }

  let accessToken: string;
  try {
    accessToken = decryptSecret(account.encryptedAccessToken);
  } catch {
    throw new LinkedInTokenError(
      "AUTH_DECRYPTION_FAILED",
      "LinkedIn credentials could not be read. Please reconnect LinkedIn.",
      false,
    );
  }

  // Hard-expired without a refresh token: caller must surface reconnect UX.
  if (isExpired(account, now) && !account.encryptedRefreshToken) {
    throw new LinkedInTokenError("TOKEN_EXPIRED", "LinkedIn needs to be reconnected.", false);
  }

  // Fresh enough: return immediately without a refresh round-trip.
  if (!needsRefresh(account, now)) {
    return { accessToken, refreshed: false, expiresAt: account.tokenExpiresAt };
  }

  if (!account.encryptedRefreshToken) {
    // Close to expiry but no refresh token available — use current token once.
    return { accessToken, refreshed: false, expiresAt: account.tokenExpiresAt };
  }

  const key = account._id || `${workspaceId}:${account.accountId}`;
  const existing = inflightRefreshes.get(key);
  if (existing) return existing;

  const refreshPromise = (async (): Promise<TokenServiceResult> => {
    let refreshToken: string;
    try {
      refreshToken = decryptSecret(account.encryptedRefreshToken as string);
    } catch {
      throw new LinkedInTokenError(
        "AUTH_DECRYPTION_FAILED",
        "LinkedIn credentials could not be read. Please reconnect LinkedIn.",
        false,
      );
    }
    try {
      const res = await refreshLinkedInToken(refreshToken, opts?.fetchFn);
      const newAccess = res.access_token;
      const expiresAt = new Date(Date.now() + res.expires_in * 1000);
      const patch: Partial<ISocialAccount> = {
        encryptedAccessToken: encryptSecret(newAccess),
        tokenExpiresAt: expiresAt,
        status: "connected",
      };
      if (res.refresh_token) {
        patch.encryptedRefreshToken = encryptSecret(res.refresh_token);
      }
      if (account._id && store.updateSocialAccount) {
        try {
          await store.updateSocialAccount(workspaceId, account._id, patch);
        } catch {
          // Rotation persistence is best-effort; the fresh token is still usable.
        }
      }
      // Mutate the caller's copy so retries in the same tick reuse the token.
      account.encryptedAccessToken = patch.encryptedAccessToken;
      if (patch.encryptedRefreshToken) account.encryptedRefreshToken = patch.encryptedRefreshToken;
      account.tokenExpiresAt = expiresAt;
      return { accessToken: newAccess, refreshed: true, expiresAt };
    } catch {
      // A failed refresh that races a concurrent request is transient.
      throw new LinkedInTokenError(
        "TOKEN_REFRESH_FAILED",
        "LinkedIn is temporarily unavailable. We'll retry.",
        true,
      );
    } finally {
      inflightRefreshes.delete(key);
    }
  })();

  inflightRefreshes.set(key, refreshPromise);
  return refreshPromise;
}

/** Test-only hook to clear coalesced refresh state. */
export function __clearTokenRefreshState(): void {
  inflightRefreshes.clear();
}
