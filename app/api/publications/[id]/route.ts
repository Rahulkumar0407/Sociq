import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import type { IPublication } from "@/lib/types";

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
      { success: false, error: (error as Error).message },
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

    const { workspace } = await getAuthenticatedContext();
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

    if (body.metadata?.customEditedText && existing.contentVariantId) {
      await store.updateContentVariant(workspaceId, existing.contentVariantId, {
        text: String(body.metadata.customEditedText),
        characterCount: String(body.metadata.customEditedText).length,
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
    // (customEditedText, mediaUrl, …) still persist.
    if (clientWritable.metadata !== undefined && existing.metadata) {
      const SERVER_METADATA_KEYS = [
        "operationId",
        "externalPostUrn",
        "externalPostId",
        "permalink",
        "externalUrl",
        "needsReconciliation",
        "reconcileStartedAt",
        "reconciledAt",
        "reconciledPublishedAt",
        "reconciliationCheckedAt",
        "lastErrorCode",
        "lastErrorMessage",
        "publishStartedAt",
        "actualStartedAt",
        "scheduledAtCanonical",
        "scheduleTimezone",
        "scheduleDelayMs",
        "publishLatencyMs",
        "verified",
      ] as const;
      const incomingMeta = (clientWritable.metadata as Record<string, unknown>) || {};
      const existingMeta = (existing.metadata as Record<string, unknown>) || {};
      const pinned: Record<string, unknown> = { ...incomingMeta };
      for (const key of SERVER_METADATA_KEYS) {
        if (key in existingMeta) {
          pinned[key] = existingMeta[key];
        } else {
          delete pinned[key];
        }
      }
      clientWritable.metadata = pinned;
    }

    const updated = await store.updatePublication(workspaceId, id, clientWritable);
    return Response.json({ success: true, publication: updated });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
