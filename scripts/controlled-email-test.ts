import "./loadEnv";
import { BrevoProvider } from "@/lib/email/providers/brevo";
import { emailService } from "@/lib/email/service";
import { ensureStore } from "@/lib/db/connect";

async function runControlledTest() {
  console.log("=================================================");
  console.log("SOCIQ: Controlled Email Delivery Verification");
  console.log("=================================================\n");

  const recipient = process.env.TEST_EMAIL_RECIPIENT || process.env.DEV_LOGIN_EMAIL || "test@example.com";
  console.log(`Target controlled test recipient: ${recipient.replace(/^(.{2}).*@/, "$1***@")}`);
  console.log(`Provider configured: ${process.env.EMAIL_PROVIDER || "brevo (default)"}`);
  console.log(`EMAIL_DELIVERY_ENABLED: ${process.env.EMAIL_DELIVERY_ENABLED}`);
  console.log(`BREVO_API_KEY present: ${Boolean(process.env.BREVO_API_KEY && process.env.BREVO_API_KEY.trim().length > 0)}\n`);

  // 1. Direct BrevoProvider test (verifying provider adapter directly)
  console.log("Test 1: Direct Brevo Provider Adapter");
  const brevo = new BrevoProvider();
  console.log(` - Provider isConfigured(): ${brevo.isConfigured()}`);

  const testMessage = {
    to: { email: recipient, name: "SOCIQ Operator" },
    subject: "[SOCIQ] Email delivery verification",
    html: "<p>This is a controlled verification message from SOCIQ to verify outbound email delivery infrastructure.</p>",
    text: "This is a controlled verification message from SOCIQ to verify outbound email delivery infrastructure.",
    idempotencyKey: `controlled_test_${Date.now()}`,
  };

  const directResult = await brevo.send(testMessage);
  console.log(" - Provider Result:");
  console.log(`   * Success: ${directResult.success}`);
  console.log(`   * Status: ${directResult.status}`);
  console.log(`   * StatusCode: ${directResult.statusCode ?? "none"}`);
  console.log(`   * MessageId: ${directResult.messageId ?? "none"}`);
  console.log(`   * Error: ${directResult.error ?? "none"}`);

  // 2. Production Service Dispatch Path test
  console.log("\nTest 2: Production EmailNotificationService Path");
  const store = await ensureStore();
  await store.init();

  const serviceResult = await emailService.sendNotification(
    "account_created",
    {
      userId: `test_user_${Date.now()}`,
      email: recipient,
      name: "Operator Verification",
      workspaceName: "Verification Workspace",
    },
    {
      store,
      recipientEmail: recipient,
      recipientName: "Operator Verification",
    },
  );

  console.log(" - Service Dispatch Result (standard call):");
  console.log(`   * Success: ${serviceResult.success}`);
  console.log(`   * Status: ${serviceResult.status}`);
  console.log(`   * MessageId: ${serviceResult.messageId ?? "none"}`);
  console.log(`   * Error: ${serviceResult.error ?? "none"}`);

  // 3. Forced Service Dispatch Path (bypassing EMAIL_DELIVERY_ENABLED=false flag, but NOT credentials)
  console.log("\nTest 3: Service Dispatch with { force: true }");
  const forcedResult = await emailService.sendNotification(
    "account_created",
    {
      userId: `test_user_forced_${Date.now()}`,
      email: recipient,
      name: "Operator Verification (Forced)",
      workspaceName: "Verification Workspace",
    },
    {
      store,
      force: true,
      recipientEmail: recipient,
      recipientName: "Operator Verification (Forced)",
    },
  );

  console.log(" - Service Dispatch Result (force: true):");
  console.log(`   * Success: ${forcedResult.success}`);
  console.log(`   * Status: ${forcedResult.status}`);
  console.log(`   * MessageId: ${forcedResult.messageId ?? "none"}`);
  console.log(`   * Error: ${forcedResult.error ?? "none"}`);

  console.log("\n=================================================");
  console.log("Controlled email test complete.");
  console.log("=================================================");
}

runControlledTest().catch(console.error);
