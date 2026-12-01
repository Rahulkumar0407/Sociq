import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { canManageVoiceProfile, validateVoiceExampleInput } from "@/lib/content/voiceProfile";
import { VoiceProfileSchemaUnavailableError } from "@/lib/db/backend";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const store = await ensureStore();
    await store.init();
    const examples = await store.listVoiceExamples(workspace._id!);
    return Response.json({ success: true, examples });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      return Response.json({ success: false, error: error.message }, { status: 503 });
    }
    return Response.json(
      { success: false, error: error instanceof Error ? error.message : "Could not load voice examples." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManageVoiceProfile(membership.role)) {
      return forbiddenResponse("Editor access is required to manage voice examples.");
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }
    let input;
    try {
      input = validateVoiceExampleInput(body);
    } catch (error) {
      return Response.json(
        { success: false, error: error instanceof Error ? error.message : "Invalid voice example." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();
    if (!(await store.getPersona(workspace._id!))) {
      return Response.json(
        { success: false, error: "Save a persona before adding voice examples." },
        { status: 409 },
      );
    }
    const example = await store.createVoiceExample(workspace._id!, {
      ...input,
      workspaceId: workspace._id!,
      approvalStatus: "pending",
      source: "user_submitted",
    });
    return Response.json({ success: true, example }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      return Response.json({ success: false, error: error.message }, { status: 503 });
    }
    return Response.json(
      { success: false, error: error instanceof Error ? error.message : "Could not save voice example." },
      { status: 500 },
    );
  }
}
