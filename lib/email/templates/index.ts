/**
 * SOCIQ Branded Email Templates.
 *
 * Produces accessible, mobile-responsive HTML templates alongside clean
 * plain-text alternatives for all required SOCIQ notification events.
 */
import { escapeHtml } from "./escape";
import type {
  AccountCreatedPayload,
  NotificationEvent,
  PostCancelledPayload,
  PostFailedPayload,
  PostPublishedPayload,
  PostScheduledPayload,
} from "../types";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://www.sociq.live";

function wrapHtmlLayout(title: string, bodyContent: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      background-color: #0b0d12;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #e2e8f0;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #0b0d12;
      padding: 32px 16px;
    }
    .container {
      max-width: 580px;
      margin: 0 auto;
      background-color: #12151e;
      border: 1px solid #1e2433;
      border-radius: 12px;
      overflow: hidden;
    }
    .header {
      padding: 24px 32px;
      border-bottom: 1px solid #1e2433;
      display: flex;
      align-items: center;
    }
    .brand {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #ffffff;
      text-decoration: none;
    }
    .badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 3px 8px;
      border-radius: 6px;
      background-color: rgba(91, 91, 247, 0.15);
      color: #7b7bff;
      margin-left: 12px;
    }
    .content {
      padding: 32px;
      color: #cbd5e1;
      font-size: 15px;
      line-height: 1.6;
    }
    h1 {
      font-size: 22px;
      font-weight: 700;
      color: #ffffff;
      margin-top: 0;
      margin-bottom: 16px;
      letter-spacing: -0.01em;
    }
    p {
      margin-top: 0;
      margin-bottom: 16px;
    }
    .card {
      background-color: #181d2a;
      border: 1px solid #252d40;
      border-radius: 8px;
      padding: 16px 20px;
      margin: 20px 0;
    }
    .card-title {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #94a3b8;
      margin-bottom: 8px;
    }
    .card-text {
      color: #f1f5f9;
      font-size: 14px;
      line-height: 1.5;
      white-space: pre-wrap;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 8px;
      font-size: 13px;
    }
    .meta-label {
      color: #94a3b8;
    }
    .meta-value {
      color: #ffffff;
      font-weight: 500;
    }
    .btn {
      display: inline-block;
      background-color: #5b5bf7;
      color: #ffffff !important;
      font-weight: 600;
      font-size: 14px;
      padding: 10px 20px;
      border-radius: 6px;
      text-decoration: none;
      margin-top: 12px;
    }
    .footer {
      padding: 20px 32px;
      border-top: 1px solid #1e2433;
      background-color: #0f121a;
      font-size: 12px;
      color: #64748b;
      text-align: center;
    }
    .footer a {
      color: #94a3b8;
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      <div class="header">
        <a href="${escapeHtml(APP_URL)}" class="brand">SOCIQ</a>
        <span class="badge">Notification</span>
      </div>
      <div class="content">
        ${bodyContent}
      </div>
      <div class="footer">
        <p>Sent by SOCIQ · Autonomous Digital Presence Engine</p>
        <p><a href="${escapeHtml(APP_URL)}/dashboard">Manage notifications in your Dashboard</a></p>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function formatPlatformName(platform: string): string {
  if (!platform) return "Social Media";
  const lower = platform.toLowerCase();
  if (lower === "linkedin") return "LinkedIn";
  if (lower === "x" || lower === "twitter") return "X";
  if (lower === "instagram") return "Instagram";
  if (lower === "facebook") return "Facebook";
  return platform.charAt(0).toUpperCase() + platform.slice(1);
}

export function renderAccountCreated(payload: AccountCreatedPayload): { subject: string; html: string; text: string } {
  const name = payload.name?.trim() || "there";
  const subject = "Welcome to SOCIQ — Your Autonomous Presence Engine";
  const workspaceInfo = payload.workspaceName ? ` for <strong>${escapeHtml(payload.workspaceName)}</strong>` : "";
  const workspaceText = payload.workspaceName ? ` for ${payload.workspaceName}` : "";

  const html = wrapHtmlLayout(
    subject,
    `<h1>Welcome to SOCIQ, ${escapeHtml(name)}!</h1>
    <p>Your account${workspaceInfo} is ready. SOCIQ helps you discover trending topics, draft high-signal posts in your voice, and schedule content autonomously.</p>
    <div class="card">
      <div class="card-title">Next Steps</div>
      <p style="margin-bottom: 8px;">1. Connect your <strong>LinkedIn</strong> profile in Account Settings.</p>
      <p style="margin-bottom: 8px;">2. Set your <strong>Persona & Tone</strong> in the Persona Studio.</p>
      <p style="margin-bottom: 0;">3. Schedule your first post in the <strong>Content Studio</strong>.</p>
    </div>
    <p><a href="${escapeHtml(APP_URL)}/dashboard" class="btn">Open Your Dashboard</a></p>`,
  );

  const text = `Welcome to SOCIQ, ${name}!

Your account${workspaceText} is ready. SOCIQ helps you discover trending topics, draft high-signal posts in your voice, and schedule content autonomously.

Next steps:
1. Connect your LinkedIn profile in Account Settings.
2. Set your Persona & Tone in the Persona Studio.
3. Schedule your first post in the Content Studio.

Open your Dashboard: ${APP_URL}/dashboard

Sent by SOCIQ · Autonomous Digital Presence Engine`;

  return { subject, html, text };
}

export function renderPostScheduled(payload: PostScheduledPayload): { subject: string; html: string; text: string } {
  const platform = formatPlatformName(payload.platform);
  const subject = `Post Scheduled for ${platform}`;
  const manageUrl = payload.manageUrl || `${APP_URL}/dashboard`;

  const html = wrapHtmlLayout(
    subject,
    `<h1>Your ${escapeHtml(platform)} post is scheduled</h1>
    <p>SOCIQ will autonomously publish this post at the scheduled time.</p>
    <div class="card">
      <div class="meta-row">
        <span class="meta-label">Platform:</span>
        <span class="meta-value">${escapeHtml(platform)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Scheduled Time:</span>
        <span class="meta-value">${escapeHtml(payload.scheduledAt)} ${payload.timezone ? `(${escapeHtml(payload.timezone)})` : ""}</span>
      </div>
      <div class="card-title" style="margin-top: 12px;">Content Preview</div>
      <div class="card-text">${escapeHtml(payload.contentPreview)}</div>
    </div>
    <p><a href="${escapeHtml(manageUrl)}" class="btn">View & Manage Post</a></p>`,
  );

  const text = `Your ${platform} post is scheduled!

SOCIQ will autonomously publish this post at the scheduled time.

Platform: ${platform}
Scheduled Time: ${payload.scheduledAt} ${payload.timezone ? `(${payload.timezone})` : ""}

Content Preview:
${payload.contentPreview}

Manage your post: ${manageUrl}

Sent by SOCIQ · Autonomous Digital Presence Engine`;

  return { subject, html, text };
}

export function renderPostPublished(payload: PostPublishedPayload): { subject: string; html: string; text: string } {
  const platform = formatPlatformName(payload.platform);
  const subject = `Your Post is Live on ${platform}!`;
  const postLink = payload.permalink || payload.externalPostId || "";

  const html = wrapHtmlLayout(
    subject,
    `<h1>Your ${escapeHtml(platform)} post is live! 🚀</h1>
    <p>SOCIQ has confirmed successful publication via the official platform API.</p>
    <div class="card">
      <div class="meta-row">
        <span class="meta-label">Platform:</span>
        <span class="meta-value">${escapeHtml(platform)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Published At:</span>
        <span class="meta-value">${escapeHtml(payload.publishedAt)}</span>
      </div>
      ${
        payload.contentPreview
          ? `<div class="card-title" style="margin-top: 12px;">Content</div>
             <div class="card-text">${escapeHtml(payload.contentPreview)}</div>`
          : ""
      }
    </div>
    ${
      postLink
        ? `<p><a href="${escapeHtml(postLink)}" class="btn">View Live Post on ${escapeHtml(platform)}</a></p>`
        : `<p><a href="${escapeHtml(APP_URL)}/dashboard" class="btn">View in Dashboard</a></p>`
    }`,
  );

  const text = `Your ${platform} post is live!

SOCIQ has confirmed successful publication via the official platform API.

Platform: ${platform}
Published At: ${payload.publishedAt}
${postLink ? `Link: ${postLink}` : ""}
${payload.contentPreview ? `\nContent:\n${payload.contentPreview}` : ""}

Sent by SOCIQ · Autonomous Digital Presence Engine`;

  return { subject, html, text };
}

export function renderPostFailed(payload: PostFailedPayload): { subject: string; html: string; text: string } {
  const platform = formatPlatformName(payload.platform);
  const subject = `Action Required: ${platform} Publication Failed`;
  const nextStep = payload.nextStep || "Please check your connected account permissions in SOCIQ Settings.";

  const html = wrapHtmlLayout(
    subject,
    `<h1 style="color: #f87171;">Publication Issue on ${escapeHtml(platform)}</h1>
    <p>SOCIQ was unable to complete automated publication for your scheduled post.</p>
    <div class="card" style="border-color: rgba(239, 68, 68, 0.3);">
      <div class="meta-row">
        <span class="meta-label">Platform:</span>
        <span class="meta-value">${escapeHtml(platform)}</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Reason:</span>
        <span class="meta-value" style="color: #fca5a5;">${escapeHtml(payload.reason)}</span>
      </div>
      <div class="card-title" style="margin-top: 12px;">Recommended Next Step</div>
      <div class="card-text">${escapeHtml(nextStep)}</div>
      ${
        payload.contentPreview
          ? `<div class="card-title" style="margin-top: 12px;">Draft Content</div>
             <div class="card-text">${escapeHtml(payload.contentPreview)}</div>`
          : ""
      }
    </div>
    <p><a href="${escapeHtml(APP_URL)}/dashboard" class="btn">Resolve in Dashboard</a></p>`,
  );

  const text = `Action Required: ${platform} Publication Failed

SOCIQ was unable to complete automated publication for your scheduled post.

Platform: ${platform}
Reason: ${payload.reason}
Next Step: ${nextStep}
${payload.contentPreview ? `\nDraft Content:\n${payload.contentPreview}` : ""}

Resolve in Dashboard: ${APP_URL}/dashboard

Sent by SOCIQ · Autonomous Digital Presence Engine`;

  return { subject, html, text };
}

export function renderPostCancelled(payload: PostCancelledPayload): { subject: string; html: string; text: string } {
  const platform = formatPlatformName(payload.platform);
  const subject = `Post Schedule Cancelled for ${platform}`;

  const html = wrapHtmlLayout(
    subject,
    `<h1>Post Schedule Cancelled</h1>
    <p>Your scheduled post for ${escapeHtml(platform)} has been cancelled. It will not be published automatically.</p>
    <div class="card">
      <div class="meta-row">
        <span class="meta-label">Platform:</span>
        <span class="meta-value">${escapeHtml(platform)}</span>
      </div>
      ${payload.reason ? `<div class="meta-row"><span class="meta-label">Reason:</span><span class="meta-value">${escapeHtml(payload.reason)}</span></div>` : ""}
      ${
        payload.contentPreview
          ? `<div class="card-title" style="margin-top: 12px;">Cancelled Post</div>
             <div class="card-text">${escapeHtml(payload.contentPreview)}</div>`
          : ""
      }
    </div>
    <p><a href="${escapeHtml(APP_URL)}/dashboard" class="btn">Open Dashboard</a></p>`,
  );

  const text = `Post Schedule Cancelled for ${platform}

Your scheduled post for ${platform} has been cancelled. It will not be published automatically.
${payload.reason ? `Reason: ${payload.reason}\n` : ""}
${payload.contentPreview ? `Cancelled Content:\n${payload.contentPreview}\n` : ""}
Open Dashboard: ${APP_URL}/dashboard

Sent by SOCIQ · Autonomous Digital Presence Engine`;

  return { subject, html, text };
}

export function renderNotificationEmail(
  event: NotificationEvent,
  payload: any,
): { subject: string; html: string; text: string } {
  switch (event) {
    case "account_created":
      return renderAccountCreated(payload as AccountCreatedPayload);
    case "post_scheduled":
      return renderPostScheduled(payload as PostScheduledPayload);
    case "post_published":
      return renderPostPublished(payload as PostPublishedPayload);
    case "post_failed":
      return renderPostFailed(payload as PostFailedPayload);
    case "post_cancelled":
      return renderPostCancelled(payload as PostCancelledPayload);
    default:
      throw new Error(`Unknown notification event: ${event}`);
  }
}
