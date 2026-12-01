import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { BLOCKED_CONTENT_CODE, blockedContentMessage, isContentBlocked } from "@/lib/content/blocked";
import { assertValidTransition } from "@/lib/publication/lifecycle";
import { canManagePublications } from "@/lib/publication/permissions";
import { sanitizeEmailError, sendScheduledPublicationEmail } from "@/lib/email";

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

    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse(
        "Editor access is required to manage publications.",
      );
    }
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

    // P0 release safety: a blocked generation must never be confirmable as
    // published, even if a publication row for it was created before the
    // creation guard existed. The parent content row owns the verdict.
    try {
      const variant = existing.contentVariantId
        ? await store.getContentVariantById(workspaceId, existing.contentVariantId)
        : null;
      const parentContent = existing.contentId
        ? await store.getContentById(workspaceId, existing.contentId)
        : variant?.contentId
          ? await store.getContentById(workspaceId, variant.contentId)
          : null;
      if (isContentBlocked(parentContent)) {
        return Response.json(
          {
            success: false,
            error: blockedContentMessage(parentContent),
            code: BLOCKED_CONTENT_CODE,
          },
          { status: 422 },
        );
      }
    } catch {
      // Lookup failure is not proof of a block; proceed to the state machine.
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

    // Email 2 — the user confirmed the post themselves. Strictly after the
    // durable `user_published` write and the `publication_confirmed` activity
    // above, so the email reports a state that already exists. Best-effort and
    // wrapped: an email failure must never change the response, the persisted
    // publication, or the HTTP status.
    try {
      const variant = updated.contentVariantId
        ? await store.getContentVariantById(workspaceId, updated.contentVariantId)
        : null;
      let contentPreview = variant?.text || "";
      if (!contentPreview) {
        const parentContent = updated.contentId
          ? await store.getContentById(workspaceId, updated.contentId)
          : variant?.contentId
            ? await store.getContentById(workspaceId, variant.contentId)
            : null;
        contentPreview = parentContent?.canonicalText || "";
      }
      await sendScheduledPublicationEmail({
        publication: updated,
        contentPreview,
        store,
      });
    } catch (err) {
      console.error(
        `[confirm-published] publication ${id} confirmed but its email failed:`,
        sanitizeEmailError(err),
      );
    }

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
