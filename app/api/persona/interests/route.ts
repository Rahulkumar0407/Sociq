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

export async function GET() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    const interests = await store.listInterests(workspaceId);
    return Response.json({ success: true, interests });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can add interests.");
    }
    const workspaceId = workspace._id!;

    let body: { keyword?: string; sourceType?: string };
    try {
      body = (await req.json()) as { keyword?: string; sourceType?: string };
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    const keyword = body?.keyword?.trim();
    if (!keyword || keyword.length === 0) {
      return Response.json(
        { success: false, error: "Keyword is required." },
        { status: 400 },
      );
    }

    if (keyword.length > 80) {
      return Response.json(
        { success: false, error: "Keyword must be 80 characters or fewer." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    try {
      const interest = await store.addInterest(
        workspaceId,
        keyword,
        body.sourceType || "all",
      );
      return Response.json({ success: true, interest });
    } catch (err) {
      const msg = (err as Error)?.message || "Failed to add interest.";
      const isDuplicate = msg.toLowerCase().includes("already exists") || msg.toLowerCase().includes("duplicate");
      return Response.json(
        { success: false, error: isDuplicate ? "This keyword is already in your interests." : msg },
        { status: isDuplicate ? 409 : 400 },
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
