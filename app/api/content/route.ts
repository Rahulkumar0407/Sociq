import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import type { ContentStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Read-only content inspection API (Provider Resilience V2.1 P0).
 *
 * A blocked generation persists as `contents.status = 'needs-review'` with
 * `metadata.blockedReason`, `metadata.blockingCodes`,
 * `metadata.blockedDraftText`, and `metadata.finalValidation`. The generate
 * route returns that row once, but there was no way to re-read it afterwards
 * — the feed reads legacy posts and the dashboard never lists contents. This
 * endpoint closes that gap without touching any write path, scheduler,
 * publisher, or UI:
 *
 *   GET /api/content?id=<contentId>          single draft + idea + variants
 *   GET /api/content?status=needs-review     review queue (default limit 50)
 *   GET /api/content?limit=20                recent drafts, any status
 *
 * Correction workflow: edit the idea text and POST /api/content/generate
 * again. Blocked drafts are never published directly — the publication API
 * and the worker both refuse content whose parent row is blocked.
 */
export async function GET(req: NextRequest) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const statusParam = searchParams.get("status");
    const limitParam = searchParams.get("limit");

    const store = await ensureStore();
    await store.init();

    if (id) {
      const content = await store.getContentById(workspaceId, id);
      if (!content) {
        return Response.json(
          { success: false, error: "Content not found in active workspace." },
          { status: 404 },
        );
      }
      const [idea, variants] = await Promise.all([
        content.ideaId
          ? store.getContentIdeaById(workspaceId, content.ideaId).catch(() => null)
          : Promise.resolve(null),
        store.listContentVariantsByContent(workspaceId, content._id!).catch(() => []),
      ]);
      return Response.json({ success: true, content, idea, variants });
    }

    const limit = limitParam ? Math.max(1, Math.min(100, parseInt(limitParam, 10) || 50)) : 50;
    const contents = await store.listContents(workspaceId, {
      status: statusParam ? (statusParam as ContentStatus) : undefined,
      limit,
    });
    return Response.json({ success: true, count: contents.length, contents });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
