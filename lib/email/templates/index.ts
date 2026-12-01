/**
 * SOCIQ Branded Email Templates.
 *
 * Produces accessible, mobile-responsive HTML templates alongside clean
 * plain-text alternatives for every SOCIQ notification event.
 */
import {
  EMAIL_COLORS,
  formatEmailDate,
  normalizePlatformName,
  renderButton,
  renderCardLabel,
  renderCreamCard,
  renderDarkPanel,
  renderDeepPlumCard,
  renderDivider,
  renderEmailDocument,
  renderExcerptBlock,
  renderEyebrow,
  renderHeading,
  renderMetaRows,
  renderParagraph,
  renderPill,
  renderSecondaryLink,
  renderSerif,
  renderSpacer,
  resolveSupportEmail,
  truncateExcerpt,
  UNKNOWN_PLATFORM_LABEL,
  type MetaRow,
} from "./design";
import { resolveAppUrl, resolveDashboardUrl, safeHttpUrl } from "./url";
import type {
  AccountCreatedPayload,
  NotificationEvent,
  PostCancelledPayload,
  PostFailedPayload,
  PostPublishedPayload,
  PostScheduledPayload,
} from "../types";
import { renderWelcomeEmail } from "./welcome";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface PostScheduledEmailPayload extends PostScheduledPayload {
  /**
   * Optional runtime hint from the publication record. Kept here rather than in
   * the shared payload type so the templates can distinguish assisted from API
   * delivery without changing the public notification contract.
   */
  deliveryMode?: "assisted" | "api";
}

type DeliveryMode = "assisted" | "api";

const FOOTER_DESCRIPTION =
  "SOCIQ finds topics worth sharing, writes in your voice, and creates posts for LinkedIn, X, and Instagram.";

function textFooter(appUrl: string, supportEmail: string): string {
  const year = new Date().getFullYear();
  return [
    "SOCIQ",
    FOOTER_DESCRIPTION,
    `Open your dashboard: ${appUrl}/dashboard`,
    `Support: ${supportEmail}`,
    `© SOCIQ ${year}. This is a transactional message about your SOCIQ account.`,
  ].join("\n");
}

/**
 * Resolves the dashboard destination for a payload that may carry a
 * pre-validated, recipient-specific URL.
 *
 * `PostPublishedPayload` declares `dashboardUrl`, so the published renderers
 * read it directly. The failed and cancelled payload types do not declare the
 * field yet, so it is read defensively here — and either way the value must be
 * a safe URL on the app origin, never an arbitrary off-domain href.
 */
function recipientDashboardUrl(payload: unknown): string {
  const candidate =
    payload && typeof payload === "object"
      ? (payload as { dashboardUrl?: unknown }).dashboardUrl
      : undefined;
  return appOriginatedUrl(candidate) ?? resolveDashboardUrl();
}

/**
 * Accepts a caller-supplied destination only when it is a safe URL on the
 * SOCIQ app origin. A tampered payload or queue row must never turn a branded
 * button into an off-domain link; permalinks remain external by design and
 * are validated separately.
 */
function appOriginatedUrl(candidate: unknown): string | null {
  const safe = safeHttpUrl(candidate);
  if (!safe) return null;
  try {
    return new URL(safe).origin === new URL(resolveAppUrl()).origin ? safe : null;
  } catch {
    return null;
  }
}

function composeText(blocks: Array<string | null | undefined>): string {
  const joined = blocks
    .filter((block): block is string => typeof block === "string" && block.length > 0)
    .join("\n\n");

  // Plain-text alternatives must never contain HTML-like tags, even when a
  // user-controlled field happens to include angle brackets.
  return joined.replace(/</g, "‹").replace(/>/g, "›");
}

function deliveryModeOf(payload: PostScheduledPayload): DeliveryMode | null {
  const candidate = (payload as PostScheduledEmailPayload).deliveryMode;
  return candidate === "assisted" || candidate === "api" ? candidate : null;
}

