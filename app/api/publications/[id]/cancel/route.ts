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
import { canManagePublications } from "@/lib/publication/permissions";
import { emailService } from "@/lib/email";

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

    // Idempotency: If already cancelled, return existing publication safely
    if (existing.status === "cancelled") {
      return Response.json({ success: true, publication: existing });
    }

    if (existing.status === "publishing" || existing.status === "reconciling") {
      return Response.json(
        {
          success: false,
          error: "This publication is already being dispatched and can no longer be cancelled safely.",
          code: "PUBLISH_IN_PROGRESS",
          status: existing.status,
        },
        { status: 409 },
      );
    }

    assertValidTransition(existing.status, "cancelled");

    const now = new Date();
    // Compare-and-set against the status we just validated.
    //
    // THE RACE THIS CLOSES: a worker reads the publication as `scheduled`, then
    // a cancel lands, then the worker writes `status: "publishing"`. That write
    // is a blind overwrite, so it erases `cancelled` and the post publishes
    // anyway — the user cancelled and got a public post. With the predicate the
    // worker's write is rejected (it aborts) OR this write is rejected (the
    // worker already published), and the caller gets a truthful 409 instead of
    // a false success.
    let updated;
    try {
      updated = await store.updatePublication(
        workspaceId,
        id,
        { status: "cancelled", cancelledAt: now },
        { expectedStatus: [existing.status] },
      );
    } catch (casErr) {
      const current = await store.getPublicationById(workspaceId, id);
      return Response.json(
        {
          success: false,
          error:
            "The publication changed state while cancelling. It may already be publishing — refresh to see the current status.",
          code: "CONFLICT",
          status: current?.status,
        },
        { status: 409 },
      );
    }

    // Cancel any active publish or reminder automation jobs. Not best-effort
    // any more: if this fails the publication says `cancelled` while a queued
    // job still exists, and the worker would still pick it up. The status write
    // is the authority (the worker re-checks it), but the divergence is logged
    // as an error rather than swallowed.
    try {
      await store.cancelAutomationJobsForPublication(workspaceId, id);
      if (updated.occurrenceId) {
        await store.updateSlotOccurrence(workspaceId, updated.occurrenceId, {
          status: "cancelled",
          cancelledAt: now,
        }).catch(() => {});
        await store.cancelAutomationJobsForOccurrence(
          workspaceId,
          updated.occurrenceId,
          "Publication cancelled by user.",
        ).catch(() => {});
      }
    } catch (err) {
      console.error(
        `[cancel/route] publication ${id} is cancelled but its jobs could not be cancelled. ` +
          `The worker re-checks publication status before sending, so this will not publish, ` +
          `but the job row needs cleanup.`,
        err,
      );
    }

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

    // Awaited (see publications route): unawaited sends can be dropped when
    // the serverless function freezes after responding.
    await emailService
      .sendNotification(
        "post_cancelled",
        {
          publicationId: updated._id || id,
          workspaceId,
          platform: updated.platform || "LinkedIn",
          reason: "Cancelled by user in SOCIQ Dashboard",
          contentPreview: (updated.metadata as any)?.customEditedText,
        },
        { store },
      )
      .catch((err) => console.warn("[email] Post cancelled notification error:", err));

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
