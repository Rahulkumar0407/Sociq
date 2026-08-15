import { NextResponse, type NextRequest } from "next/server";
import { getServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Server-side sign-out: clears the Supabase session cookies and redirects to landing page (/).
 * Handles both GET and POST for maximum compatibility with links and forms.
 */
async function handleSignOut(request: NextRequest) {
  const supabase = await getServerSupabaseClient();
  await supabase.auth.signOut();
  const { origin } = new URL(request.url);
  return NextResponse.redirect(`${origin}/`, { status: 303 });
}

export async function GET(request: NextRequest) {
  return handleSignOut(request);
}

export async function POST(request: NextRequest) {
  return handleSignOut(request);
}
