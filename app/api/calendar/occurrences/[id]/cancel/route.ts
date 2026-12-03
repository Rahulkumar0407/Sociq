import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { canManagePublications } from "@/lib/publication/permissions";
import { assertValidTransition } from "@/lib/publication/lifecycle";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  try {
    const { id: occurrenceId } = await segmentData.params;
    if (!occurrenceId?.trim()) {
      return Response.json(
        { success: false, error: "Occurrence ID is required." },
        { status: 400 },
      );
    }

    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Editor access is required to cancel scheduled items.");
    }
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    const occ = await store.getSlotOccurrenceById(workspaceId, occurrenceId);
    if (!occ) {
      return Response.json(
        { success: false, error: "Scheduled occurrence not found in active workspace." },
        { status: 404 },
      );
    }

    if (occ.status === "cancelled") {
      return Response.json({ success: true, occurrence: occ });
    }

    if (
      occ.status === "publishing" ||
      occ.status === "needs_reconciliation" ||
      occ.status === "needs_attention"
    ) {
      return Response.json(
        {
          success: false,
          error:
            "This item is currently publishing or awaiting external reconciliation and cannot be cancelled.",
          code:
            occ.status === "publishing" ? "PUBLISH_IN_PROGRESS" : "NEEDS_RECONCILIATION",
          status: occ.status,
        },
        { status: 409 },
      );
    }

    if (occ.status === "published") {
      return Response.json(
        {
          success: false,
          error: "Published items cannot be cancelled.",
          code: "ALREADY_PUBLISHED",
          status: occ.status,
        },
        { status: 409 },
      );
    }

    const linkedPub = occ.publicationId
      ? await store.getPublicationById(workspaceId, occ.publicationId)
      : null;

    if (linkedPub) {
      if (linkedPub.status === "publishing" || linkedPub.status === "reconciling") {
        return Response.json(
          {
            success: false,
            error:
              "Linked publication is currently dispatching or reconciling and cannot be cancelled.",
            code:
              linkedPub.status === "publishing"
                ? "PUBLISH_IN_PROGRESS"
                : "NEEDS_RECONCILIATION",
            status: linkedPub.status,
          },
          { status: 409 },
        );
      }
      if (
        ["published", "api_published", "user_published"].includes(linkedPub.status)
      ) {
        return Response.json(
          {
            success: false,
            error: "Linked publication is already published and cannot be cancelled.",
            code: "ALREADY_PUBLISHED",
            status: linkedPub.status,
          },
          { status: 409 },
        );
      }
    }

    const now = new Date();
    if (linkedPub && linkedPub.status !== "cancelled") {
      assertValidTransition(linkedPub.status, "cancelled");
      try {
        await store.updatePublication(
          workspaceId,
          linkedPub._id!,
          { status: "cancelled", cancelledAt: now },
          { expectedStatus: [linkedPub.status] },
        );
      } catch {
        return Response.json(
          {
            success: false,
            error: "Publication state changed concurrently. Refresh and try again.",
            code: "CONFLICT",
          },
          { status: 409 },
        );
      }
      await store.cancelAutomationJobsForPublication(workspaceId, linkedPub._id!);
    }

    const updatedOcc = await store.updateSlotOccurrence(workspaceId, occurrenceId, {
      status: "cancelled",
      cancelledAt: now,
    });

    await store.cancelAutomationJobsForOccurrence(
      workspaceId,
      occurrenceId,
      "Occurrence cancelled by user.",
    );

    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: now,
      event: "publication_cancelled",
      postId: linkedPub?._id,
      metadata: {
        occurrenceId,
        publicationId: linkedPub?._id,
        cancelledAt: now.toISOString(),
      },
    });

    return Response.json({
      success: true,
      occurrence: updatedOcc,
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
