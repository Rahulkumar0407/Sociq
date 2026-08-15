import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
} from "@/lib/supabase/env";

/**
 * Server-only privileged Supabase client (service role).
 *
 * ⚠️  This client BYPASSES Row Level Security. It exists solely for
 * autonomous/background work that has no browser session (e.g. the CRON-driven
 * autonomous agent). Rules:
 *
 *   - NEVER import this module from a client component.
 *   - NEVER expose the service-role key through NEXT_PUBLIC_* variables.
 *   - NEVER log the key.
 *   - Callers MUST still pass an explicit workspace_id. The privileged client
 *     is not permission to ignore tenant boundaries.
 */

let serviceClient: SupabaseClient | null = null;

function assertServerOnly(): void {
  // Guard against accidental use in the browser bundle. The service-role key
  // is never sent to the client, but this makes misuse fail loudly.
  if (typeof window !== "undefined") {
    throw new Error(
      "getServiceSupabaseClient() must never be called in the browser.",
    );
  }
}

export function getServiceSupabaseClient(): SupabaseClient {
  assertServerOnly();
  if (serviceClient) return serviceClient;

  const key = getSupabaseServiceRoleKey();
  if (!key) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY (server-only). Required for privileged/background Supabase access.",
    );
  }

  serviceClient = createClient(getSupabaseUrl(), key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return serviceClient;
}
