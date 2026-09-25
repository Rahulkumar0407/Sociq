import { NextRequest } from "next/server";
import {
  runAutonomousCycle,
  runAutonomousCycleForAllWorkspaces,
} from "@/lib/agent/pipeline";
import { ensureStore } from "@/lib/db/connect";

export const dynamic = "force-dynamic";

/**
 * Autonomous agent trigger. Security model is preserved: this endpoint is
 * CRON-secret-only and is NOT gated by Supabase user auth. Adding Supabase Auth
 * to the app must never make this route publicly callable.
 *
 * Execution runs server-side through the privileged (service-role) Supabase
 * client (via ensureStore) because there is no browser session. A workspace_id
 * is ALWAYS explicit:
 *   - POST body/query `workspaceId=<uuid>`  -> run that single workspace
 *   - otherwise                              -> deliberately orchestrate every
 *                                               workspace, one explicit id at a
 *                                               time (never an implicit run).
 */
function authOk(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization");
  return auth === `Bearer ${secret}`;
}

async function resolveWorkspaceId(req: NextRequest): Promise<string | null> {
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get("workspaceId");
  if (fromQuery) return fromQuery;
  try {
    const body = (await req.json()) as { workspaceId?: string };
    return body?.workspaceId ?? null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  if (!authOk(req)) {
    return Response.json(
      { success: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const store = await ensureStore();
  await store.init();

  const workspaceId = await resolveWorkspaceId(req);
  if (workspaceId) {
    const result = await runAutonomousCycle(workspaceId);
    return Response.json(
      { scope: "workspace", workspaceId, ...result },
      { status: result.status === "error" ? 503 : 200 },
    );
  }

  const results = await runAutonomousCycleForAllWorkspaces();
  return Response.json({ scope: "all-workspaces", count: results.length, results });
}
