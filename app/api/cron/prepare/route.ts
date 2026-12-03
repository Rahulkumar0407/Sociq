import { NextRequest } from "next/server";
import { ensureStore } from "@/lib/db/connect";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";
import { resolveControlledCronWorkspaceScope } from "@/lib/security/cronScope";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authOk(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;
  return req.headers.get("x-cron-secret") === secret;
}

async function handle(req: NextRequest) {
  if (!authOk(req)) {
    const misconfigured = !process.env.CRON_SECRET;
    return Response.json(
      { success: false, error: misconfigured ? "CRON_SECRET is not configured." : "Unauthorized" },
      { status: misconfigured ? 503 : 401 },
    );
  }
  const url = new URL(req.url);
  const scope = resolveControlledCronWorkspaceScope(url.searchParams.get("workspaceId"));
  if (!scope.ok) {
    return Response.json({ success: false, error: scope.error }, { status: scope.status });
  }
  const workspaceId = scope.workspaceId;
  const store = await ensureStore();
  await store.init();
  const result = await runPublicationPreparationSweep(store, new Date(), { workspaceId });
  // Process at most a small bounded batch per request to avoid Vercel 60s timeouts.
  const { processAutomationBatch } = await import("@/lib/automation/dispatcher");
  const batch = await processAutomationBatch({ workspaceId, customStore: store, batchSize: 2 });
  return Response.json({ success: true, sweep: result, batch: { claimed: batch.claimedCount, completed: batch.completedCount, failed: batch.failedCount } });
}

export async function GET(req: NextRequest) { return handle(req); }
export async function POST(req: NextRequest) { return handle(req); }
