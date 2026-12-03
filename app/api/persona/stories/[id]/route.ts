import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { validateStoryInput } from "@/lib/content/stories";
import { canManagePublications } from "@/lib/publication/permissions";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can update stories.");
    }
    const workspaceId = workspace._id!;
    const { id } = await params;
    if (!id) {
      return Response.json(
        { success: false, error: "Story id is required." },
        { status: 400 },
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    let input;
    try {
      input = validateStoryInput((body || {}) as Record<string, unknown>);
    } catch (err) {
      return Response.json(
        { success: false, error: (err as Error).message },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    try {
      const story = await store.updateStory(workspaceId, id, input);
      return Response.json({ success: true, story });
    } catch (err) {
      const msg = (err as Error)?.message || "Failed to update story.";
      const notFound = msg.toLowerCase().includes("not found");
      return Response.json(
        { success: false, error: notFound ? "Story not found." : msg },
        { status: notFound ? 404 : 400 },
      );
    }
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can delete stories.");
    }
    const workspaceId = workspace._id!;
    const { id } = await params;
    if (!id) {
      return Response.json(
        { success: false, error: "Story id is required." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    await store.deleteStory(workspaceId, id);
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
