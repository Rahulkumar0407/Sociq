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
  externalUrl?: string;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
    rawError?: unknown;
  };
}

export interface SocialPublisher {
  readonly platform: SocialPlatform;
  readonly deliveryMode: DeliveryMode;
  publish(input: PublishInput): Promise<PublishResult>;
}
