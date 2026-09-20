import { DeliveryMode, SocialPlatform } from "@/lib/types";
import { decryptSecret } from "@/lib/security/encryption";
import { PublishInput, PublishResult, SocialPublisher } from "./types";

export interface LinkedInPublisherOptions {
  apiBaseUrl?: string;
  fetchFn?: typeof fetch;
}

export class LinkedInPublisher implements SocialPublisher {
  readonly platform: SocialPlatform = "linkedin";
  readonly deliveryMode: DeliveryMode = "api";
  private apiBaseUrl: string;
  private fetchFn: typeof fetch;

  constructor(options?: LinkedInPublisherOptions) {
    this.apiBaseUrl = options?.apiBaseUrl || process.env.LINKEDIN_API_BASE_URL || "https://api.linkedin.com";
    this.fetchFn = options?.fetchFn || fetch;
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const { content, account, media } = input;

    // 1. Validation: Content presence and length
    if (!content || !content.trim()) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "VALIDATION_FAILED",
          message: "LinkedIn post content cannot be empty.",
          retryable: false,
        },
      };
    }

    if (content.length > 3000) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "CONTENT_TOO_LONG",
          message: `Content exceeds LinkedIn's 3,000 character limit (current: ${content.length}).`,
          retryable: false,
        },
      };
    }

    // 2. Validation: Media check
    if (media && media.items.length > 0) {
      // Validate supported media types
      for (const item of media.items) {
        if (!["image", "video"].includes(item.type)) {
          return {
            success: false,
            platform: this.platform,
            publishedAt: new Date(),
            error: {
              code: "UNSUPPORTED_MEDIA",
              message: `LinkedIn does not support media type: ${item.type}.`,
              retryable: false,
            },
          };
        }
      }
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
            message: "No access token configured for this LinkedIn account. Please reconnect.",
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
          message: "Failed to decrypt LinkedIn credentials. Please reconnect your account.",
          retryable: false,
          rawError: err.message,
        },
      };
    }

    // 4. Check token expiration
    if (account.tokenExpiresAt && new Date(account.tokenExpiresAt) < new Date()) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "TOKEN_EXPIRED",
          message: "LinkedIn access token has expired. Please reconnect your account.",
          retryable: false,
        },
      };
    }

    // 5. Build author URN
    // If account.accountId is an integer or string without URN prefix, prepend urn:li:person:
    const authorUrn = account.accountId?.startsWith("urn:li:")
      ? account.accountId
      : `urn:li:person:${account.accountId || account.username}`;

    // 6. Build request payload according to LinkedIn REST Community Management API
    const payload: Record<string, unknown> = {
      author: authorUrn,
      commentary: content,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };

    const endpoint = `${this.apiBaseUrl}/rest/posts`;

    try {
      const response = await this.fetchFn(endpoint, {
        method: "POST",
        headers: {
          "LinkedIn-Version": process.env.LINKEDIN_API_VERSION || "202601",
          "X-Restli-Protocol-Version": "2.0.0",
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 201) {
        // Post created successfully
        // LinkedIn returns the post URN in the x-restli-id response header
        const postUrn = response.headers.get("x-restli-id") || response.headers.get("x-linkedin-id") || `urn:li:post:${Date.now()}`;
        const canonicalUrl = `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`;

        return {
          success: true,
          platform: this.platform,
          publishedAt: new Date(),
          externalPostId: postUrn,
          externalUrl: canonicalUrl,
        };
      }

      // Handle non-201 responses
      const responseText = await response.text();
      let errorData: any = {};
      try {
        errorData = JSON.parse(responseText);
      } catch {
        errorData = { raw: responseText };
      }

      if (response.status === 429) {
        const retryAfter = response.headers.get("retry-after");
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "RATE_LIMITED",
            message: `LinkedIn rate limit exceeded. ${retryAfter ? `Retry after ${retryAfter}s.` : ""}`,
            retryable: true,
            rawError: errorData,
          },
        };
      }

      if (response.status === 401) {
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "AUTH_EXPIRED",
            message: "LinkedIn authorization expired or revoked. Please reconnect your account.",
            retryable: false,
            rawError: errorData,
          },
        };
      }

      if (response.status === 403) {
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "PERMISSION_DENIED",
            message: "LinkedIn posting permission denied or insufficient scope. Please reconnect your account.",
            retryable: false,
            rawError: errorData,
          },
        };
      }

      const isRetryable = response.status >= 500 && response.status <= 599;

      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: `HTTP_${response.status}`,
          message: errorData.message || `LinkedIn API request failed with status ${response.status}.`,
          retryable: isRetryable,
          rawError: errorData,
        },
      };
    } catch (networkErr: any) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "NETWORK_ERROR",
          message: `Failed to connect to LinkedIn API: ${networkErr.message}`,
          retryable: true,
          rawError: networkErr,
        },
      };
    }
  }
}
