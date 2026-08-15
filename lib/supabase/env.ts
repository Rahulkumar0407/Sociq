/**
 * Centralised Supabase environment resolution.
 *
 * PUBLIC (safe to expose to the browser):
 *   - NEXT_PUBLIC_SUPABASE_URL
 *   - NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY  (preferred, new Supabase naming)
 *     └─ falls back to NEXT_PUBLIC_SUPABASE_ANON_KEY (legacy naming)
 *
 * SERVER-ONLY (NEVER expose through NEXT_PUBLIC_*):
 *   - SUPABASE_SERVICE_ROLE_KEY (preferred)
 *     └─ falls back to SUPABASE_SECRET_KEY, then SECRET_KEY
 *
 * The service/secret key grants privileged access that bypasses Row Level
 * Security. It must only ever be read in server-side code paths.
 */

export function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL. Configure it in .env.local.",
    );
  }
  return url;
}

/**
 * The publishable/anon key. Safe to ship to the browser — it only grants the
 * access that Row Level Security explicitly allows.
 */
export function getSupabasePublishableKey(): string {
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY).",
    );
  }
  return key;
}

/**
 * Server-only privileged key. Returns null when unset so callers can degrade
 * gracefully (e.g. fall back to the in-memory store during local development).
 */
export function getSupabaseServiceRoleKey(): string | null {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SECRET_KEY ??
    null
  );
}

/** True when both the URL and a publishable key are configured. */
export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishable =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(url && publishable);
}

/** True when a privileged server-side client can be constructed. */
export function isSupabaseServiceConfigured(): boolean {
  return isSupabaseConfigured() && Boolean(getSupabaseServiceRoleKey());
}
