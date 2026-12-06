import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import {
  isUserLLMProvider,
  testLLMProviderConnection,
  validateUserLLMApiKey,
  type UserLLMProvider,
} from "@/lib/security/llmCredentialProviders";
import {
  decryptUserLLMApiKey,
  encryptUserLLMApiKey,
  loadUserLLMCredentials,
} from "@/lib/security/userLlmCredentials";

export const dynamic = "force-dynamic";

const WRITABLE_WORKSPACE_ROLES = new Set(["owner", "admin", "editor"]);
const MASKED_API_KEY = "••••••••";

type CredentialErrorCode =
  | "INVALID_API_KEY"
  | "UNREADABLE_KEY"
  | "RATE_LIMITED"
  | "PROVIDER_UNREACHABLE";

type ProviderVerificationRecord = {
  updatedAt: string | null;
  valid: boolean;
  errorCode: CredentialErrorCode | null;
  lastVerifiedAt: string | null;
  rateLimited: boolean;
};

// Server-side in-memory verification cache keyed by user:workspace:provider.
// Avoids making live LLM calls on every dashboard GET while still reflecting
// explicit user-triggered connection checks and clearing on PUT/DELETE.
const verificationCache = new Map<string, ProviderVerificationRecord>();

function cacheKey(
  userId: string,
  workspaceId: string,
  provider: UserLLMProvider,
): string {
  return `${userId}:${workspaceId}:${provider}`;
}

export type ProviderReadinessInfo = {
  configured: boolean;
  valid: boolean;
  errorCode: CredentialErrorCode | null;
  lastVerifiedAt: string | null;
  maskedHint: string | null;
  maskedApiKey: string | null;
};

type CredentialRequest = {
  workspaceId?: unknown;
  provider?: unknown;
  apiKey?: unknown;
  validate?: unknown;
};

function responseError(
  message: string,
  status = 400,
  extra?: Record<string, unknown>,
): Response {
  return Response.json(
    { success: false, error: message, ...(extra ?? {}) },
    { status },
  );
}

function getWorkspaceId(value: unknown): string | undefined | null {
  if (value === undefined) return undefined;
  if (
    typeof value !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  ) {
    return null;
  }
  return value;
}

async function readJson(request: Request): Promise<CredentialRequest | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as CredentialRequest)
      : null;
  } catch {
    return null;
  }
}

function canManageCredentials(role: string | undefined): boolean {
  return role !== undefined && WRITABLE_WORKSPACE_ROLES.has(role);
}

function workspaceDenied(): Response {
  return forbiddenResponse(
    "You do not have permission to manage writing credentials in this workspace.",
  );
}

