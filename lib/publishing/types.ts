import { SocialPlatform, DeliveryMode, ISocialAccount } from "@/lib/types";

export interface PublishMediaItem {
  type: "image" | "video";
  url: string;
  altText?: string;
}

export interface PublishMedia {
  items: PublishMediaItem[];
}

export interface PublishInput {
  publicationId: string;
  workspaceId: string;
  platform: SocialPlatform;
  content: string;
  account: ISocialAccount;
  media?: PublishMedia;
  metadata?: Record<string, unknown>;
  idempotencyKey?: string;
}

export interface PublishResult {
  success: boolean;
  platform: SocialPlatform;
  publishedAt: Date;
  externalPostId?: string;
  /** Canonical LinkedIn URN (e.g. urn:li:share:...). Absent when the provider
   *  accepted the post without returning an identifier — never synthesized. */
  externalPostUrn?: string;
  externalUrl?: string;
  /** Usable permalink (https://www.linkedin.com/feed/update/...). */
  permalink?: string;
  errorCode?: string;
  retryable?: boolean;
  verified?: boolean;
  operationId?: string;
  latencyMs?: number;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
    retryAfterSec?: number;
    rawError?: unknown;
  };
}

export interface SocialPublisher {
  readonly platform: SocialPlatform;
  readonly deliveryMode: DeliveryMode;
  publish(input: PublishInput): Promise<PublishResult>;
}
