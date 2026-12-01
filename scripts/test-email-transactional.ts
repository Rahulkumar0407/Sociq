/**
 * SOCIQ Transactional Email — Behavioural Suite
 *
 * Drives the REAL service, the REAL lifecycle helpers, the REAL auth
 * provisioning path and the REAL automation dispatcher against an in-memory
 * store. Only three things are substituted:
 *   - the store (MemoryBackend, a fresh instance per scenario),
 *   - the provider (MockEmailProvider, so no network and no real send),
 *   - the API publisher for `x` (a recording publisher, no social API call).
 *
 * Sections:
 *   A. Service + durable delivery ledger: disabled gate, claim/complete,
 *      duplicate and restart dedupe, sanitized failures, backoff retries,
 *      force resends and the in-app notification fallback.
 *   B. Event eligibility gates for the two publication helpers.
 *   C. Welcome signup integration through `provisionAuthenticatedUser`.
 *   D. Dispatcher integration: email strictly after the durable
 *      `api_published` write + activity, the publisher mismatch guard, a
 *      provider failure that must not change the publication outcome, the
 *      removal of the legacy generic event, and the executed reconciliation
 *      path.
 *   E. Confirmation-route contract (static; the route's auth boundary cannot
 *      be executed without a live Supabase project).
 *   F. Migration 0016 ↔ Supabase backend schema parity.
 *   G. Cron notification worker wiring (auth, sweep, response contract).
 *
 * Hermetic: `MemoryBackend` + `MockEmailProvider` only. No network, no Brevo,
 * no live sends, no `.env.local` read.
 *
 *   npx tsx scripts/test-email-transactional.ts
 *
 * Exits non-zero if any assertion fails.
 */
import fs from "node:fs";
import path from "node:path";
import { MemoryBackend } from "@/lib/db/memoryStore";
import {
  EMAIL_MAX_DELIVERY_ATTEMPTS,
  EmailNotificationService,
  MockEmailProvider,
  emailService,
  nextEmailRetryAt,
} from "@/lib/email";
import { GET as cronNotificationsGet } from "@/app/api/cron/notifications/route";
import {
  sendAutonomousPublicationEmail,
  sendScheduledPublicationEmail,
} from "@/lib/email/events";
import { FALLBACK_APP_URL } from "@/lib/email/templates/url";
import { provisionAuthenticatedUser } from "@/lib/auth/provisioning";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { registerPublisher } from "@/lib/publishing/registry";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import type {
  EmailMessage,
  EmailSendResult,
  PostPublishedAutonomousPayload,
} from "@/lib/email/types";
import type { PublishResult } from "@/lib/publishing/types";
import type { IPublication, SocialPlatform } from "@/lib/types";

/* --------------------------------------------------------------------------
   Environment. `EMAIL_DELIVERY_ENABLED` is read on every call (never cached at
   import time), so it can be flipped per scenario. The app-URL variables are
   cleared so the asserted dashboard URLs are the documented fallback instead of
   whatever the developer's shell happens to hold. Nothing is read from
   .env.local.
   -------------------------------------------------------------------------- */
process.env.EMAIL_DELIVERY_ENABLED = "true";
delete process.env.NEXT_PUBLIC_APP_URL;
delete process.env.APP_URL;

const FALLBACK_DASHBOARD = `${FALLBACK_APP_URL}/dashboard`;

/* --------------------------------------------------------------------------
   The publisher registry is process-global, so the recording API publisher for
   `x` is registered exactly once, here. `x` is used because the dispatcher
   resolves it through the registry; `linkedin` + `api` constructs the real
   LinkedInPublisher (it needs the store for token refresh) and cannot be
   intercepted.
   -------------------------------------------------------------------------- */
registerPublisher("api:linkedin", {
  platform: "linkedin",
  deliveryMode: "api",
  async publish() {
    return {
      success: true,
      platform: "linkedin",
      publishedAt: new Date(),
      externalPostId: "urn:li:share:test_1",
      externalUrl: "https://www.linkedin.com/feed/update/urn:li:share:test_1",
      verified: true,
    } as PublishResult;
  },
});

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

/* ------------------------------- helpers --------------------------------- */

interface SeededWorkspace {
  store: MemoryBackend;
  workspaceId: string;
  ownerId: string;
  ownerEmail: string;
}

/** A fresh store with one owner + workspace, so a recipient can be resolved. */
async function seedWorkspace(tag: string): Promise<SeededWorkspace> {
  const store = new MemoryBackend();
  await store.init();
  const ownerId = `user_${tag}`;
  const ownerEmail = `owner_${tag}@example.com`;
  await store.createUser({ _id: ownerId, email: ownerEmail, name: "Owner" });
  const workspace = await store.createWorkspace({
    name: `Workspace ${tag}`,
    slug: `ws-${tag}`,
    ownerId,
  });
  await store.createMembership({
    userId: ownerId,
    workspaceId: workspace._id!,
    role: "owner",
  });
  return { store, workspaceId: workspace._id!, ownerId, ownerEmail };
}

