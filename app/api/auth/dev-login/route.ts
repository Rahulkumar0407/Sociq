import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import {
  performDevLogin,
  resolveDevLoginAccess,
} from "@/lib/auth/dev-login";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";
import { createExplicitServiceSupabaseClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const GENERIC_FAILURE = "Development login could not complete.";
const UNAVAILABLE = "Development login is not available.";

function json(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function logDevLoginFailure(stage: string): void {
  // Never log credentials, emails, URLs, keys, or raw provider messages.
  console.error(`[dev-login] ${stage} failed`);
}

export async function POST() {
  // Hard production guard: development authentication is never available in production.
  if (process.env.NODE_ENV === "production") {
    return json({ success: false, error: UNAVAILABLE }, 403);
  }
  // Guard first: no cookies, privileged client, user lookup, password reset,
  // or session issuance can occur before this check passes.
  const access = resolveDevLoginAccess(process.env);
  if (!access.allowed) {
    return json({ success: false, error: access.message }, access.status);
  }

  try {
    const service = createExplicitServiceSupabaseClient();
    const cookieStore = await cookies();
    const pendingCookies: Array<{
      name: string;
      value: string;
      options: CookieOptions;
    }> = [];

    const ssrClient = createServerClient(
      getSupabaseUrl(),
      getSupabasePublishableKey(),
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            // Hold cookies until the whole flow succeeds. A failed sign-in
            // must never leave a partial session on the response.
            pendingCookies.push(...cookiesToSet);
          },
        },
      },
    );

    const result = await performDevLogin(
      {
        listUsers: async () => {
          const { data, error } = await service.auth.admin.listUsers();
          if (error) throw error;
          return (data?.users ?? []).map((user) => ({
            id: user.id,
            email: user.email ?? null,
          }));
        },
        createUser: async ({ email, password, name }) => {
          const { data, error } = await service.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name: name, name },
          });
          if (error) throw error;
          if (!data?.user) throw new Error("created_user_missing");
        },
        updateUser: async (id, { password, name }) => {
          const { error } = await service.auth.admin.updateUserById(id, {
            password,
            email_confirm: true,
            user_metadata: { full_name: name, name },
          });
          if (error) throw error;
        },
        signIn: async ({ email, password }) => {
          const { error } = await ssrClient.auth.signInWithPassword({
            email,
            password,
          });
          if (error) throw error;
        },
      },
      access,
      { allowPasswordReset: access.allowPasswordReset },
    );

    if (!result.ok) {
      logDevLoginFailure(result.stage);
      return json({ success: false, error: GENERIC_FAILURE }, 500);
    }

    const response = NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } },
    );
    for (const cookie of pendingCookies) {
      response.cookies.set(cookie.name, cookie.value, cookie.options);
    }
    return response;
  } catch {
    // Configuration/client errors are safe to surface only as a generic
    // service-unavailable response. Diagnostics stay as a stage label.
    logDevLoginFailure("request");
    return json({ success: false, error: UNAVAILABLE }, 503);
  }
}
