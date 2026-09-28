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

    // State machine check
    assertValidTransition(existing.status, "user_published");

    const now = new Date();
    const updated = await store.updatePublication(workspaceId, id, {
      status: "user_published",
      publishedAt: now,
      userPublishedAt: now,
    });

    // Cancel the pending job. This route is ALSO the human resolution path for
    // a publication parked in `reconciling` ("I published this myself"), so
    // leaving a queued publish job behind would let the worker re-send it and
    // create the duplicate the user just avoided by publishing manually. The
    // cancel route already did this; confirm-published did not.
    try {
      await store.cancelAutomationJobsForPublication(workspaceId, id);
    } catch (err) {
      console.error(
        `[confirm-published] publication ${id} confirmed but its jobs could not be cancelled:`,
        err,
      );
    }

    // Log publication confirmation activity
    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: now,
      event: "publication_confirmed",
      postId: updated._id,
      metadata: {
        publicationId: updated._id,
        platform: updated.platform,
        userPublishedAt: updated.userPublishedAt,
        deliveryMode: updated.deliveryMode,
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
