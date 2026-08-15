import type { TopicStatus } from "@/lib/types";
import { getTopicViews } from "@/lib/agent/queries";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const url = new URL(req.url);
    const statusParam = url.searchParams.get("status") as TopicStatus | null;
    const topics = await getTopicViews(workspace._id!, 300);
    const filtered = statusParam
      ? topics.filter((t) => t.status === statusParam)
      : topics;
    return Response.json({ success: true, count: filtered.length, topics: filtered });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
