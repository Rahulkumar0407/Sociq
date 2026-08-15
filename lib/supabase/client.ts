"use client";

/**
 * Browser Supabase client.
 *
 * Uses the publishable (anon) key and the user's session stored in cookies.
 * All access is subject to Row Level Security. Safe to import from client
 * components. NEVER put the service-role key here.
 */
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

let browserClient: SupabaseClient | null = null;

export function getBrowserSupabaseClient(): SupabaseClient {
  if (browserClient) return browserClient;
  browserClient = createBrowserClient(
    getSupabaseUrl(),
    getSupabasePublishableKey(),
  );
  return browserClient;
}
