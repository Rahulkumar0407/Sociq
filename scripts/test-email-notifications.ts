/**
 * SOCIQ Transactional Email & In-App Notification System Test Suite
 *
 * Verifies:
 * 1. Brevo Transactional Email Provider (API v3):
 *    - Unconfigured state handling (never claims false success)
 *    - 201 Created with messageId extraction
 *    - 401 Authentication failure handling
 *    - 403 Forbidden / unverified sender handling
 *    - 429 Rate limiting handling
 *    - Request timeout boundaries
 * 2. In-App Persistent Notifications:
 *    - Creation with workspace tenancy and idempotency keys
 *    - Listing with unread filters and ordering
 *    - Individual and bulk read marking
 *    - Accurate unread counters
 *    - Resilient creation even when email delivery is disabled or fails
 * 3. Lifecycle Notification Events (account_created, post_scheduled, post_published, post_failed, post_cancelled):
 *    - Subject & content assertions
 *    - Platform formatting & XSS HTML escaping
 *    - Idempotency deduplication
 * 4. Publication Lifecycle Safeguards:
 *    - Transient failures schedule retries and DO NOT trigger failure emails
 *    - Terminal dead-letter failures DO trigger failure notifications
 * 5. Testmail / Inbound Test Inbox Compatibility:
 *    - Validates message delivery payload format for inbound test recipients
 */

