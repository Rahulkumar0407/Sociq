import { NextRequest } from "next/server";
import { ensureStore } from "@/lib/db/connect";
import {
  runDailyMidnightDiscovery,
  type DailyMidnightDiscoveryResult,
} from "@/lib/trending/service";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import { istDateKey } from "@/lib/trending/canonical";

export const dynamic = "force-dynamic";

/**
 * DAILY TRENDING CACHE REFRESH TRIGGER.
 *
 * SCHEDULE
 * --------
 * Fires at 00:00 Asia/Kolkata. Cloudflare Cron Trigger expressions are
 * evaluated in UTC, and IST is a fixed +05:30 offset with no daylight saving,
 * so 00:00 IST is 18:30 UTC on the PRECEDING UTC calendar date:
 *
 *     crons = ["* * * * *", "30 18 * * *"]      (see infra/cloudflare-scheduler)
 *                   daily UTC == 00:00 IST
 *
 * The Worker routes `30 18 * * *` here and `* * * * *` to the existing publish
 * route, so this is ONE scheduler extended, not a second scheduling system.
 *
 * The batch date is computed from the IST calendar at INVOCATION time, not
 * from the UTC clock, so a late or delayed trigger still files the batch under
 * the correct IST day.
 *
 * SECURITY
 * --------
 * CRON_SECRET bearer only, and it FAILS CLOSED when unset. This endpoint can
 * cause outbound fetches against third-party sources for every tenant's
 * interest combinations, so an unauthenticated default is not acceptable.
 * Identical auth contract to /api/cron/publish.
 *
 * IDEMPOTENCY
 * -----------
 * Re-running is safe and cheap: batches already `ready` for the IST date are
 * returned from cache without re-running discovery, so a retried trigger, a
 * duplicate delivery, or a restart mid-run never regenerates a finished batch.
 */
export const maxDuration = 300;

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
          ? "CRON_SECRET is not configured; the trending refresh is disabled."
          : "Unauthorized",
      },
      { status: misconfigured ? 503 : 401 },
    );
  }

  const url = new URL(req.url);
  // Optional override for backfills/tests; defaults to the current IST date.
  const requestedDate = url.searchParams.get("date") || undefined;
  if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
    return Response.json(
      { success: false, error: "date must be formatted YYYY-MM-DD." },
      { status: 400 },
    );
  }

  const batchDate = requestedDate ?? istDateKey();

  const store = await ensureStore();
  await store.init();

  const includeWorkspaces = url.searchParams.get("workspaces") !== "0";

  let metrics: DailyMidnightDiscoveryResult;
  try {
    metrics = await runDailyMidnightDiscovery({
      store,
      batchDate,
      workerId: `trending_${batchDate}`,
      runWorkspaceCycle: includeWorkspaces
        ? (workspaceId) => runAutonomousCycle(workspaceId, store)
        : undefined,
    });
  } catch (err) {
    // The scheduler records this non-2xx and retries on the next trigger; the
    // previous day's batch stays untouched because nothing was written.
    return Response.json(
      {
        success: false,
        batchDate,
        error: (err as Error)?.message || "Trending refresh failed.",
      },
      { status: 500 },
    );
  }

  return Response.json(
    {
      success: metrics.batchesFailed === 0,
      trigger: "daily",
      timezone: "Asia/Kolkata",
      ...metrics,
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