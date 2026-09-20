import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import type { AutomationMode } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    const stats = await store.getAutomationStats(workspaceId);
    return Response.json({ success: true, stats });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    let body: { mode?: AutomationMode; intervalMinutes?: number };
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    if (!body?.mode || !["autonomous", "manual"].includes(body.mode)) {
      return Response.json(
        { success: false, error: "Mode must be 'autonomous' or 'manual'." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    const updatedState = await store.setWorkspaceAutomationMode(
      workspaceId,
      body.mode,
      body.intervalMinutes,
    );

    return Response.json({
      success: true,
      automationMode: updatedState.automationMode,
      automationIntervalMinutes: updatedState.automationIntervalMinutes,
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
