import { NextResponse, type NextRequest } from "next/server";
import { getServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Server-side sign-out: clears the Supabase session cookies and redirects to landing page (/).
 * Handles both GET and POST for maximum compatibility with links and forms.
 */
async function handleSignOut(request: NextRequest) {
  const supabase = await getServerSupabaseClient();
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.warn("[auth/signout] signOut error:", (err as Error)?.message);
  }
  const { origin } = new URL(request.url);
  const response = NextResponse.redirect(`${origin}/`, { status: 303 });
  // Ensure auth cookies are cleared even if signOut partially failed.
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-") || cookie.name.includes("supabase")) {
      response.cookies.delete(cookie.name);
    }
  }
  return response;
}

export async function GET(request: NextRequest) {
  return handleSignOut(request);
}

export async function POST(request: NextRequest) {
  return handleSignOut(request);
}
