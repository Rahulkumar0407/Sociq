/**
 * SOCIQ Email Notification Service.
 *
 * Coordinates transactional notification dispatching, durable idempotency,
 * template rendering, recipient resolution, retry scheduling and activity
 * telemetry.
 *
 * Design rules:
 * - The in-app notification is written first and is best-effort.
 * - Email eligibility (disabled flag, stable idempotency key, recipient) is
 *   checked before any provider call.
 * - The durable ledger is the dedupe boundary when a store is available; the
 *   in-process Set remains the fallback for store-less callers.
 * - Errors returned to callers and written to telemetry are sanitized: no raw
 *   provider bodies, API keys, auth headers or recipient addresses.
 */
import type {
  EmailDeliveryRecord,
  EmailDeliveryUpdate,
  EmailMessage,
  EmailProviderDeliveryStage,
  EmailRecipient,
  EmailSendResult,
  IEmailProvider,
  NotificationEvent,
  NotificationPayloadMap,
} from "./types";
import { resolveEmailProvider } from "./providers";
import { renderNotificationEmail } from "./templates";
import type { StorageBackend } from "../db/backend";

export interface SendNotificationOptions {
  force?: boolean;
  store?: StorageBackend;
  recipientEmail?: string;
  recipientName?: string;
}

export interface EmailRetrySummary {
  attempted: number;
  sent: number;
  failed: number;
  skipped: number;
}

/**
 * Retry backoff for a failed transactional email: 5m, 15m, 45m, 2h, then 6h
 * for every subsequent attempt. Deterministic and monotonic — callers pass the
 * attempt count they just recorded (1 = first failure).
 */
export function nextEmailRetryAt(attempts: number, now: Date = new Date()): Date {
  const delaysMinutes = [5, 15, 45, 120, 360];
  const index = Math.min(Math.max(Math.floor(attempts) || 1, 1), delaysMinutes.length) - 1;
  return new Date(now.getTime() + delaysMinutes[index] * 60 * 1000);
}

/**
 * A permanently failing delivery stops being retried once it reaches this many
 * recorded attempts. Without a cap, unresolvable rows would retry forever at
 * the 6h backoff and crowd newer failures out of the cron sweep's fixed budget.
 */
export const EMAIL_MAX_DELIVERY_ATTEMPTS = 8;

/**
 * Remove anything that must never leave the service in an error string.
 * Provider implementations already avoid raw bodies; this is defence in depth
 * for custom providers and unexpected SDK errors.
 */
export function sanitizeEmailError(input: unknown): string {
  const raw =
    input instanceof Error
      ? input.message
      : typeof input === "string"
        ? input
        : "Email delivery failed.";

  const withoutEmails = raw.replace(
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    "[redacted-email]",
  );
  const withoutCredentials = withoutEmails.replace(
    /(api[-_ ]?key|\bkey\b|authorization|bearer|token|secret)\s*[:=]?\s*[A-Za-z0-9._\-]{8,}/gi,
    "$1 [redacted]",
  );
  const singleLine = withoutCredentials.replace(/\s+/g, " ").trim();
  return singleLine ? singleLine.slice(0, 300) : "Email delivery failed.";
}

function isEmailDeliveryEnabled(): boolean {
  return process.env.EMAIL_DELIVERY_ENABLED === "true";
}

function stringField(payload: unknown, key: string): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function recordField(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === "object" && !Array.isArray(payload)
    ? { ...(payload as Record<string, unknown>) }
    : {};
}

export class EmailNotificationService {
  private provider: IEmailProvider;
  private sentIdempotencyKeys = new Set<string>();
  /** Log the degraded-ledger warning once per process, not per delivery. */
  private warnedNonDurableLedger = false;

  constructor(provider?: IEmailProvider) {
    this.provider = provider || resolveEmailProvider();
  }

  public setProvider(provider: IEmailProvider): void {
    this.provider = provider;
  }

  public getProvider(): IEmailProvider {
    return this.provider;
  }

