/**
 * SOCIQ Welcome Email Template (account_created).
 *
 * Visual concept: a personal social-feed post from SOCIQ's founder, Rahul
 * Kumar, presented inside a minimal, social-interface-inspired email card.
 * Rahul's introduction is part of the primary message — there is no separate
 * founder note or numbered tutorial.
 */
import type { AccountCreatedPayload } from "../types";
import {
  EMAIL_COLORS,
  EMAIL_FONT_SANS,
  displayName,
  renderButton,
  renderCardLabel,
  renderCreamCard,
  renderEmailDocument,
  renderEyebrow,
  renderHeading,
  renderParagraph,
  renderSerif,
  renderSmallNote,
  renderSpacer,
  resolveBrandImageUrl,
  resolveSupportEmail,
  truncateExcerpt,
  validateBrandImageUrl,
} from "./design";
import { resolveAppUrl, resolveDashboardUrl } from "./url";
import { escapeHtml } from "./escape";

export interface WelcomeEmailTokens {
  firstName: string;
  fullName: string;
  workspaceName?: string;
  dashboardUrl: string;
  supportEmail: string;
  year: string;
  sociqLogoUrl?: string | null;
}

const WELCOME_SUBJECT = "Welcome to SOCIQ — let's find your first idea";

const WELCOME_PREHEADER =
  "Your workspace is ready. Here's the short version of how SOCIQ works.";

const FOOTER_DESCRIPTION =
  "SOCIQ finds topics worth sharing, writes in your voice, and creates posts for LinkedIn, X, and Instagram.";

function truncateCodePoints(value: string, max: number): string {
  const points = Array.from(value);
  if (points.length <= max) return value;
  const clipped = points
    .slice(0, Math.max(0, max - 1))
    .join("")
    .replace(/\s+$/u, "");
  return `${clipped}…`;
}

export function displayFirstName(value: unknown): string {
  if (typeof value !== "string") return "there";
  const normalized = value.replace(/\s+/gu, " ").trim();
  if (!normalized) return "there";
  const first = normalized.split(/\s+/u)[0];
  if (!first) return "there";
  return truncateCodePoints(first, 40);
}

export function validatePublicLogoUrl(candidate: unknown): string | null {
  return validateBrandImageUrl(candidate);
}

export function resolvePublicLogoUrl(): string | null {
  return resolveBrandImageUrl();
}

function workspaceLine(tokens: WelcomeEmailTokens): string {
  return tokens.workspaceName
    ? `You’re set up in ${escapeHtml(tokens.workspaceName)}.`
    : "You’re all set up.";
}

/**
 * Compact social-feed profile row. Avatar is the SOCIQ logo chip (or the
 * verified raster when SOCIQ_LOGO_URL is set); the visible wordmark keeps the
 * row branded when images are blocked.
 */
function renderProfileRow(): string {
  const logoUrl = resolveBrandImageUrl();
  const avatar = logoUrl
    ? `<td width="40" height="40" valign="middle" style="width:40px;height:40px;line-height:0;font-size:0;"><img src="${logoUrl}" width="40" height="40" alt="SOCIQ" style="display:block;width:40px;height:40px;border:0;outline:none;text-decoration:none;border-radius:12px;"></td>`
    : `<td width="40" height="40" align="center" valign="middle" bgcolor="${EMAIL_COLORS.brandOrange}" aria-hidden="true" style="width:40px;height:40px;background-color:${EMAIL_COLORS.brandOrange};border-radius:12px;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:40px;font-weight:800;color:#FFF6DE;text-align:center;mso-line-height-rule:exactly;">S</td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 18px 0;">
<tr>
${avatar}
<td valign="middle" style="padding-left:12px;">
  <p style="margin:0;font-family:${EMAIL_FONT_SANS};font-size:14px;line-height:18px;font-weight:700;color:${EMAIL_COLORS.deepPlum};">Rahul Kumar</p>
  <p class="email-meta-label" style="margin:2px 0 0 0;font-family:${EMAIL_FONT_SANS};font-size:12px;line-height:16px;font-weight:500;color:${EMAIL_COLORS.muted};">Founder, SOCIQ</p>
</td>
<td align="right" valign="middle" style="font-family:${EMAIL_FONT_SANS};font-size:10px;line-height:14px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${EMAIL_COLORS.plum};">A PERSONAL<br>NOTE</td>
</tr>
</table>`;
}

