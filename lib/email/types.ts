/**
 * SOCIQ Transactional Email Notification System Types.
 */

export type NotificationEvent =
  | "account_created"
  | "post_scheduled"
  /**
   * A user-scheduled post that the user has confirmed as published (the
   * assisted / human-in-the-loop path). Emitted only from the confirmed
   * `user_published` state — never from a queued or attempted publish.
   */
  | "post_published_scheduled"
  /**
   * A post that SOCIQ published on the user's behalf through a platform API
   * (the `deliveryMode: "api"` path). Emitted only after the durable
   * `api_published` write and only when a real external post id exists.
   */
  | "post_published_autonomous"
  /**
   * Legacy generic event retained for backward-compatible renders. Application
   * code must use the two explicit events above so the two publication paths
   * can never be confused.
   */
  | "post_published"
  | "post_failed"
  | "post_cancelled";

export interface EmailRecipient {
  email: string;
  name?: string;
}

export interface EmailMessage {
  to: EmailRecipient;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
  replyTo?: string;
  fromName?: string;
  fromEmail?: string;
}

export type EmailDeliveryStatus =
  | "sent"
  | "skipped_unconfigured"
  | "skipped_disabled"
  | "skipped_duplicate"
  /**
   * The event did not satisfy its eligibility gates (for example an
   * `api_published` row with no real external post id). Nothing was claimed or
   * sent, so this must never be cached as a successful delivery.
   */
  | "skipped_ineligible"
  | "failed";

/**
 * Granular provider delivery stage. Distinguishes provider API acceptance
 * from confirmed mailbox delivery, queuing, bounces and rejections.
 */
export type EmailProviderDeliveryStage =
  | "accepted"
  | "queued"
  | "delivered"
  | "bounced"
  | "failed";

export interface EmailSendResult {
  success: boolean;
  status: EmailDeliveryStatus;
  stage?: EmailProviderDeliveryStage;
  provider?: string;
  messageId?: string;
  error?: string;
  statusCode?: number;
  idempotencyKey?: string;
}

/* ==========================================================================
   DURABLE EMAIL DELIVERY LEDGER
   --------------------------------------------------------------------------
   A claimed delivery is the source of truth for "has this exact notification
   already been attempted?". The ledger is intentionally provider-agnostic and
   stores the rendered payload facts, never credentials.
   ========================================================================== */

/** Durable lifecycle of one email delivery. */
export type EmailDeliveryState = "pending" | "sent" | "failed" | "skipped";

export interface EmailDeliveryClaim {
  idempotencyKey: string;
  event: NotificationEvent;
  workspaceId?: string;
  recipientEmail: string;
  recipientName?: string;
  /** Event payload retained so a retry can re-render without the caller. */
  payload?: Record<string, unknown>;
}

export interface EmailDeliveryRecord extends EmailDeliveryClaim {
  status: EmailDeliveryState;
  attempts: number;
  lastError?: string;
  providerMessageId?: string;
  nextRetryAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Partial ledger update. `nextRetryAt: null` explicitly clears a scheduled
 * retry (terminal outcomes such as the attempt cap); `undefined` leaves the
 * stored value untouched.
 */
export type EmailDeliveryUpdate = Partial<{
  status: EmailDeliveryState;
  attempts: number;
  lastError: string;
  providerMessageId: string;
  nextRetryAt: Date | null;
}>;

export interface EmailDeliveryClaimResult {
  claimed: boolean;
  /** false when the durable table is unavailable and memory fallback was used */
  durable: boolean;
  record: EmailDeliveryRecord;
}

export interface IEmailProvider {
  name: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export interface AccountCreatedPayload {
  userId: string;
  email: string;
  name?: string;
  workspaceName?: string;
  /**
   * Present once provisioning has resolved the default workspace. Required
   * for durable, workspace-scoped dedupe of the welcome email.
   */
  workspaceId?: string;
}

export interface PostScheduledPayload {
  publicationId?: string;
  /** Slot occurrence id — present when scheduling precedes generation
   *  (Discover/calendar flows), where no publication row exists yet. */
  occurrenceId?: string;
  workspaceId?: string;
  platform: string;
  scheduledAt: string;
  timezone?: string;
  contentPreview: string;
  manageUrl?: string;
  /**
   * How this scheduled post will be delivered, so the confirmation copy can
   * tell the truth: `api` = SOCIQ will publish it, `assisted` = SOCIQ will
   * remind the user to publish it themselves. Optional for legacy callers.
   */
  deliveryMode?: "assisted" | "api";
}

export interface PostPublishedPayload {
  publicationId: string;
  workspaceId?: string;
  platform: string;
  publishedAt: string;
  permalink?: string;
  externalPostId?: string;
  contentPreview?: string;
  /**
   * Pre-validated absolute URL for the in-app dashboard CTA. Added so both
   * publication emails carry the same safe destination even when no public
   * permalink exists (for example an unverified LinkedIn URN).
   */
  dashboardUrl?: string;
}

/**
 * Both publication-confirmation emails carry the same verified facts. The
 * event name — not a caller-supplied flag — decides which template is used,
 * so the scheduled and autonomous paths cannot drift into each other.
 */
export type PostPublishedScheduledPayload = PostPublishedPayload;
export type PostPublishedAutonomousPayload = PostPublishedPayload;

export interface PostFailedPayload {
  publicationId: string;
  workspaceId?: string;
  platform: string;
  reason: string;
  nextStep?: string;
  contentPreview?: string;
}

export interface PostCancelledPayload {
  publicationId: string;
  workspaceId?: string;
  platform: string;
  reason?: string;
  contentPreview?: string;
}

export type NotificationPayloadMap = {
  account_created: AccountCreatedPayload;
  post_scheduled: PostScheduledPayload;
  post_published_scheduled: PostPublishedScheduledPayload;
  post_published_autonomous: PostPublishedAutonomousPayload;
  post_published: PostPublishedPayload;
  post_failed: PostFailedPayload;
  post_cancelled: PostCancelledPayload;
};
