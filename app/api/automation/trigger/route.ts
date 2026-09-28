import { NextRequest } from "next/server";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { getAuthenticatedContext } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

/**
 * Manual automation trigger.
 *
 * SECURITY FIX: authorization used to be `if (cronSecret) { ...verify... }`.
 * With `CRON_SECRET` unset — which is the case in the current `.env.local` —
 * the `if` was skipped entirely and the route accepted an unauthenticated
 * POST from anyone who could reach it, then ran a job batch across every
 * workspace. "Secret not configured" must never mean "no authentication".
 *
 * Two legitimate callers, both still supported, so the dashboard button keeps
 * working without any UI change:
 *   1. a scheduler, presenting `CRON_SECRET` as a bearer / x-cron-secret;
 *   2. a signed-in user, via the normal Supabase session cookie.
 *
 * A user session may only drive their OWN workspace — an explicit
 * `workspaceId` from an untrusted caller is ignored in that case.
 */
export async function POST(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  // ── 1. Scheduler path: CRON_SECRET ──────────────────────────────
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    const cronHeader = req.headers.get("x-cron-secret");
    if (authHeader === `Bearer ${cronSecret}` || cronHeader === cronSecret) {
      return run(searchParams.get("workspaceId") || undefined, searchParams.get("batchSize") || undefined);
    }
  }

  // ── 2. User path: authenticated session, own workspace only ─────
  try {
    const { workspace } = await getAuthenticatedContext();
    // Deliberately drop any caller-supplied workspaceId: a session authorises
    // exactly one workspace, and honouring the query parameter here would let
    // any user drive any tenant's queue.
    return run(workspace._id, searchParams.get("batchSize") || undefined);
  } catch {
    return Response.json(
      { success: false, error: "Unauthorized: a valid CRON_SECRET or signed-in session is required." },
      { status: cronSecret ? 401 : 503 },
    );
  }
}

async function run(workspaceId: string | undefined, batchSizeRaw: string | undefined) {
  try {
    const batchSize = batchSizeRaw ? parseInt(batchSizeRaw, 10) : undefined;
    const result = await processAutomationBatch({ workspaceId, batchSize });
    return Response.json({ success: true, ...result });
  } catch (error) {
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
