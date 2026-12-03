import { NextRequest } from "next/server";
import { processScheduledReminders } from "@/lib/publication/reminder";
import { resolveControlledCronWorkspaceScope } from "@/lib/security/cronScope";

export const dynamic = "force-dynamic";

/**
 * Reminder sweep.
 *
 * SECURITY FIX: this route previously had NO authentication of any kind — no
 * session, no `CRON_SECRET` — while sweeping every workspace in the
 * database. Anyone who could reach the URL could drive it.
 *
 * It is now CRON_SECRET-gated and FAILS CLOSED, matching
 * `/api/cron/publish` and `/api/agent/run`. Scheduled reminders are the
 * assisted-publishing nudge; they are a server concern and must never depend
 * on a browser being open.
 */
function authOk(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = req.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;
  return req.headers.get("x-cron-secret") === secret;
}

export async function POST(req: NextRequest) {
  if (!authOk(req)) {
    const misconfigured = !process.env.CRON_SECRET;
    return Response.json(
      {
        success: false,
        error: misconfigured
          ? "CRON_SECRET is not configured; the reminder sweep is disabled."
          : "Unauthorized",
      },
      { status: misconfigured ? 503 : 401 },
    );
  }

  try {
    const url = new URL(req.url);
    const scope = resolveControlledCronWorkspaceScope(url.searchParams.get("workspaceId"));
    if (!scope.ok) {
      return Response.json({ success: false, error: scope.error }, { status: scope.status });
    }
    const result = await processScheduledReminders(new Date());
    return Response.json({ success: true, ...result });
  } catch (error) {
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}

/**
 * P0 §9: managed schedulers (Vercel Cron, Cloud Scheduler) issue GET.
 * Without this handler the every-5-minutes cron in vercel.json gets a 405
 * and assisted reminders never fire in production — with no error anywhere
 * except the scheduler log. Same auth, same work as POST.
 */
export async function GET(req: NextRequest) {
  return POST(req);
}
