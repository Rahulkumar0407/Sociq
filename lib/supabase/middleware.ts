import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

/**
 * Refreshes the Supabase auth session on every request and applies lightweight
 * route gating. This keeps the session cookie fresh for Server Components and
 * Route Handlers (which cannot write cookies themselves).
 *
 * Uses only the publishable key — never the service-role key.
 */
export async function updateSession(
  request: NextRequest,
): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    getSupabaseUrl(),
    getSupabasePublishableKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // IMPORTANT: getUser() re-validates the token with Supabase Auth.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isAuthRoute = pathname === "/login" || pathname.startsWith("/auth");
  const isApiRoute = pathname.startsWith("/api");
  const isPublicLandingRoute =
    pathname === "/" ||
    pathname === "/analytics" ||
    pathname === "/world.geojson" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/llms.txt" ||
    pathname === "/llms-full.txt" ||
    pathname.startsWith("/.well-known/");
  const isPublicRoute = isPublicLandingRoute || isAuthRoute;

  // API routes enforce their own auth and must return JSON (e.g. 401), never a
  // redirect — so we only refresh their session here and let them through.
  if (isApiRoute) {
    return response;
  }

  // Unauthenticated visitors to protected routes (e.g. /dashboard) are sent to /login.
  // The public landing page at "/" is accessible to all unauthenticated visitors.
  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Authenticated visitors visiting /login or /auth/login are redirected directly to /dashboard.
  if (user && (pathname === "/login" || pathname === "/auth/login")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return response;
}
