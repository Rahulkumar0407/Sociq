import path from "path";
import type { StorageBackend } from "@/lib/db/backend";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { SupabaseBackend } from "@/lib/db/supabaseBackend";
import { isSupabaseServiceConfigured } from "@/lib/supabase/env";
import { getServiceSupabaseClient } from "@/lib/supabase/service";

declare global {
  var __sociqDbBackend: StorageBackend | null | undefined;
  var __sociqDbConnecting: Promise<StorageBackend> | null | undefined;
}

/**
 * Resolve the authoritative server-side storage backend.
 *
 * Priority:
 *   1. Supabase (privileged service-role client) when configured — this is the
 *      authoritative production database. Used by server-side business logic
 *      and background jobs, which always pass an explicit workspace_id.
 *   2. In-memory store — local development / tests / graceful fallback when
 *      Supabase is not configured. Persists to ./scratch for dev convenience.
 *
 * NOTE: This is the *privileged* server backend. Data access is still
 * workspace-scoped in application code, and browser/user access is separately
 * gated by Row Level Security via the request-scoped client.
 */
function getMemoryBackend(): StorageBackend {
  const persistPath = path.join(process.cwd(), "scratch", "db_fallback.json");
  return new MemoryBackend(persistPath);
}

function resolveBackend(): StorageBackend {
  const storageEnv = process.env.SOCIQ_STORAGE?.toLowerCase();
  const isProd = process.env.NODE_ENV === "production";

  // 1. Explicit memory override (automated tests, isolated dev).
  if (storageEnv === "memory") {
    return getMemoryBackend();
  }

  // 2. Production or explicit Supabase requirement — fail loudly, NEVER fall back.
  if (isProd || storageEnv === "supabase") {
    if (!isSupabaseServiceConfigured()) {
      throw new Error(
        "[db] Production requires a configured Supabase service client. " +
          "Configure NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local " +
          "(or explicitly set SOCIQ_STORAGE=memory for isolated test runs).",
      );
    }
    return new SupabaseBackend(getServiceSupabaseClient());
  }

  // 3. Development mode with Supabase configured: use Supabase or fail loudly if broken.
  if (isSupabaseServiceConfigured()) {
    try {
      return new SupabaseBackend(getServiceSupabaseClient());
    } catch (err) {
      throw new Error(
        `[db] Supabase service client error: ${(err as Error).message}. ` +
          `Fix credentials in .env.local or set SOCIQ_STORAGE=memory for offline development.`,
      );
    }
  }

  // 4. Development mode without Supabase credentials configured.
  return getMemoryBackend();
}

export async function connectToDatabase(): Promise<StorageBackend> {
  if (global.__sociqDbBackend) return global.__sociqDbBackend;

  if (!global.__sociqDbConnecting) {
    global.__sociqDbConnecting = (async () => {
      const backend = resolveBackend();
      await backend.init();
      global.__sociqDbBackend = backend;
      global.__sociqDbConnecting = null;
      return backend;
    })();
  }
  return global.__sociqDbConnecting;
}

export function getStore(): StorageBackend {
  if (!global.__sociqDbBackend) {
    throw new Error(
      "Database backend not initialized. Call connectToDatabase() first.",
    );
  }
  return global.__sociqDbBackend;
}

export async function ensureStore(): Promise<StorageBackend> {
  if (global.__sociqDbBackend) return global.__sociqDbBackend;
  return connectToDatabase();
}
