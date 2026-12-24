import {
  hasUsableUserLLMCredentials,
  requireUsableUserLLMCredentials,
  type UserLLMCredentials,
} from "@/lib/security/userLlmCredentials";
import { validateUserLLMApiKey } from "@/lib/security/llmCredentialProviders";

/**
 * Transient, browser-supplied LLM credentials.
 *
 * The dashboard stores the user's Groq/Gemini keys ONLY in the browser
 * (localStorage — see lib/client/localLlmKeys.ts). When the user starts a
 * generation from their browser, the client sends the keys for that single
 * request in the `x-sociq-local-llm-keys` header (base64url JSON). The server
 * uses them for that request only: they are never persisted, logged, or
 * written anywhere. Requests without the header (cron / background) fall
 * back to the legacy server-stored credentials, if any still exist.
 */

export const TRANSIENT_KEYS_HEADER = "x-sociq-local-llm-keys";

function decodeTransientHeader(value: string): string | null {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** Reads (and validates) transient browser-supplied keys from a request. */
export function getTransientUserLLMCredentials(request: Request): UserLLMCredentials {
  const header = request.headers.get(TRANSIENT_KEYS_HEADER);
  if (!header) return {};
  const json = decodeTransientHeader(header);
  if (!json) return {};
  try {
    const parsed = JSON.parse(json) as { groqApiKey?: unknown; geminiApiKey?: unknown };
    const credentials: UserLLMCredentials = {};
    const groq = validateUserLLMApiKey(parsed.groqApiKey);
    const gemini = validateUserLLMApiKey(parsed.geminiApiKey);
    if (groq) credentials.groqApiKey = groq;
    if (gemini) credentials.geminiApiKey = gemini;
    return credentials;
  } catch {
    return {};
  }
}

/**
 * Resolves credentials for an interactive (browser-started) request:
 * transient browser keys first, then the legacy server-stored fallback.
 * Throws AIProviderRequiredError when neither source has a usable key.
 */
export async function resolveRequestUserLLMCredentials(
  request: Request,
  userId: string,
  workspaceId: string,
): Promise<UserLLMCredentials> {
  const transient = getTransientUserLLMCredentials(request);
  if (hasUsableUserLLMCredentials(transient)) return transient;
  return requireUsableUserLLMCredentials(userId, workspaceId);
}
