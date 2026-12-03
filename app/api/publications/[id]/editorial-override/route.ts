import { NextRequest } from "next/server";
import { sha256Text } from "@/lib/generation/provenance";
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

export async function POST(
  req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await segmentData.params;
    if (!id) {
      return Response.json({ success: false, error: "Publication ID is required." }, { status: 400 });
    }
    const { user, workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership?.role)) {
      return forbiddenResponse("Editor access is required to manage publications.");
    }
    const workspaceId = workspace._id!;

    let body: { acknowledgement?: boolean; findings?: string[]; contentHash?: string } = {};
    try {
      body = await req.json();
    } catch {
      return Response.json({ success: false, error: "Invalid JSON payload." }, { status: 400 });
    }
    if (body.acknowledgement !== true) {
      return Response.json(
        { success: false, error: "Explicit acknowledgement is required before override.", code: "ACK_REQUIRED" },
        { status: 422 },
      );
    }
    if (!body.contentHash) {
      return Response.json(
        { success: false, error: "Reviewed content hash is required.", code: "HASH_REQUIRED" },
        { status: 422 },
      );
    }

    const store = await ensureStore();
    await store.init();
    const pub = await store.getPublicationById(workspaceId, id);
    if (!pub) {
      return Response.json({ success: false, error: "Publication not found in active workspace." }, { status: 404 });
    }

    if (["publishing", "reconciling", "api_published", "published"].includes(pub.status)) {
      return Response.json(
        { success: false, error: `Cannot apply editorial override to a publication in status '${pub.status}'.`, code: "INVALID_STATUS" },
        { status: 409 },
      );
    }

    let text = "";
    let contentId = pub.contentId;
    const pubMeta = (pub.metadata ?? {}) as Record<string, unknown>;
    const customEditedText = typeof pubMeta.customEditedText === "string" ? pubMeta.customEditedText : undefined;
    if (pub.contentVariantId) {
      const v = await store.getContentVariantById(workspaceId, pub.contentVariantId);
      if (v) {
        if (!contentId && v.contentId) contentId = v.contentId;
        if (customEditedText === undefined && v.text) {
          text = v.text;
        }
      }
    }
    if (customEditedText !== undefined) {
      text = customEditedText;
    }

    const hash = sha256Text(text);
    if (body.contentHash !== hash) {
      return Response.json({ success: false, error: "Content changed since review; override invalidated.", code: "CONTENT_CHANGED" }, { status: 409 });
    }

    // Derive findings authoritatively on the server from content.metadata.finalValidation
    let serverFindings: string[] = [];
    if (contentId && typeof store.getContentById === "function") {
      const content = await store.getContentById(workspaceId, contentId);
      const fv = (content?.metadata as Record<string, unknown> | undefined)?.finalValidation as
        | { blockingCodes?: unknown }
        | undefined;
      if (Array.isArray(fv?.blockingCodes)) {
        serverFindings = fv.blockingCodes.filter((c): c is string => typeof c === "string");
      }
    }

    const now = new Date();
    const updated = await store.updatePublication(workspaceId, id, {
      metadata: {
        ...((pub.metadata as Record<string, unknown>) || {}),
        manualOverride: {
          userId: user._id,
          timestamp: now.toISOString(),
          contentHash: hash,
          findings: serverFindings,
          acknowledgement: "I have reviewed the flagged claims and accept responsibility for publishing this content.",
        },
      },
    });

    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: now,
      event: "editorial_override_granted",
      postId: pub._id,
      metadata: { publicationId: pub._id, userId: user._id, contentHash: hash },
    });

    return Response.json({ success: true, publication: updated });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json({ success: false, error: (error as Error).message }, { status: 400 });
  }
}