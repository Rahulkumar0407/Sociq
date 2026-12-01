import { ensureStore } from "../lib/db/connect";
import { isSupabaseServiceConfigured } from "../lib/supabase/env";

async function main() {
  console.log("=== SOCIQ Publishing Queue Audit ===");
  console.log("isSupabaseServiceConfigured:", isSupabaseServiceConfigured());

  const store = await ensureStore();
  console.log("Storage backend kind:", store.kind());

  const workspaces = await store.listWorkspaces();
  console.log(`Found ${workspaces.length} workspace(s):`);
  for (const w of workspaces) {
    console.log(` - Workspace: ${w._id} (name: ${w.name}, slug: ${w.slug})`);

    if (!w._id) continue;
    // List connected accounts
    const accounts = await store.listSocialAccounts(w._id);
    console.log(`   Connected accounts (${accounts.length}):`);
    for (const a of accounts) {
      console.log(`     * ID: ${a._id}, Platform: ${a.platform}, Handle: ${a.accountHandle}, AuthType: ${a.authType}, hasApiAuth: ${a.hasApiAuth}, publishingSupported: ${a.publishingSupported}`);
    }

    // List automation jobs
    const jobs = typeof (store as any).listAutomationJobs === "function" ? await (store as any).listAutomationJobs(w._id) : [];
    console.log(`   Automation jobs (${jobs.length}):`);
    for (const j of jobs) {
      console.log(`     * Job: ${j._id}, Type: ${j.type}, Status: ${j.status}, ScheduledAt: ${j.scheduledAt?.toISOString?.() ?? j.scheduledAt}, Attempts: ${j.attempts}, MaxAttempts: ${j.maxAttempts}`);
    }

    // Inspect publications
    // Publications might be queried via getPublicationsReadyForReminder or list
    if (typeof (store as any).listPublications === "function") {
      const pubs = await (store as any).listPublications(w._id);
      console.log(`   Publications (${pubs.length}):`);
      for (const p of pubs) {
        console.log(`     * Pub: ${p._id}, Status: ${p.status}, Platform: ${p.platform}, DeliveryMode: ${p.deliveryMode}, ScheduledAt: ${p.scheduledAt?.toISOString?.() ?? p.scheduledAt}, ReadyAt: ${p.readyAt?.toISOString?.() ?? p.readyAt}, PublishedAt: ${p.publishedAt?.toISOString?.() ?? p.publishedAt}`);
      }
    } else {
      console.log("   (store does not implement listPublications directly, checking getPublicationsReadyForReminder)");
      const readyReminders = await store.getPublicationsReadyForReminder(new Date(Date.now() + 86400000 * 30), w._id);
      console.log(`   Publications ready for reminder next 30 days (${readyReminders.length})`);
    }
  }

  // Also check if Supabase direct client has publication records if kind is supabase
  if (store.kind() === "supabase") {
    const { getServiceSupabaseClient } = await import("../lib/supabase/service");
    const supabase = getServiceSupabaseClient();
    const { data: allPubs, error } = await supabase.from("publications").select("id, workspace_id, platform, status, delivery_mode, scheduled_at, published_at, ready_at, external_post_id");
    if (error) {
      console.error("Error querying publications directly from Supabase:", error.message);
    } else {
      console.log(`\nDirect Supabase publications table (${allPubs?.length ?? 0} rows):`);
      for (const p of allPubs ?? []) {
        console.log(` - ID: ${p.id}, Workspace: ${p.workspace_id}, Platform: ${p.platform}, Status: ${p.status}, Mode: ${p.delivery_mode}, Scheduled: ${p.scheduled_at}, Published: ${p.published_at}, ExtID: ${p.external_post_id}`);
      }
    }

    const { data: allJobs } = await supabase.from("automation_jobs").select("id, workspace_id, job_type, status, scheduled_at, attempts, max_attempts");
    console.log(`\nDirect Supabase automation_jobs table (${allJobs?.length ?? 0} rows):`);
    for (const j of allJobs ?? []) {
      console.log(` - ID: ${j.id}, Workspace: ${j.workspace_id}, Type: ${j.job_type}, Status: ${j.status}, Scheduled: ${j.scheduled_at}, Attempts: ${j.attempts}`);
    }
  }
}

main().catch((err) => {
  console.error("Audit failed:", err);
  process.exit(1);
});
