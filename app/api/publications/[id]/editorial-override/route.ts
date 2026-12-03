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

    let text = "";
    if (typeof (pub.metadata as any)?.customEditedText === "string") text = (pub.metadata as any).customEditedText;
    else if (pub.contentVariantId) {
      const v = await store.getContentVariantById(workspaceId, pub.contentVariantId);
      if (v?.text) text = v.text;
    }
    const hash = sha256Text(text);
    if (body.contentHash !== hash) {
      return Response.json({ success: false, error: "Content changed since review; override invalidated.", code: "CONTENT_CHANGED" }, { status: 409 });
    }

    const now = new Date();
    const updated = await store.updatePublication(workspaceId, id, {
      metadata: {
        ...((pub.metadata as Record<string, unknown>) || {}),
        manualOverride: {
          userId: user._id,
          timestamp: now.toISOString(),
          contentHash: hash,
          findings: Array.isArray(body.findings)
            ? body.findings.filter((f) => typeof f === "string" && ["unsupported_claims", "manual_review", "editorial_judgment"].includes(f))
            : [],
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