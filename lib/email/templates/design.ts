/**
 * Shared design system for SOCIQ transactional email.
 *
 * Every renderer is table-based, inline-styled and dependency-free: no flex,
 * no grid, no external CSS, no JavaScript, no SVG and no CSS variables for
 * essential styling. Layout uses `<table role="presentation">` so it survives
 * Gmail, Apple Mail, Outlook (Windows + Outlook.com) and mobile clients.
 *
 * Visual language: warm paper canvas (#F4EFE7), soft off-white shell
 * (#FFFDFA), deep-plum ink, a 4px sunset accent rule, cream cards and a cream
 * footer panel. Dark mode is handled with semantic classes,
 * `prefers-color-scheme` and Outlook.com's `[data-ogsc]` / `[data-ogsb]`
 * hooks.
 *
 * All text passed to these primitives is escaped here, exactly once. Raw
 * HTML is only ever accepted by the `innerHtml` arguments of the card
 * primitives, and those are composed by the renderers from these primitives.
 */
import { escapeHtml } from "./escape";

export const EMAIL_MAX_WIDTH = 600;

export const EMAIL_FONT_SANS =
  "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
export const EMAIL_FONT_SERIF =
  "'Instrument Serif', Georgia, 'Times New Roman', serif";

export const EMAIL_COLORS = {
  /* Light surfaces and ink */
  canvas: "#F4EFE7",
  shell: "#FFFDFA",
  hairline: "#E8DDD0",
  ink: "#1F1418",
  body: "#4A4045",
  muted: "#6F5B53",
  plum: "#8A2E5E",
  deepPlum: "#2B0F20",
  cream: "#FFF6DE",
  creamBorder: "#EADFC9",
  amber: "#FFC24B",
  coral: "#F4664D",
  brandAmber: "#F8B500",
  brandOrange: "#EB6101",
  brandPlum: "#824880",
  ctaText: "#FFF6DE",
  /* Deep-plum hero card: constant surface in both colour schemes. */
  hero: "#22101C",
  heroPanel: "#2B1424",
  heroBorder: "#4A2437",
  heroText: "#F7EDF2",
  heroMuted: "#D9C3CF",
  /* Cream footer */
  footer: "#FFF6DE",
  footerBrand: "#2B0F20",
  footerText: "#5A4436",
  footerLegal: "#6F5B53",
  footerTagline: "#6B4A3A",
  /* Dark-mode values (emitted through the <style> block only). */
  darkCanvas: "#12100E",
  darkShell: "#1A1613",
  darkBorder: "#2E2620",
  darkHeading: "#F6EFE8",
  darkBody: "#D8CCC1",
  darkPanel: "#241C16",
  darkPanelBorder: "#3A2E24",
  darkPanelText: "#EFE4D8",
  darkFooter: "#191410",
  darkFooterText: "#CBBBA9",
  darkFooterLegal: "#A89684",
  darkCta: "#FFC24B",
  darkCtaText: "#241017",
  darkHero: "#2A1420",
  darkHeroBorder: "#5A2E44",
  darkHeroPanel: "#33182A",
} as const;

const DEFAULT_SUPPORT_EMAIL = "support@sociq.live";

/**
 * Resolves the support address printed in the footer. Falls back to the
 * public address when the configured reply-to is not a plausible email.
 */
export function resolveSupportEmail(): string {
  const raw = process.env.SOCIQ_EMAIL_REPLY_TO;
  if (typeof raw !== "string") return DEFAULT_SUPPORT_EMAIL;
  const candidate = raw.trim();
  // Reject anything that could break the mailto: attribute or an email
  // header downstream: whitespace, controls, quotes, path/query delimiters.
  if (candidate.length > 254) return DEFAULT_SUPPORT_EMAIL;
  if (/[\s\u0000-\u001f\u007f-\u009f<>"'/?#]/u.test(candidate)) {
    return DEFAULT_SUPPORT_EMAIL;
  }
  if (!/^[^\s<>"'@]+@[^\s<>"'@]+\.[^\s<>"'@]+$/u.test(candidate)) {
    return DEFAULT_SUPPORT_EMAIL;
  }
  return candidate;
}

function truncateCodePoints(value: string, max: number): string {
  const points = Array.from(value);
  if (points.length <= max) return value;
  const clipped = points
    .slice(0, Math.max(0, max - 1))
    .join("")
    .replace(/\s+$/u, "");
  return `${clipped}…`;
}

/** Normalizes a recipient name; missing or blank names read as "there". */
export function displayName(value: unknown): string {
  if (typeof value !== "string") return "there";
  const normalized = value.replace(/\s+/gu, " ").trim();
  if (!normalized) return "there";
  return truncateCodePoints(normalized, 80);
}

const PLATFORM_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  x: "X",
  twitter: "X",
  instagram: "Instagram",
  facebook: "Facebook",
  threads: "Threads",
  tiktok: "TikTok",
  youtube: "YouTube",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
  pinterest: "Pinterest",
  reddit: "Reddit",
};

