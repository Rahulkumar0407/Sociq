import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * Next.js 16 proxy (formerly "middleware"). Refreshes the Supabase auth session
 * on every matched request and applies lightweight route gating.
 */
export default async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  /**
   * Run on all paths except Next internals, static assets, and the CRON-only
   * agent endpoint (which authenticates via CRON_SECRET, not a user session).
   */
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|opengraph-image|twitter-image|api/agent/run|robots\\.txt|sitemap\\.xml|llms\\.txt|llms-full\\.txt|\\.well-known/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