/** Inject the mock provider into the singleton and clear the in-process cache. */
function installProvider(provider: MockEmailProvider): void {
  emailService.setProvider(provider);
  emailService.clearIdempotencyCache();
}

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`])(\/\/[^\n]*)$/gm, "$1");
}

const PUBLISHED_AT = "2026-10-15T14:30:00Z";
const GATE_EXCERPT = "Field teams are getting better satellite internet access.";

/* ---------------------- A. service + durable ledger ---------------------- */

async function sectionA(): Promise<void> {
  console.log("\nSuite A: Service + durable delivery ledger");

  // A1 — disabled.
  {
    const { store, workspaceId } = await seedWorkspace("a1");
    const provider = new MockEmailProvider();
    installProvider(provider);
    process.env.EMAIL_DELIVERY_ENABLED = "false";
    try {
      const result = await emailService.sendNotification(
        "post_published_autonomous",
        {
          publicationId: "pub_a1",
          workspaceId,
          platform: "x",
          publishedAt: PUBLISHED_AT,
          externalPostId: "x_1",
        },
        { store },
      );
      assert(result.status === "skipped_disabled", "disabled delivery reports skipped_disabled");
      assert(provider.getSentMessages().length === 0, "disabled delivery makes no provider call");
      assert(
        (await store.getEmailDelivery("email_published_autonomous_pub_a1")) === null,
        "disabled delivery claims no ledger row (nothing was attempted)",
      );
      const inApp = await store.listInAppNotifications(workspaceId);
      assert(
        inApp.length === 1 && inApp[0].eventType === "post_published_autonomous",
        "the in-app notification is still created while email is disabled",
      );
    } finally {
      process.env.EMAIL_DELIVERY_ENABLED = "true";
    }
  }

  // A2 — enabled: claim, send, ledger.
  {
    const { store, workspaceId, ownerEmail } = await seedWorkspace("a2");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const key = "email_published_autonomous_pub_a2";
    const result = await emailService.sendNotification(
      "post_published_autonomous",
      {
        publicationId: "pub_a2",
        workspaceId,
        platform: "x",
        publishedAt: PUBLISHED_AT,
        externalPostId: "x_2",
      },
      { store },
    );
    assert(result.success && result.status === "sent", "an enabled delivery reports sent");
    const ledger = await store.getEmailDelivery(key);
    assert(ledger?.status === "sent", "the ledger records the delivery as sent");
    assert(ledger?.attempts === 0, "a first-try success consumes no retry attempt");
    assert(Boolean(ledger?.providerMessageId), "the provider message id is recorded");
    assert(ledger?.nextRetryAt === undefined, "a successful delivery schedules no retry");
    assert(
      provider.getLastMessage()?.idempotencyKey === key,
      "the provider message carries email_published_autonomous_<publicationId>",
    );
    assert(
      provider.getLastMessage()?.to.email === ownerEmail,
      "the recipient is resolved from the workspace owner",
    );
  }

  // A2b — the documented key for every event the system sends.
  {
    const { store, workspaceId } = await seedWorkspace("a2b");
    const provider = new MockEmailProvider();
    installProvider(provider);
    await emailService.sendNotification(
      "account_created",
      { userId: "usr_a2b", email: "welcome_a2b@example.com", name: "A2B" },
      { store },
    );
    await emailService.sendNotification(
      "post_published_scheduled",
      {
        publicationId: "pub_a2b",
        workspaceId,
        platform: "linkedin",
        publishedAt: PUBLISHED_AT,
        externalPostId: "urn:li:share:1",
      },
      { store },
    );
    const keys = provider.getSentMessages().map((message) => message.idempotencyKey);
    assert(keys.includes("email_welcome_usr_a2b"), "account_created uses email_welcome_<userId>");
    assert(
      keys.includes("email_published_scheduled_pub_a2b"),
      "post_published_scheduled uses email_published_scheduled_<publicationId>",
    );
  }

  // A3 — duplicate, then a "restarted process" sharing the same ledger.
  {
    const { store, workspaceId } = await seedWorkspace("a3");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const payload = {
      publicationId: "pub_a3",
      workspaceId,
      platform: "x",
      publishedAt: PUBLISHED_AT,
      externalPostId: "x_3",
    };
    const first = await emailService.sendNotification(
      "post_published_autonomous",
      payload,
      { store },
    );
    const second = await emailService.sendNotification(
      "post_published_autonomous",
      payload,
      { store },
    );
    assert(
      first.status === "sent" && second.status === "skipped_duplicate",
      "a duplicate event is reported as skipped_duplicate",
    );
    assert(provider.getSentMessages().length === 1, "a duplicate event makes exactly one send");

    // A new service instance has a cold in-process Set but sees the same store,
    // which is exactly the shape of a process restart.
    const restarted = new EmailNotificationService(provider);
    const third = await restarted.sendNotification(
      "post_published_autonomous",
      payload,
      { store },
    );
    assert(
      third.status === "skipped_duplicate",
      "dedupe survives a restart (durable ledger, not the in-process Set)",
    );
    assert(provider.getSentMessages().length === 1, "a restart produces no extra provider send");
    assert(
      (await store.getEmailDelivery("email_published_autonomous_pub_a3"))?.status === "sent",
      "the ledger still holds the original delivery",
    );
  }

  // A4 — no stable identity: refuse rather than collapse unrelated events.
  {
    const { store, workspaceId } = await seedWorkspace("a4");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const result = await emailService.sendNotification(
      "post_published_autonomous",
      { workspaceId, platform: "x" } as unknown as PostPublishedAutonomousPayload,
      { store },
    );
    assert(
      result.success === false && result.status === "failed",
      "an event with no stable id fails instead of sending",
    );
    assert(provider.getSentMessages().length === 0, "an event with no stable id makes no send");
    assert(
      /stable identifier/i.test(result.error ?? ""),
      "the refusal explains the missing idempotency protection",
    );
  }

  // A5 — provider failure: sanitized, scheduled for retry, no side effects.
  {
    const { store, workspaceId, ownerEmail } = await seedWorkspace("a5");
    const provider = new MockEmailProvider();
    installProvider(provider);

    const publication = await store.createPublication(workspaceId, {
      workspaceId,
      contentVariantId: "var_a5",
      platform: "x",
      status: "scheduled",
      deliveryMode: "api",
      scheduledAt: new Date(Date.now() + 3_600_000),
    });
    const key = `email_published_autonomous_${publication._id!}`;
    const account = await store.createSocialAccount(workspaceId, {
      workspaceId,
      platform: "x",
      accountId: "acct-a5",
      accountHandle: "sociq-a5",
      isActive: true,
      status: "connected",
    } as never);

    provider.simulateError(
      500,
      `Brevo rejected api-key=super-secret-value for ${ownerEmail}`,
    );
    const before = Date.now();
    const result = await emailService.sendNotification(
      "post_published_autonomous",
      {
        publicationId: publication._id!,
        workspaceId,
        platform: "x",
        publishedAt: PUBLISHED_AT,
        externalPostId: "x_5",
      },
      { store },
    );
    const after = Date.now();

    assert(result.success === false && result.status === "failed", "a provider rejection reports failed");
    const error = result.error ?? "";
    assert(!error.includes(ownerEmail), "the returned error never contains the recipient address");
    assert(!error.includes("super-secret-value"), "the returned error never contains the credential");
    assert(
      error.includes("[redacted-email]"),
      "the returned error is sanitized (positive control for the scrub)",
    );

    const ledger = await store.getEmailDelivery(key);
    assert(ledger?.status === "failed", "the ledger records the failure");
    assert(ledger?.attempts === 1, "the first failure records exactly one attempt");
    assert(
      Boolean(ledger) &&
        !(ledger?.lastError ?? "").includes(ownerEmail) &&
        !(ledger?.lastError ?? "").includes("super-secret-value"),
      "the ledger error is sanitized too",
    );
    const retryAt = ledger?.nextRetryAt?.getTime();
    const earliest = nextEmailRetryAt(1, new Date(before)).getTime();
    const latest = nextEmailRetryAt(1, new Date(after)).getTime();
    assert(
      retryAt !== undefined && retryAt >= earliest && retryAt <= latest,
      "the failure arms the first backoff step (+5m) inside the call window",
    );

    const untouchedPublication = await store.getPublicationById(workspaceId, publication._id!);
    assert(
      untouchedPublication?.status === "scheduled" && !untouchedPublication?.errorMessage,
      "a failed confirmation email never mutates the publication",
    );
    assert(
      untouchedPublication?.externalPostId === undefined,
      "…and never invents an external post id",
    );
    const untouchedAccount = await store.getSocialAccount(workspaceId, account._id!);
    assert(
      untouchedAccount?.status === "connected",
      "a failed confirmation email never mutates the social account",
    );
    const inApp = await store.listInAppNotifications(workspaceId);
    assert(
      inApp.some((notification) => notification.publicationId === publication._id),
      "the in-app notification is persisted even when the provider fails",
    );
  }

  // A6 — retry a due failure, then prove a sent row is not retried again.
  {
    const { store } = await seedWorkspace("a6");
    const failing = new MockEmailProvider();
    installProvider(failing);
    const key = "email_welcome_usr_a6";
    failing.simulateError(500, "Brevo rejected the message.");
    const first = await emailService.sendNotification(
      "account_created",
      { userId: "usr_a6", email: "a6@example.com", name: "A6" },
      { store },
    );
    assert(first.status === "failed", "the welcome email fails against a failing provider");

    // A retry tick runs with a healthy provider and the backoff already elapsed.
    const healthy = new MockEmailProvider();
    emailService.setProvider(healthy);
    await store.updateEmailDelivery(key, { nextRetryAt: new Date(Date.now() - 60_000) });
    const summary = await emailService.retryDueEmailDeliveries(store, { now: new Date() });
    assert(
      summary.attempted === 1 && summary.sent === 1,
      "a due failure is retried exactly once and succeeds",
    );
    assert(healthy.getSentMessages().length === 1, "the retry performs exactly one send");
    assert(
      healthy.getLastMessage()?.idempotencyKey === key,
      "the retry reuses the original idempotency key",
    );
    assert(
      healthy.getLastMessage()?.to.email === "a6@example.com",
      "the retry re-renders from the ledger's stored recipient",
    );
    assert((await store.getEmailDelivery(key))?.status === "sent", "the ledger records the retry as sent");

    const again = await emailService.retryDueEmailDeliveries(store, { now: new Date() });
    assert(
      again.attempted === 0 && healthy.getSentMessages().length === 1,
      "a delivered retry is not due again and is not re-sent",
    );
  }

  // A7 — a failure whose backoff has not elapsed is not retried.
  {
    const { store } = await seedWorkspace("a7");
    const provider = new MockEmailProvider();
    installProvider(provider);
    provider.simulateError(500, "Brevo rejected the message.");
    const first = await emailService.sendNotification(
      "account_created",
      { userId: "usr_a7", email: "a7@example.com", name: "A7" },
      { store },
    );
    assert(first.status === "failed", "the welcome email fails so a backoff is armed");
    const summary = await emailService.retryDueEmailDeliveries(store, { now: new Date() });
    assert(
      summary.attempted === 0 && summary.sent === 0,
      "a failure whose backoff has not elapsed is not retried",
    );
    assert(provider.getSentMessages().length === 0, "nothing is sent before the backoff elapses");
  }

  // A8 — deterministic backoff sequence.
  {
    const base = new Date("2026-10-15T12:00:00.000Z");
    const attempts = [1, 2, 3, 4, 5, 9];
    const expectedMinutes = [5, 15, 45, 120, 360, 360];
    for (let i = 0; i < attempts.length; i++) {
      const at = nextEmailRetryAt(attempts[i], base);
      assert(
        at.getTime() === base.getTime() + expectedMinutes[i] * 60_000,
        `nextEmailRetryAt(${attempts[i]}) schedules +${expectedMinutes[i]}m`,
      );
    }
    assert(
      nextEmailRetryAt(0, base).getTime() === base.getTime() + 5 * 60_000,
      "attempt 0 (defensive) behaves like the first failure",
    );
    assert(
      nextEmailRetryAt(2, base).getTime() > nextEmailRetryAt(1, base).getTime(),
      "the backoff sequence is monotonic",
    );
    assert(nextEmailRetryAt(1).getTime() > Date.now(), "the backoff always schedules into the future");
  }

  // A9 — force resends despite an existing sent row.
  {
    const { store, workspaceId } = await seedWorkspace("a9");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const payload = {
      publicationId: "pub_a9",
      workspaceId,
      platform: "x",
      publishedAt: PUBLISHED_AT,
      externalPostId: "x_9",
    };
    await emailService.sendNotification("post_published_autonomous", payload, { store });
    const forced = await emailService.sendNotification("post_published_autonomous", payload, {
      store,
      force: true,
    });
    assert(forced.status === "sent", "force: true resends despite a sent ledger row");
    assert(provider.getSentMessages().length === 2, "the forced resend reaches the provider a second time");
    assert(
      (await store.getEmailDelivery("email_published_autonomous_pub_a9"))?.status === "sent",
      "the ledger still reports the key as sent",
    );
  }

  // A10 — a ledger that throws must fall back to in-process dedupe rather than
  // removing dedupe entirely.
  {
    const { store, workspaceId } = await seedWorkspace("a10");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const originalClaim = store.claimEmailDelivery.bind(store);
    let claimCalls = 0;
    store.claimEmailDelivery = (async () => {
      claimCalls += 1;
      throw new Error("ledger unavailable");
    }) as typeof store.claimEmailDelivery;
    try {
      const payload = {
        publicationId: "pub_a10",
        workspaceId,
        platform: "x",
        publishedAt: PUBLISHED_AT,
        externalPostId: "x_10",
      };
      const first = await emailService.sendNotification("post_published_autonomous", payload, {
        store,
      });
      const second = await emailService.sendNotification("post_published_autonomous", payload, {
        store,
      });
      assert(claimCalls === 2, "a throwing ledger is consulted on every attempt");
      assert(first.status === "sent", "the first send proceeds despite the ledger failure");
      assert(
        second.status === "skipped_duplicate",
        "the second send is deduped by the in-process fallback",
      );
      assert(provider.getSentMessages().length === 1, "a throwing ledger still sends exactly once");
    } finally {
      store.claimEmailDelivery = originalClaim;
    }
  }

  // A11 — a permanently failing delivery stops at the attempt cap.
  {
    const { store, workspaceId, ownerEmail } = await seedWorkspace("a11");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const key = "email_published_autonomous_pub_a11";
    await store.claimEmailDelivery(
      {
        idempotencyKey: key,
        event: "post_published_autonomous",
        workspaceId,
        recipientEmail: ownerEmail,
        payload: {
          publicationId: "pub_a11",
          workspaceId,
          platform: "x",
          publishedAt: PUBLISHED_AT,
          externalPostId: "x_11",
        },
      },
      new Date(),
    );
    await store.updateEmailDelivery(key, {
      status: "failed",
      attempts: EMAIL_MAX_DELIVERY_ATTEMPTS - 1,
      nextRetryAt: new Date(Date.now() - 60_000),
      lastError: "provider down",
    });
    provider.simulateError(500, "still down");
    const lastAllowed = await emailService.retryDueEmailDeliveries(store, { now: new Date() });
    assert(lastAllowed.attempted === 1, "the last permitted retry is attempted");
    assert(provider.getSentMessages().length === 0, "the failing provider still sends nothing");
    const capped = await store.getEmailDelivery(key);
    assert(capped?.status === "skipped", "the row becomes terminal skipped at the cap");
    assert(
      capped?.attempts === EMAIL_MAX_DELIVERY_ATTEMPTS,
      "the recorded attempts equal the documented cap",
    );
    assert(capped?.nextRetryAt === undefined, "a terminal row is no longer scheduled for retry");

    provider.clear();
    const later = await emailService.retryDueEmailDeliveries(store, {
      now: new Date(Date.now() + 7 * 60 * 60 * 1000),
    });
    assert(later.attempted === 0, "a capped row is never listed for retry again");
    assert(provider.getSentMessages().length === 0, "no hidden send happens after the cap");
  }

  // A12 — rows already past the cap (written before this limit existed) are
  // retired without a provider call.
  {
    const { store, workspaceId, ownerEmail } = await seedWorkspace("a12");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const key = "email_published_autonomous_pub_a12";
    await store.claimEmailDelivery(
      {
        idempotencyKey: key,
        event: "post_published_autonomous",
        workspaceId,
        recipientEmail: ownerEmail,
        payload: {
          publicationId: "pub_a12",
          workspaceId,
          platform: "x",
          publishedAt: PUBLISHED_AT,
          externalPostId: "x_12",
        },
      },
      new Date(),
    );
    await store.updateEmailDelivery(key, {
      status: "failed",
      attempts: EMAIL_MAX_DELIVERY_ATTEMPTS + 3,
      nextRetryAt: new Date(Date.now() - 60_000),
      lastError: "ancient failure",
    });
    const sweep = await emailService.retryDueEmailDeliveries(store, { now: new Date() });
    assert(
      sweep.attempted === 1 && sweep.skipped === 1,
      "an over-cap legacy row is retired as skipped",
    );
    assert(provider.getSentMessages().length === 0, "an over-cap row never reaches the provider");
    const retired = await store.getEmailDelivery(key);
    assert(retired?.status === "skipped", "the legacy row is terminal");
    assert(
      retired?.lastError?.includes("Retry limit reached") === true,
      "the terminal reason explains the cap",
    );
    assert(
      retired?.nextRetryAt === undefined,
      "a retired row drops its stale retry timestamp",
    );
  }

  // A13 — a process that died after claiming leaves a stale pending row, which
  // the sweep must recover exactly once.
  {
    const { store, workspaceId, ownerEmail } = await seedWorkspace("a13");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const key = "email_published_autonomous_pub_a13";
    const claimedAt = new Date();
    await store.claimEmailDelivery(
      {
        idempotencyKey: key,
        event: "post_published_autonomous",
        workspaceId,
        recipientEmail: ownerEmail,
        payload: {
          publicationId: "pub_a13",
          workspaceId,
          platform: "x",
          publishedAt: PUBLISHED_AT,
          externalPostId: "x_13",
        },
      },
      claimedAt,
    );
    const fresh = await emailService.retryDueEmailDeliveries(store, {
      now: new Date(claimedAt.getTime() + 60_000),
    });
    assert(fresh.attempted === 0, "a fresh pending claim inside the lease is not re-driven");

    const recovered = await emailService.retryDueEmailDeliveries(store, {
      now: new Date(claimedAt.getTime() + 11 * 60_000),
    });
    assert(recovered.sent === 1, "an abandoned pending claim is recovered once");
    assert(
      provider.getSentMessages().length === 1,
      "the orphaned email is delivered exactly once",
    );
    const recovered2 = await store.getEmailDelivery(key);
    assert(recovered2?.status === "sent", "the recovered row is marked sent");
    assert(
      recovered2?.nextRetryAt === undefined,
      "a recovered row is no longer scheduled for retry",
    );

    const again = await emailService.retryDueEmailDeliveries(store, {
      now: new Date(claimedAt.getTime() + 12 * 60_000),
    });
    assert(again.attempted === 0, "a recovered row is never sent twice");
  }
}

/* ------------------------- B. event eligibility gates --------------------- */

function autonomousPublication(
  workspaceId: string,
  override: Partial<IPublication> = {},
): IPublication {
  return {
    _id: "pub_gate_autonomous",
    workspaceId,
    contentVariantId: "var_gate",
    platform: "x",
    status: "api_published",
    deliveryMode: "api",
    publishedAt: new Date(PUBLISHED_AT),
    externalPostId: "x_post_1",
    externalUrl: "https://x.com/sociq/status/x_post_1",
    ...override,
  };
}

function scheduledPublication(
  workspaceId: string,
  override: Partial<IPublication> = {},
): IPublication {
  return {
    _id: "pub_gate_scheduled",
    workspaceId,
    contentVariantId: "var_gate",
    platform: "linkedin",
    status: "user_published",
    deliveryMode: "assisted",
    publishedAt: new Date(PUBLISHED_AT),
    externalUrl: "https://www.linkedin.com/feed/update/urn:li:share:7280000000000000000",
    ...override,
  };
}

interface GateOutcome {
  result: EmailSendResult;
  provider: MockEmailProvider;
}

/** One gate case against a fresh store, so no ledger state can leak across cases. */
async function runGate(input: {
  tag: string;
  label: string;
  helper: "autonomous" | "scheduled";
  build: (workspaceId: string) => IPublication;
  expectSend: boolean;
}): Promise<GateOutcome> {
  const { store, workspaceId } = await seedWorkspace(input.tag);
  const provider = new MockEmailProvider();
  installProvider(provider);
  const publication = input.build(workspaceId);
  const result =
    input.helper === "autonomous"
      ? await sendAutonomousPublicationEmail({ publication, contentPreview: GATE_EXCERPT, store })
      : await sendScheduledPublicationEmail({ publication, contentPreview: GATE_EXCERPT, store });

  const sends = provider.getSentMessages().length;
  assert(
    sends === (input.expectSend ? 1 : 0),
    `${input.label}: ${input.expectSend ? "exactly one send" : "no send"}`,
  );
  assert(
    result.status === (input.expectSend ? "sent" : "skipped_ineligible"),
    `${input.label}: reported as ${input.expectSend ? "sent" : "skipped_ineligible"}`,
  );
  return { result, provider };
}

async function sectionB(): Promise<void> {
  console.log("\nSuite B: Event eligibility gates");

  const eligibleAutonomous = await runGate({
    tag: "gate-auto-ok",
    label: "autonomous: api_published + api + real external id",
    helper: "autonomous",
    build: (workspaceId) => autonomousPublication(workspaceId, { _id: "pub_gate_auto_ok" }),
    expectSend: true,
  });
  assert(
    eligibleAutonomous.provider.getLastMessage()?.idempotencyKey ===
      "email_published_autonomous_pub_gate_auto_ok",
    "autonomous: the eligible send uses the autonomous key",
  );

  const autonomousRejections: Array<{
    tag: string;
    label: string;
    override: Partial<IPublication>;
  }> = [
    { tag: "gate-auto-user", label: "autonomous: status user_published", override: { _id: "pub_gate_auto_user", status: "user_published" } },
    { tag: "gate-auto-assisted-mode", label: "autonomous: deliveryMode assisted", override: { _id: "pub_gate_auto_assisted_mode", deliveryMode: "assisted" } },
    { tag: "gate-auto-no-id", label: "autonomous: no externalPostId", override: { _id: "pub_gate_auto_no_id", externalPostId: undefined } },
    { tag: "gate-auto-blank-id", label: "autonomous: blank externalPostId", override: { _id: "pub_gate_auto_blank_id", externalPostId: "   " } },
    { tag: "gate-auto-assisted-id", label: "autonomous: assisted_ externalPostId", override: { _id: "pub_gate_auto_assisted_id", externalPostId: "assisted_x_123" } },
    { tag: "gate-auto-assisted-meta", label: "autonomous: metadata.assisted", override: { _id: "pub_gate_auto_assisted_meta", metadata: { assisted: true } } },
    { tag: "gate-auto-queued", label: "autonomous: status queued", override: { _id: "pub_gate_auto_queued", status: "queued" } },
    { tag: "gate-auto-publishing", label: "autonomous: status publishing", override: { _id: "pub_gate_auto_publishing", status: "publishing" } },
    { tag: "gate-auto-reconciling", label: "autonomous: status reconciling", override: { _id: "pub_gate_auto_reconciling", status: "reconciling" } },
    { tag: "gate-auto-failed", label: "autonomous: status failed", override: { _id: "pub_gate_auto_failed", status: "failed" } },
    { tag: "gate-auto-scheduled", label: "autonomous: status scheduled", override: { _id: "pub_gate_auto_scheduled", status: "scheduled" } },
    { tag: "gate-auto-ready", label: "autonomous: status ready_to_publish", override: { _id: "pub_gate_auto_ready", status: "ready_to_publish" } },
    { tag: "gate-auto-missed", label: "autonomous: status missed", override: { _id: "pub_gate_auto_missed", status: "missed" } },
    { tag: "gate-auto-cancelled", label: "autonomous: status cancelled", override: { _id: "pub_gate_auto_cancelled", status: "cancelled" } },
    { tag: "gate-auto-draft", label: "autonomous: status draft", override: { _id: "pub_gate_auto_draft", status: "draft" } },
  ];
  for (const rejection of autonomousRejections) {
    await runGate({
      tag: rejection.tag,
      label: rejection.label,
      helper: "autonomous",
      build: (workspaceId) => autonomousPublication(workspaceId, rejection.override),
      expectSend: false,
    });
  }

  const eligibleScheduled = await runGate({
    tag: "gate-sch-ok",
    label: "scheduled: user_published + publishedAt",
    helper: "scheduled",
    build: (workspaceId) => scheduledPublication(workspaceId, { _id: "pub_gate_sch_ok" }),
    expectSend: true,
  });
  assert(
    eligibleScheduled.provider.getLastMessage()?.idempotencyKey ===
      "email_published_scheduled_pub_gate_sch_ok",
    "scheduled: the eligible send uses the scheduled key",
  );

  const scheduledRejections: Array<{
    tag: string;
    label: string;
    override: Partial<IPublication>;
  }> = [
    { tag: "gate-sch-api", label: "scheduled: status api_published", override: { _id: "pub_gate_sch_api", status: "api_published" } },
    { tag: "gate-sch-failed", label: "scheduled: status failed", override: { _id: "pub_gate_sch_failed", status: "failed" } },
    { tag: "gate-sch-scheduled", label: "scheduled: status scheduled", override: { _id: "pub_gate_sch_scheduled", status: "scheduled" } },
    { tag: "gate-sch-queued", label: "scheduled: status queued", override: { _id: "pub_gate_sch_queued", status: "queued" } },
    { tag: "gate-sch-cancelled", label: "scheduled: status cancelled", override: { _id: "pub_gate_sch_cancelled", status: "cancelled" } },
    { tag: "gate-sch-no-date", label: "scheduled: no publishedAt", override: { _id: "pub_gate_sch_no_date", publishedAt: undefined } },
  ];
  for (const rejection of scheduledRejections) {
    await runGate({
      tag: rejection.tag,
      label: rejection.label,
      helper: "scheduled",
      build: (workspaceId) => scheduledPublication(workspaceId, rejection.override),
      expectSend: false,
    });
  }

  // A LinkedIn URN we cannot verify is not a public permalink.
  {
    const { provider } = await runGate({
      tag: "gate-urn",
      label: "autonomous: unverified synthesized LinkedIn URN with metadata.verified !== true",
      helper: "autonomous",
      build: (workspaceId) =>
        autonomousPublication(workspaceId, {
          _id: "pub_gate_urn",
          platform: "linkedin",
          externalPostId: "urn:li:post:op-1",
          externalUrl: "https://www.linkedin.com/feed/update/urn:li:post:op-1",
          metadata: {},
        }),
      expectSend: true,
    });
    const message = provider.getLastMessage()!;
    assert(
      message.html.includes(`href="${FALLBACK_DASHBOARD}"`),
      "an unverified synthesized URN sends the dashboard CTA instead of the fake permalink",
    );
    assert(
      !message.html.includes("linkedin.com/feed/update") &&
        !message.text.includes("urn:li:post:op-1"),
      "the synthesized permalink appears nowhere in the message",
    );
    assert(
      message.text.includes(`Open your dashboard: ${FALLBACK_DASHBOARD}`),
      "the text alternative uses the same dashboard URL",
    );
  }
  {
    const { provider } = await runGate({
      tag: "gate-urn-verified",
      label: "autonomous: verified LinkedIn URN with metadata.verified === true",
      helper: "autonomous",
      build: (workspaceId) =>
        autonomousPublication(workspaceId, {
          _id: "pub_gate_urn_verified",
          platform: "linkedin",
          externalPostId: "urn:li:post:op-1",
          externalUrl: "https://www.linkedin.com/feed/update/urn:li:post:op-1",
          metadata: { verified: true },
        }),
      expectSend: true,
    });
    const message = provider.getLastMessage()!;
    assert(
      message.html.includes("https://www.linkedin.com/feed/update/urn:li:post:op-1"),
      "a verified URN is used as the permalink",
    );
    assert(
      message.text.includes("urn:li:post:op-1"),
      "…and in the text alternative",
    );
  }

  // Repeat calls are deduped by the ledger, not by luck.
  {
    const { store, workspaceId } = await seedWorkspace("gate-repeat");
    const provider = new MockEmailProvider();
    installProvider(provider);

    const autonomous = autonomousPublication(workspaceId, { _id: "pub_gate_repeat_auto" });
    const autoFirst = await sendAutonomousPublicationEmail({
      publication: autonomous,
      contentPreview: GATE_EXCERPT,
      store,
    });
    const autoSecond = await sendAutonomousPublicationEmail({
      publication: autonomous,
      contentPreview: GATE_EXCERPT,
      store,
    });
    assert(
      autoFirst.status === "sent" && autoSecond.status === "skipped_duplicate",
      "a repeated autonomous helper call is deduped",
    );
    assert(
      provider.getSentMessages().length === 1 &&
        provider.getLastMessage()?.idempotencyKey ===
          "email_published_autonomous_pub_gate_repeat_auto",
      "…to exactly one send under the autonomous key",
    );

    const scheduled = scheduledPublication(workspaceId, { _id: "pub_gate_repeat_sch" });
    const schFirst = await sendScheduledPublicationEmail({
      publication: scheduled,
      contentPreview: GATE_EXCERPT,
      store,
    });
    const schSecond = await sendScheduledPublicationEmail({
      publication: scheduled,
      contentPreview: GATE_EXCERPT,
      store,
    });
    assert(
      schFirst.status === "sent" && schSecond.status === "skipped_duplicate",
      "a repeated scheduled helper call is deduped",
    );
    const keys = provider.getSentMessages().map((message) => message.idempotencyKey);
    assert(
      keys.includes("email_published_scheduled_pub_gate_repeat_sch"),
      "…under the scheduled key",
    );
    assert(provider.getSentMessages().length === 2, "the two helpers produced one send each");
  }

  // B-last — without a safe permalink the in-app notice must still link to the
  // dashboard, never the bare marketing origin.
  {
    const { store, workspaceId } = await seedWorkspace("gate-no-permalink");
    const provider = new MockEmailProvider();
    installProvider(provider);
    const publication = scheduledPublication(workspaceId, {
      _id: "pub_gate_no_permalink",
      externalUrl: undefined,
    });
    const result = await sendScheduledPublicationEmail({
      publication,
      contentPreview: "No permalink was available for this confirmation.",
      store,
    });
    assert(result.status === "sent", "a scheduled confirmation without a permalink still sends");
    const notice = (await store.listInAppNotifications(workspaceId)).find(
      (notification) => notification.publicationId === "pub_gate_no_permalink",
    );
    assert(
      notice?.actionUrl === FALLBACK_DASHBOARD,
      "…and its in-app notice links to the dashboard, not the marketing root",
    );
  }
}

/* ------------------- C. welcome signup integration ----------------------- */

async function sectionC(): Promise<void> {
  console.log("\nSuite C: Welcome signup integration (provisionAuthenticatedUser)");

  // C1/C2 — brand-new user, then a repeat login.
  {
    const store = new MemoryBackend();
    await store.init();
    const provider = new MockEmailProvider();
    installProvider(provider);
    const profile = {
      id: "user_welcome_new",
      email: "New.User@Example.com",
      name: "New User",
      createdAt: new Date().toISOString(),
    };
    const context = await provisionAuthenticatedUser(profile, store);
    assert(provider.getSentMessages().length === 1, "a brand-new signup sends exactly one welcome email");
    const message = provider.getLastMessage()!;
    assert(
      message.subject === "Welcome to SOCIQ — let's find your first idea",
      "the welcome subject is byte-exact",
    );
    assert(
      message.to.email === "new.user@example.com",
      "the welcome goes to the normalized profile address",
    );
    assert(message.text.includes("New User"), "the welcome greets the new user");
    assert(
      Boolean(context.user._id && context.workspace._id && context.membership._id),
      "provisioning resolves the full context",
    );
    const ledger = await store.getEmailDelivery("email_welcome_user_welcome_new");
    assert(ledger?.status === "sent", "the durable ledger records the welcome as sent");
    assert(
      ledger?.recipientEmail === "new.user@example.com",
      "the ledger stores the recipient it actually used",
    );

    // The recent-signup window still marks this repeat call eligible, so the
    // LEDGER is what has to block the second email.
    await provisionAuthenticatedUser(profile, store);
    assert(
      provider.getSentMessages().length === 1,
      "a repeat provisioning call sends no second welcome email (ledger dedupe, eligibility still true)",
    );
    assert(
      (await store.getEmailDelivery("email_welcome_user_welcome_new"))?.status === "sent",
      "…and the claimed key is unchanged",
    );
  }

  // C3 — an established login (auth account older than the signup window).
  {
    const store = new MemoryBackend();
    await store.init();
    await store.createUser({
      _id: "user_established",
      email: "established@example.com",
      name: "Established",
    });
    const workspace = await store.createWorkspace({
      name: "Established WS",
      slug: "established-ws",
      ownerId: "user_established",
    });
    await store.createMembership({
      userId: "user_established",
      workspaceId: workspace._id!,
      role: "owner",
    });
    const provider = new MockEmailProvider();
    installProvider(provider);
    const context = await provisionAuthenticatedUser(
      {
        id: "user_established",
        email: "established@example.com",
        name: "Established",
        createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      },
      store,
    );
    assert(provider.getSentMessages().length === 0, "an established login sends no welcome email");
    assert(
      (await store.getEmailDelivery("email_welcome_user_established")) === null,
      "…and claims no ledger row",
    );
    assert(context.workspace._id === workspace._id, "…while still resolving the existing workspace");
  }

  // C4 — the real first-login shape: the 0003 trigger already provisioned the
  // profile/workspace, so `isNewUser` is false and only `created_at` is new.
  {
    const store = new MemoryBackend();
    await store.init();
    await store.createUser({
      _id: "user_trigger",
      email: "trigger@example.com",
      name: "Trigger",
    });
    const workspace = await store.createWorkspace({
      name: "Trigger WS",
      slug: "trigger-ws",
      ownerId: "user_trigger",
    });
    await store.createMembership({
      userId: "user_trigger",
      workspaceId: workspace._id!,
      role: "owner",
    });
    const provider = new MockEmailProvider();
    installProvider(provider);
    const context = await provisionAuthenticatedUser(
      {
        id: "user_trigger",
        email: "trigger@example.com",
        name: "Trigger",
        createdAt: new Date().toISOString(),
      },
      store,
    );
    assert(
      provider.getSentMessages().length === 1,
      "a profile already created by the 0003 trigger still receives the welcome email",
    );
    assert(
      (await store.getEmailDelivery("email_welcome_user_trigger"))?.status === "sent",
      "…and is recorded in the ledger",
    );
    assert(
      context.workspace._id === workspace._id,
      "…without duplicating the trigger's workspace",
    );
  }

  // C5 — a throwing provider must not disturb provisioning.
  {
    const store = new MemoryBackend();
    await store.init();
    const provider = new MockEmailProvider();
    provider.send = async (): Promise<EmailSendResult> => {
      throw new Error("provider exploded");
    };
    installProvider(provider);
    const context = await provisionAuthenticatedUser(
      {
        id: "user_throwing",
        email: "throwing@example.com",
        name: "Throwing",
        createdAt: new Date().toISOString(),
      },
      store,
    );
    assert(
      Boolean(context.user._id && context.workspace._id && context.membership._id),
      "a throwing provider never escapes provisioning",
    );
    assert(Boolean(await store.getUserById("user_throwing")), "the user row persists");
    assert(
      Boolean(await store.getWorkspaceById(context.workspace._id!)),
      "the workspace row persists",
    );
    assert(
      (await store.listMembershipsForUser("user_throwing")).length === 1,
      "the membership row persists",
    );
    assert(
      (await store.getEmailDelivery("email_welcome_user_throwing"))?.status === "failed",
      "the throwing provider is still recorded as a failed delivery",
    );
  }

  // C6 — email disabled: provisioning still completes.
  {
    const store = new MemoryBackend();
    await store.init();
    const provider = new MockEmailProvider();
    installProvider(provider);
    process.env.EMAIL_DELIVERY_ENABLED = "false";
    try {
      const context = await provisionAuthenticatedUser(
        {
          id: "user_disabled",
          email: "disabled@example.com",
          name: "Disabled",
          createdAt: new Date().toISOString(),
        },
        store,
      );
      assert(provider.getSentMessages().length === 0, "EMAIL_DELIVERY_ENABLED=false sends no welcome email");
      assert(
        (await store.getEmailDelivery("email_welcome_user_disabled")) === null,
        "…and claims no ledger row",
      );
      assert(
        Boolean(context.user._id && context.workspace._id && context.membership._id),
        "provisioning completes while email is disabled",
      );
    } finally {
      process.env.EMAIL_DELIVERY_ENABLED = "true";
    }
  }
}

/* ------------------------- D. dispatcher integration --------------------- */

/**
 * Reads the publication and the activity log AT SEND TIME, so the ordering
 * claim ("the email is sent only after the durable write and its activity") is
 * proven from the store, not assumed from the call site.
 */
class OrderProbe extends MockEmailProvider {
  public sendAttempts = 0;
  public lastObservation: {
    status: string;
    activityExists: boolean;
    idempotencyKey: string;
  } | null = null;

  private readonly store: MemoryBackend;
  private readonly workspaceId: string;
  private readonly publicationId: string;

  constructor(store: MemoryBackend, workspaceId: string, publicationId: string) {
    super();
    this.store = store;
    this.workspaceId = workspaceId;
    this.publicationId = publicationId;
  }

  public async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sendAttempts += 1;
    const publication = await this.store.getPublicationById(
      this.workspaceId,
      this.publicationId,
    );
    const activities = await this.store.getActivities(this.workspaceId);
    this.lastObservation = {
      status: publication?.status ?? "missing",
      activityExists: activities.some(
        (activity) =>
          activity.event === "publication_api_published" &&
          activity.postId === this.publicationId,
      ),
      idempotencyKey: message.idempotencyKey ?? "",
    };
    return super.send(message);
  }
}

interface DispatchFixture {
  store: MemoryBackend;
  workspaceId: string;
  publicationId: string;
  ownerEmail: string;
  text: string;
}

/** A due API publication with all of its provider/queue preconditions. */
async function seedDispatchFixture(
  tag: string,
  platform: SocialPlatform = "linkedin",
): Promise<DispatchFixture> {
  const store = new MemoryBackend();
  await store.init();
  const ownerId = `user_${tag}`;
  const ownerEmail = `owner_${tag}@example.com`;
  await store.createUser({ _id: ownerId, email: ownerEmail, name: "Owner" });
  const workspace = await store.createWorkspace({
    name: `Dispatch WS ${tag}`,
    slug: `dispatch-${tag}`,
    ownerId,
  });
  const workspaceId = workspace._id!;
  await store.createMembership({ userId: ownerId, workspaceId, role: "owner" });

  const account = await store.createSocialAccount(workspaceId, {
    workspaceId,
    platform,
    accountId: `acct-${tag}`,
    accountHandle: `sociq-${tag}`,
    isActive: true,
    status: "connected",
  } as never);

  const text = "We cut p99 latency from 840ms to 310ms with prefix caching. Here is the wiring.";
  const userGeneration = buildGenerationProvenance({
    origin: "user",
    validated: false,
    validator: "user-authored",
    textSha256: sha256Text(text),
  });
  const content = await store.createContent(workspaceId, {
    workspaceId,
    title: "Dispatch fixture",
    canonicalText: text,
    status: "ready",
    metadata: { generation: userGeneration },
  });
  const variant = await store.createContentVariant(workspaceId, {
    workspaceId,
    contentId: content._id!,
    platform,
    format: platform === "x" ? "x_post" : platform === "linkedin" ? "linkedin_post" : "generic",
    text,
    characterCount: text.length,
    metadata: { generation: userGeneration },
  });

  const publication = await store.createPublication(workspaceId, {
    workspaceId,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform,
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: new Date(Date.now() - 60_000),
    timezone: "UTC",
    socialAccountId: account._id,
    metadata: { operationId: `op_${tag}` },
  });

  await store.createAutomationJob({
    workspaceId,
    jobType: "publish",
    status: "queued",
    publicationId: publication._id,
    runAt: new Date(Date.now() - 60_000),
  });

  return { store, workspaceId, publicationId: publication._id!, ownerEmail, text };
}

async function sectionD(): Promise<void> {
  console.log("\nSuite D: Dispatcher integration");

  // D1 — the happy path, with the ordering proven from the store.
  {
    const { store, workspaceId, publicationId } = await seedDispatchFixture("d1-ok");
    const probe = new OrderProbe(store, workspaceId, publicationId);
    emailService.setProvider(probe);
    emailService.clearIdempotencyCache();

    const batch = await processAutomationBatch({ customStore: store, batchSize: 25 });

    const publication = await store.getPublicationById(workspaceId, publicationId);
    assert(publication?.status === "api_published", "the dispatcher publishes the API post");
    assert(publication?.externalPostId === "urn:li:share:test_1", "the provider's external post id is persisted");
    assert(probe.getSentMessages().length === 1, "exactly one confirmation email is sent");
    assert(
      probe.lastObservation?.status === "api_published",
      "at send time the publication row was ALREADY api_published",
    );
    assert(
      probe.lastObservation?.activityExists === true,
      "at send time the publication_api_published activity ALREADY existed",
    );
    assert(
      probe.lastObservation?.idempotencyKey === `email_published_autonomous_${publicationId}`,
      "the email carries the documented autonomous idempotency key",
    );
    assert(
      probe.getLastMessage()?.to.email.includes("owner_d1-ok@example.com") === true,
      "the confirmation is addressed to the workspace owner",
    );
    assert(
      (await store.getEmailDelivery(`email_published_autonomous_${publicationId}`))?.status === "sent",
      "the ledger records the confirmation as sent",
    );
    assert(
      batch.jobResults.some((job) => job.status === "completed"),
      "the publish job completes after a successful publish",
    );
  }

  // D2 — an API delivery on a platform with no API publisher is refused, and
  // no confirmation email may be sent for a delivery that never happened.
  {
    const { store, workspaceId, publicationId } = await seedDispatchFixture("d2-mismatch", "threads");
    const probe = new OrderProbe(store, workspaceId, publicationId);
    emailService.setProvider(probe);
    emailService.clearIdempotencyCache();

    const batch = await processAutomationBatch({ customStore: store, batchSize: 25 });

    const publication = await store.getPublicationById(workspaceId, publicationId);
    const metadata = (publication?.metadata ?? {}) as Record<string, unknown>;
    assert(
      publication?.status === "failed",
      "a platform with no API publisher never lands in api_published",
    );
    assert(
      metadata.lastErrorCode === "PLATFORM_UNAVAILABLE",
      "the refusal is recorded as PLATFORM_UNAVAILABLE",
    );
    assert(
      (publication?.errorMessage ?? "").startsWith("[PLATFORM_UNAVAILABLE]"),
      "the stored error message is prefixed for the dashboard",
    );
    assert(probe.getSentMessages().length === 0, "no confirmation email is sent for a refused delivery");
    const activities = await store.getActivities(workspaceId);
    assert(
      !activities.some((activity) => activity.event === "publication_api_published"),
      "no publication_api_published activity is written for a refused delivery",
    );
    assert(
      activities.some((activity) => activity.event === "publication_publish_failed"),
      "a publication_publish_failed activity is recorded for the refused delivery",
    );
  }

  // D3 — a provider failure during the confirmation email must not change the
  // publication outcome, and must not duplicate the email.
  {
    const { store, workspaceId, publicationId } = await seedDispatchFixture("d3-provider-failure");
    const probe = new OrderProbe(store, workspaceId, publicationId);
    probe.simulateError(500, "Brevo rejected api-key=super-secret-value for owner_d3-provider-failure@example.com");
    emailService.setProvider(probe);
    emailService.clearIdempotencyCache();

    const before = Date.now();
    await processAutomationBatch({ customStore: store, batchSize: 25 });
    const after = Date.now();

    const publication = await store.getPublicationById(workspaceId, publicationId);
    assert(
      publication?.status === "api_published",
      "an email failure never changes the publication outcome",
    );
    assert(probe.sendAttempts === 1, "the provider was called exactly once — no duplicate email");
    assert(probe.getSentMessages().length === 0, "the rejected email is not recorded as delivered");
    assert(
      probe.lastObservation?.idempotencyKey === `email_published_autonomous_${publicationId}`,
      "the failed attempt still used the documented idempotency key",
    );

    const ledger = await store.getEmailDelivery(`email_published_autonomous_${publicationId}`);
    assert(ledger?.status === "failed", "the ledger records the email failure");
    assert(ledger?.attempts === 1, "the failure is recorded once");
    const retryAt = ledger?.nextRetryAt?.getTime();
    assert(
      retryAt !== undefined &&
        retryAt >= nextEmailRetryAt(1, new Date(before)).getTime() &&
        retryAt <= nextEmailRetryAt(1, new Date(after)).getTime(),
      "the failure arms a future retry inside the call window",
    );
    assert(
      Boolean(ledger) &&
        !(ledger?.lastError ?? "").includes("owner_d3-provider-failure@example.com") &&
        !(ledger?.lastError ?? "").includes("super-secret-value"),
      "the ledger error leaks neither the recipient nor the credential",
    );

    // A later tick must not re-attempt the same confirmation.
    await processAutomationBatch({ customStore: store, batchSize: 25 });
    assert(
      probe.sendAttempts === 1,
      "a second dispatcher tick does not re-attempt the same confirmation email",
    );
  }

  // D4 — the source contract: the legacy generic event is gone and the new
  // helper is called after the durable write.
  {
    const code = stripComments(
      fs.readFileSync(
        path.join(process.cwd(), "lib", "automation", "dispatcher.ts"),
        "utf-8",
      ),
    );
    assert(
      !/sendNotification\(\s*"post_published"/.test(code),
      "the dispatcher no longer emits the legacy generic post_published event",
    );
    assert(
      !/"post_published"\s*,/.test(code),
      "no bare post_published event string remains in the dispatcher",
    );
    assert(
      /import\s*\{[^}]*sendAutonomousPublicationEmail[^}]*\}\s*from\s*"@\/lib\/email"/.test(code),
      "the dispatcher imports the autonomous confirmation helper",
    );

    const firstCall = code.indexOf("sendAutonomousPublicationEmail({");
    const firstStatusWrite = code.indexOf('status: "api_published"');
    assert(
      firstCall > -1 && firstStatusWrite > -1 && firstCall > firstStatusWrite,
      "sendAutonomousPublicationEmail is called after the api_published write",
    );

    const lastCall = code.lastIndexOf("sendAutonomousPublicationEmail({");
    const lastActivity = code.lastIndexOf("publication_api_published");
    assert(
      lastCall > -1 && lastActivity > -1 && lastCall > lastActivity,
      "the success path sends the email after the publication_api_published activity",
    );
    assert(
      code.split("sendAutonomousPublicationEmail({").length - 1 >= 2,
      "both the API success path and the reconciliation path confirm by email",
    );
  }

  // D5 — the reconciliation path is executed (not just counted in source): a
  // proven ambiguous publish finalises durably and then confirms by email.
  {
    const { store, workspaceId, publicationId } = await seedDispatchFixture("d5-reconcile");
    const proofUrn = "urn:li:share:recon_d5";
    const proofUrl = `https://www.linkedin.com/feed/update/${proofUrn}`;
    await store.updatePublication(workspaceId, publicationId, {
      status: "reconciling",
      metadata: {
        operationId: "op_d5-reconcile",
        needsReconciliation: true,
        externalPostId: proofUrn,
        externalUrl: proofUrl,
        reconcileStartedAt: new Date(Date.now() - 60_000).toISOString(),
      },
    });

    const probe = new OrderProbe(store, workspaceId, publicationId);
    installProvider(probe);

    const batch = await processAutomationBatch({ customStore: store, batchSize: 25 });
    const publication = await store.getPublicationById(workspaceId, publicationId);

    assert(
      publication?.status === "api_published",
      "the reconciler finalises the publication that has provider proof",
    );
    assert(
      publication?.externalPostId === proofUrn,
      "the provider proof is persisted as the external post id",
    );
    assert(probe.getSentMessages().length === 1, "reconciliation sends exactly one confirmation");
    assert(
      probe.lastObservation?.status === "api_published",
      "the reconciliation email is sent after the api_published write",
    );
    assert(
      probe.lastObservation?.activityExists === true,
      "…and after the publication_api_published activity",
    );
    assert(
      probe.lastObservation?.idempotencyKey === `email_published_autonomous_${publicationId}`,
      "reconciliation uses the persisted autonomous idempotency key",
    );
    assert(
      batch.jobResults.some((job) => job.status === "completed"),
      "the publish job completes on the reconciliation verdict",
    );
    assert(
      (await store.getEmailDelivery(`email_published_autonomous_${publicationId}`))?.status ===
        "sent",
      "the reconciliation confirmation is recorded as sent",
    );
  }
}

