import { DeliveryMode, SocialPlatform } from "@/lib/types";
import { PublishInput, PublishResult, SocialPublisher } from "./types";
import {
  buildLinkedInHeaders,
  buildLinkedInPermalink,
  classifyLinkedInStatus,
  extractPostUrnFromHeaders,
  LINKEDIN_POSTS_ENDPOINT,
  verifyLinkedInPost,
} from "@/lib/social/linkedin/client";
import { isValidAuthorUrn, resolveAuthorUrn } from "@/lib/social/linkedin/identity";
import { safeParseLinkedInPostPayload } from "@/lib/content/schemas";
import {
  LinkedInTokenError,
  getValidLinkedInAccessToken,
} from "@/lib/social/linkedin/tokens";
import { getOperationId } from "@/lib/publication/idempotency";
import {
  DEFAULT_PUBLISH_TIMEOUT_MS,
  ProviderTimeoutError,
  fetchWithHardTimeout,
} from "@/lib/publishing/http";
import {
  LINKEDIN_CHAR_LIMIT,
  UNICODE_EMPHASIS_ACCESSIBILITY_NOTE,
  applyAccessibleUnicodeEmphasis,
  buildLinkedInPreview,
  formatLinkedInLittleText,
  type FormatLinkedInLittleTextOptions,
  type LinkedInFormattedResult,
} from "@/lib/publishing/linkedinLittleText";
import {
  resolveWritingPreferences,
  type WritingPreferencesInput,
} from "@/lib/writing-preferences";

export {
  LINKEDIN_CHAR_LIMIT,
  UNICODE_EMPHASIS_ACCESSIBILITY_NOTE,
  applyAccessibleUnicodeEmphasis,
  buildLinkedInPreview,
  formatLinkedInLittleText,
  type FormatLinkedInLittleTextOptions,
  type LinkedInFormattedResult,
};

export interface LinkedInPublisherOptions {
  apiBaseUrl?: string;
  fetchFn?: typeof fetch;
  /**
   * Hard ceiling on the publish call. Bounded because an unbounded fetch can
   * hold the job lock until the 10-minute stale-lock reclaim fires, at which
   * point a second worker re-sends the post and LinkedIn gets two copies.
   */
  timeoutMs?: number;
  /** Injected token store (defaults to a no-op that skips rotation). */
  tokenStore?: {
    updateSocialAccount?: (
      workspaceId: string,
      id: string,
      update: Record<string, unknown>,
    ) => Promise<unknown>;
  };
}

function fail(
  code: string,
  message: string,
  retryable: boolean,
  operationId?: string,
  rawError?: unknown,
): PublishResult {
  return {
    success: false,
    platform: "linkedin",
    publishedAt: new Date(),
    errorCode: code,
    retryable,
    operationId,
    error: { code, message, retryable, rawError },
  };
}

/**
 * Production LinkedIn publisher around POST /rest/posts (member text posts, P0).
 *
 * Server-side inputs only: the caller passes a workspace-scoped `account`
 * loaded from encrypted storage. Author identity is resolved server-side and
 * never trusted from client bodies.
 */
export class LinkedInPublisher implements SocialPublisher {
  readonly platform: SocialPlatform = "linkedin";
  readonly deliveryMode: DeliveryMode = "api";
  private endpoint: string;
  private fetchFn: typeof fetch;
  private timeoutMs: number;
  private tokenStore: LinkedInPublisherOptions["tokenStore"];
  private apiBaseUrl?: string;

  constructor(options?: LinkedInPublisherOptions) {
    const base = (options?.apiBaseUrl || process.env.LINKEDIN_API_BASE_URL || "").trim();
    this.apiBaseUrl = options?.apiBaseUrl;
    this.endpoint = base
      ? `${base.replace(/\/$/, "")}/rest/posts`
      : LINKEDIN_POSTS_ENDPOINT;
    this.fetchFn =
      options?.fetchFn ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_PUBLISH_TIMEOUT_MS;
    this.tokenStore = options?.tokenStore;
  }