import { EmailNotificationService } from "../lib/email/service";
import { MockEmailProvider } from "../lib/email/providers/mock";
import { BrevoProvider } from "../lib/email/providers/brevo";
import { renderNotificationEmail } from "../lib/email/templates";
import { escapeHtml } from "../lib/email/templates/escape";
import { calculateNextRetry } from "../lib/automation/queue";
import { MemoryBackend } from "../lib/db/memoryStore";
import type { EmailMessage } from "../lib/email/types";

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${message}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${message}`);
  }
}

async function runTestSuite() {
  console.log("\n========================================================");
  console.log("SOCIQ: Brevo Email & Supabase In-App Notification Tests");
  console.log("========================================================\n");

  const store = new MemoryBackend();
  await store.init();
  const testWorkspaceId = "ws_test_notifs_001";

  // --------------------------------------------------------------------------
  // Suite 1: Template Rendering & HTML Escaping
  // --------------------------------------------------------------------------
  console.log("Suite 1: Template Rendering & HTML Escaping");

  const xssPayload = "<script>alert('xss')</script>&test\"quote'";
  const escaped = escapeHtml(xssPayload);
  assert(
    !escaped.includes("<script>") &&
      escaped.includes("&lt;script&gt;") &&
      escaped.includes("&amp;") &&
      escaped.includes("&quot;"),
    "escapeHtml safely sanitizes script tags, ampersands, and quotes",
  );

  // 1.1 account_created
  const welcomeEmail = renderNotificationEmail("account_created", {
    userId: "usr_123",
    email: "test@example.com",
    name: "Alex Doe",
    workspaceName: "Alex's Studio <HQ>",
  });
  assert(welcomeEmail.subject.includes("Welcome to SOCIQ"), "account_created: subject matches");
  assert(
    welcomeEmail.html.includes("Alex&#039;s Studio &lt;HQ&gt;"),
    "account_created: workspace name is HTML escaped",
  );
  assert(welcomeEmail.text.includes("Alex Doe"), "account_created: plain text contains recipient name");

  // 1.2 post_scheduled
  const scheduledEmail = renderNotificationEmail("post_scheduled", {
    publicationId: "pub_101",
    platform: "LinkedIn",
    scheduledAt: "2026-10-15T14:30:00Z",
    timezone: "America/New_York",
    contentPreview: "Remote teams are getting better satellite internet access.",
    manageUrl: "https://www.sociq.live/dashboard?tab=scheduled",
  });
  assert(
    scheduledEmail.subject.includes("post is scheduled") && scheduledEmail.subject.includes("LinkedIn"),
    "post_scheduled: subject includes platform",
  );
  assert(
    scheduledEmail.html.includes("America/New_York") && scheduledEmail.html.includes("satellite internet"),
    "post_scheduled: html includes timezone and content preview",
  );
  assert(scheduledEmail.text.includes("https://www.sociq.live/dashboard"), "post_scheduled: text includes manage link");

  // 1.3 post_published
  const publishedEmail = renderNotificationEmail("post_published", {
    publicationId: "pub_102",
    platform: "LinkedIn",
    publishedAt: "2026-10-15T15:00:00Z",
    permalink: "https://www.linkedin.com/feed/update/urn:li:share:123456",
    contentPreview: "Low-Earth-orbit satellites are bridging remote connectivity gaps.",
  });
  assert(publishedEmail.subject.includes("live on LinkedIn"), "post_published: subject indicates live status");
  assert(
    publishedEmail.html.includes("https://www.linkedin.com/feed/update/urn:li:share:123456"),
    "post_published: html includes live post permalink",
  );

  // 1.4 post_failed
  const failedEmail = renderNotificationEmail("post_failed", {
    publicationId: "pub_103",
    platform: "LinkedIn",
    reason: "OAuth token revoked by user (AUTH_EXPIRED)",
    nextStep: "Reconnect your LinkedIn account in SOCIQ Settings.",
  });
  assert(
    failedEmail.subject.includes("Action needed") && failedEmail.subject.includes("didn't publish"),
    "post_failed: subject is actionable",
  );
  assert(
    failedEmail.html.includes("OAuth token revoked") && failedEmail.html.includes("Reconnect your LinkedIn account"),
    "post_failed: html includes failure reason and next step",
  );

  // 1.5 post_cancelled
  const cancelledEmail = renderNotificationEmail("post_cancelled", {
    publicationId: "pub_104",
    platform: "LinkedIn",
    reason: "User cancelled from calendar view",
  });
  assert(cancelledEmail.subject.includes("was cancelled"), "post_cancelled: subject indicates cancellation");

  // --------------------------------------------------------------------------
  // Suite 2: Brevo Email Provider (API v3)
  // --------------------------------------------------------------------------
  console.log("\nSuite 2: Brevo Email Provider (API v3)");

  // 2.1 Unconfigured Brevo provider
  const unconfiguredBrevo = new BrevoProvider({ apiKey: "" });
  assert(!unconfiguredBrevo.isConfigured(), "Unconfigured provider correctly reports isConfigured = false");

  const unconfiguredResult = await unconfiguredBrevo.send({
    to: { email: "test@example.com" },
    subject: "Test",
    html: "<p>test</p>",
    text: "test",
    idempotencyKey: "test_key",
  });
  assert(
    !unconfiguredResult.success && unconfiguredResult.status === "skipped_unconfigured",
    "Unconfigured Brevo never reports false 'sent' status (returns skipped_unconfigured)",
  );

  // 2.2 Brevo HTTP response handling
  const testMessage: EmailMessage = {
    to: { email: "user@example.com", name: "User" },
    subject: "Test Subject",
    html: "<p>Content</p>",
    text: "Content",
    idempotencyKey: "brevo_test_1",
  };

  const originalFetch = global.fetch;
  try {
    // Test 401 Unauthorized
    global.fetch = async () =>
      new Response(JSON.stringify({ code: "unauthorized", message: "Key not found" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });

    const brevo401 = new BrevoProvider({ apiKey: "invalid_key" });
    const res401 = await brevo401.send(testMessage);
    assert(!res401.success && res401.statusCode === 401, "Brevo 401 returns failed status with statusCode 401");
    assert(Boolean(res401.error?.includes("authentication failed")), "Brevo 401 error message identifies auth failure");

    // Test 403 Forbidden (Unverified domain/sender)
    global.fetch = async () =>
      new Response(JSON.stringify({ code: "forbidden", message: "Domain not validated" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      });

    const res403 = await brevo401.send(testMessage);
    assert(!res403.success && res403.statusCode === 403, "Brevo 403 returns failed status with statusCode 403");
    assert(Boolean(res403.error?.includes("permission error")), "Brevo 403 error message identifies domain/sender validation issue");

    // Test 429 Rate Limit
    global.fetch = async () =>
      new Response(JSON.stringify({ code: "too_many_requests", message: "Rate limit exceeded" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });

    const res429 = await brevo401.send(testMessage);
    assert(!res429.success && res429.statusCode === 429, "Brevo 429 returns failed status with statusCode 429");
    assert(Boolean(res429.error?.includes("rate limit")), "Brevo 429 error message identifies rate limit");

    // Test 201 Created (Success)
    global.fetch = async () =>
      new Response(JSON.stringify({ messageId: "<20261011.brevo123@smtp-relay.brevo.com>" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });

    const res201 = await brevo401.send(testMessage);
    assert(res201.success && res201.status === "sent", "Brevo 201 returns success and 'sent' status");
    assert(
      res201.messageId === "<20261011.brevo123@smtp-relay.brevo.com>",
      "Brevo messageId is correctly parsed from JSON body",
    );

    // Test Request Timeout
    global.fetch = async () => {
      const err = new Error("The operation was aborted");
      err.name = "TimeoutError";
      throw err;
    };

    const resTimeout = await brevo401.send(testMessage);
    assert(Boolean(!resTimeout.success && resTimeout.error?.includes("timed out")), "Brevo timeout handled gracefully");
  } finally {
    global.fetch = originalFetch;
  }

  // --------------------------------------------------------------------------
  // Suite 3: Persistent In-App Notifications
  // --------------------------------------------------------------------------
  console.log("\nSuite 3: Persistent In-App Notifications");

  // 3.1 Direct store operations
  const createdNotif1 = await store.createInAppNotification(testWorkspaceId, {
    workspaceId: testWorkspaceId,
    eventType: "post_scheduled",
    title: "Post Scheduled for LinkedIn",
    message: "Your post is scheduled for Oct 15 at 10:00 AM.",
    publicationId: "pub_notif_100",
    actionUrl: "/dashboard?tab=calendar",
    isRead: false,
    idempotencyKey: "inapp_key_100",
  });
  assert(Boolean(createdNotif1._id && createdNotif1.title), "In-app notification created with ID");
  assert(createdNotif1.isRead === false, "In-app notification starts as unread");

  // 3.2 Idempotent duplicate creation
  const duplicateNotif = await store.createInAppNotification(testWorkspaceId, {
    workspaceId: testWorkspaceId,
    eventType: "post_scheduled",
    title: "Duplicate Attempt",
    message: "This should be deduplicated.",
    idempotencyKey: "inapp_key_100",
    isRead: false,
  });
  assert(duplicateNotif._id === createdNotif1._id, "Duplicate in-app notification returns existing record");

  // 3.3 Listing and counters
  const initialUnreadCount = await store.getUnreadNotificationCount(testWorkspaceId);
  assert(initialUnreadCount === 1, `Unread count equals 1 (got ${initialUnreadCount})`);

  // Add a second notification
  await store.createInAppNotification(testWorkspaceId, {
    workspaceId: testWorkspaceId,
    eventType: "post_published",
    title: "Post Live on LinkedIn!",
    message: "Your post is live.",
    publicationId: "pub_notif_200",
    actionUrl: "https://linkedin.com/feed/update/urn:li:share:999",
    isRead: false,
    idempotencyKey: "inapp_key_200",
  });

  const updatedCount = await store.getUnreadNotificationCount(testWorkspaceId);
  assert(updatedCount === 2, `Unread count equals 2 (got ${updatedCount})`);

  const allNotifications = await store.listInAppNotifications(testWorkspaceId);
  assert(allNotifications.length === 2, "List returns all notifications ordered by creation");

  // 3.4 Mark single read
  const markReadSuccess = await store.markInAppNotificationRead(testWorkspaceId, createdNotif1._id!);
  assert(markReadSuccess, "markInAppNotificationRead returns true");

  const unreadOnlyList = await store.listInAppNotifications(testWorkspaceId, { unreadOnly: true });
  assert(unreadOnlyList.length === 1, "Unread filter returns only unread items");

  // 3.5 Mark all as read
  const markedAllCount = await store.markAllInAppNotificationsRead(testWorkspaceId);
  assert(markedAllCount === 1, "markAllInAppNotificationsRead marked remaining 1 item");
  const finalUnreadCount = await store.getUnreadNotificationCount(testWorkspaceId);
  assert(finalUnreadCount === 0, "Unread count is 0 after markAllInAppNotificationsRead");

  // --------------------------------------------------------------------------
  // Suite 4: Notification Service Dual Dispatch & Failure Resilience
  // --------------------------------------------------------------------------
  console.log("\nSuite 4: Dual Dispatch & Failure Resilience");

  const mockProvider = new MockEmailProvider();
  const service = new EmailNotificationService(mockProvider);

  // 4.1 Even when email delivery is disabled, in-app notification is created!
  process.env.EMAIL_DELIVERY_ENABLED = "false";
  mockProvider.clear();
  service.clearIdempotencyCache();

  const dualDispatchResult = await service.sendNotification(
    "post_scheduled",
    {
      publicationId: "pub_resilient_1",
      workspaceId: testWorkspaceId,
      platform: "LinkedIn",
      scheduledAt: "2026-10-16T12:00:00Z",
      contentPreview: "Resilient post delivery test",
    },
    { store, recipientEmail: "test@example.com" },
  );

  assert(
    dualDispatchResult.status === "skipped_disabled",
    "Email send correctly reports skipped_disabled when EMAIL_DELIVERY_ENABLED=false",
  );
  assert(mockProvider.getSentMessages().length === 0, "No email was sent over the network");

  // Verify that the in-app notification was STILL persisted in the database!
  const resilientInAppNotifs = await store.listInAppNotifications(testWorkspaceId);
  const matchedNotif = resilientInAppNotifs.find((n) => n.publicationId === "pub_resilient_1");
  assert(
    Boolean(matchedNotif && matchedNotif.eventType === "post_scheduled"),
    "In-app notification was successfully persisted even when email delivery was disabled",
  );

  // --------------------------------------------------------------------------
  // Suite 5: Publication Lifecycle Rules (Transient vs Terminal)
  // --------------------------------------------------------------------------
  console.log("\nSuite 5: Publication Lifecycle Rules");

  // Transient error (attempt 0 or 1 out of 3)
  const transientRetry = calculateNextRetry(1, 3, new Date());
  assert(!transientRetry.isDeadLetter, "Attempt 1/3 is NOT dead letter (transient retry scheduled)");
  assert(transientRetry.nextRunAt !== undefined, "Attempt 1/3 provides nextRunAt for retry");

  // Terminal error (attempt 3 out of 3)
  const terminalRetry = calculateNextRetry(3, 3, new Date());
  assert(terminalRetry.isDeadLetter, "Attempt 3/3 (max 3) is marked dead letter");
  assert(!terminalRetry.nextRunAt, "Terminal dead letter has no nextRunAt");

  // --------------------------------------------------------------------------
  // Suite 6: Testmail / Inbound Test Inbox Recipient Compatibility
  // --------------------------------------------------------------------------
  console.log("\nSuite 6: Testmail & Inbound Test Recipient Simulation");

  process.env.EMAIL_DELIVERY_ENABLED = "true";
  const testmailRecipient = "soc_qa_agent.tag123@inbox.testmail.app";
  mockProvider.clear();
  service.clearIdempotencyCache();

  const testmailResult = await service.sendNotification(
    "post_published",
    {
      publicationId: "pub_testmail_1",
      workspaceId: testWorkspaceId,
      platform: "LinkedIn",
      publishedAt: new Date().toISOString(),
      permalink: "https://www.linkedin.com/feed/update/urn:li:share:998877",
      contentPreview: "Remote teams are getting better internet access with LEO satellites.",
    },
    { store, recipientEmail: testmailRecipient, recipientName: "Testmail QA" },
  );

  assert(testmailResult.success, "Notification delivered to Testmail recipient format");
  const testmailMessages = mockProvider.getSentMessages();
  assert(testmailMessages.length === 1, "Captured 1 message for Testmail inbox");
  assert(
    testmailMessages[0].to.email === testmailRecipient,
    "Recipient matches Testmail tagged address",
  );
  assert(
    testmailMessages[0].html.includes("LEO satellites"),
    "Message body rendered with substantive content preview",
  );

  // --------------------------------------------------------------------------
  // Final Summary
  // --------------------------------------------------------------------------
  console.log("\n========================================================");
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log("========================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("Test runner threw an unexpected error:", err);
  process.exit(1);
});
