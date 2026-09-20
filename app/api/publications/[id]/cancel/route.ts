import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { assertValidTransition } from "@/lib/publication/lifecycle";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await segmentData.params;
    if (!id) {
      return Response.json(
        { success: false, error: "Publication ID is required." },
        { status: 400 },
      );
    }

    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    const existing = await store.getPublicationById(workspaceId, id);
    if (!existing) {
      return Response.json(
        { success: false, error: "Publication not found in active workspace." },
        { status: 404 },
      );
    }

    // Idempotency: If already cancelled, return existing publication safely
    if (existing.status === "cancelled") {
      return Response.json({ success: true, publication: existing });
    }

    assertValidTransition(existing.status, "cancelled");

    const now = new Date();
    const updated = await store.updatePublication(workspaceId, id, {
      status: "cancelled",
      cancelledAt: now,
    });

    // Cancel any active publish or reminder automation jobs for this publication (Requirement 20)
    await store.cancelAutomationJobsForPublication(workspaceId, id).catch((err) => {
      console.warn(`[cancel/route] Failed to cancel automation jobs for pub ${id}:`, err);
    });

    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: now,
      event: "publication_cancelled",
      postId: updated._id,
      metadata: {
        publicationId: updated._id,
        platform: updated.platform,
        cancelledAt: updated.cancelledAt,
      },
    });

    return Response.json({ success: true, publication: updated });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 400 },
    );
  }
}