/**
 * Normalizes a platform label for display. Unknown platforms are title-cased,
 * stripped of control characters and capped so they cannot break a subject or
 * a heading.
 */
export const UNKNOWN_PLATFORM_LABEL = "your social channel";

export function normalizePlatformName(value: unknown): string {
  if (typeof value !== "string") return UNKNOWN_PLATFORM_LABEL;
  const normalized = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/gu, " ")
    .trim();
  if (!normalized) return UNKNOWN_PLATFORM_LABEL;

  const known = PLATFORM_LABELS[normalized.toLowerCase()];
  if (known) return known;

  const capped = truncateCodePoints(normalized, 40);
  const [first, ...rest] = Array.from(capped);
  return `${first ? first.toUpperCase() : ""}${rest.join("")}`;
}

const EMAIL_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

/** Formats a date in UTC ("Oct 15, 2026, 2:30 PM UTC") or returns null. */
export function formatEmailDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;

  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === "string" || typeof value === "number") {
    date = new Date(value);
  } else {
    return null;
  }

  if (Number.isNaN(date.getTime())) return null;

  try {
    return `${EMAIL_DATE_FORMATTER.format(date)} UTC`;
  } catch {
    return null;
  }
}

/**
 * Normalizes whitespace and caps an excerpt at 280 Unicode code points
 * (ellipsis included). Array.from keeps surrogate pairs intact, so emoji are
 * never split in half. Missing or blank excerpts return null.
 */
export function truncateExcerpt(value: unknown, max = 280): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/gu, " ").trim();
  if (!normalized) return null;
  if (max <= 0) return null;
  return truncateCodePoints(normalized, max);
}

/* --------------------------------------------------------------------------
   Brand image resolution
   -------------------------------------------------------------------------- */

const BRAND_IMAGE_MAX_LENGTH = 2048;

/**
 * Validates an optional brand mark URL for the shared header.
 *
 * The default header draws its mark as a solid chip and always renders the
 * SOCIQ wordmark, because no verified, absolutely-hosted HTTPS raster asset is
 * deployed today. Validation performs no network I/O: rendering stays
 * synchronous and hermetic. Reachability is verified by the preview tooling,
 * not here.
 */
