import { getStatus } from "@/lib/agent/queries";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const status = await getStatus(workspace._id!);
    return Response.json({ success: true, ...status });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
