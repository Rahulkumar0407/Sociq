import { NextRequest } from "next/server";
import {
  runAutonomousCycle,
  runAutonomousCycleForAllWorkspaces,
} from "@/lib/agent/pipeline";
import { sweepDueMidnightWorkspaces } from "@/lib/trending/service";
import { ensureStore } from "@/lib/db/connect";
import { resolveControlledCronWorkspaceScope } from "@/lib/security/cronScope";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
function authStatus(req: NextRequest): "ok" | "unconfigured" | "unauthorized" {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return "unconfigured";
  const auth = req.headers.get("authorization");
  const headerSecret = req.headers.get("x-cron-secret");
  if (auth === `Bearer ${secret}` || headerSecret === secret) return "ok";
  return "unauthorized";
}

async function resolveWorkspaceId(req: NextRequest): Promise<string | null> {
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get("workspaceId");
  if (fromQuery) return fromQuery;
  if (req.method === "GET") return null;
  try {
    const body = (await req.json()) as { workspaceId?: string };
    return body?.workspaceId ?? null;
  } catch {
    return null;
  }
}

async function handleRun(req: NextRequest) {
  const auth = authStatus(req);
  if (auth === "unconfigured") {
    return Response.json(
      { success: false, error: "CRON_SECRET is not configured." },
      { status: 503 },
    );
  }
  if (auth !== "ok") {
    return Response.json(
      { success: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const store = await ensureStore();
  await store.init();

  const url = new URL(req.url);
  const requestedWorkspaceId = await resolveWorkspaceId(req);
  const scope = resolveControlledCronWorkspaceScope(requestedWorkspaceId);
  if (!scope.ok) {
    return Response.json({ success: false, error: scope.error }, { status: scope.status });
  }
  const workspaceId = scope.workspaceId;
  if (url.searchParams.get("mode") === "midnight") {
    const sweep = await sweepDueMidnightWorkspaces({
      store,
      workspaceId: workspaceId ?? undefined,
      maxWorkspaces: Number(url.searchParams.get("maxWorkspaces") || "3") || 3,
      runWorkspaceCycle: (wsId) => runAutonomousCycle(wsId, store),
    });
    return Response.json({
      scope: workspaceId ? "midnight-sweep-workspace" : "midnight-sweep",
      ...(workspaceId ? { workspaceId } : {}),
      ...sweep,
    });
  }
  if (workspaceId) {
    const result = await runAutonomousCycle(workspaceId);
    const status =
      result.status === "error"
        ? result.errorCode === "AI_PROVIDER_REQUIRED"
          ? 422
          : 503
        : 200;
    return Response.json(
      { scope: "workspace", workspaceId, ...result },
      { status },
    );
  }

  const results = await runAutonomousCycleForAllWorkspaces();
  return Response.json({ scope: "all-workspaces", count: results.length, results });
}

export async function GET(req: NextRequest) {
  return handleRun(req);
}

export async function POST(req: NextRequest) {
  return handleRun(req);
}