  /**
   * Stable key for every event. Returns an empty string when the event has no
   * stable identity: sending would produce an `_undefined` key that collides
   * across different publications/users, so `sendNotification` fails instead.
   */
  public computeIdempotencyKey(event: NotificationEvent, payload: unknown): string {
    const userId = stringField(payload, "userId");
    const publicationId = stringField(payload, "publicationId");
    switch (event) {
      case "account_created":
        return userId ? `email_welcome_${userId}` : "";
      case "post_scheduled": {
        const occurrenceId = stringField(payload, "occurrenceId");
        const scheduledAt = stringField(payload, "scheduledAt");
        // Reschedules carry occurrenceId + a new instant: key per instant so a
        // genuine move confirms once without colliding with the original
        // schedule confirmation. Initial schedules keep the legacy key.
        if (publicationId) {
          return occurrenceId && scheduledAt
            ? `email_scheduled_${publicationId}_${scheduledAt}`
            : `email_scheduled_${publicationId}`;
        }
        if (occurrenceId) {
          return scheduledAt
            ? `email_scheduled_${occurrenceId}_${scheduledAt}`
            : `email_scheduled_${occurrenceId}`;
        }
        return "";
      }
      case "post_published_scheduled":
        return publicationId
          ? `email_published_scheduled_${publicationId}`
          : "";
      case "post_published_autonomous":
        return publicationId
          ? `email_published_autonomous_${publicationId}`
          : "";
      case "post_published":
        return publicationId ? `email_published_${publicationId}` : "";
      case "post_failed":
        return publicationId ? `email_failed_${publicationId}` : "";
      case "post_cancelled":
        return publicationId ? `email_cancelled_${publicationId}` : "";
      default:
        return "";
    }
  }

