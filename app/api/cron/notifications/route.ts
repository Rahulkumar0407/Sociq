import { NextRequest } from "next/server";
import { ensureStore } from "@/lib/db/connect";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { emailService } from "@/lib/email";
import { resolveControlledCronWorkspaceScope } from "@/lib/security/cronScope";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * NOTIFICATION WORKER TRIGGER.
 *
 * Atomically claims and drains pending `notification` automation jobs,
 * decoupled from publication workers.
 *
 * Authenticated via CRON_SECRET (Authorization: Bearer <secret> or x-cron-secret header).
 */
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
      {
        success: false,
        error: misconfigured
          ? "CRON_SECRET is not configured; the notification worker is disabled."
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
    jobTypes: ["notification"],
  });

  // Best-effort retry sweep. A failed sweep is reported in its own field and
  // must never turn a successful worker run into a 500: the notification jobs
  // already completed and the next cron tick will retry again.
  let emailRetries = { attempted: 0, sent: 0, failed: 0, skipped: 0 };
  try {
    emailRetries = await emailService.retryDueEmailDeliveries(store, {
      limit: 10,
    });
  } catch {
    console.warn("[cron/notifications] Email retry sweep failed.");
  }

  return Response.json(
    {
      success: true,
      workerId: result.workerId,
      claimed: result.claimedCount,
      completed: result.completedCount,
      failed: result.failedCount,
      deadLetter: result.deadLetterCount,
      jobResults: result.jobResults,
      emailRetries,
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
