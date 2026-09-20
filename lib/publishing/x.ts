import { DeliveryMode, SocialPlatform } from "@/lib/types";
import { decryptSecret } from "@/lib/security/encryption";
import { PublishInput, PublishResult, SocialPublisher } from "./types";

export interface XPublisherOptions {
  apiBaseUrl?: string;
  fetchFn?: typeof fetch;
}

export class XPublisher implements SocialPublisher {
  readonly platform: SocialPlatform = "x";
  readonly deliveryMode: DeliveryMode = "api";
  private apiBaseUrl: string;
  private fetchFn: typeof fetch;

  constructor(options?: XPublisherOptions) {
    this.apiBaseUrl = options?.apiBaseUrl || process.env.X_API_BASE_URL || "https://api.x.com";
    this.fetchFn = options?.fetchFn || fetch;
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const { content, account } = input;

    // 1. Validation: Content presence
    if (!content || !content.trim()) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "VALIDATION_FAILED",
          message: "X post content cannot be empty.",
          retryable: false,
        },
      };
    }

    // 2. Validation: 280 Character limit
    if (content.length > 280) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "CONTENT_TOO_LONG",
          message: `Content exceeds X's 280 character limit (current: ${content.length}).`,
          retryable: false,
        },
      };
    }

    // 3. Validation: Account status
    if (account.status === "attention_required" || account.status === "disconnected") {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "AUTH_EXPIRED",
          message: `X account requires re-authorization (current status: ${account.status}).`,
          retryable: false,
        },
      };
    }

    // 4. Validation: Credentials availability & decryption
    if (!account.encryptedAccessToken) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "MISSING_TOKEN",
          message: "No access token found for X account. Please reconnect in Settings.",
          retryable: false,
        },
      };
    }

    let accessToken: string;
    try {
      accessToken = decryptSecret(account.encryptedAccessToken);
    } catch {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "AUTH_DECRYPTION_FAILED",
          message: "Failed to decrypt X credentials.",
          retryable: false,
        },
      };
    }

    // 5. Build official payload for POST /2/tweets
    const payload: { text: string } = {
      text: content.trim(),
    };

    // 6. Execute POST /2/tweets
    try {
      const response = await this.fetchFn(`${this.apiBaseUrl}/2/tweets`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      // Handle 429 Rate Limiting
      if (response.status === 429) {
        const retryAfterHeader = response.headers.get("Retry-After");
        const rateLimitReset = response.headers.get("x-rate-limit-reset");
        const retryAfterSec = retryAfterHeader
          ? parseInt(retryAfterHeader, 10)
          : rateLimitReset
            ? Math.max(0, parseInt(rateLimitReset, 10) - Math.floor(Date.now() / 1000))
            : 60;

        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "RATE_LIMITED",
            message: `X API rate limit exceeded. Retry after ${retryAfterSec}s.`,
            retryable: true,
          },
        };
      }

      // Handle 401 Unauthorized (Expired / Revoked token)
      if (response.status === 401) {
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "AUTH_EXPIRED",
            message: "X access token has expired or was revoked. Please reconnect.",
            retryable: false,
          },
        };
      }

      // Handle 5xx Transient Server Errors
      if (response.status >= 500) {
        const errorText = await response.text();
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: `PLATFORM_ERROR_${response.status}`,
            message: `X service returned error: ${errorText || response.statusText}`,
            retryable: true,
          },
        };
      }

      // Handle non-2xx responses (e.g. 400 or 403 Forbidden)
      if (!response.ok) {
        const errorText = await response.text();
        let parsed: any = {};
        try {
          parsed = JSON.parse(errorText);
        } catch {
          // Non-JSON
        }

        const errorDetail = parsed.detail || parsed.title || errorText;
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: `X_ERROR_${response.status}`,
            message: `X API error: ${errorDetail}`,
            retryable: false,
          },
        };
      }

      // Parse successful response
      const data = await response.json();
      const tweetId = data?.data?.id;

      if (!tweetId) {
        return {
          success: false,
          platform: this.platform,
          publishedAt: new Date(),
          error: {
            code: "INVALID_RESPONSE",
            message: "X API responded with 200/201 but no tweet ID was found.",
            retryable: false,
          },
        };
      }

      return {
        success: true,
        platform: this.platform,
        publishedAt: new Date(),
        externalPostId: tweetId,
        externalUrl: `https://x.com/i/status/${tweetId}`,
      };
    } catch (networkError) {
      return {
        success: false,
        platform: this.platform,
        publishedAt: new Date(),
        error: {
          code: "NETWORK_ERROR",
          message: `Network communication with X failed: ${(networkError as Error).message}`,
          retryable: true,
        },
      };
    }
  }
}