  public async sendNotification<T extends NotificationEvent>(
    event: T,
    payload: NotificationPayloadMap[T],
    opts?: SendNotificationOptions,
  ): Promise<EmailSendResult> {
    const data = recordField(payload);
    const idempotencyKey = this.computeIdempotencyKey(event, payload);
    const workspaceId = stringField(data, "workspaceId");
    const userId = stringField(data, "userId");
    const publicationId = stringField(data, "publicationId");
    const contentId = stringField(data, "contentId");
    const payloadEmail = stringField(data, "email");

    // 1. Persistent in-app notification (always attempted, independent of
    //    email delivery status). A failure here never blocks email.
    if (opts?.store && workspaceId) {
      try {
        const inApp = this.buildInAppNotificationDetails(event, payload);
        const inAppKey = this.computeInAppIdempotencyKey(event, data);
        await opts.store.createInAppNotification(workspaceId, {
          workspaceId,
          userId,
          eventType: event,
          title: inApp.title,
          message: inApp.message,
          publicationId,
          contentId,
          actionUrl: inApp.actionUrl,
          isRead: false,
          ...(inAppKey ? { idempotencyKey: inAppKey } : {}),
          metadata: data,
        });
      } catch {
        console.warn("[notification] Failed to persist in-app notification.");
      }
    }

    // 2. Disabled gate. Do not claim, send, or cache a skipped delivery.
    if (!isEmailDeliveryEnabled() && !opts?.force) {
      return {
        success: true,
        status: "skipped_disabled",
        idempotencyKey,
        error: "Email delivery is disabled via EMAIL_DELIVERY_ENABLED=false.",
      };
    }

    // 3. Without stable identity there is no safe dedupe key. Refuse rather
    //    than collapse unrelated events onto `..._undefined`.
    if (!idempotencyKey) {
      return {
        success: false,
        status: "failed",
        error:
          "Notification is missing a stable identifier; refusing to send without idempotency protection.",
      };
    }

    // 4. Resolve recipient (existing precedence: explicit -> payload -> owner).
    let recipient: EmailRecipient | null = null;
    if (opts?.recipientEmail) {
      recipient = { email: opts.recipientEmail, name: opts.recipientName };
    } else if (payloadEmail) {
      recipient = {
        email: payloadEmail,
        name: stringField(data, "name"),
      };
    } else if (opts?.store && workspaceId) {
      try {
        const workspace = await opts.store.getWorkspaceById(workspaceId);
        if (workspace?.ownerId) {
          const owner = await opts.store.getUserById(workspace.ownerId);
          if (owner?.email) {
            recipient = { email: owner.email, name: owner.name };
          }
        }
      } catch {
        console.warn("[email] Could not resolve the workspace owner for a notification.");
      }
    }

    if (!recipient || !recipient.email) {
      return {
        success: false,
        status: "failed",
        idempotencyKey,
        error: "No recipient email address could be resolved for this notification event.",
      };
    }

    // 5. Durable claim / in-process dedupe. `force` still claims when absent
    //    but bypasses an existing claim for the send.
    let claimedRecord: EmailDeliveryRecord | null = null;
    if (opts?.store) {
      try {
        const claim = await opts.store.claimEmailDelivery(
          {
            idempotencyKey,
            event,
            workspaceId,
            recipientEmail: recipient.email,
            recipientName: recipient.name,
            payload: data,
          },
          new Date(),
        );
        claimedRecord = claim.record;
        if (!claim.durable && !this.warnedNonDurableLedger) {
          this.warnedNonDurableLedger = true;
          console.warn(
            "[email] Durable email ledger unavailable; duplicate protection is " +
              "process-local. Apply supabase/migrations/0016_email_deliveries.sql " +
              "before enabling live delivery.",
          );
        }
        if (!claim.claimed && !opts.force) {
          return {
            success: true,
            status: "skipped_duplicate",
            idempotencyKey,
          };
        }
      } catch {
        // The ledger is an optimisation, not a publication dependency. A store
        // that throws must not remove dedupe entirely: fall back to the
        // in-process Set for repeat sends, then continue instead of dropping
        // the notification.
        if (!opts?.force && this.sentIdempotencyKeys.has(idempotencyKey)) {
          return {
            success: true,
            status: "skipped_duplicate",
            idempotencyKey,
          };
        }
        console.warn(
          "[email] Delivery ledger claim unavailable; continuing with in-process dedupe.",
        );
      }
    } else if (!opts?.force && this.sentIdempotencyKeys.has(idempotencyKey)) {
      return {
        success: true,
        status: "skipped_duplicate",
        idempotencyKey,
      };
    }

    const now = new Date();

    // 6. Render.
    let rendered: { subject: string; html: string; text: string };
    try {
      rendered = this.renderForEvent(event, payload);
    } catch (err) {
      const safeError = sanitizeEmailError(err);
      await this.recordLedgerFailure(
        opts,
        idempotencyKey,
        claimedRecord?.attempts ?? 0,
        `Template rendering failed: ${safeError}`,
        now,
      );
      return {
        success: false,
        status: "failed",
        idempotencyKey,
        error: `Template rendering failed: ${safeError}`,
      };
    }

    // 7. Build message.
    const message: EmailMessage = {
      to: recipient,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey,
    };

    // 8. Deliver via provider. A misbehaving custom provider must not throw
    //    into account/publication provisioning.
    let result: EmailSendResult;
    try {
      result = await this.provider.send(message);
    } catch (err) {
      result = {
        success: false,
        status: "failed",
        error: sanitizeEmailError(err),
        idempotencyKey,
      };
    }

    const sent = Boolean(result.success || result.status === "sent");
    const safeError = result.error ? sanitizeEmailError(result.error) : undefined;

    if (sent) {
      this.sentIdempotencyKeys.add(idempotencyKey);
      await this.recordLedgerUpdate(opts, idempotencyKey, {
        status: "sent",
        ...(result.messageId ? { providerMessageId: result.messageId } : {}),
        // A delivered row is terminal: drop any stale retry timestamp.
        nextRetryAt: null,
      });
    } else if (
      result.status === "skipped_unconfigured" ||
      result.status === "skipped_disabled"
    ) {
      // No send occurred. Record it as skipped (not retryable) so a missing
      // provider key does not generate an infinite delivery backlog.
      await this.recordLedgerUpdate(opts, idempotencyKey, {
        status: "skipped",
        ...(safeError ? { lastError: safeError } : {}),
        nextRetryAt: null,
      });
    } else {
      await this.recordLedgerFailure(
        opts,
        idempotencyKey,
        claimedRecord?.attempts ?? 0,
        safeError || "Email provider rejected the message.",
        now,
      );
    }

    // 9. Sanitized telemetry and structured observability. No recipient address, credentials or raw bodies.
    const stage: EmailProviderDeliveryStage =
      result.stage ?? (sent ? "accepted" : "failed");
    const attempts = (claimedRecord?.attempts ?? 0) + 1;
    const retryable =
      !sent &&
      result.status !== "skipped_unconfigured" &&
      result.status !== "skipped_disabled" &&
      result.status !== "skipped_duplicate" &&
      result.status !== "skipped_ineligible";
    const providerName = result.provider || this.provider.name;

    console.info(
      JSON.stringify({
        level: "info",
        type: "email_dispatch",
        event,
        idempotencyKey,
        status: result.status,
        stage,
        provider: providerName,
        messageId: result.messageId ?? null,
        attempts,
        retryable,
        error: safeError ?? null,
      }),
    );

    if (opts?.store && workspaceId) {
      try {
        await opts.store.saveActivity(workspaceId, {
          workspaceId,
          timestamp: now,
          event: "notification_sent",
          postId: publicationId,
          metadata: {
            notificationEvent: event,
            idempotencyKey,
            status: result.status,
            stage,
            provider: providerName,
            messageId: result.messageId,
            attempts,
            retryable,
            error: safeError,
          },
        });
      } catch {
        console.warn("[email] Failed to persist activity telemetry.");
      }
    }

    return {
      ...result,
      stage,
      provider: providerName,
      ...(safeError ? { error: safeError } : {}),
    };
  }

