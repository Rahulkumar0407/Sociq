import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { getServerSupabaseClient } from "@/lib/supabase/server";
import {
  isUserLLMProvider,
  testLLMProviderConnection,
  validateUserLLMApiKey,
} from "@/lib/security/llmCredentialProviders";
import {
  encryptUserLLMApiKey,
  loadUserLLMCredentials,
} from "@/lib/security/userLlmCredentials";

export const dynamic = "force-dynamic";

const WRITABLE_WORKSPACE_ROLES = new Set(["owner", "admin", "editor"]);
const MASKED_API_KEY = "••••••••";

type CredentialRequest = {
  workspaceId?: unknown;
  provider?: unknown;
  apiKey?: unknown;
};

function responseError(message: string, status = 400): Response {
  return Response.json({ success: false, error: message }, { status });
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
    const supabase = await getServerSupabaseClient();
    const { data, error } = await supabase
      .from("user_llm_credentials")
      .select("provider")
      .eq("user_id", context.user._id!)
      .eq("workspace_id", context.workspace._id!);

    if (error) return responseError("Unable to load credential status.", 500);

    const providers = new Set((data ?? []).map((row) => row.provider));
    return Response.json(
      {
        success: true,
        credentials: {
          groq: {
            configured: providers.has("groq"),
            maskedApiKey: providers.has("groq") ? MASKED_API_KEY : null,
          },
          gemini: {
            configured: providers.has("gemini"),
            maskedApiKey: providers.has("gemini") ? MASKED_API_KEY : null,
          },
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

    const encryptedApiKey = encryptUserLLMApiKey(apiKey);
    const supabase = await getServerSupabaseClient();
    const { error } = await supabase.from("user_llm_credentials").upsert(
      {
        user_id: context.user._id!,
        workspace_id: context.workspace._id!,
        provider: body.provider,
        encrypted_api_key: encryptedApiKey,
      },
      { onConflict: "user_id,workspace_id,provider" },
    );

    if (error) return responseError("Unable to save this credential.", 500);
    return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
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

    const supabase = await getServerSupabaseClient();
    const { error } = await supabase
      .from("user_llm_credentials")
      .delete()
      .eq("user_id", context.user._id!)
      .eq("workspace_id", context.workspace._id!)
      .eq("provider", body.provider);

    if (error) return responseError("Unable to remove this credential.", 500);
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

    const requestedWorkspaceId = getWorkspaceId(body.workspaceId);
    if (requestedWorkspaceId === null) {
      return responseError("Invalid workspace.", 400);
    }

    const context = await getAuthenticatedContext(requestedWorkspaceId);
    if (!canManageCredentials(context.membership.role)) return workspaceDenied();

    const credentials = await loadUserLLMCredentials(
      context.user._id!,
      context.workspace._id!,
    );
    const apiKey =
      body.provider === "groq"
        ? credentials.groqApiKey
        : credentials.geminiApiKey;
    if (!apiKey) return responseError("Save a key before testing the connection.");

    const result = await testLLMProviderConnection(body.provider, apiKey);
    if (!result.success) {
      return responseError(result.error || "Connection test failed.", 502);
    }
    return Response.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return responseError("Unable to test this connection.", 500);
  }
}
