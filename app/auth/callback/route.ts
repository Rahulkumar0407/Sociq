import { NextResponse, type NextRequest } from "next/server";
import { getServerSupabaseClient } from "@/lib/supabase/server";
import { getAuthenticatedContext } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

/**
 * Supabase OAuth callback. Google (via Supabase Auth) redirects here with a
 * PKCE `code`. We exchange it for a session (writing the auth cookies), then
 * eagerly provision the user's profile + default workspace + owner membership
 * so the app is ready on first load.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";
  const errorDescription = searchParams.get("error_description");

  if (errorDescription) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(errorDescription)}`,
    );
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await getServerSupabaseClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(error.message)}`,
    );
  }

  // Idempotent provisioning (safe if the DB trigger already ran).
  try {
    await getAuthenticatedContext();
  } catch (err) {
    console.warn("[auth/callback] provisioning skipped:", (err as Error)?.message, (err as Error)?.stack);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
