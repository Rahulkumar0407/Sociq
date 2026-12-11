import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import {
  applyVoiceProfilePreferences,
  canManageVoiceProfile,
  extractVoiceProfile,
} from "@/lib/content/voiceProfile";
import { ensureStore } from "@/lib/db/connect";
import { VoiceProfileSchemaUnavailableError } from "@/lib/db/backend";
import { AIProviderRequiredError } from "@/lib/llm/errors";
import { resolveRequestUserLLMCredentials } from "@/lib/security/transientUserLlmCredentials";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const store = await ensureStore();
    await store.init();
    const profile = await store.getVoiceProfile(workspace._id!);
    return Response.json({ success: true, profile });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof AIProviderRequiredError) {
      return Response.json(
        {
          success: false,
          code: "AI_PROVIDER_REQUIRED",
          errorCode: "AI_PROVIDER_REQUIRED",
          error: error.message,
        },
        { status: 422 },
      );
    }
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      return Response.json({ success: false, error: error.message }, { status: 503 });
    }
    return Response.json(
      { success: false, error: error instanceof Error ? error.message : "Could not load voice profile." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const { user, workspace, membership } = await getAuthenticatedContext();
    if (!canManageVoiceProfile(membership.role)) {
      return forbiddenResponse("Editor access is required to generate a voice profile.");
    }
    await resolveRequestUserLLMCredentials(request, user._id!, workspace._id!);
    const store = await ensureStore();
    await store.init();
    if (!(await store.getPersona(workspace._id!))) {
      return Response.json(
        { success: false, error: "Save a persona before generating its voice profile." },
        { status: 409 },
      );
    }
    const examples = await store.listVoiceExamples(workspace._id!);
    const profile = extractVoiceProfile(workspace._id!, examples);
    const saved = await store.saveVoiceProfile(workspace._id!, profile);
    return Response.json({ success: true, profile: saved });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof AIProviderRequiredError) {
      return Response.json(
        {
          success: false,
          code: "AI_PROVIDER_REQUIRED",
          errorCode: "AI_PROVIDER_REQUIRED",
          error: error.message,
        },
        { status: 422 },
      );
    }
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      return Response.json({ success: false, error: error.message }, { status: 503 });
    }
    const message = error instanceof Error ? error.message : "Could not generate voice profile.";
    return Response.json(
      { success: false, error: message },
      { status: /3–5 explicitly approved/.test(message) ? 400 : 500 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManageVoiceProfile(membership.role)) {
      return forbiddenResponse("Editor access is required to maintain voice preferences.");
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    const store = await ensureStore();
    await store.init();
    const existing = await store.getVoiceProfile(workspace._id!);
    if (!existing) {
      return Response.json(
        { success: false, error: "Generate a voice profile before editing its preferences." },
        { status: 404 },
      );
    }
    const updated = await store.saveVoiceProfile(workspace._id!, {
      ...existing,
      profile: applyVoiceProfilePreferences(existing.profile, body),
    });
    return Response.json({ success: true, profile: updated });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof AIProviderRequiredError) {
      return Response.json(
        {
          success: false,
          code: "AI_PROVIDER_REQUIRED",
          errorCode: "AI_PROVIDER_REQUIRED",
          error: error.message,
        },
        { status: 422 },
      );
    }
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      return Response.json({ success: false, error: error.message }, { status: 503 });
    }
    const message = error instanceof Error ? error.message : "Could not update voice preferences.";
    const status = /unsupported value|must contain|must be an object/i.test(message) ? 400 : 500;
    return Response.json({ success: false, error: message }, { status });
  }
}

export async function DELETE() {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManageVoiceProfile(membership.role)) {
      return forbiddenResponse("Editor access is required to delete a voice profile.");
    }
    const store = await ensureStore();
    await store.init();
    await store.deleteVoiceProfile(workspace._id!);
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof AIProviderRequiredError) {
      return Response.json(
        {
          success: false,
          code: "AI_PROVIDER_REQUIRED",
          errorCode: "AI_PROVIDER_REQUIRED",
          error: error.message,
        },
        { status: 422 },
      );
    }
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      return Response.json({ success: false, error: error.message }, { status: 503 });
    }
    return Response.json(
      { success: false, error: error instanceof Error ? error.message : "Could not delete voice profile." },
      { status: 500 },
    );
  }
}