  /**
   * Retry every due ledger row once. The email is re-rendered from the stored
   * event/payload; no second in-app notification is created.
   */
  public async retryDueEmailDeliveries(
    store: StorageBackend,
    opts?: { now?: Date; limit?: number },
  ): Promise<EmailRetrySummary> {
    const summary: EmailRetrySummary = {
      attempted: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
    };

    if (!isEmailDeliveryEnabled() || !store) return summary;

    const now = opts?.now ?? new Date();
    const limit = Math.min(Math.max(Math.floor(opts?.limit ?? 25) || 25, 1), 100);

    let due: EmailDeliveryRecord[];
    try {
      due = await store.listRetryableEmailDeliveries(now, limit);
    } catch {
      console.warn("[email] Could not list due email deliveries for retry.");
      return summary;
    }

    for (const record of due.slice(0, limit)) {
      summary.attempted += 1;

      if (!record.idempotencyKey || !record.event || !record.recipientEmail) {
        summary.skipped += 1;
        await this.recordLedgerUpdate({ store }, record.idempotencyKey, {
          status: "skipped",
          lastError: "Delivery record is missing its event or recipient.",
          nextRetryAt: null,
        });
        continue;
      }

      // Legacy rows written before the cap existed: retire them instead of
      // retrying forever.
      if (record.attempts >= EMAIL_MAX_DELIVERY_ATTEMPTS) {
        summary.skipped += 1;
        await this.recordLedgerUpdate({ store }, record.idempotencyKey, {
          status: "skipped",
          lastError: `Retry limit reached after ${record.attempts} attempts.`,
          nextRetryAt: null,
        });
        continue;
      }

      let rendered: { subject: string; html: string; text: string };
      try {
        rendered = this.renderForEvent(record.event, record.payload ?? {});
      } catch (err) {
        summary.failed += 1;
        await this.recordLedgerFailure(
          { store },
          record.idempotencyKey,
          record.attempts,
          `Template rendering failed: ${sanitizeEmailError(err)}`,
          now,
        );
        continue;
      }

      const message: EmailMessage = {
        to: { email: record.recipientEmail, name: record.recipientName },
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: record.idempotencyKey,
      };

      let result: EmailSendResult;
      try {
        result = await this.provider.send(message);
      } catch (err) {
        result = {
          success: false,
          status: "failed",
          error: sanitizeEmailError(err),
          idempotencyKey: record.idempotencyKey,
        };
      }

      const sent = Boolean(result.success || result.status === "sent");
      const safeError = result.error ? sanitizeEmailError(result.error) : undefined;

      if (sent) {
        summary.sent += 1;
        await this.recordLedgerUpdate({ store }, record.idempotencyKey, {
          status: "sent",
          ...(result.messageId ? { providerMessageId: result.messageId } : {}),
          nextRetryAt: null,
        });
      } else if (
        result.status === "skipped_unconfigured" ||
        result.status === "skipped_disabled"
      ) {
        summary.skipped += 1;
        await this.recordLedgerUpdate({ store }, record.idempotencyKey, {
          status: "skipped",
          ...(safeError ? { lastError: safeError } : {}),
          nextRetryAt: null,
        });
      } else {
        summary.failed += 1;
        await this.recordLedgerFailure(
          { store },
          record.idempotencyKey,
          record.attempts,
          safeError || "Email provider rejected the message.",
          now,
        );
      }
    }

    return summary;
  }

  public clearIdempotencyCache(): void {
    this.sentIdempotencyKeys.clear();
  }

  private async recordLedgerFailure(
    opts: { store?: StorageBackend } | undefined,
    idempotencyKey: string,
    currentAttempts: number,
    error: string,
    now: Date,
  ): Promise<void> {
    const attempts = Math.max(currentAttempts, 0) + 1;
    if (attempts >= EMAIL_MAX_DELIVERY_ATTEMPTS) {
      // Terminal: stop retrying and stop being listed as retryable.
      await this.recordLedgerUpdate(opts, idempotencyKey, {
        status: "skipped",
        attempts,
        lastError: `${error} Retry limit reached after ${attempts} attempts.`,
        nextRetryAt: null,
      });
      return;
    }
    await this.recordLedgerUpdate(opts, idempotencyKey, {
      status: "failed",
      attempts,
      lastError: error,
      nextRetryAt: nextEmailRetryAt(attempts, now),
    });
  }

