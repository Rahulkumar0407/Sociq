import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { canManageVoiceProfile } from "@/lib/content/voiceProfile";
import { ensureStore } from "@/lib/db/connect";
import { VoiceProfileSchemaUnavailableError } from "@/lib/db/backend";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { workspace, membership, user } = await getAuthenticatedContext();
    if (!canManageVoiceProfile(membership.role)) {
      return forbiddenResponse("Editor access is required to approve voice examples.");
    }
    const { id } = await params;
    if (!id) return Response.json({ success: false, error: "Voice example id is required." }, { status: 400 });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }
    if (
      !body ||
      typeof body !== "object" ||
      !("approvalStatus" in body) ||
      !["pending", "approved"].includes(String(body.approvalStatus))
    ) {
      return Response.json(
        { success: false, error: "approvalStatus must be 'pending' or 'approved'." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();
    const example = await store.updateVoiceExample(workspace._id!, id, {
      approvalStatus: body.approvalStatus as "pending" | "approved",
      approvedBy: body.approvalStatus === "approved" ? user._id : undefined,
    });
    return Response.json({ success: true, example });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      return Response.json({ success: false, error: error.message }, { status: 503 });
    }
    const message = error instanceof Error ? error.message : "Could not update voice example.";
    const status = /not found/i.test(message) ? 404 : /at most 5/i.test(message) ? 409 : 500;
    return Response.json({ success: false, error: message }, { status });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManageVoiceProfile(membership.role)) {
      return forbiddenResponse("Editor access is required to delete voice examples.");
    }
    const { id } = await params;
    if (!id) return Response.json({ success: false, error: "Voice example id is required." }, { status: 400 });
    const store = await ensureStore();
    await store.init();
    await store.deleteVoiceExample(workspace._id!, id);
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      return Response.json({ success: false, error: error.message }, { status: 503 });
    }
    return Response.json(
      { success: false, error: error instanceof Error ? error.message : "Could not delete voice example." },
      { status: 500 },
    );
  }
}