export function validateBrandImageUrl(candidate: unknown): string | null {
  if (typeof candidate !== "string") return null;

  // Validate the raw value: a configured asset URL must not need silent
  // normalisation. Leading/trailing whitespace, controls, zero-width and bidi
  // characters are rejected below rather than trimmed away.
  const value = candidate;
  if (!value || value.length > BRAND_IMAGE_MAX_LENGTH) return null;

  // Only absolute HTTPS. This rejects http:, data:, relative paths, protocol
  // relative URLs and anything else that is not a web image.
  if (!/^https:\/\//i.test(value)) return null;

  // No whitespace, C0/C1 controls, zero-width, bidi, soft-hyphen or word-joiner
  // characters anywhere in the URL, including the path and query.
  if (
    /[\s\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/u.test(
      value,
    )
  ) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (!parsed.hostname) return null;

  // Credentials are never allowed in an email asset URL.
  if (parsed.username || parsed.password) return null;
  const authority = value.slice(value.indexOf("//") + 2).split(/[/?#]/)[0] ?? "";
  if (!authority || authority.includes("@")) return null;

  // A trailing dot makes `.local`/`localhost` checks and IP literals slip
  // through, so normalise it away for every host check below.
  const host = parsed.hostname.toLowerCase().replace(/\.+$/u, "");
  if (host === "localhost" || host.endsWith(".localhost")) return null;
  if (host.endsWith(".local")) return null;

  // Reject every IP literal, not just loopback: IPv4 (dotted or normalised
  // decimal/hex forms) and IPv6 (bracketed or bare) are never valid brand
  // asset hosts and can reach private/link-local/cloud-metadata addresses.
  if (host.startsWith("[") || host.includes(":")) return null;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(host)) return null;

  // Gmail cannot render SVG email images, so an .svg path is not usable. Strip
  // trailing slashes first so `logo.svg/` cannot bypass the check.
  if (/\.svgz?$/i.test(parsed.pathname.replace(/\/+$/u, ""))) return null;

  const normalized = parsed.toString();
  if (normalized.length > BRAND_IMAGE_MAX_LENGTH) return null;
  return normalized;
}

/** Resolves the optional brand mark from the environment. */
export function resolveBrandImageUrl(): string | null {
  return validateBrandImageUrl(process.env.SOCIQ_LOGO_URL);
}

/* --------------------------------------------------------------------------
   Layout primitives
   -------------------------------------------------------------------------- */

export function renderSpacer(height: number): string {
  const px = Math.max(0, Math.round(height));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td height="${px}" style="height:${px}px;line-height:${px}px;font-size:0;mso-line-height-rule:exactly;">&nbsp;</td></tr></table>`;
}

export function renderEyebrow(
  text: string,
  color: string = EMAIL_COLORS.plum,
  marginBottom = 12,
): string {
  return `<p class="email-eyebrow" style="margin:0 0 ${marginBottom}px 0;font-family:${EMAIL_FONT_SANS};font-size:11px;line-height:16px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:${color};">${escapeHtml(text)}</p>`;
}

export interface HeadingOptions {
  color?: string;
  marginBottom?: number;
}

export function renderHeading(
  text: string,
  options: HeadingOptions = {},
): string {
  const color = options.color ?? EMAIL_COLORS.ink;
  const marginBottom = options.marginBottom ?? 12;
  return `<h1 class="email-h1" style="margin:0 0 ${marginBottom}px 0;font-family:${EMAIL_FONT_SANS};font-size:26px;line-height:34px;font-weight:600;letter-spacing:-0.02em;color:${color};word-break:break-word;mso-line-height-rule:exactly;">${escapeHtml(text)}</h1>`;
}

export function renderSerif(
  text: string,
  color: string = EMAIL_COLORS.plum,
  marginBottom = 20,
): string {
  return `<p class="email-serif" style="margin:0 0 ${marginBottom}px 0;font-family:${EMAIL_FONT_SERIF};font-size:19px;line-height:27px;font-style:italic;font-weight:400;letter-spacing:-0.01em;color:${color};word-break:break-word;">${escapeHtml(text)}</p>`;
}

export interface ParagraphOptions {
  color?: string;
  marginBottom?: number;
  size?: number;
  lineHeight?: number;
  weight?: number;
}

export function renderParagraph(
  text: string,
  options: ParagraphOptions = {},
): string {
  const color = options.color ?? EMAIL_COLORS.body;
  const marginBottom = options.marginBottom ?? 0;
  const size = options.size ?? 15;
  const lineHeight = options.lineHeight ?? 25;
  const weight = options.weight ?? 400;
  return `<p class="email-body-text" style="margin:0 0 ${marginBottom}px 0;font-family:${EMAIL_FONT_SANS};font-size:${size}px;line-height:${lineHeight}px;font-weight:${weight};color:${color};word-break:break-word;overflow-wrap:break-word;">${escapeHtml(text)}</p>`;
}

export function renderSmallNote(
  text: string,
  color: string = EMAIL_COLORS.muted,
  marginBottom = 0,
): string {
  return `<p class="email-note" style="margin:0 0 ${marginBottom}px 0;font-family:${EMAIL_FONT_SANS};font-size:13px;line-height:20px;font-weight:400;color:${color};overflow-wrap:break-word;">${escapeHtml(text)}</p>`;
}

export function renderCardLabel(
  text: string,
  color: string = EMAIL_COLORS.plum,
  marginBottom = 8,
): string {
  return `<p class="email-card-label" style="margin:0 0 ${marginBottom}px 0;font-family:${EMAIL_FONT_SANS};font-size:11px;line-height:16px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${color};">${escapeHtml(text)}</p>`;
}

export function renderDivider(
  color: string = EMAIL_COLORS.creamBorder,
  spacing = 16,
): string {
  const dividerClass =
    color === EMAIL_COLORS.creamBorder ? ' class="email-divider"' : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td height="${spacing}" style="height:${spacing}px;line-height:${spacing}px;font-size:0;mso-line-height-rule:exactly;">&nbsp;</td></tr><tr><td height="1" bgcolor="${color}"${dividerClass} style="height:1px;line-height:1px;font-size:0;mso-line-height-rule:exactly;background-color:${color};">&nbsp;</td></tr><tr><td height="${spacing}" style="height:${spacing}px;line-height:${spacing}px;font-size:0;mso-line-height-rule:exactly;">&nbsp;</td></tr></table>`;
}

export interface PillOptions {
  background?: string;
  color?: string;
}

export function renderPill(text: string, options: PillOptions = {}): string {
  const background = options.background ?? EMAIL_COLORS.amber;
  const color = options.color ?? EMAIL_COLORS.deepPlum;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="email-pill" style="border-collapse:separate;border-spacing:0;width:auto;"><tr><td bgcolor="${background}" style="padding:5px 10px 4px 10px;border-radius:999px;background-color:${background};font-family:${EMAIL_FONT_SANS};font-size:10px;line-height:14px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:${color};">${escapeHtml(text)}</td></tr></table>`;
}

export interface MetaRow {
  label: string;
  value: string;
}

export function renderMetaRows(
  rows: MetaRow[],
  theme: "light" | "dark" = "light",
): string {
  if (rows.length === 0) return "";
  const labelColor = theme === "dark" ? EMAIL_COLORS.amber : EMAIL_COLORS.plum;
  const valueColor = theme === "dark" ? EMAIL_COLORS.heroText : EMAIL_COLORS.ink;

  const body = rows
    .map(
      (row, index) => `<tr><td style="padding:${index === 0 ? 0 : 12}px 0 0 0;">
<p class="email-meta-label" style="margin:0 0 3px 0;font-family:${EMAIL_FONT_SANS};font-size:11px;line-height:16px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${labelColor};">${escapeHtml(row.label)}</p>
<p class="email-meta-value" style="margin:0;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:22px;font-weight:500;color:${valueColor};word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(row.value)}</p>
</td></tr>`,
    )
    .join("");

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">${body}</table>`;
}

export interface ExcerptOptions {
  label?: string;
  theme?: "light" | "dark";
  size?: number;
  lineHeight?: number;
  color?: string;
}

export function renderExcerptBlock(
  text: string,
  options: ExcerptOptions = {},
): string {
  const theme = options.theme ?? "light";
  const size = options.size ?? 15;
  const lineHeight = options.lineHeight ?? 24;
  const labelColor = theme === "dark" ? EMAIL_COLORS.amber : EMAIL_COLORS.plum;
  const textColor =
    options.color ?? (theme === "dark" ? EMAIL_COLORS.heroText : EMAIL_COLORS.ink);
  const label = options.label
    ? `<p class="email-excerpt-label" style="margin:0 0 8px 0;font-family:${EMAIL_FONT_SANS};font-size:11px;line-height:16px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${labelColor};">${escapeHtml(options.label)}</p>`
    : "";
  return `${label}<p class="email-body-text" style="margin:0;font-family:${EMAIL_FONT_SANS};font-size:${size}px;line-height:${lineHeight}px;font-weight:400;color:${textColor};word-break:break-word;overflow-wrap:anywhere;">${escapeHtml(text)}</p>`;
}

export function renderNumberedStep(
  number: string,
  title: string,
  description: string,
  isLast = false,
): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td class="email-step-gutter email-step-number" width="30" valign="top" style="width:30px;padding:1px 0 0 0;font-family:${EMAIL_FONT_SANS};font-size:12px;line-height:20px;font-weight:800;letter-spacing:0.08em;color:${EMAIL_COLORS.plum};">${escapeHtml(number)}</td><td valign="top"><p class="email-step-title" style="margin:0 0 2px 0;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:22px;font-weight:600;color:${EMAIL_COLORS.ink};">${escapeHtml(title)}</p><p class="email-step-body" style="margin:0;font-family:${EMAIL_FONT_SANS};font-size:14px;line-height:22px;font-weight:400;color:${EMAIL_COLORS.body};">${escapeHtml(description)}</p></td></tr></table>${isLast ? "" : renderSpacer(14)}`;
}

/* --------------------------------------------------------------------------
   Cards and calls to action
   -------------------------------------------------------------------------- */

export function renderCreamCard(
  innerHtml: string,
  detail: "amber" | "coral" | "none" = "none",
): string {
  const tableClass =
    detail === "amber"
      ? " email-panel-amber"
      : detail === "coral"
        ? " email-panel-coral"
        : "";
  const open = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-panel${tableClass}" bgcolor="${EMAIL_COLORS.cream}" style="width:100%;border-collapse:separate;border-spacing:0;background-color:${EMAIL_COLORS.cream};border:1px solid ${EMAIL_COLORS.creamBorder};border-radius:14px;">`;

  if (detail === "amber") {
    return `${open}<tr><td height="4" bgcolor="${EMAIL_COLORS.brandOrange}" class="email-bar-amber" style="height:4px;line-height:4px;font-size:0;background-color:${EMAIL_COLORS.brandOrange};border-radius:14px 14px 0 0;mso-line-height-rule:exactly;">&nbsp;</td></tr><tr><td class="email-card-pad" style="padding:20px;">${innerHtml}</td></tr></table>`;
  }
  if (detail === "coral") {
    return `${open}<tr><td width="4" bgcolor="${EMAIL_COLORS.coral}" class="email-bar-coral" style="width:4px;background-color:${EMAIL_COLORS.coral};border-radius:14px 0 0 14px;">&nbsp;</td><td class="email-card-pad" style="padding:20px;">${innerHtml}</td></tr></table>`;
  }
  return `${open}<tr><td class="email-card-pad" style="padding:20px;">${innerHtml}</td></tr></table>`;
}

export function renderDeepPlumCard(innerHtml: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-hero-card" bgcolor="${EMAIL_COLORS.hero}" style="width:100%;border-collapse:separate;border-spacing:0;background-color:${EMAIL_COLORS.hero};border:1px solid ${EMAIL_COLORS.heroBorder};border-radius:18px;"><tr><td class="email-hero-pad" style="padding:24px;">${innerHtml}</td></tr></table>`;
}

export function renderDarkPanel(innerHtml: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-dark-panel" bgcolor="${EMAIL_COLORS.heroPanel}" style="width:100%;border-collapse:separate;border-spacing:0;background-color:${EMAIL_COLORS.heroPanel};border:1px solid ${EMAIL_COLORS.heroBorder};border-radius:10px;"><tr><td class="email-dark-panel-pad" style="padding:16px;">${innerHtml}</td></tr></table>`;
}

export interface ButtonOptions {
  background?: string;
  color?: string;
}

export function renderButton(
  href: string,
  label: string,
  options: ButtonOptions = {},
): string {
  const background = options.background ?? EMAIL_COLORS.deepPlum;
  const color = options.color ?? EMAIL_COLORS.ctaText;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="email-cta-table" style="border-collapse:separate;border-spacing:0;width:auto;"><tr><td align="center" class="email-cta-cell" bgcolor="${background}" style="border-radius:12px;background-color:${background};"><a class="email-cta-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 26px;font-family:${EMAIL_FONT_SANS};font-size:15px;line-height:20px;font-weight:600;color:${color};text-decoration:none;border-radius:12px;mso-padding-alt:14px 26px;">${escapeHtml(label)}</a></td></tr></table>`;
}

export function renderSecondaryLink(
  href: string,
  label: string,
  theme: "light" | "dark" = "light",
): string {
  const color = theme === "dark" ? EMAIL_COLORS.amber : EMAIL_COLORS.plum;
  return `<p class="email-secondary" style="margin:8px 0 0 0;font-family:${EMAIL_FONT_SANS};font-size:13px;line-height:20px;color:${EMAIL_COLORS.muted};"><a class="email-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color:${color};text-decoration:underline;">${escapeHtml(label)}</a></p>`;
}

/* --------------------------------------------------------------------------
   Shared header and footer
   -------------------------------------------------------------------------- */

// Exact brand gradient from the brief. It is only ever painted on the two 4px
// accent rules, where the vertical ramp reads as a lit top edge fading into
// ember and plum. A solid brand-orange background is emitted first as the
// fallback for clients without gradient support.
const BRAND_GRADIENT =
  "linear-gradient(180deg, #FFF1CF 0%, #F8B500 28%, #EB6101 62%, #824880 100%)";
const ACCENT_RULE_STYLE = `background-color:${EMAIL_COLORS.brandOrange};background-image:${BRAND_GRADIENT};`;

/** The 4px sunset rule used under the header and above the footer. */
function renderAccentRule(): string {
  return `<tr><td height="4" bgcolor="${EMAIL_COLORS.brandOrange}" style="height:4px;line-height:4px;font-size:0;mso-line-height-rule:exactly;${ACCENT_RULE_STYLE}">&nbsp;</td></tr>`;
}

function renderBrandMark(imageUrl: string | null): string {
  if (imageUrl) {
    return `<td width="26" height="26" valign="middle" style="width:26px;height:26px;line-height:0;font-size:0;"><img src="${escapeHtml(imageUrl)}" width="26" height="26" alt="SOCIQ" style="display:block;width:26px;height:26px;border:0;outline:none;text-decoration:none"></td>`;
  }

  return `<td width="26" height="26" align="center" valign="middle" bgcolor="${EMAIL_COLORS.brandOrange}" aria-hidden="true" style="width:26px;height:26px;background-color:${EMAIL_COLORS.brandOrange};border-radius:8px;font-family:${EMAIL_FONT_SANS};font-size:13px;line-height:26px;font-weight:800;color:${EMAIL_COLORS.ctaText};text-align:center;mso-line-height-rule:exactly;">S</td>`;
}

function renderHeader(appUrl: string): string {
  const imageUrl = resolveBrandImageUrl();
  return `<tr><td class="email-header email-header-pad" bgcolor="${EMAIL_COLORS.shell}" style="padding:24px 32px 20px 32px;background-color:${EMAIL_COLORS.shell};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
<tr>
<td align="left" valign="middle">
<a href="${escapeHtml(appUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;color:${EMAIL_COLORS.deepPlum};text-decoration:none;border:0;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>
${renderBrandMark(imageUrl)}
<td class="email-wordmark" valign="middle" style="padding-left:10px;font-family:${EMAIL_FONT_SANS};font-size:12px;line-height:26px;font-weight:800;letter-spacing:0.22em;text-transform:uppercase;color:${EMAIL_COLORS.deepPlum};white-space:nowrap;">SOCIQ</td>
</tr></table>
</a>
</td>
<td class="email-tagline" align="right" valign="middle" style="font-family:${EMAIL_FONT_SANS};font-size:10px;line-height:14px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${EMAIL_COLORS.plum};white-space:nowrap;">IDEAS IN. GOOD POSTS OUT.</td>
</tr>
</table>
</td></tr>
${renderAccentRule()}`;
}

const FOOTER_DESCRIPTION =
  "SOCIQ finds topics worth sharing, writes in your voice, and creates posts for LinkedIn, X, and Instagram.";

function renderFooter(appUrl: string, supportEmail: string, showDashboardLink = true): string {
  const year = new Date().getFullYear();
  const dashboardUrl = `${appUrl}/dashboard`;
  const dashboardLink = showDashboardLink
    ? `<a class="email-link" href="${escapeHtml(dashboardUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:4px 0;color:${EMAIL_COLORS.footerText};text-decoration:underline;">Open your dashboard</a><span aria-hidden="true">&nbsp;·&nbsp;</span>`
    : "";
  return `${renderAccentRule()}
<tr><td class="email-footer email-footer-pad" bgcolor="${EMAIL_COLORS.footer}" style="padding:24px 32px 24px 32px;background-color:${EMAIL_COLORS.footer};border-radius:0 0 18px 18px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
<tr>
<td class="email-footer-brand" valign="middle" style="font-family:${EMAIL_FONT_SANS};font-size:13px;line-height:20px;font-weight:800;letter-spacing:0.2em;text-transform:uppercase;color:${EMAIL_COLORS.footerBrand};">SOCIQ</td>
<td class="email-footer-tagline" align="right" valign="middle" style="font-family:${EMAIL_FONT_SANS};font-size:11px;line-height:18px;font-weight:400;color:${EMAIL_COLORS.footerTagline};">Ideas in. Good posts out.</td>
</tr>
</table>
<p class="email-footer-text" style="margin:10px 0 0 0;font-family:${EMAIL_FONT_SANS};font-size:13px;line-height:20px;color:${EMAIL_COLORS.footerText};">${FOOTER_DESCRIPTION}</p>
<p class="email-footer-text" style="margin:12px 0 0 0;font-family:${EMAIL_FONT_SANS};font-size:13px;line-height:20px;color:${EMAIL_COLORS.footerText};">${dashboardLink}<a class="email-link" href="mailto:${escapeHtml(supportEmail)}" style="display:inline-block;padding:4px 0;color:${EMAIL_COLORS.footerText};text-decoration:underline;">${escapeHtml(supportEmail)}</a></p>
<p class="email-footer-legal" style="margin:14px 0 0 0;font-family:${EMAIL_FONT_SANS};font-size:11px;line-height:16px;color:${EMAIL_COLORS.footerLegal};">© SOCIQ ${year}. This is a transactional message about your SOCIQ account.</p>
</td></tr>`;
}

/* --------------------------------------------------------------------------
   Document shell
   -------------------------------------------------------------------------- */

export interface EmailDocumentOptions {
  title: string;
  preheader: string;
  contentHtml: string;
  appUrl: string;
  supportEmail?: string;
  showFooterDashboardLink?: boolean;
}

/**
 * Dark-mode declarations shared by `prefers-color-scheme` and Outlook.com's
 * `[data-ogsc]` / `[data-ogsb]` hooks. Outlook.com ignores the media query,
 * so the same values are emitted with an explicit scope prefix as well.
 */
function darkColorRules(scope = ""): string {
  const p = scope ? `${scope} ` : "";
  const c = EMAIL_COLORS;
  const rules = [
    `${p}.email-canvas{background-color:${c.darkCanvas} !important;}`,
    `${p}.email-shell{background-color:${c.darkShell} !important;border-color:${c.darkBorder} !important;}`,
    `${p}.email-header{background-color:${c.darkShell} !important;}`,
    `${p}.email-wordmark{color:${c.darkHeading} !important;}`,
    `${p}.email-tagline{color:${c.darkFooterText} !important;}`,
    `${p}.email-h1{color:${c.darkHeading} !important;}`,
    `${p}.email-serif{color:${c.darkCta} !important;}`,
    `${p}.email-body-text{color:${c.darkBody} !important;}`,
    `${p}.email-note{color:${c.darkFooterText} !important;}`,
    `${p}.email-eyebrow{color:${c.darkCta} !important;}`,
    `${p}.email-card-label{color:${c.darkCta} !important;}`,
    `${p}.email-meta-label{color:${c.darkFooterText} !important;}`,
    `${p}.email-meta-value{color:${c.darkHeading} !important;}`,
    `${p}.email-excerpt-label{color:${c.darkCta} !important;}`,
    `${p}.email-step-number{color:${c.darkCta} !important;}`,
    `${p}.email-step-title{color:${c.darkHeading} !important;}`,
    `${p}.email-step-body{color:${c.darkBody} !important;}`,
    `${p}.email-panel{background-color:${c.darkPanel} !important;border-color:${c.darkPanelBorder} !important;}`,
    `${p}.email-panel-amber{background-color:${c.darkPanel} !important;border-color:${c.darkPanelBorder} !important;}`,
    `${p}.email-panel-coral{background-color:${c.darkPanel} !important;border-color:${c.darkPanelBorder} !important;}`,
    `${p}.email-panel .email-body-text{color:${c.darkPanelText} !important;}`,
    `${p}.email-panel .email-meta-value{color:${c.darkHeading} !important;}`,
    `${p}.email-bar-amber{background-color:${c.amber} !important;}`,
    `${p}.email-bar-coral{background-color:${c.coral} !important;}`,
    `${p}.email-hero-card{background-color:${c.darkHero} !important;border-color:${c.darkHeroBorder} !important;}`,
    `${p}.email-hero-card .email-meta-label{color:${c.amber} !important;}`,
    `${p}.email-hero-card .email-meta-value{color:${c.heroText} !important;}`,
    `${p}.email-hero-card .email-body-text{color:${c.heroText} !important;}`,
    `${p}.email-dark-panel{background-color:${c.darkHeroPanel} !important;border-color:${c.darkHeroBorder} !important;}`,
    `${p}.email-footer{background-color:${c.darkFooter} !important;}`,
    `${p}.email-footer-brand{color:${c.darkHeading} !important;}`,
    `${p}.email-footer-text{color:${c.darkFooterText} !important;}`,
    `${p}.email-footer-tagline{color:${c.darkFooterText} !important;}`,
    `${p}.email-footer-legal{color:${c.darkFooterLegal} !important;}`,
    `${p}.email-cta-cell{background-color:${c.darkCta} !important;}`,
    `${p}.email-cta-link{color:${c.darkCtaText} !important;}`,
    `${p}.email-link{color:${c.darkCta} !important;}`,
    `${p}.email-secondary{color:${c.darkFooterText} !important;}`,
    `${p}.email-divider{background-color:${c.darkPanelBorder} !important;}`,
  ];
  if (!scope) {
    rules.unshift(
      `body{background-color:${c.darkCanvas} !important;color:${c.darkBody} !important;}`,
    );
  }
  return rules.join("\n  ");
}

/** Wraps rendered sections in the shared 600px email shell. */
export function renderEmailDocument(options: EmailDocumentOptions): string {
  const supportEmail = options.supportEmail ?? resolveSupportEmail();
  const preheaderPadding = "&#8199;&zwnj;&nbsp;".repeat(40);
  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,address=no,email=no,date=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(options.title)}</title>
<!--[if mso]>
<style>
  body, table, td, a { font-family: Arial, Helvetica, sans-serif !important; }
</style>
<![endif]-->
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  body { margin:0 !important; padding:0 !important; width:100% !important; background-color:${EMAIL_COLORS.canvas} !important; color:${EMAIL_COLORS.body}; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-collapse:collapse; }
  img { border:0; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }
  a { text-decoration:none; }
  @media (max-width:620px) {
    .email-outer { padding:16px 8px !important; }
    .email-header-pad { padding:20px 22px 16px 22px !important; }
    .email-content { padding:24px 22px 28px 22px !important; }
    .email-h1 { font-size:23px !important; line-height:31px !important; }
    .email-serif { font-size:19px !important; line-height:27px !important; }
    .email-card-pad { padding:20px 18px !important; }
    .email-hero-pad { padding:24px 20px !important; }
    .email-dark-panel-pad { padding:16px !important; }
    .email-tagline { display:none !important; }
    .email-footer-tagline { display:none !important; }
    .email-footer-pad { padding:24px 22px !important; }
    .email-cta-table { width:100% !important; max-width:320px !important; }
    .email-cta-link { display:block !important; text-align:center !important; }
  }
  @media (max-width:380px) {
    .email-outer { padding:12px 8px !important; }
    .email-shell { border-radius:14px !important; }
    .email-footer { border-radius:0 0 14px 14px !important; }
    .email-header-pad { padding:16px 16px 14px 16px !important; }
    .email-content { padding:20px 16px 24px 16px !important; }
    .email-h1 { font-size:22px !important; line-height:30px !important; }
    .email-serif { font-size:18px !important; line-height:25px !important; }
    .email-card-pad { padding:18px 16px !important; }
    .email-hero-pad { padding:20px 16px !important; }
    .email-dark-panel-pad { padding:15px 14px !important; }
    .email-footer-pad { padding:22px 16px !important; }
    .email-footer-brand { display:none !important; }
    .email-cta-table { max-width:288px !important; }
    .email-step-gutter { width:26px !important; }
    .email-step-body { font-size:14px !important; line-height:21px !important; }
  }
  @media (prefers-color-scheme: dark) {
  ${darkColorRules()}
  }
  ${darkColorRules("[data-ogsc]")}
  ${darkColorRules("[data-ogsb]")}
</style>
</head>
<body style="margin:0;padding:0;background-color:${EMAIL_COLORS.canvas};color:${EMAIL_COLORS.body};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
<div aria-hidden="true" style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:${EMAIL_COLORS.canvas};">${escapeHtml(options.preheader)}${preheaderPadding}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-canvas" bgcolor="${EMAIL_COLORS.canvas}" style="width:100%;background-color:${EMAIL_COLORS.canvas};border-collapse:collapse;"><tr><td align="center" class="email-outer" style="padding:24px 16px;"><table role="presentation" width="${EMAIL_MAX_WIDTH}" cellpadding="0" cellspacing="0" border="0" class="email-shell" bgcolor="${EMAIL_COLORS.shell}" style="width:100%;max-width:${EMAIL_MAX_WIDTH}px;background-color:${EMAIL_COLORS.shell};border:1px solid ${EMAIL_COLORS.hairline};border-radius:18px;border-collapse:separate;border-spacing:0;">
${renderHeader(options.appUrl)}
<tr><td class="email-content" style="padding:32px 32px 40px 32px;">${options.contentHtml}</td></tr>
${renderFooter(options.appUrl, supportEmail, options.showFooterDashboardLink ?? true)}
</table></td></tr></table>
</body>
</html>`;
}
