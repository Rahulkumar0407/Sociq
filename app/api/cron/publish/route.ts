import { NextRequest } from "next/server";
import { ensureStore } from "@/lib/db/connect";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { resolveControlledCronWorkspaceScope } from "@/lib/security/cronScope";

export const dynamic = "force-dynamic";
/**
 * Generous ceiling: a batch can legitimately take a while (each publish is a
 * network round trip). Serverless platforms cap this lower; see the tolerance
 * note in the scheduling report.
 */
export const maxDuration = 60;

/**
 * SCHEDULED-PUBLISH WORKER TRIGGER (P0 §2, §9).
 *
 * WHY THIS ROUTE EXISTS
 * ---------------------
 * A scheduled post must publish with the browser closed, the user logged out,
 * the dashboard never opened, and the app server restarted. That means the
 * trigger must be an external scheduler calling the app — not a `setInterval`
 * in a Node process nothing supervises, and not a browser timer.
 *
 * The repository previously had NO such trigger:
 *   - no `vercel.json`, no crons config, no systemd unit, no Dockerfile;
 *   - the `cron.schedule(...)` block in migration 0007 was entirely commented
 *     out;
 *   - the only real loop was `scripts/worker.ts`, a foreground `setInterval`
 *     with no supervisor. If it was not running, nothing was ever claimed and
 *     nothing was ever published.
 *
 * So the mechanism was: hope. This route is the real entry point.
 *
 * SECURITY
 * --------
 * CRON_SECRET bearer only, and it FAILS CLOSED when unset — an unauthenticated
 * endpoint that can trigger publishing for every tenant is not an acceptable
 * default. `GET` is supported because most managed schedulers (Vercel Cron,
 * Cloud Scheduler) issue GET. Note that `/api/publications/reminders/process`
 * is unauthenticated and is a separate defect, tracked in the report.
 *
 * WHAT IT DOES
 * ------------
 * 1. `processAutomationBatch` atomically claims due jobs and runs them.
 * 2. Inside, the recovery sweep adopts any due publication that has no active
 *    job — the missed-schedule and failed-enqueue path.
 *
 * Ordering note: the sweep runs AFTER the claim inside the same call, so a
 * publication adopted on this tick is claimed on the NEXT tick. With a
 * 1-minute cron that is a bounded, measurable delay rather than an indefinite
 * one; `scheduleDelayMs` on the publication records the real figure.
 */
function authOk(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;
  // Some schedulers can only set custom headers.
  return req.headers.get("x-cron-secret") === secret;
}

async function handle(req: NextRequest) {
  if (!authOk(req)) {
    // Distinguish "no secret configured" from "wrong secret" so an operator
    // can tell a misconfiguration from an attack.
    const misconfigured = !process.env.CRON_SECRET;
    return Response.json(
      {
        success: false,
        error: misconfigured
          ? "CRON_SECRET is not configured; the publish worker is disabled."
          : "Unauthorized",
      },
      { status: misconfigured ? 503 : 401 },
    );
  }

  const url = new URL(req.url);
  const scope = resolveControlledCronWorkspaceScope(url.searchParams.get("workspaceId"));
  if (!scope.ok) {
    return Response.json({ success: false, error: scope.error }, { status: scope.status });
  }
  const workspaceId = scope.workspaceId;
  const batchSize = Number(url.searchParams.get("batchSize") || "25") || 25;

  const store = await ensureStore();
  await store.init();

  const result = await processAutomationBatch({
    workspaceId,
    batchSize,
    customStore: store,
    jobTypes: ["publish"],
  });

  return Response.json(
    {
      success: true,
      // Echoed so a scheduler log makes the invocation identifiable.
      workerId: result.workerId,
      claimed: result.claimedCount,
      completed: result.completedCount,
      failed: result.failedCount,
      deadLetter: result.deadLetterCount,
      recovered: result.recoveredCount,
      durationMs: result.durationMs,
      scope: workspaceId ? "workspace" : "all-workspaces",
    },
    { status: 200 },
  );
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
