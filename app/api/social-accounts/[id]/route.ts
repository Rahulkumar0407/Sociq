import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { canManagePublications } from "@/lib/publication/permissions";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PATCH(req: Request, { params }: RouteParams) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can update social accounts.");
    }
    const workspaceId = workspace._id!;
    const { id } = await params;

    let body: {
      displayName?: string;
      accountHandle?: string;
      avatarUrl?: string;
      isActive?: boolean;
      status?: "connected" | "disconnected" | "expired" | "error";
      publishingSupported?: boolean;
    };

    try {
      body = await req.json();
    } catch {
      return Response.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }

    const store = await ensureStore();
    await store.init();

    if (body.isActive === true) {
      await store.setActiveSocialAccount(workspaceId, id);
    }

    const updated = await store.updateSocialAccount(workspaceId, id, body);
    const sanitizedUpdated = { ...((updated ?? {}) as unknown as Record<string, unknown>) };
    delete sanitizedUpdated.encryptedAccessToken;
    delete sanitizedUpdated.encryptedRefreshToken;
    return Response.json({ success: true, account: sanitizedUpdated });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: Request, { params }: RouteParams) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can disconnect social accounts.");
    }
    const workspaceId = workspace._id!;
    const { id } = await params;

    const store = await ensureStore();
    await store.init();

    await store.deleteSocialAccount(workspaceId, id);
    return Response.json({ success: true, message: "Account disconnected." });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