/**
 * Compact social-interface product preview: a mini composer/workspace card.
 * Uses only genuine SOCIQ capabilities (find ideas, draft, schedule/publish).
 */
function renderProductPreview(): string {
  const chip = (label: string) =>
    `<td align="center" valign="middle" style="padding:0 4px 0 0;">
      <span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:${EMAIL_COLORS.cream};border:1px solid ${EMAIL_COLORS.creamBorder};font-family:${EMAIL_FONT_SANS};font-size:10px;line-height:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${EMAIL_COLORS.deepPlum};">${label}</span>
    </td>`;

  const inner = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
  <tr>
    <td valign="middle" style="font-family:${EMAIL_FONT_SANS};font-size:12px;line-height:16px;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;color:${EMAIL_COLORS.deepPlum};">SOCIQ</td>
    <td align="right" valign="middle" style="font-family:${EMAIL_FONT_SANS};font-size:10px;line-height:14px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${EMAIL_COLORS.muted};">YOUR SPACE</td>
  </tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:12px 0 0 0;">
  <tr><td style="height:1px;line-height:1px;font-size:0;background-color:${EMAIL_COLORS.hairline};">&nbsp;</td></tr>
</table>
<p style="margin:14px 0 12px 0;font-family:${EMAIL_FONT_SANS};font-size:14px;line-height:20px;font-weight:500;color:${EMAIL_COLORS.ink};">What's worth sharing today?</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 14px 0;">
  <tr><td style="height:1px;line-height:1px;font-size:0;background-color:${EMAIL_COLORS.hairline};">&nbsp;</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 14px 0;">
  <tr><td style="font-family:${"'" + "Plus Jakarta Sans" + "', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"};font-size:10px;line-height:14px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${EMAIL_COLORS.deepPlum};">IDEAS &nbsp;·&nbsp; DRAFTS &nbsp;·&nbsp; SCHEDULE</td></tr>
</table>
<p class="email-note" style="margin:0;font-family:${EMAIL_FONT_SANS};font-size:12px;line-height:16px;font-weight:500;color:${EMAIL_COLORS.muted};">Your ideas. Your voice. Your choice.</p>
`;

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:20px 0 0 0;">
<tr><td style="background-color:${EMAIL_COLORS.shell};border:1px solid ${EMAIL_COLORS.hairline};border-radius:14px;padding:16px 18px;">
${inner}
</td></tr>
</table>`;
}