/**
 * The H1 budget is 64 characters, so an unknown platform longer than 20 code
 * points is dropped from the heading and kept only in the card meta rows.
 * The unknown-platform sentinel is also dropped: "your social channel" reads
 * as "your your social channel post" inside a sentence.
 */
function platformInHeading(platform: string): string {
  if (platform === UNKNOWN_PLATFORM_LABEL) return "";
  return Array.from(platform).length <= 20 ? platform : "";
}

/**
 * Sentence-safe platform label for phrases shaped "your {platform} post".
 * Without a known platform, "your social channel" would double the possessive,
 * so the subject reads "your social post" instead.
 */
function sentencePlatform(platform: string): string {
  return platform === UNKNOWN_PLATFORM_LABEL ? "social" : platform;
}

function scheduledTimezone(value: unknown): string | null {
  const timezone = truncateExcerpt(value, 60);
  if (!timezone) return null;
  return /^(utc|gmt|etc\/utc|z)$/i.test(timezone) ? null : timezone;
}

function publishedFacts(payload: PostPublishedPayload): {
  appUrl: string;
  dashboardUrl: string;
  platform: string;
  publishedAt: string | null;
  excerpt: string | null;
  liveUrl: string | null;
  metaRows: MetaRow[];
} {
  const platform = normalizePlatformName(payload.platform);
  const publishedAt = formatEmailDate(payload.publishedAt);
  const excerpt = truncateExcerpt(payload.contentPreview);
  const liveUrl = safeHttpUrl(payload.permalink);
  const metaRows: MetaRow[] = [{ label: "Platform", value: platform }];
  if (publishedAt) metaRows.push({ label: "Published", value: publishedAt });

  return {
    appUrl: resolveAppUrl(),
    dashboardUrl:
      appOriginatedUrl(payload.dashboardUrl) ?? resolveDashboardUrl(),
    platform,
    publishedAt,
    excerpt,
    liveUrl,
    metaRows,
  };
}

export function renderAccountCreated(payload: AccountCreatedPayload): RenderedEmail {
  return renderWelcomeEmail(payload);
}

export function renderPostScheduled(payload: PostScheduledEmailPayload): RenderedEmail {
  const appUrl = resolveAppUrl();
  const supportEmail = resolveSupportEmail();
  const dashboardUrl = resolveDashboardUrl();
  const platform = normalizePlatformName(payload.platform);
  const headingPlatform = platformInHeading(platform);
  const scheduledAt = formatEmailDate(payload.scheduledAt);
  const timezone = scheduledTimezone(payload.timezone);
  const excerpt = truncateExcerpt(payload.contentPreview);
  const manageUrl = appOriginatedUrl(payload.manageUrl);
  const destination = manageUrl ?? dashboardUrl;
  const mode = deliveryModeOf(payload);

  const subject = `Your ${sentencePlatform(platform)} post is scheduled`;
  const heading = headingPlatform
    ? `Your ${headingPlatform} post is scheduled.`
    : "Your post is scheduled.";

  let serif: string;
  let body: string;
  let preheader: string;
  if (mode === "assisted") {
    serif = "We'll remind you when it's time.";
    body =
      "When the time comes, we'll let you know so you can review and publish it yourself.";
    preheader = "We'll remind you when it's time to review and publish it.";
  } else if (mode === "api") {
    serif = "SOCIQ will take it from here.";
    body = `SOCIQ will publish it to ${platform} automatically through your connected account.`;
    preheader =
      "SOCIQ will publish it automatically through your connected account.";
  } else {
    serif = "We'll let you know when it's time.";
    body = "You can change or cancel it any time.";
    preheader = "It's saved in your calendar. You can change or cancel it any time.";
  }

  const metaRows: MetaRow[] = [{ label: "Platform", value: platform }];
  if (scheduledAt) metaRows.push({ label: "Scheduled", value: scheduledAt });
  if (timezone) metaRows.push({ label: "Scheduling timezone", value: timezone });

  const cardInner = [
    renderPill("SCHEDULED"),
    renderSpacer(12),
    renderMetaRows(metaRows),
    excerpt ? `${renderDivider()}${renderExcerptBlock(excerpt, { label: "YOUR POST" })}` : "",
  ].join("");

  const content = [
    renderEyebrow("POST SCHEDULED"),
    renderHeading(heading),
    renderSerif(serif),
    renderParagraph(body),
    renderSpacer(24),
    renderCreamCard(cardInner, "amber"),
    renderSpacer(28),
    renderButton(destination, manageUrl ? "View scheduled post" : "Open your dashboard"),
  ].join("");

  const html = renderEmailDocument({
    title: subject,
    preheader,
    contentHtml: content,
    appUrl,
    supportEmail,
  });

  const text = composeText([
    heading,
    body,
    [
      `Platform: ${platform}`,
      scheduledAt ? `Scheduled: ${scheduledAt}` : null,
      timezone ? `Scheduling timezone: ${timezone}` : null,
    ]
      .filter((line): line is string => Boolean(line))
      .join("\n"),
    excerpt,
    manageUrl ? `View scheduled post: ${manageUrl}` : null,
    `Open your dashboard: ${dashboardUrl}`,
    textFooter(appUrl, supportEmail),
  ]);

  return { subject, html, text };
}

