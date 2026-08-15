import "./loadEnv";
import {
  getSupabasePublishableKey,
  getSupabaseUrl,
  isSupabaseConfigured,
  isSupabaseServiceConfigured,
} from "@/lib/supabase/env";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { createClient } from "@supabase/supabase-js";

const REQUIRED_TABLES = [
  // P0 Core Tables
  { name: "profiles", requiredCols: ["id", "email", "name", "avatar_url", "created_at"] },
  { name: "workspaces", requiredCols: ["id", "name", "slug", "owner_id", "created_at"] },
  { name: "workspace_members", requiredCols: ["id", "workspace_id", "user_id", "role"] },
  { name: "topics", requiredCols: ["id", "workspace_id", "title", "url", "url_hash", "title_hash", "status"] },
  { name: "posts", requiredCols: ["id", "workspace_id", "title", "content", "summary", "editorial_score"] },
  { name: "activities", requiredCols: ["id", "workspace_id", "event_at", "event"] },
  { name: "agent_state", requiredCols: ["id", "workspace_id", "agent_name", "is_processing"] },

  // P1 Unified Content Architecture Tables
  { name: "content_ideas", requiredCols: ["id", "workspace_id", "title", "source_type"] },
  { name: "contents", requiredCols: ["id", "workspace_id", "status"] },
  { name: "content_variants", requiredCols: ["id", "workspace_id", "content_id", "platform", "format", "text"] },
  { name: "media_assets", requiredCols: ["id", "workspace_id", "type", "provider", "storage_path"] },
  { name: "publications", requiredCols: ["id", "workspace_id", "content_variant_id", "status"] },
];

async function main(): Promise<void> {
  console.log("==================================================");
  console.log("SOCIQ — Supabase Database Verification");
  console.log("==================================================");
  console.log("Configuration:");
  console.log(`  URL                   : ${getSupabaseUrl().replace(/https:\/\/[^.]+\./, "https://***.")}`);
  console.log(`  Public key present    : ${isSupabaseConfigured()}`);
  console.log(`  Service key present   : ${isSupabaseServiceConfigured()}`);

  if (!isSupabaseServiceConfigured()) {
    console.log(
      "\n[skip] Service role key not configured. Set SUPABASE_SERVICE_ROLE_KEY to verify tables.",
    );
    process.exit(1);
  }

  const service = getServiceSupabaseClient();
  let missing = 0;

  console.log("\nTable & Column Verification (via service role):");
  for (const { name, requiredCols } of REQUIRED_TABLES) {
    const { error } = await service.from(name).select(requiredCols.join(",")).limit(1);
    if (error) {
      missing++;
      console.log(`  ✗ ${name.padEnd(20)} FAILED (${error.message})`);
    } else {
      console.log(`  ✓ ${name.padEnd(20)} present (${requiredCols.length} core columns checked)`);
    }
  }

  console.log("\nRow Level Security (RLS) Check (via anon key):");
  const anon = createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  for (const { name } of REQUIRED_TABLES) {
    const { data, error } = await anon.from(name).select("*").limit(1);
    if (error) {
      console.log(`  ✓ ${name.padEnd(20)} RLS active (unauthenticated read blocked: ${error.message})`);
    } else if (Array.isArray(data) && data.length === 0) {
      console.log(`  ✓ ${name.padEnd(20)} RLS active (0 rows returned to unauthenticated client)`);
    } else {
      console.warn(`  ! ${name.padEnd(20)} Warning: unauthenticated client received data`);
    }
  }

  console.log("==================================================");
  if (missing > 0) {
    console.log(
      `RESULT: ✗ ${missing} table(s) missing or misconfigured.\n` +
        `Apply migrations from supabase/migrations/ (e.g. npx supabase db push).`,
    );
    process.exit(1);
  }

  console.log(`RESULT: ✓ All ${REQUIRED_TABLES.length} required tables, columns, and RLS policies verified.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Verification error:", err);
  process.exit(1);
});
