import { randomUUID, randomBytes, createHash } from "crypto";
import { encryptSecret, decryptSecret } from "@/lib/security/encryption";

export interface OAuthStatePayload {
  workspaceId: string;
  userId: string;
  platform: string;
  timestamp: number;
  nonce: string;
  redirectTo?: string;
  codeVerifier?: string;
  redirectUri?: string;
  browserFingerprint?: string;
}

const STATE_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Generates an RFC 7636 compliant PKCE code_verifier and S256 code_challenge.
 */
export function generatePkce(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { codeVerifier, codeChallenge };
}

/**
 * Creates an encrypted, tamper-proof state token for OAuth flows.
 */
export function createOAuthState(
  workspaceId: string,
  userId: string,
  platform: string,
  redirectTo?: string,
  codeVerifier?: string,
  redirectUri?: string,
  browserFingerprint?: string,
): string {
  const payload: OAuthStatePayload = {
    workspaceId,
    userId,
    platform,
    timestamp: Date.now(),
    nonce: randomUUID(),
    redirectTo,
    codeVerifier,
    redirectUri,
    browserFingerprint,
  };

  const jsonStr = JSON.stringify(payload);
  return encryptSecret(jsonStr);
}

// In-memory set of consumed nonces to prevent replay attacks
const consumedNonces = new Set<string>();

/**
 * Validates and decodes an OAuth state token.
 * Returns the decoded payload if valid and unexpired, or null if invalid/tampered/expired.
 */
export function verifyOAuthState(state: string): OAuthStatePayload | null {
  try {
    const decrypted = decryptSecret(state);
    const payload: OAuthStatePayload = JSON.parse(decrypted);

    if (!payload.workspaceId || !payload.userId || !payload.platform || !payload.timestamp) {
      return null;
    }

    // Check expiration
    if (Date.now() - payload.timestamp > STATE_MAX_AGE_MS) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Atomically verifies and consumes an OAuth state token.
 * Rejects expired, tampered, or already-consumed states (anti-replay).
 */
export function verifyAndConsumeOAuthState(state: string): OAuthStatePayload | null {
  const payload = verifyOAuthState(state);
  if (!payload) return null;

  if (payload.nonce) {
    if (consumedNonces.has(payload.nonce)) {
      return null; // State already consumed
    }
    consumedNonces.add(payload.nonce);
    const timer = setTimeout(() => {
      consumedNonces.delete(payload.nonce);
    }, STATE_MAX_AGE_MS);
    // Never keep a worker/CLI alive just for nonce cleanup.
    if (typeof timer === "object" && typeof (timer as { unref?: () => void }).unref === "function") {
      (timer as { unref: () => void }).unref();
    }
  }

  return payload;
}
