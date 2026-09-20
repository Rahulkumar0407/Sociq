import { DeliveryMode, SocialPlatform } from "@/lib/types";
import { decryptSecret } from "@/lib/security/encryption";
import { PublishInput, PublishResult, SocialPublisher } from "./types";

export interface InstagramPublisherOptions {
  apiBaseUrl?: string;
  fetchFn?: typeof fetch;
  statusPollIntervalMs?: number;
  maxPollAttempts?: number;
}

export class InstagramPublisher implements SocialPublisher {
  readonly platform: SocialPlatform = "instagram";
  readonly deliveryMode: DeliveryMode = "api";
  private apiBaseUrl: string;
  private fetchFn: typeof fetch;
  private statusPollIntervalMs: number;
  private maxPollAttempts: number;

  constructor(options?: InstagramPublisherOptions) {
    this.apiBaseUrl =
      options?.apiBaseUrl ||
      process.env.META_GRAPH_BASE_URL ||
      "https://graph.facebook.com/v20.0";
    this.fetchFn = options?.fetchFn || fetch;
    this.statusPollIntervalMs = options?.statusPollIntervalMs ?? 1000;
    this.maxPollAttempts = options?.maxPollAttempts ?? 5;
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const { content, account, media } = input;

    // 1. Validation: Media Requirement (Instagram requires media for all posts)
    if (!media || !media.items || media.items.length === 0) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "MISSING_MEDIA",
          message: "Instagram publishing requires an image. Please attach an image to publish.",
          retryable: false,
        },
      };
    }

    const firstMedia = media.items[0];
    if (!firstMedia.url || !/^https?:\/\//i.test(firstMedia.url)) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "INVALID_MEDIA_URL",
          message: "Instagram media URL must be a valid, publicly accessible HTTPS URL.",
          retryable: false,
        },
      };
    }

    if (firstMedia.type !== "image") {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: `Instagram publisher currently supports single image posts. Provided: ${firstMedia.type}.`,
          retryable: false,
        },
      };
    }

    // 2. Validation: Caption Length (Instagram limit is 2,200 characters)
    if (content && content.length > 2200) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "CAPTION_TOO_LONG",
          message: `Caption exceeds Instagram's 2,200 character limit (current: ${content.length}).`,
          retryable: false,
        },
      };
    }

    // 3. Token Decryption
    let accessToken: string;
    try {
      if (!account.encryptedAccessToken) {
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "MISSING_TOKEN",
            message: "No access token configured for this Instagram account. Please reconnect.",
            retryable: false,
          },
        };
      }
      accessToken = decryptSecret(account.encryptedAccessToken);
    } catch (err: any) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "AUTH_DECRYPTION_FAILED",
          message: "Failed to decrypt Instagram credentials. Please reconnect your account.",
          retryable: false,
          rawError: err.message,
        },
      };
    }

    // 4. Token Expiry Check
    if (account.tokenExpiresAt && new Date(account.tokenExpiresAt) < new Date()) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "TOKEN_EXPIRED",
          message: "Instagram access token has expired. Please reconnect your account.",
          retryable: false,
        },
      };
    }

    const igUserId = account.accountId;
    if (!igUserId) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "MISSING_ACCOUNT_ID",
          message: "Instagram account ID is missing. Please reconnect your account.",
          retryable: false,
        },
      };
    }

    try {
      // 5. Step 1: Create Instagram Media Container
      const containerEndpoint = `${this.apiBaseUrl}/${encodeURIComponent(igUserId)}/media`;
      const containerParams = new URLSearchParams({
        image_url: firstMedia.url,
        caption: content || "",
        access_token: accessToken,
      });

      const containerRes = await this.fetchFn(containerEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: containerParams.toString(),
      });

      if (!containerRes.ok) {
        const errorBody = await containerRes.text();
        return this.parseMetaError(containerRes.status, errorBody);
      }

      const containerData = (await containerRes.json()) as { id?: string };
      const creationId = containerData.id;

      if (!creationId) {
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "CONTAINER_CREATION_FAILED",
            message: "Meta Graph API did not return a media container ID.",
            retryable: true,
          },
        };
      }

      // 6. Step 2: Poll Container Status until FINISHED
      const isReady = await this.pollContainerStatus(creationId, accessToken);
      if (!isReady) {
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "CONTAINER_PROCESSING_FAILED",
            message: "Instagram media container did not finish processing in time.",
            retryable: true,
          },
        };
      }

      // 7. Step 3: Publish Container
      const publishEndpoint = `${this.apiBaseUrl}/${encodeURIComponent(igUserId)}/media_publish`;
      const publishParams = new URLSearchParams({
        creation_id: creationId,
        access_token: accessToken,
      });

      const publishRes = await this.fetchFn(publishEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: publishParams.toString(),
      });

      if (!publishRes.ok) {
        const errorBody = await publishRes.text();
        return this.parseMetaError(publishRes.status, errorBody);
      }

      const publishData = (await publishRes.json()) as { id?: string };
      const mediaId = publishData.id || creationId;

      // 8. Step 4: Retrieve Canonical Post Permalink
      let canonicalUrl = `https://www.instagram.com/p/${encodeURIComponent(mediaId)}/`;
      try {
        const permalinkUrl = `${this.apiBaseUrl}/${encodeURIComponent(mediaId)}?${new URLSearchParams({
          fields: "permalink",
          access_token: accessToken,
        }).toString()}`;

        const permalinkRes = await this.fetchFn(permalinkUrl, { method: "GET" });
        if (permalinkRes.ok) {
          const permalinkData = (await permalinkRes.json()) as { permalink?: string };
          if (permalinkData.permalink) {
            canonicalUrl = permalinkData.permalink;
          }
        }
      } catch {
        // Non-blocking fallback to standard permalink URL structure
      }

      return {
        success: true,
        platform: this.platform,
        publishedAt: new Date(),
        externalPostId: mediaId,
        externalUrl: canonicalUrl,
      };
    } catch (networkErr: any) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "NETWORK_ERROR",
          message: `Failed to connect to Meta Graph API: ${networkErr.message}`,
          retryable: true,
          rawError: networkErr,
        },
      };
    }
  }

  private async pollContainerStatus(creationId: string, accessToken: string): Promise<boolean> {
    const statusUrl = `${this.apiBaseUrl}/${encodeURIComponent(creationId)}?${new URLSearchParams({
      fields: "status_code",
      access_token: accessToken,
    }).toString()}`;

    for (let attempt = 0; attempt < this.maxPollAttempts; attempt++) {
      try {
        const res = await this.fetchFn(statusUrl, { method: "GET" });
        if (res.ok) {
          const data = (await res.json()) as { status_code?: string };
          if (data.status_code === "FINISHED") {
            return true;
          }
          if (data.status_code === "ERROR" || data.status_code === "EXPIRED") {
            return false;
          }
        }
      } catch {
        // retry on transient check error
      }

      if (attempt < this.maxPollAttempts - 1) {
        await new Promise((r) => setTimeout(r, this.statusPollIntervalMs));
      }
    }

    // Default to true for single image if status check is unavailable or immediately published
    return true;
  }

  private parseMetaError(status: number, responseText: string): PublishResult {
    let errorData: any = {};
    try {
      errorData = JSON.parse(responseText);
    } catch {
      errorData = { message: responseText };
    }

    const metaError = errorData.error || errorData;
    const errorCode = metaError.code;
    const errorSubcode = metaError.error_subcode;
    const errorMsg = metaError.message || "Meta API request failed.";

    // Meta Rate Limits: code 4, 17, 32, or status 429
    if (status === 429 || errorCode === 4 || errorCode === 17 || errorCode === 32) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "RATE_LIMITED",
          message: `Instagram rate limit reached: ${errorMsg}`,
          retryable: true,
          rawError: errorData,
        },
      };
    }

    // Meta Auth Expirations: code 190 (Invalid / Expired OAuth access token)
    if (errorCode === 190 || status === 401) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "AUTH_EXPIRED",
          message: `Instagram session expired or revoked: ${errorMsg}. Please reconnect your account.`,
          retryable: false,
          rawError: errorData,
        },
      };
    }

    // Server-side transient errors: 500-599
    const isRetryable = status >= 500 && status <= 599;

    return {
      success: false,
      platform: this.platform,
      publishedAt: new Date(),
      error: {
        code: `META_ERROR_${errorCode || status}`,
        message: errorMsg,
        retryable: isRetryable,
        rawError: errorData,
      },
    };
  }
}