  /**
   * Bind a workspace-scoped token store to this publisher without discarding
   * the transport it was constructed with.
   *
   * The dispatcher needs to inject the request store so expired tokens rotate
   * through the single token service. Rebuilding the publisher to do that (as
   * it used to) silently threw away any injected `fetchFn`/timeout, which meant
   * a publisher registered through `registerPublisher("api:linkedin", …)` was
   * replaced by a live one — tests and platform extensions hit the real API
   * instead of their double. Cloning preserves the seam; an existing explicit
   * tokenStore wins over the injected one.
   */
  withTokenStore(tokenStore: LinkedInPublisherOptions["tokenStore"]): LinkedInPublisher {
    if (this.tokenStore) return this;
    return new LinkedInPublisher({
      apiBaseUrl: this.apiBaseUrl,
      fetchFn: this.fetchFn,
      timeoutMs: this.timeoutMs,
      tokenStore,
    });
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const started = Date.now();
    const { content, account, media, workspaceId } = input;
    const operationId =
      input.idempotencyKey || getOperationId({ _id: input.publicationId, metadata: input.metadata });

    // 1. Text validation (deterministic — no LLM) & LinkedIn Little Text formatting.
    if (!content || !content.trim()) {
      return fail(
        "VALIDATION_FAILED",
        "LinkedIn post content cannot be empty.",
        false,
        operationId,
      );
    }
    if (content.length > LINKEDIN_CHAR_LIMIT) {
      return fail(
        "CONTENT_TOO_LONG",
        `Content exceeds LinkedIn's 3,000 character limit (current: ${content.length}).`,
        false,
        operationId,
      );
    }

    const rawPrefs =
      input.metadata && typeof input.metadata.writingPreferences === "object"
        ? (input.metadata.writingPreferences as WritingPreferencesInput)
        : undefined;
    const resolvedPrefs = rawPrefs
      ? resolveWritingPreferences({ workspacePreferences: rawPrefs })
      : null;
    const formatted = formatLinkedInLittleText(content, {
      highlightImportantText: resolvedPrefs?.highlightImportantText ?? false,
      includeHashtags: resolvedPrefs?.includeHashtags ?? true,
    });
    if (formatted.exceedsLimit) {
      return fail(
        "CONTENT_TOO_LONG",
        `Formatted LinkedIn post exceeds LinkedIn's 3,000 character limit (current: ${formatted.commentaryLength}).`,
        false,
        operationId,
      );
    }

    // 2. P0 supports TEXT only. Media paths are intentionally rejected with a
    // clear message until the Images/Videos adapters land (P1) — never silently dropped.
    if (media && media.items.length > 0) {
      const unsupported = media.items.find((i) => i.type !== "image" && i.type !== "video");
      if (unsupported) {
        return fail(
          "UNSUPPORTED_MEDIA",
          "This media type is not yet supported for LinkedIn publishing. Text-only publishing is available.",
          false,
          operationId,
        );
      }
      return fail(
        "MEDIA_NOT_YET_SUPPORTED",
        "LinkedIn image/video publishing is not enabled yet. Please publish text for now.",
        false,
        operationId,
      );
    }

    // 3. Resolve a valid access token through the single token service
    // (expiry window + refresh + race-safe rotation).
    let accessToken: string;
    try {
      const store = this.tokenStore ?? {
        updateSocialAccount: async () => undefined,
      };
      const res = await getValidLinkedInAccessToken(
        store as never,
        workspaceId,
        account,
        { fetchFn: this.fetchFn },
      );
      accessToken = res.accessToken;
    } catch (err) {
      if (err instanceof LinkedInTokenError) {
        return fail(err.code, err.message, err.retryable, operationId);
      }
      return fail(
        "MISSING_TOKEN",
        "LinkedIn needs to be reconnected.",
        false,
        operationId,
      );
    }

    // 4. Canonical author identity (server-side, never from client body).
    let authorUrn: string;
    try {
      authorUrn = resolveAuthorUrn(account);
    } catch {
      return fail(
        "MISSING_AUTHOR_IDENTITY",
        "LinkedIn needs to be reconnected.",
        false,
        operationId,
      );
    }
    if (!isValidAuthorUrn(authorUrn)) {
      return fail(
        "MISSING_AUTHOR_IDENTITY",
        "LinkedIn needs to be reconnected.",
        false,
        operationId,
      );
    }

    const payload: Record<string, unknown> = {
      author: authorUrn,
      commentary: formatted.commentary,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    };

    // 5. Structural validation immediately before the network call. Shape
    // errors must never reach LinkedIn or leak provider/Zod details to users.
    if (!safeParseLinkedInPostPayload(payload).success) {
      return fail(
        "VALIDATION_FAILED",
        "LinkedIn post payload was invalid and was not sent.",
        false,
        operationId,
      );
    }

    try {
      // Bounded on purpose: an unbounded fetch can hang until the job's
      // 10-minute lock is stolen, and the thief re-publishes. A timeout turns
      // that hang into an AMBIGUOUS_PUBLISH we can reconcile instead.
      const response = await fetchWithHardTimeout(
        this.fetchFn,
        this.endpoint,
        {
          method: "POST",
          headers: buildLinkedInHeaders(accessToken),
          body: JSON.stringify(payload),
        },
        this.timeoutMs,
      );

      if (response.status === 201) {
        // LinkedIn returns the created URN in `x-restli-id`. When that header
        // is absent the post WAS accepted (201 is provider proof), but the URN
        // is unknown. Never synthesize `urn:li:post:<operationId>`: it is not a
        // LinkedIn identifier and produces a permalink that resolves to
        // nothing, while looking like verified provider proof. Record success
        // without an identifier and let verification stay unset.
        const postUrn = extractPostUrnFromHeaders(response.headers) || null;
        const permalink = postUrn ? buildLinkedInPermalink(postUrn) : undefined;
        const publishedAt = new Date();

        // Best-effort verification where read access allows it.
        let verified: boolean | undefined;
        if (postUrn) {
          try {
            const check = await verifyLinkedInPost(postUrn, accessToken, this.fetchFn);
            verified = check.verified || undefined;
          } catch {
            verified = undefined;
          }
        }

        return {
          success: true,
          platform: this.platform,
          publishedAt,
          externalPostId: postUrn ?? undefined,
          externalPostUrn: postUrn ?? undefined,
          externalUrl: permalink,
          permalink,
          verified,
          operationId,
          latencyMs: Date.now() - started,
        };
      }

      const responseText = await response.text().catch(() => "");
      let providerMessage = "";
      try {
        const parsed = responseText ? JSON.parse(responseText) : {};
        providerMessage =
          parsed?.message || parsed?.error?.message || parsed?.serviceErrorCode || "";
      } catch {
        providerMessage = "";
      }

      const classified = classifyLinkedInStatus(response.status, providerMessage);
      const retryAfterHeader = response.headers.get("retry-after");
      const parsedRetryAfter = retryAfterHeader ? Number(retryAfterHeader.trim()) : NaN;
      const retryAfterSec =
        Number.isFinite(parsedRetryAfter) && parsedRetryAfter > 0
          ? Math.ceil(parsedRetryAfter)
          : undefined;
      return {
        success: false,
        platform: "linkedin",
        publishedAt: new Date(),
        operationId,
        error: {
          code: classified.code,
          message:
            retryAfterSec && classified.code === "RATE_LIMITED"
              ? `${classified.userMessage} Retry after ${retryAfterSec}s.`
              : classified.userMessage,
          retryable: classified.retryable,
          ...(retryAfterSec ? { retryAfterSec } : {}),
        },
      };
    } catch (networkErr) {
      // Ambiguous: transport died — LinkedIn may already have accepted, and a
      // timeout is the strongest version of that case because the request was
      // fully sent and we never learned the outcome. The dispatcher parks
      // this in `reconciling` and must NOT re-send blindly.
      const isTimeout =
        networkErr instanceof ProviderTimeoutError ||
        (networkErr as { name?: string })?.name === "AbortError";
      const msg = (networkErr as Error)?.message || "network failure";
      return fail(
        "AMBIGUOUS_PUBLISH",
        isTimeout
          ? "LinkedIn did not confirm publication before the request timed out. We'll reconcile before retrying."
          : "LinkedIn did not confirm publication. We'll reconcile before retrying.",
        true,
        operationId,
        { transport: msg, timeout: isTimeout, timeoutMs: this.timeoutMs },
      );
    }
  }
}