  private async recordLedgerUpdate(
    opts: { store?: StorageBackend } | undefined,
    idempotencyKey: string,
    update: EmailDeliveryUpdate,
  ): Promise<void> {
    if (!opts?.store || !idempotencyKey) return;
    try {
      await opts.store.updateEmailDelivery(idempotencyKey, update, new Date());
    } catch {
      console.warn("[email] Could not update the email delivery ledger.");
    }
  }

  private computeInAppIdempotencyKey(
    event: NotificationEvent,
    payload: unknown,
  ): string | undefined {
    const stableId =
      stringField(payload, "publicationId") || stringField(payload, "userId");
    // No key at all when there is no stable identity: an empty-key row would
    // dedupe unrelated notifications into each other.
    return stableId ? `inapp_${event}_${stableId}` : undefined;
  }

  /**
   * Render the event's dedicated template. `post_published_scheduled` and
   * `post_published_autonomous` fall back to the legacy live-post renderer
   * only while the dedicated template is unavailable; any other rendering
   * error is a real failure.
   */
  private renderForEvent(
    event: NotificationEvent,
    payload: unknown,
  ): { subject: string; html: string; text: string } {
    try {
      return renderNotificationEmail(event, payload);
    } catch (err) {
      const isUnknownTemplate =
        err instanceof Error && err.message.startsWith("Unknown notification event");
      if (
        isUnknownTemplate &&
        (event === "post_published_scheduled" ||
          event === "post_published_autonomous")
      ) {
        return renderNotificationEmail("post_published", payload);
      }
      throw err;
    }
  }

  private buildInAppNotificationDetails(
    event: NotificationEvent,
    payload: unknown,
  ): { title: string; message: string; actionUrl?: string } {
    const rawPlatform = stringField(payload, "platform");
    const platform = rawPlatform
      ? rawPlatform.charAt(0).toUpperCase() + rawPlatform.slice(1)
      : "LinkedIn";
    const scheduledAt = stringField(payload, "scheduledAt");
    const contentPreview = stringField(payload, "contentPreview");
    const permalink = stringField(payload, "permalink");
    const dashboardUrl = stringField(payload, "dashboardUrl");
    const manageUrl = stringField(payload, "manageUrl");
    const reason = stringField(payload, "reason");
    switch (event) {
      case "account_created":
        return {
          title: "Welcome to SOCIQ!",
          message: "Your autonomous digital presence engine is ready. Explore trending topics and schedule your first post.",
          actionUrl: "/dashboard",
        };
      case "post_scheduled":
        return {
          title: `Post Scheduled for ${platform}`,
          message: `Your post is scheduled for ${scheduledAt ? new Date(scheduledAt).toLocaleString() : "the scheduled time"}.`,
          actionUrl: manageUrl || "/dashboard",
        };
      case "post_published_scheduled":
        return {
          title: `Post Live on ${platform}`,
          message:
            contentPreview ||
            `Your ${platform} post was published and confirmed.`,
          actionUrl: permalink || dashboardUrl || "/dashboard",
        };
      case "post_published_autonomous":
        return {
          title: `SOCIQ Published Your Post on ${platform}`,
          message:
            contentPreview ||
            `SOCIQ published your ${platform} post through the platform API.`,
          actionUrl: permalink || dashboardUrl || "/dashboard",
        };
      case "post_published":
        return {
          title: `Post Live on ${platform}! 🚀`,
          message: contentPreview || `Your post was successfully published to ${platform}.`,
          actionUrl: permalink || stringField(payload, "externalPostId") || "/dashboard",
        };
      case "post_failed":
        return {
          title: `Action Required: ${platform} Post Failed`,
          message: reason || "Publication failed after exhausting retry attempts.",
          actionUrl: "/dashboard",
        };
      case "post_cancelled":
        return {
          title: `Post Cancelled for ${platform}`,
          message: reason || `Your scheduled post for ${platform} has been cancelled.`,
          actionUrl: "/dashboard",
        };
      default:
        return {
          title: "Notification",
          message: "You have a new update in SOCIQ.",
          actionUrl: "/dashboard",
        };
    }
  }
}

export const emailService = new EmailNotificationService();
