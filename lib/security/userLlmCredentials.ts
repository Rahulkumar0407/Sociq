import { decryptSecret, encryptSecret } from "@/lib/security/encryption";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import type { UserLLMProvider } from "@/lib/security/llmCredentialProviders";
import { AIProviderRequiredError } from "@/lib/llm/errors";

export interface UserLLMCredentials {
  groqApiKey?: string;
  geminiApiKey?: string;
}

const WRITABLE_WORKSPACE_ROLES = new Set(["owner", "admin", "editor"]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("User LLM credentials are only available on the server.");
  }
}

function assertEncryptionConfigured(): void {
  if (
    process.env.NODE_ENV === "production" &&
    !(
      process.env.SOCIQ_ENCRYPTION_KEY?.trim() ||
      process.env.SECRET_KEY?.trim()
    )
  ) {
    throw new Error(
      "LLM credential encryption is not configured for this deployment.",
    );
  }
}

export function encryptUserLLMApiKey(apiKey: string): string {
  assertServerOnly();
  assertEncryptionConfigured();
  return encryptSecret(apiKey);
}

export function decryptUserLLMApiKey(ciphertext: string): string {
  assertServerOnly();
  assertEncryptionConfigured();
  return decryptSecret(ciphertext);
}

/**
 * Loads only credentials owned by this user and workspace. The service client
 * is used because generation can run outside a request; membership is checked
 * explicitly before reading, in addition to the user/workspace query filters.
 */
export async function loadUserLLMCredentials(
  userId: string,
  workspaceId: string,
): Promise<UserLLMCredentials> {
  assertServerOnly();
  assertEncryptionConfigured();

  if (!UUID_PATTERN.test(userId) || !UUID_PATTERN.test(workspaceId)) {
    throw new Error("A valid user and workspace are required.");
  }

  const supabase = getServiceSupabaseClient();
  const { data: membership, error: membershipError } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("user_id", userId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (membershipError) {
    throw new Error("Unable to verify workspace access for LLM credentials.");
  }
  if (!membership || !WRITABLE_WORKSPACE_ROLES.has(membership.role)) {
    throw new Error("User does not have writing access to this workspace.");
  }

  const { data: credentials, error } = await supabase
    .from("user_llm_credentials")
    .select("provider, encrypted_api_key")
    .eq("user_id", userId)
    .eq("workspace_id", workspaceId);

  if (error) {
    throw new Error("Unable to load user LLM credentials.");
  }

  const loaded: UserLLMCredentials = {};
  for (const credential of credentials ?? []) {
    const provider = credential.provider as UserLLMProvider;
    try {
      const apiKey = decryptUserLLMApiKey(credential.encrypted_api_key);
      if (provider === "groq") loaded.groqApiKey = apiKey;
      if (provider === "gemini") loaded.geminiApiKey = apiKey;
    } catch {
      throw new Error("A stored LLM credential cannot be decrypted.");
    }
  }

  return loaded;
}

export function hasUsableUserLLMCredentials(
  credentials: UserLLMCredentials | null | undefined,
): boolean {
  return Boolean(credentials?.groqApiKey?.trim() || credentials?.geminiApiKey?.trim());
}

export async function resolveUsableUserLLMCredentials(
  userId: string,
  workspaceId: string,
): Promise<{
  usable: boolean;
  credentials: UserLLMCredentials;
  reason?: "missing" | "decryption_failed";
}> {
  try {
    const credentials = await loadUserLLMCredentials(userId, workspaceId);
    if (!hasUsableUserLLMCredentials(credentials)) {
      return { usable: false, credentials: {}, reason: "missing" };
    }
    return { usable: true, credentials };
  } catch (err) {
    const msg = (err as Error)?.message ?? "";
    if (/decrypt/i.test(msg)) {
      return { usable: false, credentials: {}, reason: "decryption_failed" };
    }
    throw err;
  }
}

export async function requireUsableUserLLMCredentials(
  userId: string,
  workspaceId: string,
): Promise<UserLLMCredentials> {
  const resolved = await resolveUsableUserLLMCredentials(userId, workspaceId);
  if (!resolved.usable) {
    throw new AIProviderRequiredError(
      resolved.reason === "decryption_failed"
        ? "Your saved AI provider API key could not be decrypted. Re-save your Groq or Gemini API key in Settings."
        : "Add a Groq or Gemini API key in Settings to use AI features.",
    );
  }
  return resolved.credentials;
}