/* --------------------- E. confirmation-route contract -------------------- */

async function sectionE(): Promise<void> {
  console.log("\nSuite E: Confirmation-route contract");

  /**
   * The route's auth boundary (Supabase cookies + service-role store) cannot be
   * executed without a live Supabase project, so this section pins the
   * ordering/containment contract statically. The behavioural half of the same
   * contract is covered by the helper-level gates in section B: the route only
   * forwards the persisted `updated` row plus a content preview to the helper.
   */
  const code = stripComments(
    fs.readFileSync(
      path.join(
        process.cwd(),
        "app",
        "api",
        "publications",
        "[id]",
        "confirm-published",
        "route.ts",
      ),
      "utf-8",
    ),
  );

  const callIndex = code.indexOf("sendScheduledPublicationEmail({");
  const publishedIndex = code.indexOf('status: "user_published"');
  const confirmedIndex = code.indexOf('"publication_confirmed"');

  assert(callIndex > -1, "the route calls sendScheduledPublicationEmail");
  assert(
    publishedIndex > -1 && callIndex > publishedIndex,
    "…strictly after the durable status: \"user_published\" write",
  );
  assert(
    confirmedIndex > -1 && callIndex > confirmedIndex,
    "…and after the publication_confirmed activity",
  );
  assert(
    /try\s*\{[\s\S]*sendScheduledPublicationEmail\(\{[\s\S]*?\}\s*catch\s*\(/.test(code),
    "the call is wrapped in try/catch so an email failure cannot change the response",
  );
  assert(
    !/await sendScheduledPublicationEmail/.test(code.slice(0, publishedIndex)),
    "the email is never awaited before the publication state is durable",
  );
  const updatedWriteIndex = code.indexOf("updatePublication(");
  assert(
    updatedWriteIndex > -1 && callIndex > updatedWriteIndex,
    "…and after the durable updatePublication write it reports",
  );
  assert(
    code.includes("Response.json({ success: true, publication: updated })"),
    "the route's success response shape is unchanged",
  );
  assert(
    /store\.cancelAutomationJobsForPublication\(workspaceId, id\)/.test(code),
    "the pending publish job is still cancelled before the email",
  );
}

/* ------------- F. migration ↔ Supabase backend schema drift --------------- */

async function sectionF(): Promise<void> {
  console.log("\nSuite F: Migration 0016 ↔ Supabase backend schema parity");

  const sql = fs.readFileSync(
    path.join(process.cwd(), "supabase", "migrations", "0016_email_deliveries.sql"),
    "utf-8",
  );
  const backend = fs.readFileSync(
    path.join(process.cwd(), "lib", "db", "supabaseBackend.ts"),
    "utf-8",
  );

  const columns = [
    "idempotency_key",
    "workspace_id",
    "event_type",
    "recipient_email",
    "recipient_name",
    "status",
    "attempts",
    "last_error",
    "provider_message_id",
    "next_retry_at",
    "payload",
    "created_at",
    "updated_at",
  ];

  for (const column of columns) {
    assert(sql.includes(column), `migration 0016 declares "${column}"`);
  }
  for (const column of columns) {
    assert(
      backend.includes(column),
      `supabaseBackend reads/writes the same "${column}" column`,
    );
  }

  assert(
    /idempotency_key\s+text\s+primary key/i.test(sql),
    "the idempotency key is the durable uniqueness boundary (primary key)",
  );
  assert(
    /check\s*\(\s*status\s+in\s*\([^)]*'pending'[^)]*'sent'[^)]*'failed'[^)]*'skipped'/i.test(sql),
    "the status CHECK covers every EmailDeliveryState",
  );
  assert(
    /enable row level security/i.test(sql),
    "the ledger is RLS-enabled (service-role-only recipient data)",
  );
  assert(
    /create index if not exists email_deliveries_retry_idx/i.test(sql),
    "the retry sweep has a (status, next_retry_at) index",
  );
  assert(
    !/create table/i.test(backend),
    "runtime code never creates the table — it must be applied out of band",
  );
}

/* ------------------ G. cron notification worker wiring ------------------- */

async function sectionG(): Promise<void> {
  console.log("\nSuite G: Cron notification worker wiring");

  const previousSecret = process.env.CRON_SECRET;
  const previousBackend = globalThis.__sociqDbBackend;

  const store = new MemoryBackend();
  await store.init();
  const ownerId = "user_g_cron";
  const ownerEmail = "owner_g_cron@example.com";
  await store.createUser({ _id: ownerId, email: ownerEmail, name: "Cron Owner" });
  const workspace = await store.createWorkspace({
    name: "Cron WS",
    slug: "cron-ws",
    ownerId,
  });
  const workspaceId = workspace._id!;

  // The route resolves its store through `ensureStore()`. Point the global
  // backend at this fresh in-memory store so the sweep cannot read scratch
  // data from a developer machine and no real database is touched.
  globalThis.__sociqDbBackend = store;

  try {
    const provider = new MockEmailProvider();
    installProvider(provider);
    process.env.CRON_SECRET = "cron-sweep-secret";

    const key = "email_published_autonomous_pub_g_cron";
    await store.claimEmailDelivery(
      {
        idempotencyKey: key,
        event: "post_published_autonomous",
        workspaceId,
        recipientEmail: ownerEmail,
        payload: {
          publicationId: "pub_g_cron",
          workspaceId,
          platform: "x",
          publishedAt: PUBLISHED_AT,
          externalPostId: "x_g_cron",
        },
      },
      new Date(),
    );
    await store.updateEmailDelivery(key, {
      status: "failed",
      attempts: 1,
      nextRetryAt: new Date(Date.now() - 60_000),
      lastError: "provider down",
    });

    const cronRequest = (headers: Record<string, string>) =>
      new Request("http://localhost/api/cron/notifications", { headers }) as unknown as Parameters<
        typeof cronNotificationsGet
      >[0];

    const unauthorized = await cronNotificationsGet(cronRequest({}));
    assert(unauthorized.status === 401, "an unauthenticated worker call is rejected with 401");
    const unauthorizedBody = (await unauthorized.json()) as { success: boolean };
    assert(unauthorizedBody.success === false, "…and reports failure");
    assert(
      (await store.getEmailDelivery(key))?.status === "failed",
      "a rejected call runs no retry sweep",
    );

    delete process.env.CRON_SECRET;
    const misconfigured = await cronNotificationsGet(
      cronRequest({ authorization: "Bearer whatever" }),
    );
    assert(misconfigured.status === 503, "a missing CRON_SECRET fails closed with 503");
    process.env.CRON_SECRET = "cron-sweep-secret";

    const ok = await cronNotificationsGet(
      cronRequest({ authorization: "Bearer cron-sweep-secret" }),
    );
    assert(ok.status === 200, "an authenticated worker run succeeds");
    const body = (await ok.json()) as {
      success: boolean;
      emailRetries: { attempted: number; sent: number; failed: number; skipped: number };
    };
    assert(body.success === true, "…and reports success");
    assert(
      body.emailRetries.attempted === 1 && body.emailRetries.sent === 1,
      "the response surfaces the retry sweep summary",
    );
    assert(
      provider.getSentMessages().length === 1,
      "the due delivery is retried exactly once by the cron sweep",
    );
    assert(
      (await store.getEmailDelivery(key))?.status === "sent",
      "the ledger records the sweep send",
    );

    const second = await cronNotificationsGet(
      cronRequest({ authorization: "Bearer cron-sweep-secret" }),
    );
    const secondBody = (await second.json()) as {
      emailRetries: { attempted: number; sent: number };
    };
    assert(
      secondBody.emailRetries.attempted === 0 && secondBody.emailRetries.sent === 0,
      "a completed delivery is never swept twice",
    );
  } finally {
    globalThis.__sociqDbBackend = previousBackend;
    if (previousSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousSecret;
  }
}

/* --------------------------------- main ---------------------------------- */

async function main(): Promise<void> {
  console.log("========================================================");
  console.log("SOCIQ: Transactional Email Behavioural Suite");
  console.log("Hermetic: MemoryBackend + MockEmailProvider, no network");
  console.log("========================================================");

  await sectionA();
  await sectionB();
  await sectionC();
  await sectionD();
  await sectionE();
  await sectionF();
  await sectionG();

  console.log("\n========================================================");
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log("========================================================\n");

  if (failed > 0) process.exit(1);
}

void main().catch((err) => {
  console.error("Test runner threw an unexpected error:", err);
  process.exit(1);
});