function publicationCard(
  facts: ReturnType<typeof publishedFacts>,
  eyebrow: string,
  heading: string,
  excerptLabel: string,
): string {
  const panel = facts.excerpt
    ? `${renderDivider(EMAIL_COLORS.heroBorder)}${renderDarkPanel(
        renderExcerptBlock(facts.excerpt, { label: excerptLabel, theme: "dark" }),
      )}`
    : "";
  const cardInner = `${renderMetaRows(facts.metaRows, "dark")}${panel}`;
  return [
    renderEyebrow(eyebrow),
    renderHeading(heading, { marginBottom: 24 }),
    renderDeepPlumCard(cardInner),
    renderSpacer(28),
    renderButton(
      facts.liveUrl ?? facts.dashboardUrl,
      facts.liveUrl ? `View the post on ${facts.platform}` : "Open your dashboard",
    ),
    facts.liveUrl ? renderSecondaryLink(facts.dashboardUrl, "Open your dashboard") : "",
  ].join("");
}

export function renderPostPublishedScheduled(payload: PostPublishedPayload): RenderedEmail {
  const facts = publishedFacts(payload);
  const appUrl = facts.appUrl;
  const supportEmail = resolveSupportEmail();
  const subject = `Your scheduled post is live on ${facts.platform}`;
  const preheader = "You confirmed it. Here's the post and a link to open it.";
  const headingPlatform = platformInHeading(facts.platform);
  const heading = headingPlatform
    ? `Your scheduled post is live on ${headingPlatform}.`
    : "Your scheduled post is live.";

  const cardInner = [
    renderPill("LIVE"),
    renderSpacer(12),
    renderMetaRows(facts.metaRows),
    facts.excerpt
      ? `${renderDivider()}${renderExcerptBlock(facts.excerpt, { label: "WHAT YOU SHARED" })}`
      : "",
  ].join("");

  const content = [
    renderEyebrow("PUBLISHED · SCHEDULED"),
    renderHeading(heading),
    renderSerif("Right on time.", EMAIL_COLORS.plum, 24),
    renderCreamCard(cardInner, "coral"),
    renderSpacer(28),
    renderButton(
      facts.liveUrl ?? facts.dashboardUrl,
      facts.liveUrl ? `View the post on ${facts.platform}` : "Open your dashboard",
    ),
    facts.liveUrl ? renderSecondaryLink(facts.dashboardUrl, "Open your dashboard") : "",
  ].join("");

  const html = renderEmailDocument({
    title: subject,
    preheader,
    contentHtml: content,
    appUrl,
    supportEmail,
  });

  const text = composeText([
    heading,
    [
      `Platform: ${facts.platform}`,
      facts.publishedAt ? `Published: ${facts.publishedAt}` : null,
    ]
      .filter((line): line is string => Boolean(line))
      .join("\n"),
    facts.excerpt,
    facts.liveUrl ? `View the post: ${facts.liveUrl}` : null,
    `Open your dashboard: ${facts.dashboardUrl}`,
    textFooter(appUrl, supportEmail),
  ]);

  return { subject, html, text };
}

