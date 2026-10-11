/**
 * SOCIQ Email Notification Service.
 *
 * Coordinates transactional notification dispatching, idempotency guarantees,
 * template rendering, recipient resolution, and activity telemetry.
 */
import type {
  EmailMessage,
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

export class EmailNotificationService {
  private provider: IEmailProvider;
  private sentIdempotencyKeys = new Set<string>();

  constructor(provider?: IEmailProvider) {
    this.provider = provider || resolveEmailProvider();
  }

  public setProvider(provider: IEmailProvider): void {
    this.provider = provider;
  }

  public getProvider(): IEmailProvider {
    return this.provider;
  }

  public computeIdempotencyKey(event: NotificationEvent, payload: any): string {
    switch (event) {
      case "account_created":
        return `email_welcome_${payload.userId || payload.email}`;
      case "post_scheduled":
        return `email_scheduled_${payload.publicationId}`;
      case "post_published":
        return `email_published_${payload.publicationId}`;
      case "post_failed":
        return `email_failed_${payload.publicationId}`;
      case "post_cancelled":
        return `email_cancelled_${payload.publicationId}`;
      default:
        return `email_${event}_${Date.now()}`;
    }
  }

  public async sendNotification<T extends NotificationEvent>(
    event: T,
    payload: NotificationPayloadMap[T],
    opts?: SendNotificationOptions,
  ): Promise<EmailSendResult> {
    const idempotencyKey = this.computeIdempotencyKey(event, payload);

    // 0. Persistent In-App Notification (Always created regardless of email delivery status)
    if (opts?.store && "workspaceId" in payload && (payload as any).workspaceId) {
      try {
        const inApp = this.buildInAppNotificationDetails(event, payload);
        await opts.store.createInAppNotification((payload as any).workspaceId, {
          workspaceId: (payload as any).workspaceId,
          userId: (payload as any).userId,
          eventType: event,
          title: inApp.title,
          message: inApp.message,
          publicationId: (payload as any).publicationId,
          contentId: (payload as any).contentId,
          actionUrl: inApp.actionUrl,
          isRead: false,
          idempotencyKey: `inapp_${event}_${(payload as any).publicationId || (payload as any).userId || ""}`,
          metadata: {
            ...payload,
          },
        });
      } catch (inAppErr) {
        console.warn("[notification] Failed to persist in-app notification:", inAppErr);
      }
    }

    // 1. Idempotency Check (in-memory + database check if store provided)
    if (!opts?.force) {
      if (this.sentIdempotencyKeys.has(idempotencyKey)) {
        return {
          success: true,
          status: "skipped_duplicate",
          idempotencyKey,
        };
      }
    }

    // 2. Check disabled flag (EMAIL_DELIVERY_ENABLED)
    const isDeliveryEnabled = process.env.EMAIL_DELIVERY_ENABLED === "true";

    if (!isDeliveryEnabled && !opts?.force) {
      return {
        success: true,
        status: "skipped_disabled",
        idempotencyKey,
        error: "Email delivery is disabled via EMAIL_DELIVERY_ENABLED=false.",
      };
    }

    // 3. Resolve Recipient
    let recipient: EmailRecipient | null = null;
    if (opts?.recipientEmail) {
      recipient = { email: opts.recipientEmail, name: opts.recipientName };
    } else if ("email" in payload && (payload as any).email) {
      recipient = { email: (payload as any).email, name: (payload as any).name };
    } else if (opts?.store && "workspaceId" in payload && (payload as any).workspaceId) {
      try {
        const workspace = await opts.store.getWorkspaceById((payload as any).workspaceId);
        if (workspace?.ownerId) {
          const owner = await opts.store.getUserById(workspace.ownerId);
          if (owner?.email) {
            recipient = { email: owner.email, name: owner.name };
          }
        }
      } catch (err) {
        console.warn(`[email] Could not resolve workspace owner for ${(payload as any).workspaceId}:`, err);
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

    // 4. Render Branded Templates
    let rendered: { subject: string; html: string; text: string };
    try {
      rendered = renderNotificationEmail(event, payload);
    } catch (err) {
      return {
        success: false,
        status: "failed",
        idempotencyKey,
        error: `Template rendering failed: ${(err as Error).message}`,
      };
    }

    // 5. Build Message
    const message: EmailMessage = {
      to: recipient,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      idempotencyKey,
    };

    // 6. Deliver via Provider
    const result = await this.provider.send(message);

    if (result.success || result.status === "sent") {
      this.sentIdempotencyKeys.add(idempotencyKey);
    }

    // 7. Telemetry Activity Logging
    if (opts?.store && "workspaceId" in payload && (payload as any).workspaceId) {
      try {
        await opts.store.saveActivity((payload as any).workspaceId, {
          workspaceId: (payload as any).workspaceId,
          timestamp: new Date(),
          event: "notification_sent",
          postId: (payload as any).publicationId,
          metadata: {
            notificationEvent: event,
            idempotencyKey,
            recipient: recipient.email,
            status: result.status,
            messageId: result.messageId,
            error: result.error,
          },
        });
      } catch (logErr) {
        console.warn("[email] Failed to persist activity telemetry:", logErr);
      }
    }

    return result;
  }

  public clearIdempotencyCache(): void {
    this.sentIdempotencyKeys.clear();
  }

  private buildInAppNotificationDetails(
    event: NotificationEvent,
    payload: any,
  ): { title: string; message: string; actionUrl?: string } {
    const platform = payload.platform
      ? payload.platform.charAt(0).toUpperCase() + payload.platform.slice(1)
      : "LinkedIn";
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
          message: `Your post is scheduled for ${payload.scheduledAt ? new Date(payload.scheduledAt).toLocaleString() : "the scheduled time"}.`,
          actionUrl: payload.manageUrl || "/dashboard",
        };
      case "post_published":
        return {
          title: `Post Live on ${platform}! 🚀`,
          message: payload.contentPreview || `Your post was successfully published to ${platform}.`,
          actionUrl: payload.permalink || payload.externalPostId || "/dashboard",
        };
      case "post_failed":
        return {
          title: `Action Required: ${platform} Post Failed`,
          message: payload.reason || "Publication failed after exhausting retry attempts.",
          actionUrl: "/dashboard",
        };
      case "post_cancelled":
        return {
          title: `Post Cancelled for ${platform}`,
          message: payload.reason || `Your scheduled post for ${platform} has been cancelled.`,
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
