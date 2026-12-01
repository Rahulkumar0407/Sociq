import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { getSafeErrorMessage } from "@/lib/utils/errors";
import {
  canManagePublications,
  sanitizePublicationMetadata,
} from "@/lib/publication/permissions";
import type { IPublication } from "@/lib/types";
import {
  enforcePlatformAvailable,
  PlatformAvailabilityError,
  platformErrorBody,
} from "@/lib/platformAvailability";

export const dynamic = "force-dynamic";

export async function GET(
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

    const publication = await store.getPublicationById(workspaceId, id);
    if (!publication) {
      return Response.json(
        { success: false, error: "Publication not found in active workspace." },
        { status: 404 },
      );
    }

    // Populate variant
    let variant = await store.getContentVariantById(workspaceId, publication.contentVariantId);
    if (variant && publication.metadata?.customEditedText) {
      variant = { ...variant, text: String(publication.metadata.customEditedText) };
    }
    // Populate parent content if exists
    const content = publication.contentId
      ? await store.getContentById(workspaceId, publication.contentId)
      : variant?.contentId
      ? await store.getContentById(workspaceId, variant.contentId)
      : null;

    // Populate media assets if content exists
    const mediaAssets = content?._id
      ? await store.listMediaAssetsByContent(workspaceId, content._id)
      : [];

    return Response.json({
      success: true,
      publication,
      contentVariant: variant,
      content,
      mediaAssets,
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: getSafeErrorMessage(error, "Could not load publication.") },
      { status: 500 },
    );
  }
}

export async function PUT(
  req: NextRequest,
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

    let body: Partial<IPublication>;
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    const existing = await store.getPublicationById(workspaceId, id);
    if (!existing) {
      return Response.json(
        { success: false, error: "Publication not found in active workspace." },
        { status: 404 },
      );
    }

    // Platform is server-owned and cannot be changed by this body, but a
    // legacy/inactive publication must still never be edited into an active
    // publishing workflow. Return the controlled 422 before any write.
    try {
      enforcePlatformAvailable(existing.platform, "update publication");
    } catch (platformError) {
      if (platformError instanceof PlatformAvailabilityError) {
        return Response.json(
          platformErrorBody(platformError),
          { status: platformError.httpStatus },
        );
      }
      throw platformError;
    }

    if (body.metadata?.customEditedText !== undefined && existing.contentVariantId) {
      const edited = body.metadata.customEditedText;
      if (typeof edited !== "string") {
        return Response.json(
          { success: false, error: "customEditedText must be a string." },
          { status: 400 },
        );
      }
      if (edited.trim().length === 0) {
        return Response.json(
          { success: false, error: "customEditedText cannot be empty." },
          { status: 400 },
        );
      }
      if (edited.length > 10000) {
        return Response.json(
          { success: false, error: "customEditedText exceeds the 10,000 character limit." },
          { status: 400 },
        );
      }
      await store.updateContentVariant(workspaceId, existing.contentVariantId, {
        text: edited,
        characterCount: edited.length,
      });
    }

    // Security: server-owned publishing proof is never writable from the client.
    // Status changes must follow the lifecycle; provider ids/URLs are set only
    // by the worker after a confirmed LinkedIn response.
    //
    // P0 §4/§18: the server owns ALL state transitions. A client must not be
    // able to drive status (e.g. scheduled -> missed -> api_published would
    // forge a publish with no provider proof), move the schedule (that would
    // bypass timezone validation AND leave the execution job at the old time —
    // use the reschedule route), or write timestamps/proof/worker fields.
    // The dashboard's only legitimate PUT use is in-place text edits
    // (metadata.customEditedText), which keeps working: only server-owned keys
    // are pinned, everything else passes through.
    const {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      externalPostId: _dropExternalId,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      externalUrl: _dropExternalUrl,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      socialAccountId: _dropAccount,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      attemptCount: _dropAttempts,
      // deliveryMode decides whether a job becomes a network publish or a
      // reminder. Leaving it client-writable let an assisted row be flipped to
      // `api` and then armed by a reschedule, which turns a "copy the text
      // yourself" publication into a real API post — and mislabels the result
      // as API-published. Platform is equally server-owned: the publisher is
      // resolved from it.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      deliveryMode: _dropDeliveryMode,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      platform: _dropPlatform,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      publishedAt: _dropPublishedAt,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      userPublishedAt: _dropUserPublishedAt,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      cancelledAt: _dropCancelledAt,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      readyAt: _dropReadyAt,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      scheduledAt: _dropScheduledAt,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      timezone: _dropTimezone,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      reminderAt: _dropReminderAt,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      errorMessage: _dropErrorMessage,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      status: _dropStatus,
      ...clientWritable
    } = body;
    if (body.status !== undefined && body.status !== existing.status) {
      return Response.json(
        {
          success: false,
          error: `Publication status cannot be changed via this endpoint (use cancel / reschedule / confirm-published). Cannot change status from '${existing.status}' to '${body.status}'.`,
          code: "INVALID_TRANSITION",
        },
        { status: 400 },
      );
    }
    // Pin server-owned metadata keys to the stored values so a forged body
    // (operationId swap, needsReconciliation clearing, provider URN/permalink
    // injection, latency tampering) is neutralized while the client's own keys
    // (customEditedText, mediaUrl, …) still persist. The key list lives in
    // lib/publication/permissions.ts and is shared with the create route.
    if (clientWritable.metadata !== undefined) {
      clientWritable.metadata = sanitizePublicationMetadata(
        clientWritable.metadata,
        (existing.metadata as Record<string, unknown> | undefined) ?? null,
      );
    }

    const updated = await store.updatePublication(workspaceId, id, clientWritable);
    return Response.json({ success: true, publication: updated });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof PlatformAvailabilityError) {
      return Response.json(
        platformErrorBody(error),
        { status: error.httpStatus },
      );
    }
    return Response.json(
      { success: false, error: getSafeErrorMessage(error, "Could not update publication.") },
      { status: 500 },
    );
  }
}
