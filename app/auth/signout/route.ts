import { NextResponse, type NextRequest } from "next/server";
import { getServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Server-side sign-out: clears the Supabase session cookies and returns home. */
export async function POST(request: NextRequest) {
  const supabase = await getServerSupabaseClient();
  await supabase.auth.signOut();
  const { origin } = new URL(request.url);
  return NextResponse.redirect(`${origin}/login`, { status: 303 });
}
