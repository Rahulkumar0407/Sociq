/**
 * Email integration helpers for lifecycle events.
 *
 * Call sites (auth provisioning, publication routes, the automation
 * dispatcher) must not contain email policy. These helpers own the eligibility
 * gates, payload shape, retry-safe idempotency keys and the "never throw"
 * contract: an email failure can never roll back an account or publication.
 */
import type { IPublication } from "@/lib/types";
import type { StorageBackend } from "@/lib/db/backend";
import type {
  AccountCreatedPayload,
  EmailSendResult,
  PostPublishedPayload,
} from "./types";
import { emailService, sanitizeEmailError } from "./service";
import { safeHttpUrl } from "./templates/url";

type UserLike = {
  _id?: string;
  id?: string;
  email?: string;
  name?: string;
};

type WorkspaceLike = {
  _id?: string;
  id?: string;
  name?: string;
};

const FALLBACK_APP_URL = "https://www.sociq.live";
const MAX_PREVIEW_CODE_POINTS = 280;

function failed(error: string): EmailSendResult {
  return { success: false, status: "failed", error };
}

function ineligible(error: string): EmailSendResult {
  return { success: false, status: "skipped_ineligible", error };
}

/**
 * Trim a preview to 280 Unicode code points without splitting a surrogate
 * pair. The ellipsis is included in the budget, so the result never exceeds
 * the template's stated limit.
 */
function normalizeContentPreview(value: string | null | undefined): string {
  if (!value) return "";
  const normalized = value.replace(/\s+/g, " ").trim();
  const codePoints = Array.from(normalized);
  if (codePoints.length <= MAX_PREVIEW_CODE_POINTS) return normalized;
  return `${codePoints.slice(0, MAX_PREVIEW_CODE_POINTS - 1).join("")}…`;
}

function toSafeAbsoluteHttpUrl(value: unknown): string | undefined {
  // Delegates to the template URL guard so the two validators cannot drift.
  return safeHttpUrl(value) ?? undefined;
}

function appBaseUrl(): string {
  for (const candidate of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.APP_URL,
  ]) {
    const safe = toSafeAbsoluteHttpUrl(candidate);
    if (safe) return safe.replace(/\/+$/, "");
  }
  return FALLBACK_APP_URL;
}

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Welcome email (Email 1). Requires a stable user id because
 * `email_welcome_<userId>` is the durable dedupe key.
 */
export async function sendWelcomeEmail(input: {
  user: UserLike;
  workspace: WorkspaceLike;
  store: StorageBackend;
}): Promise<EmailSendResult> {
  try {
    const userId = input?.user?._id || input?.user?.id;
    const email = input?.user?.email?.trim();

    if (!userId) {
      return failed("Welcome email requires a stable user id.");
    }
    if (!email) {
      return failed("Welcome email requires a recipient email address.");
    }

    const workspaceId = input?.workspace?._id || input?.workspace?.id;
    const payload: AccountCreatedPayload = {
      userId,
      email,
      name: input.user.name,
      workspaceName: input.workspace?.name,
      workspaceId,
    };

    return await emailService.sendNotification("account_created", payload, {
      store: input.store,
      recipientEmail: email,
      recipientName: input.user.name,
    });
  } catch (err) {
    return failed(sanitizeEmailError(err));
  }
}

/**
 * Email 2 — the user confirmed an assisted publication themselves.
 * Emitted only from the durable `user_published` state.
 */
export async function sendScheduledPublicationEmail(input: {
  publication: IPublication;
  contentPreview: string;
  store: StorageBackend;
}): Promise<EmailSendResult> {
  try {
    const publication = input?.publication;
    const publicationId = publication?._id;

    if (!publicationId) {
      return ineligible("Publication id is missing.");
    }
    if (publication.status !== "user_published") {
      return ineligible("Publication is not in the user_published state.");
    }

    const publishedAt = toValidDate(publication.publishedAt);
    if (!publishedAt) {
      return ineligible("User-published confirmation has no publishedAt timestamp.");
    }

    const payload: PostPublishedPayload = {
      publicationId,
      workspaceId: publication.workspaceId || undefined,
      platform: publication.platform || "LinkedIn",
      publishedAt: publishedAt.toISOString(),
      permalink: toSafeAbsoluteHttpUrl(publication.externalUrl),
      externalPostId: publication.externalPostId,
      contentPreview:
        normalizeContentPreview(input.contentPreview) || undefined,
      dashboardUrl: `${appBaseUrl()}/dashboard`,
    };

    return await emailService.sendNotification(
      "post_published_scheduled",
      payload,
      { store: input.store },
    );
  } catch (err) {
    return failed(sanitizeEmailError(err));
  }
}

/**
 * Email 3 — SOCIQ published through the platform API.
 *
 * Every gate is required: a reconciled or assisted row must never be presented
 * as an autonomous API publication.
 */
export async function sendAutonomousPublicationEmail(input: {
  publication: IPublication;
  contentPreview: string;
  store: StorageBackend;
}): Promise<EmailSendResult> {
  try {
    const publication = input?.publication;
    const publicationId = publication?._id;

    if (!publicationId) {
      return ineligible("Publication id is missing.");
    }
    if (publication.status !== "api_published") {
      return ineligible("Publication is not in the api_published state.");
    }
    if (publication.deliveryMode !== "api") {
      return ineligible("Publication was not delivered through the platform API.");
    }

    const externalPostId =
      typeof publication.externalPostId === "string"
        ? publication.externalPostId.trim()
        : "";
    if (!externalPostId) {
      return ineligible("Publication has no real external post id.");
    }
    if (/^assisted_/i.test(externalPostId)) {
      return ineligible("Publication was delivered through the assisted path.");
    }

    const metadata = (publication.metadata ?? {}) as Record<string, unknown>;
    if (metadata.assisted === true) {
      return ineligible("Publication metadata marks it as assisted.");
    }

    let permalink = toSafeAbsoluteHttpUrl(publication.externalUrl);
    // An unverified LinkedIn URN is not a public post URL. Do not synthesize a
    // working permalink from `urn:li:post:<operationId>`; use the dashboard.
    if (
      permalink &&
      /^urn:li:post:/i.test(externalPostId) &&
      metadata.verified !== true
    ) {
      permalink = undefined;
    }

    const publishedAt =
      toValidDate(publication.publishedAt) ??
      toValidDate(publication.updatedAt) ??
      new Date();

    const payload: PostPublishedPayload = {
      publicationId,
      workspaceId: publication.workspaceId || undefined,
      platform: publication.platform || "LinkedIn",
      publishedAt: publishedAt.toISOString(),
      permalink,
      externalPostId,
      contentPreview:
        normalizeContentPreview(input.contentPreview) || undefined,
      dashboardUrl: `${appBaseUrl()}/dashboard`,
    };

    return await emailService.sendNotification(
      "post_published_autonomous",
      payload,
      { store: input.store },
    );
  } catch (err) {
    return failed(sanitizeEmailError(err));
  }
}
