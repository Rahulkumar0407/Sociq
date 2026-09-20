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

    const updated = await store.updatePublication(workspaceId, id, body);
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
