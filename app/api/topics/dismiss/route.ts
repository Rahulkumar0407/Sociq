import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { generateTitleHash } from "@/lib/agent/deduplication";
import { canManagePublications } from "@/lib/publication/permissions";
import { getSafeErrorMessage } from "@/lib/utils/errors";

export const dynamic = "force-dynamic";

/**
 * Topic Dismissal API
 *
 * Persists topic dismissal workspace-scoped so it survives
 * refresh, navigation, and logout/login. Idempotent.
 */
export async function POST(req: NextRequest) {
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership.role)) {
      return forbiddenResponse("Only workspace owners, admins, or editors can dismiss topics.");
    }
    const workspaceId = workspace._id!;

    let body: { topicId?: string; title?: string };
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    if (!body?.topicId && !body?.title) {
      return Response.json(
        { success: false, error: "topicId or title is required." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    let targetId = body.topicId;

    // If ID not directly provided, find by title hash or title matching
    if (!targetId && body.title) {
      const tHash = generateTitleHash(body.title);
      const found = await store.getTopicByHash(workspaceId, "", tHash);
      if (found?._id) {
        targetId = found._id;
      } else {
        const topics = await store.getTopics(workspaceId, { limit: 200 });
        const match = topics.find((t) => t.title.toLowerCase() === body.title!.toLowerCase());
        if (match?._id) targetId = match._id;
      }
    }

    if (targetId) {
      await store.updateTopic(workspaceId, targetId, {
        status: "DISMISSED",
      });
    }

    return Response.json({
      success: true,
      dismissedId: targetId || body.topicId,
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: getSafeErrorMessage(error) },
      { status: 500 },
    );
  }
}
