import "./loadEnv";
import { ensureStore } from "@/lib/db/connect";
import { BrevoProvider } from "@/lib/email/providers/brevo";
import { emailService } from "@/lib/email/service";

async function main() {
  console.log("=== EMAIL CONFIGURATION & RUNTIME AUDIT ===");

  // 1. Env vars presence & validation (NO SECRETS PRINTED)
  const emailProvider = process.env.EMAIL_PROVIDER || "(unset, defaults to brevo)";
  const deliveryEnabled = process.env.EMAIL_DELIVERY_ENABLED;
  const hasBrevoKey = Boolean(process.env.BREVO_API_KEY && process.env.BREVO_API_KEY.trim().length > 0);
  const brevoKeyPrefix = process.env.BREVO_API_KEY ? process.env.BREVO_API_KEY.slice(0, 4) + "..." : "(none)";
  const fromAddress = process.env.SOCIQ_EMAIL_FROM_ADDRESS || "(unset, defaults to notifications@sociq.live)";
  const fromName = process.env.SOCIQ_EMAIL_FROM_NAME || "(unset, defaults to SOCIQ)";
  const replyTo = process.env.SOCIQ_EMAIL_REPLY_TO || "(unset, defaults to support@sociq.live)";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "(unset, defaults to https://www.sociq.live)";
  const hasCronSecret = Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.trim().length > 0);
  const testRecipient = process.env.TEST_EMAIL_RECIPIENT || process.env.TESTMAIL_NAMESPACE || "(unset)";

  console.log("Environment variables audit:");
  console.log(` - EMAIL_PROVIDER: ${emailProvider}`);
  console.log(` - EMAIL_DELIVERY_ENABLED: ${deliveryEnabled ?? "(unset)"} (active: ${deliveryEnabled === "true"})`);
  console.log(` - BREVO_API_KEY configured: ${hasBrevoKey} (prefix: ${hasBrevoKey ? "xkeysib-..." : "missing"})`);
  console.log(` - SOCIQ_EMAIL_FROM_ADDRESS: ${fromAddress}`);
  console.log(` - SOCIQ_EMAIL_FROM_NAME: ${fromName}`);
  console.log(` - SOCIQ_EMAIL_REPLY_TO: ${replyTo}`);
  console.log(` - APP_URL: ${appUrl}`);
  console.log(` - CRON_SECRET configured: ${hasCronSecret}`);
  console.log(` - TEST_EMAIL_RECIPIENT / TESTMAIL_NAMESPACE: ${testRecipient}`);

  // 2. Provider readiness
  const brevo = new BrevoProvider();
  console.log(`\nBrevo Provider readiness:`);
  console.log(` - isConfigured(): ${brevo.isConfigured()}`);

  // 3. Database & Table inspection
  console.log(`\nDatabase inspection:`);
  try {
    const store = await ensureStore();
    await store.init();
    console.log(` - Store initialized: ${store.constructor.name}`);

    // Check if store has claimEmailDelivery method and whether email_deliveries table exists
    const testClaim = await store.claimEmailDelivery(
      {
        idempotencyKey: `audit_check_${Date.now()}`,
        event: "account_created",
        recipientEmail: "audit@example.com",
      },
      new Date(),
    );
    console.log(` - claimEmailDelivery supported: true`);
    console.log(` - durable ledger (migration 0016 email_deliveries table): ${testClaim.durable}`);

    // Clean up audit key if durable
    if (testClaim.durable && (store as any).updateEmailDelivery) {
      await (store as any).updateEmailDelivery(testClaim.record.idempotencyKey, {
        status: "skipped",
        lastError: "Audit check test key",
        nextRetryAt: null,
      });
    }

    // List recent email delivery records if supported
    const supabaseClient = (store as any).client || (store as any).supabase;
    if (supabaseClient) {
      const { data: recentDeliveries, error: deliveryErr } = await supabaseClient
        .from("email_deliveries")
        .select("idempotency_key, event_type, status, attempts, last_error, provider_message_id, created_at, updated_at")
        .order("created_at", { ascending: false })
        .limit(10);

      if (deliveryErr) {
        console.log(` - Query email_deliveries table: ${deliveryErr.message}`);
      } else {
        console.log(` - Existing email_deliveries rows: ${recentDeliveries?.length ?? 0}`);
        for (const row of recentDeliveries ?? []) {
          console.log(`   * [${row.status}] ${row.event_type} (${row.idempotency_key}) attempts=${row.attempts} msgId=${row.provider_message_id ?? "none"} err=${row.last_error ?? "none"}`);
        }
      }

      // Check in_app_notifications
      const { data: inAppList, error: inAppErr } = await supabaseClient
        .from("in_app_notifications")
        .select("event_type, title, is_read, created_at")
        .order("created_at", { ascending: false })
        .limit(5);

      if (inAppErr) {
        console.log(` - Query in_app_notifications table: ${inAppErr.message}`);
      } else {
        console.log(` - Recent in_app_notifications rows: ${inAppList?.length ?? 0}`);
        for (const row of inAppList ?? []) {
          console.log(`   * [read=${row.is_read}] ${row.event_type}: "${row.title}" at ${row.created_at}`);
        }
      }
    }
  } catch (err) {
    console.error(" - Database inspection error:", err);
  }
}

main().catch(console.error);