export function renderWelcomeHtml(tokens: WelcomeEmailTokens): string {
  const appUrl = resolveAppUrl();
  const firstName = tokens.firstName === "there" ? "there" : tokens.firstName;

  const contentHtml = [
    // Compact brand header is provided by the shared shell; content starts here.
    renderEyebrow("YOUR WORKSPACE IS READY"),
    renderHeading("Welcome to SOCIQ."),
    renderSpacer(6),
    // Personal feed card
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 18px 0;">
<tr><td style="background-color:${EMAIL_COLORS.shell};border:1px solid ${EMAIL_COLORS.hairline};border-radius:16px;padding:20px 22px;">
${renderProfileRow()}
<p style="margin:0 0 12px 0;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:24px;font-weight:600;color:${EMAIL_COLORS.ink};">Hey ${escapeHtml(firstName)},</p>
<p style="margin:0 0 12px 0;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:24px;font-weight:600;color:${EMAIL_COLORS.ink};">I’m Rahul Kumar, and I want to personally welcome you to SOCIQ.</p>
<p style="margin:0 0 12px 0;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:24px;color:${EMAIL_COLORS.body};">I started building SOCIQ because showing up consistently on social media shouldn’t feel like a second job.</p>
<p style="margin:0 0 12px 0;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:24px;color:${EMAIL_COLORS.body};">I wanted to make it easier to discover ideas worth sharing, turn your own perspective into posts that sound like you, and stay in control of what gets published.</p>
<p style="margin:0 0 12px 0;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:24px;color:${EMAIL_COLORS.body};">${workspaceLine(tokens)} Start exploring, make the ideas yours, and decide what you want to share.</p>
<p style="margin:0;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:24px;font-weight:600;color:${EMAIL_COLORS.ink};">I'm genuinely glad you're here.</p>
<p style="margin:8px 0 0 0;font-family:${EMAIL_FONT_SANS};font-size:14px;line-height:20px;font-style:italic;color:${EMAIL_COLORS.plum};">— Rahul</p>
</td></tr>
</table>`,
    // Social-interface product preview
    renderProductPreview(),
    renderSpacer(22),
    renderButton(tokens.dashboardUrl, "Explore your workspace"),
    renderSpacer(10),
    renderSmallNote("No need to get everything perfect today. Have a look around first."),
  ].join("");

  return renderEmailDocument({
    title: WELCOME_SUBJECT,
    preheader: WELCOME_PREHEADER,
    contentHtml,
    appUrl,
    supportEmail: tokens.supportEmail,
    showFooterDashboardLink: false,
  });
}

export function renderWelcomeText(tokens: WelcomeEmailTokens): string {
  const firstName = tokens.firstName === "there" ? "there" : tokens.firstName;
  const blocks = [
    `Welcome to SOCIQ, ${tokens.fullName}.`,
    "Let's find your first idea.",
    `Hey ${firstName},`,
    "I’m Rahul Kumar, and I want to personally welcome you to SOCIQ.",
    "I started building SOCIQ because showing up consistently on social media shouldn’t feel like a second job.",
    "I wanted to make it easier to discover ideas worth sharing, turn your own perspective into posts that sound like you, and stay in control of what gets published.",
    `${workspaceLine(tokens)} Start exploring, make the ideas yours, and decide what you want to share.`,
    "I'm genuinely glad you're here.",
    "— Rahul",
    [
      "SOCIQ WORKSPACE",
      "What's worth sharing today?",
      "IDEAS · DRAFTS · SCHEDULE",
      "Your ideas. Your voice. Your choice.",
    ].join("\n"),
    `Explore your workspace: ${tokens.dashboardUrl}`,
    "No need to get everything perfect today. Have a look around first.",
    [
      "SOCIQ",
      FOOTER_DESCRIPTION,
      `Support: ${tokens.supportEmail}`,
      `© SOCIQ ${tokens.year}. This is a transactional message about your SOCIQ account.`,
    ].join("\n"),
  ];

  return blocks
    .join("\n\n")
    .replace(/</g, "‹")
    .replace(/>/g, "›");
}

export function renderWelcomeEmail(payload: AccountCreatedPayload): {
  subject: string;
  html: string;
  text: string;
} {
  const firstName = displayFirstName(payload.name);
  const fullName = displayName(payload.name);
  const dashboardUrl = resolveDashboardUrl();
  const supportEmail = resolveSupportEmail();
  const year = String(new Date().getFullYear());

  const tokens: WelcomeEmailTokens = {
    firstName,
    fullName,
    workspaceName: truncateExcerpt(payload.workspaceName, 80) ?? undefined,
    dashboardUrl,
    supportEmail,
    year,
    sociqLogoUrl: resolvePublicLogoUrl(),
  };

  const html = renderWelcomeHtml(tokens);
  const text = renderWelcomeText(tokens);

  return { subject: WELCOME_SUBJECT, html, text };
}