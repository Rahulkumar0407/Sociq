/**
 * SOCIQ Transactional Email Notification System Types.
 */

export type NotificationEvent =
  | "account_created"
  | "post_scheduled"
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
  | "failed";

export interface EmailSendResult {
  success: boolean;
  status: EmailDeliveryStatus;
  messageId?: string;
  error?: string;
  statusCode?: number;
  idempotencyKey?: string;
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
}

export interface PostScheduledPayload {
  publicationId: string;
  workspaceId?: string;
  platform: string;
  scheduledAt: string;
  timezone?: string;
  contentPreview: string;
  manageUrl?: string;
}

export interface PostPublishedPayload {
  publicationId: string;
  workspaceId?: string;
  platform: string;
  publishedAt: string;
  permalink?: string;
  externalPostId?: string;
  contentPreview?: string;
}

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
  post_published: PostPublishedPayload;
  post_failed: PostFailedPayload;
  post_cancelled: PostCancelledPayload;
};
