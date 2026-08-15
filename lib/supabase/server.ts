import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

/**
 * Request-scoped server Supabase client.
 *
 * Reads/writes the Supabase auth session from the request cookies and honours
 * Row Level Security using the authenticated user's JWT. Use this in Server
 * Components, Route Handlers and Server Actions to act *as the current user*.
 *
 * This client CANNOT bypass RLS. For privileged background work use
 * `getServiceSupabaseClient()` from "@/lib/supabase/service".
 */
export async function getServerSupabaseClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();

  return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // `setAll` is called from a Server Component where mutating cookies
          // is not allowed. Session refresh is handled by middleware, so this
          // is safe to ignore.
        }
      },
    },
  });
}
