import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import { ensureStore } from "@/lib/db/connect";

export const dynamic = "force-dynamic";

/**
 * Authenticated engine trigger for the dashboard.
 *
 * Unlike /api/agent/run (which requires CRON_SECRET), this route uses the
 * standard Supabase session auth so the dashboard "Run Engine" button works
 * from the browser. Scoped to the user's active workspace.
 */
export async function POST() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    const result = await runAutonomousCycle(workspaceId);
    return Response.json({ workspaceId, ...result, success: true });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
