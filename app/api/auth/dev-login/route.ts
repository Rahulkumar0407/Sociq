import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const service = getServiceSupabaseClient();
    const devEmail = "alex.vance@sociq.ai";
    const devPassword = "DevPassword123!Safe";

    // 1. Ensure user exists in Supabase Auth
    const { data: userList } = await service.auth.admin.listUsers();
    let targetUser = userList?.users?.find((u) => u.email === devEmail);

    if (!targetUser) {
      const { data: created, error: createErr } = await service.auth.admin.createUser({
        email: devEmail,
        password: devPassword,
        email_confirm: true,
        user_metadata: {
          full_name: "Alex Vance",
          name: "Alex Vance",
        },
      });
      if (createErr) {
        return NextResponse.json({ success: false, error: createErr.message }, { status: 500 });
      }
      targetUser = created.user;
    } else {
      // Ensure password is up to date
      await service.auth.admin.updateUserById(targetUser.id, {
        password: devPassword,
        email_confirm: true,
        user_metadata: {
          full_name: "Alex Vance",
          name: "Alex Vance",
        },
      });
    }

    // 2. Authenticate and set session cookie via SSR client
    const cookieStore = await cookies();
    let response = NextResponse.json({ success: true, user: targetUser });

    const ssrClient = createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value);
            response.cookies.set(name, value, options);
          }
        },
      },
    });

    const { data: sessionData, error: signInErr } = await ssrClient.auth.signInWithPassword({
      email: devEmail,
      password: devPassword,
    });

    if (signInErr) {
      return NextResponse.json({ success: false, error: signInErr.message }, { status: 500 });
    }

    return response;
  } catch (error) {
    return NextResponse.json({ success: false, error: (error as Error).message }, { status: 500 });
  }
}