export function renderPostPublishedAutonomous(payload: PostPublishedPayload): RenderedEmail {
  const facts = publishedFacts(payload);
  const appUrl = facts.appUrl;
  const supportEmail = resolveSupportEmail();
  const subject = `SOCIQ published a post for you on ${facts.platform}`;
  const preheader = "No action needed. Review it any time in your dashboard.";
  const headingPlatform = platformInHeading(facts.platform);
  const heading = headingPlatform
    ? `SOCIQ published a post for you on ${headingPlatform}.`
    : "SOCIQ published a post for you.";

  const content = publicationCard(facts, "PUBLISHED FOR YOU", heading, "THE POST");

  const html = renderEmailDocument({
    title: subject,
    preheader,
    contentHtml: content,
    appUrl,
    supportEmail,
  });

  const text = composeText([
    heading,
    [
      `Platform: ${facts.platform}`,
      facts.publishedAt ? `Published: ${facts.publishedAt}` : null,
    ]
      .filter((line): line is string => Boolean(line))
      .join("\n"),
    facts.excerpt,
    facts.liveUrl ? `View the post: ${facts.liveUrl}` : null,
    `Open your dashboard: ${facts.dashboardUrl}`,
    textFooter(appUrl, supportEmail),
  ]);

  return { subject, html, text };
}

export function renderPostPublished(payload: PostPublishedPayload): RenderedEmail {
  const facts = publishedFacts(payload);
  const appUrl = facts.appUrl;
  const supportEmail = resolveSupportEmail();
  const subject = `Your post is live on ${facts.platform}`;
  const preheader = `Your ${sentencePlatform(facts.platform)} post is live and ready to view.`;
  const headingPlatform = platformInHeading(facts.platform);
  const heading = headingPlatform
    ? `Your post is live on ${headingPlatform}.`
    : "Your post is live.";

  const content = publicationCard(facts, "POST PUBLISHED", heading, "THE POST");

  const html = renderEmailDocument({
    title: subject,
    preheader,
    contentHtml: content,
    appUrl,
    supportEmail,
  });

  const text = composeText([
    heading,
    [
      `Platform: ${facts.platform}`,
      facts.publishedAt ? `Published: ${facts.publishedAt}` : null,
    ]
      .filter((line): line is string => Boolean(line))
      .join("\n"),
    facts.excerpt,
    facts.liveUrl ? `View the post: ${facts.liveUrl}` : null,
    `Open your dashboard: ${facts.dashboardUrl}`,
    textFooter(appUrl, supportEmail),
  ]);

  return { subject, html, text };
}

export function renderPostFailed(payload: PostFailedPayload): RenderedEmail {
  const appUrl = resolveAppUrl();
  const supportEmail = resolveSupportEmail();
  const dashboardUrl = recipientDashboardUrl(payload);
  const platform = normalizePlatformName(payload.platform);
  const headingPlatform = platformInHeading(platform);
  const reason =
    truncateExcerpt(payload.reason, 220) ?? "No reason was provided.";
  const nextStep =
    truncateExcerpt(payload.nextStep, 400) ??
    "Review the post in your dashboard and try again.";
  const excerpt = truncateExcerpt(payload.contentPreview);

  const subject = `Action needed: your ${sentencePlatform(platform)} post didn't publish`;
  const preheader = "Nothing is lost. Here's what happened and how to fix it.";
  const heading = headingPlatform
    ? `We couldn't publish your ${headingPlatform} post.`
    : "We couldn't publish your post.";

  const cardInner = [
    renderCardLabel("WHAT TO DO NEXT"),
    renderParagraph(nextStep, {
      color: EMAIL_COLORS.ink,
      weight: 500,
      lineHeight: 24,
    }),
    renderDivider(),
    renderExcerptBlock(reason, {
      label: "WHAT HAPPENED",
      color: EMAIL_COLORS.muted,
      size: 14,
      lineHeight: 22,
    }),
    excerpt
      ? `${renderDivider()}${renderExcerptBlock(excerpt, {
          label: "YOUR POST",
          color: EMAIL_COLORS.muted,
          size: 14,
          lineHeight: 22,
        })}`
      : "",
  ].join("");

  const content = [
    renderEyebrow("NEEDS ATTENTION"),
    renderHeading(heading),
    renderSerif("Let's get it back on track.", EMAIL_COLORS.plum, 24),
    renderCreamCard(cardInner, "coral"),
    renderSpacer(28),
    renderButton(dashboardUrl, "Review in your dashboard"),
  ].join("");

  const html = renderEmailDocument({
    title: subject,
    preheader,
    contentHtml: content,
    appUrl,
    supportEmail,
  });

  const text = composeText([
    heading,
    `What to do next: ${nextStep}`,
    `What happened: ${reason}`,
    excerpt,
    `Review in your dashboard: ${dashboardUrl}`,
    textFooter(appUrl, supportEmail),
  ]);

  return { subject, html, text };
}