function formatMaskedHint(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length >= 8) {
    return `••••${trimmed.slice(-4)}`;
  }
  return MASKED_API_KEY;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const requestedWorkspaceId = getWorkspaceId(
      url.searchParams.get("workspaceId") ?? undefined,
    );
    if (requestedWorkspaceId === null) {
      return responseError("Invalid workspace.", 400);
    }

    const context = await getAuthenticatedContext(requestedWorkspaceId);
    const userId = context.user._id!;
    const workspaceId = context.workspace._id!;
    // Migration 0024 deliberately revokes ALL browser/authenticated privileges
    // on user_llm_credentials (service-role only). Authorization is enforced
    // above via getAuthenticatedContext; the read itself must use the service
    // client or PostgREST returns 403 permission denied.
    const supabase = getServiceSupabaseClient();
    const { data, error } = await supabase
      .from("user_llm_credentials")
      .select("provider, encrypted_api_key, updated_at")
      .eq("user_id", userId)
      .eq("workspace_id", workspaceId);

    if (error) {
      console.error("[llm-credentials GET] load failed:", error.message ?? error);
      return responseError("Unable to load credential status.", 500);
    }

    const rowsByProvider = new Map<
      UserLLMProvider,
      { encrypted_api_key: string; updated_at: string | null }
    >();
    for (const row of data ?? []) {
      if (isUserLLMProvider(row.provider)) {
        rowsByProvider.set(row.provider, {
          encrypted_api_key: row.encrypted_api_key,
          updated_at: row.updated_at ?? null,
        });
      }
    }

    const rateLimitedProviders = new Set<UserLLMProvider>();

    const buildProviderInfo = (provider: UserLLMProvider): ProviderReadinessInfo => {
      const row = rowsByProvider.get(provider);
      if (!row) {
        return {
          configured: false,
          valid: false,
          errorCode: null,
          lastVerifiedAt: null,
          maskedHint: null,
          maskedApiKey: null,
        };
      }

      let decryptedKey: string;
      try {
        decryptedKey = decryptUserLLMApiKey(row.encrypted_api_key);
      } catch {
        return {
          configured: true,
          valid: false,
          errorCode: "UNREADABLE_KEY",
          lastVerifiedAt: null,
          maskedHint: null,
          maskedApiKey: null,
        };
      }

      const maskedHint = formatMaskedHint(decryptedKey);
      const cached = verificationCache.get(cacheKey(userId, workspaceId, provider));
      const cacheMatchesRow =
        cached !== undefined && cached.updatedAt === row.updated_at;

      if (cacheMatchesRow && cached.rateLimited) {
        rateLimitedProviders.add(provider);
      }

      return {
        configured: true,
        valid: cacheMatchesRow ? cached.valid : true,
        errorCode: cacheMatchesRow ? cached.errorCode : null,
        lastVerifiedAt: cacheMatchesRow ? cached.lastVerifiedAt : null,
        maskedHint,
        maskedApiKey: maskedHint,
      };
    };

    const groq = buildProviderInfo("groq");
    const gemini = buildProviderInfo("gemini");

    const hasUsableProvider =
      (groq.configured && groq.valid) || (gemini.configured && gemini.valid);
    const hasInvalidOrUnreadableProvider =
      (groq.configured && !groq.valid) || (gemini.configured && !gemini.valid);
    const isRateLimited = rateLimitedProviders.size > 0;

    return Response.json(
      {
        success: true,
        hasUsableProvider,
        hasInvalidOrUnreadableProvider,
        isRateLimited,
        credentials: {
          groq,
          gemini,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return responseError("Unable to load credential status.", 500);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await readJson(request);
    if (!body) return responseError("Invalid JSON payload.");
    if (!isUserLLMProvider(body.provider)) {
      return responseError("Choose Groq or Gemini.");
    }
    const apiKey = validateUserLLMApiKey(body.apiKey);
    if (!apiKey) return responseError("Enter a valid API key.");

    const requestedWorkspaceId = getWorkspaceId(body.workspaceId);
    if (requestedWorkspaceId === null) {
      return responseError("Invalid workspace.", 400);
    }

    const context = await getAuthenticatedContext(requestedWorkspaceId);
    if (!canManageCredentials(context.membership.role)) return workspaceDenied();

    const userId = context.user._id!;
    const workspaceId = context.workspace._id!;
    const encryptedApiKey = encryptUserLLMApiKey(apiKey);
    const supabase = getServiceSupabaseClient();
    const { error } = await supabase.from("user_llm_credentials").upsert(
      {
        user_id: userId,
        workspace_id: workspaceId,
        provider: body.provider,
        encrypted_api_key: encryptedApiKey,
      },
      { onConflict: "user_id,workspace_id,provider" },
    );

    if (error) {
      console.error("[llm-credentials PUT] upsert failed:", error.message ?? error);
      return responseError("Unable to save this credential.", 500);
    }

    verificationCache.delete(cacheKey(userId, workspaceId, body.provider));
    // Clear durable AI provider blocker on successful credential save.
    try {
      const { ensureStore } = await import("@/lib/db/connect");
      const store = await ensureStore();
      await store.init();
      await store.setWorkspaceAutomationPreferences(workspaceId, {
        aiProviderBlocked: false,
        aiProviderBlockReason: undefined,
        aiProviderBlockUntil: null,
      });
    } catch {
      // best-effort
    }
    return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    console.error("[llm-credentials PUT] failed:", error);
    return responseError("Unable to save this credential.", 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await readJson(request);
    if (!body) return responseError("Invalid JSON payload.");
    if (!isUserLLMProvider(body.provider)) {
      return responseError("Choose Groq or Gemini.");
    }

    const requestedWorkspaceId = getWorkspaceId(body.workspaceId);
    if (requestedWorkspaceId === null) {
      return responseError("Invalid workspace.", 400);
    }

    const context = await getAuthenticatedContext(requestedWorkspaceId);
    if (!canManageCredentials(context.membership.role)) return workspaceDenied();

    const userId = context.user._id!;
    const workspaceId = context.workspace._id!;
    const supabase = getServiceSupabaseClient();
    const { error } = await supabase
      .from("user_llm_credentials")
      .delete()
      .eq("user_id", userId)
      .eq("workspace_id", workspaceId)
      .eq("provider", body.provider);

    if (error) return responseError("Unable to remove this credential.", 500);

    verificationCache.delete(cacheKey(userId, workspaceId, body.provider));

    // If that was the workspace's last usable credential, raise the durable
    // AI blocker immediately (PUT clears it on save) so sweeps/UI reflect
    // reality without waiting for the next failed cycle.
    try {
      const { data: remaining } = await supabase
        .from("user_llm_credentials")
        .select("provider")
        .eq("user_id", userId)
        .eq("workspace_id", workspaceId);
      if (!remaining || remaining.length === 0) {
        const { ensureStore } = await import("@/lib/db/connect");
        const store = await ensureStore();
        await store.init();
        await store.updateAgentState(workspaceId, {
          aiProviderBlocked: true,
          aiProviderBlockReason: "AI_PROVIDER_REQUIRED",
        });
      }
    } catch {
      // best-effort
    }
    return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return responseError("Unable to remove this credential.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    if (!body) return responseError("Invalid JSON payload.");
    if (!isUserLLMProvider(body.provider)) {
      return responseError("Choose Groq or Gemini.");
    }
    if (body.validate === false) {
      return responseError("Validation was not requested.");
    }

    const requestedWorkspaceId = getWorkspaceId(body.workspaceId);
    if (requestedWorkspaceId === null) {
      return responseError("Invalid workspace.", 400);
    }

    const context = await getAuthenticatedContext(requestedWorkspaceId);
    if (!canManageCredentials(context.membership.role)) return workspaceDenied();

    const userId = context.user._id!;
    const workspaceId = context.workspace._id!;

    // Service client for the same reason as GET (0024: table is service-role
    // only; authorization already enforced above).
    const supabase = getServiceSupabaseClient();
    const { data: row } = await supabase
      .from("user_llm_credentials")
      .select("updated_at")
      .eq("user_id", userId)
      .eq("workspace_id", workspaceId)
      .eq("provider", body.provider)
      .maybeSingle();

    let apiKey: string | undefined;
    try {
      const credentials = await loadUserLLMCredentials(userId, workspaceId);
      apiKey =
        body.provider === "groq"
          ? credentials.groqApiKey
          : credentials.geminiApiKey;
    } catch {
      verificationCache.set(cacheKey(userId, workspaceId, body.provider), {
        updatedAt: row?.updated_at ?? null,
        valid: false,
        errorCode: "UNREADABLE_KEY",
        lastVerifiedAt: new Date().toISOString(),
        rateLimited: false,
      });
      return responseError(
        "Your saved API key could not be decrypted. Save a new key to continue.",
        422,
        { errorCode: "UNREADABLE_KEY" },
      );
    }

    if (!apiKey) return responseError("Save a key before testing the connection.");

    let observedStatus: number | null = null;
    const statusCapturingFetch: typeof fetch = async (input, init) => {
      const res = await fetch(input, init);
      observedStatus = res.status;
      return res;
    };

    const result = await testLLMProviderConnection(
      body.provider,
      apiKey,
      statusCapturingFetch,
    );
    const verifiedAt = new Date().toISOString();

    if (result.success) {
      verificationCache.set(cacheKey(userId, workspaceId, body.provider), {
        updatedAt: row?.updated_at ?? null,
        valid: true,
        errorCode: null,
        lastVerifiedAt: verifiedAt,
        rateLimited: false,
      });
      return Response.json(
        { success: true, lastVerifiedAt: verifiedAt },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (observedStatus === 429) {
      verificationCache.set(cacheKey(userId, workspaceId, body.provider), {
        updatedAt: row?.updated_at ?? null,
        valid: true,
        errorCode: "RATE_LIMITED",
        lastVerifiedAt: verifiedAt,
        rateLimited: true,
      });
      return responseError(
        "Provider rate limit reached. Your key is saved; try again shortly.",
        429,
        { errorCode: "RATE_LIMITED", isRateLimited: true },
      );
    }

    if (observedStatus === 401 || observedStatus === 403) {
      verificationCache.set(cacheKey(userId, workspaceId, body.provider), {
        updatedAt: row?.updated_at ?? null,
        valid: false,
        errorCode: "INVALID_API_KEY",
        lastVerifiedAt: verifiedAt,
        rateLimited: false,
      });
      return responseError(
        result.error || "The provider rejected this key. Check it with your provider.",
        502,
        { errorCode: "INVALID_API_KEY" },
      );
    }

    verificationCache.set(cacheKey(userId, workspaceId, body.provider), {
      updatedAt: row?.updated_at ?? null,
      valid: true,
      errorCode: "PROVIDER_UNREACHABLE",
      lastVerifiedAt: verifiedAt,
      rateLimited: false,
    });
    return responseError(
      result.error || "Connection test failed.",
      502,
      { errorCode: "PROVIDER_UNREACHABLE" },
    );
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return responseError("Unable to test this connection.", 500);
  }
}