export function renderPostCancelled(payload: PostCancelledPayload): RenderedEmail {
  const appUrl = resolveAppUrl();
  const supportEmail = resolveSupportEmail();
  const dashboardUrl = recipientDashboardUrl(payload);
  const platform = normalizePlatformName(payload.platform);
  const headingPlatform = platformInHeading(platform);
  const reason = truncateExcerpt(payload.reason, 220);
  const excerpt = truncateExcerpt(payload.contentPreview);

  const subject = `Your scheduled ${sentencePlatform(platform)} post was cancelled`;
  const preheader =
    "Nothing was published. You can reschedule whenever you're ready.";
  const heading = headingPlatform
    ? `Your scheduled ${headingPlatform} post was cancelled.`
    : "Your scheduled post was cancelled.";

  const cardInner = [
    reason
      ? renderExcerptBlock(reason, {
          label: "WHY IT WAS CANCELLED",
          color: EMAIL_COLORS.muted,
          size: 14,
          lineHeight: 22,
        })
      : "",
    reason && excerpt ? renderDivider() : "",
    excerpt
      ? renderExcerptBlock(excerpt, {
          label: "YOUR POST",
          color: EMAIL_COLORS.muted,
          size: 14,
          lineHeight: 22,
        })
      : "",
  ].join("");

  const content = [
    renderEyebrow("SCHEDULE CANCELLED"),
    renderHeading(heading),
    renderSerif("Nothing was published.", EMAIL_COLORS.plum, 24),
    cardInner ? renderCreamCard(cardInner, "none") : "",
    renderSpacer(28),
    renderButton(dashboardUrl, "Open your dashboard"),
  ].join("");

  const html = renderEmailDocument({
    title: subject,
    preheader,
    contentHtml: content,
    appUrl,
    supportEmail,
  });

  const text = composeText([
    heading,
    "Nothing was published.",
    reason ? `Reason: ${reason}` : null,
    excerpt,
    `Open your dashboard: ${dashboardUrl}`,
    textFooter(appUrl, supportEmail),
  ]);

  return { subject, html, text };
}

export function renderNotificationEmail(event: NotificationEvent, payload: unknown): RenderedEmail {
  switch (event) {
    case "account_created":
      return renderAccountCreated(payload as AccountCreatedPayload);
    case "post_scheduled":
      return renderPostScheduled(payload as PostScheduledEmailPayload);
    case "post_published_scheduled":
      return renderPostPublishedScheduled(payload as PostPublishedPayload);
    case "post_published_autonomous":
      return renderPostPublishedAutonomous(payload as PostPublishedPayload);
    case "post_published":
      return renderPostPublished(payload as PostPublishedPayload);
    case "post_failed":
      return renderPostFailed(payload as PostFailedPayload);
    case "post_cancelled":
      return renderPostCancelled(payload as PostCancelledPayload);
    default: {
      const unreachable: never = event;
      throw new Error(`Unknown notification event: ${String(unreachable)}`);
    }
  }
}

export { renderWelcomeEmail, displayFirstName, resolvePublicLogoUrl } from "./welcome";
