/**
 * SOCIQ Transactional Email — Template Rendering Suite
 *
 * Pins the redesigned transactional email contract for all seven renderers:
 *
 *   1. exact subjects/preheaders + event→template distinctness
 *   2. the shared 600px shell (doctype, lang/dir, colour-scheme, preheader,
 *      presentation tables, no forbidden constructs, exactly one h1)
 *   3. responsive breakpoints (620 / 380 / CTA 320→288, no fixed table > 600)
 *   4. dark mode (prefers-color-scheme + Outlook.com hooks; hero override)
 *   5. accessibility (headings, images, external link attrs, status words)
 *   6. logo rules (env-gated HTTPS raster, wordmark fallback, reject list)
 *   7. HTML escaping / XSS for every user-controlled field
 *   8. Unicode safety and 280-code-point truncation
 *   9. URL safety and CTA/plain-text agreement
 *  10. missing/invalid optional data (no undefined/null/Invalid Date)
 *  11. footer content
 *  12. the frozen copy contract, including delivery-mode isolation
 *  13. rendering purity (no I/O, no provider access)
 *
 * Hermetic: pure rendering — no store, no provider, no network, no .env read.
 *
 *   npx tsx scripts/test-email-templates.ts
 *
 * Exits non-zero if any assertion fails.
 */
import fs from "node:fs";
import path from "node:path";
import {
  renderNotificationEmail,
  type RenderedEmail,
} from "../lib/email/templates";
import { FALLBACK_APP_URL } from "../lib/email/templates/url";
import type { NotificationEvent } from "../lib/email/types";

let passed = 0;
let failureCount = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${message}`);
  } else {
    failureCount++;
    console.error(`  ✗ FAIL: ${message}`);
  }
}

/* --------------------------------------------------------------------------
   Deterministic origin. This suite asserts the DOCUMENTED fallback, so any
   inherited shell override is cleared first. Nothing is read from .env.local.
   -------------------------------------------------------------------------- */
delete process.env.NEXT_PUBLIC_APP_URL;
delete process.env.APP_URL;
delete process.env.SOCIQ_LOGO_URL;

const FALLBACK_DASHBOARD = `${FALLBACK_APP_URL}/dashboard`;

const LONE_HIGH_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/;
const LONE_LOW_SURROGATE = /(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const HTML_TAG_IN_TEXT = /<[a-z/!][^>]*>/i;
const UNDEFINED_OR_NULL = /\b(undefined|null)\b/;
const TOKEN = /\{\{/;
const INVALID_DATE = /Invalid Date/;

// Exact brand gradient from the brief; only the two 4px rules may use it.
const BRAND_GRADIENT =
  "linear-gradient(180deg, #FFF1CF 0%, #F8B500 28%, #EB6101 62%, #824880 100%)";

const PUBLISHED_AT = "2026-10-15T14:30:00Z";
const LINKEDIN_PERMALINK =
  "https://www.linkedin.com/feed/update/urn:li:share:7280000000000000000";
const EXCERPT =
  "Low-Earth-orbit satellites are bridging remote connectivity gaps for field teams.";

const SUBJECTS = {
  welcome: "Welcome to SOCIQ — let's find your first idea",
  scheduled: "Your LinkedIn post is scheduled",
  publishedScheduled: "Your scheduled post is live on LinkedIn",
  autonomous: "SOCIQ published a post for you on X",
  legacy: "Your post is live on Instagram",
  failed: "Action needed: your LinkedIn post didn't publish",
  cancelled: "Your scheduled X post was cancelled",
} as const;

const PREHEADERS = {
  welcome: "Your workspace is ready. Here's the short version of how SOCIQ works.",
  assisted: "We'll remind you when it's time to review and publish it.",
  api: "SOCIQ will publish it automatically through your connected account.",
  neutral: "It's saved in your calendar. You can change or cancel it any time.",
  publishedScheduled: "You confirmed it. Here's the post and a link to open it.",
  autonomous: "No action needed. Review it any time in your dashboard.",
  legacy: "Your Instagram post is live and ready to view.",
  failed: "Nothing is lost. Here's what happened and how to fix it.",
  cancelled: "Nothing was published. You can reschedule whenever you're ready.",
} as const;

/* --------------------------------------------------------------------------
   HTML inspection helpers
   -------------------------------------------------------------------------- */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  zwnj: "\u200c",
  zwj: "\u200d",
  shy: "\u00ad",
};

function codePointToString(code: number): string {
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => codePointToString(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => codePointToString(parseInt(dec, 10)))
    .replace(/&([a-z][a-z0-9]+);/gi, (match, name: string) => {
      return NAMED_ENTITIES[name.toLowerCase()] ?? match;
    });
}

function collapse(text: string): string {
  return decodeEntities(text)
    .replace(/[\u034f\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function attr(attrs: string, name: string): string | null {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = attrs.match(re);
  if (!match) return null;
  return decodeEntities(match[1] ?? match[2] ?? match[3] ?? "");
}

function extractPreheader(html: string): string {
  const divRe = /<div\b([^>]*)>([\s\S]*?)<\/div>/gi;
  let match: RegExpExecArray | null;
  let fallback: string | null = null;
  while ((match = divRe.exec(html)) !== null) {
    const attrs = match[1] ?? "";
    if (!/display\s*:\s*none/i.test(attrs)) continue;
    const body = match[2] ?? "";
    if (/(mso-hide\s*:\s*all|max-height\s*:\s*0)/i.test(attrs)) return collapse(body);
    fallback ??= body;
  }
  return fallback ? collapse(fallback) : "";
}

function visibleText(html: string): string {
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i);
  const body = bodyMatch?.[1] ?? html;
  const withoutCode = body
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  return collapse(withoutCode.replace(/<[^>]+>/g, " "));
}

interface AnchorInfo {
  tag: string;
  href: string;
  text: string;
}

function parseAnchors(html: string): AnchorInfo[] {
  const out: AnchorInfo[] = [];
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const tag = match[1] ?? "";
    const href = attr(tag, "href") ?? "";
    const text = collapse((match[2] ?? "").replace(/<[^>]+>/g, " "));
    out.push({ tag, href, text });
  }
  return out;
}

function ctaAnchors(html: string): AnchorInfo[] {
  return parseAnchors(html).filter((anchor) => /email-cta-link/i.test(anchor.tag));
}

function headingText(html: string): string {
  const match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (!match) return "";
  return collapse((match[1] ?? "").replace(/<[^>]+>/g, " "));
}

function darkRegion(html: string): string {
  const start = html.search(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/i);
  return start >= 0 ? html.slice(start) : "";
}

function footerStart(html: string): number {
  const match = html.match(/class=["'][^"']*\bemail-footer\b/);
  if (!match || match.index === undefined) return html.length;
  return match.index;
}

/** A dashboard link before the footer = the secondary link under the CTA. */
function countSecondaryDashboardLinks(html: string): number {
  const content = html.slice(0, footerStart(html));
  let count = 0;
  for (const match of content.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const tag = match[1] ?? "";
    if (attr(tag, "href") !== FALLBACK_DASHBOARD) continue;
    if (/email-cta-link/i.test(tag)) continue;
    count++;
  }
  return count;
}

function tableWidths(html: string): number[] {
  const widths: number[] = [];
  for (const match of html.matchAll(/<table\b[^>]*\bwidth\s*=\s*["'](\d+)["']/gi)) {
    widths.push(Number(match[1]));
  }
  return widths;
}

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`])(\/\/[^\n]*)$/gm, "$1");
}

/* --------------------------------------------------------------------------
   Rendering helpers (renderers must never crash the suite mid-run)
   -------------------------------------------------------------------------- */
function render(event: NotificationEvent, payload: unknown): RenderedEmail {
  try {
    const rendered = renderNotificationEmail(event, payload);
    if (!rendered || typeof rendered.html !== "string" || typeof rendered.text !== "string") {
      throw new Error("renderer returned a malformed RenderedEmail");
    }
    return rendered;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    assert(false, `${event}: renderer threw (${message})`);
    return { subject: "", html: "", text: "" };
  }
}

/* --------------------------------- suite --------------------------------- */

async function run(): Promise<void> {
  console.log("\n========================================================");
  console.log("SOCIQ: Transactional Email Template Rendering Suite");
  console.log("========================================================\n");

  /* ------------------------------ fixtures ------------------------------ */
  const welcome = (override: Record<string, unknown> = {}): RenderedEmail =>
    render("account_created", {
      userId: "usr_render_001",
      email: "maya@example.com",
      name: "Maya Chen",
      workspaceName: "Northstar Studio",
      ...override,
    });

  const scheduledEvent = (
    deliveryMode: "assisted" | "api" | null,
    override: Record<string, unknown> = {},
  ): RenderedEmail =>
    render("post_scheduled", {
      publicationId: "pub_render_queue",
      platform: "linkedin",
      scheduledAt: "2026-10-21T15:30:00Z",
      timezone: "America/New_York",
      contentPreview: EXCERPT,
      manageUrl: `${FALLBACK_APP_URL}/dashboard?tab=scheduled`,
      ...(deliveryMode ? { deliveryMode } : {}),
      ...override,
    });

  const published = (
    event: "post_published_scheduled" | "post_published_autonomous" | "post_published",
    override: Record<string, unknown> = {},
  ): RenderedEmail =>
    render(event, {
      publicationId: "pub_render_published",
      platform: "linkedin",
      publishedAt: PUBLISHED_AT,
      permalink: LINKEDIN_PERMALINK,
      externalPostId: "urn:li:share:7280000000000000000",
      contentPreview: EXCERPT,
      ...override,
    });

  const publishedScheduled = (override: Record<string, unknown> = {}): RenderedEmail =>
    published("post_published_scheduled", override);
  const autonomous = (override: Record<string, unknown> = {}): RenderedEmail =>
    published("post_published_autonomous", {
      platform: "x",
      permalink: "https://x.com/sociq/status/1810000000000000000",
      ...override,
    });
  const legacy = (override: Record<string, unknown> = {}): RenderedEmail =>
    published("post_published", {
      platform: "instagram",
      permalink: "https://www.instagram.com/p/CxYzAbCdEfG/",
      ...override,
    });

  const failed = (override: Record<string, unknown> = {}): RenderedEmail =>
    render("post_failed", {
      publicationId: "pub_render_failed",
      platform: "linkedin",
      reason: 'Permission check failed ("w_member_social" missing) & token refresh returned 401.',
      nextStep: "Reconnect your LinkedIn account in SOCIQ Settings, then retry the post.",
      contentPreview: EXCERPT,
      ...override,
    });

  const cancelled = (override: Record<string, unknown> = {}): RenderedEmail =>
    render("post_cancelled", {
      publicationId: "pub_render_cancelled",
      platform: "x",
      reason: "Cancelled from the scheduling calendar.",
      contentPreview: EXCERPT,
      ...override,
    });

  const CANONICAL: Array<{ name: string; email: RenderedEmail }> = [
    { name: "account_created", email: welcome() },
    { name: "post_scheduled", email: scheduledEvent("assisted") },
    { name: "post_published_scheduled", email: publishedScheduled() },
    { name: "post_published_autonomous", email: autonomous() },
    { name: "post_published (legacy)", email: legacy() },
    { name: "post_failed", email: failed() },
    { name: "post_cancelled", email: cancelled() },
  ];

  /* ---------------------------------------------------------------------- */
  console.log("Suite 1: Exact subjects, preheaders, and event→template mapping");

  assert(welcome().subject === SUBJECTS.welcome, "account_created: subject is byte-exact");
  assert(
    scheduledEvent("assisted").subject === SUBJECTS.scheduled &&
      scheduledEvent("api").subject === SUBJECTS.scheduled &&
      scheduledEvent(null).subject === SUBJECTS.scheduled,
    "post_scheduled: all three modes share the exact subject",
  );
  assert(
    publishedScheduled().subject === SUBJECTS.publishedScheduled,
    "post_published_scheduled: subject is byte-exact",
  );
  assert(
    autonomous().subject === SUBJECTS.autonomous,
    "post_published_autonomous: subject is byte-exact",
  );
  assert(legacy().subject === SUBJECTS.legacy, "post_published (legacy): subject is byte-exact");
  assert(failed().subject === SUBJECTS.failed, "post_failed: subject is byte-exact");
  assert(cancelled().subject === SUBJECTS.cancelled, "post_cancelled: subject is byte-exact");

  assert(
    scheduledEvent(null, { platform: "x" }).subject === "Your X post is scheduled" &&
      scheduledEvent(null, { platform: "twitter" }).subject === "Your X post is scheduled" &&
      autonomous({ platform: "LINKEDIN" }).subject === "SOCIQ published a post for you on LinkedIn",
    "platforms are normalized (linkedin → LinkedIn, x/twitter → X)",
  );

  const preheaderCases: Array<[string, RenderedEmail, string]> = [
    ["account_created", welcome(), PREHEADERS.welcome],
    ["post_scheduled (assisted)", scheduledEvent("assisted"), PREHEADERS.assisted],
    ["post_scheduled (api)", scheduledEvent("api"), PREHEADERS.api],
    ["post_scheduled (neutral)", scheduledEvent(null), PREHEADERS.neutral],
    ["post_published_scheduled", publishedScheduled(), PREHEADERS.publishedScheduled],
    ["post_published_autonomous", autonomous(), PREHEADERS.autonomous],
    ["post_published (legacy)", legacy(), PREHEADERS.legacy],
    ["post_failed", failed(), PREHEADERS.failed],
    ["post_cancelled", cancelled(), PREHEADERS.cancelled],
  ];
  for (const [name, email, expected] of preheaderCases) {
    const actual = extractPreheader(email.html);
    assert(actual === expected, `${name}: preheader is byte-exact`);
    assert(!TOKEN.test(actual), `${name}: preheader carries no unresolved token`);
  }

  const scheduledHtml = scheduledEvent("assisted").html;
  const publishedScheduledHtml = publishedScheduled().html;
  const autonomousHtml = autonomous().html;
  const legacyHtml = legacy().html;
  assert(
    !scheduledHtml.includes("PUBLISHED FOR YOU") &&
      !scheduledHtml.includes("PUBLISHED · SCHEDULED") &&
      !scheduledHtml.includes("POST PUBLISHED"),
    "post_scheduled never renders another event's template",
  );
  assert(
    publishedScheduledHtml.includes("PUBLISHED · SCHEDULED") &&
      !publishedScheduledHtml.includes("PUBLISHED FOR YOU"),
    "post_published_scheduled carries only its own eyebrow",
  );
  assert(
    autonomousHtml.includes("PUBLISHED FOR YOU") &&
      !autonomousHtml.includes("PUBLISHED · SCHEDULED") &&
      !autonomousHtml.includes("POST PUBLISHED"),
    "post_published_autonomous never renders PUBLISHED · SCHEDULED",
  );
  assert(
    legacyHtml.includes("POST PUBLISHED") && !legacyHtml.includes("PUBLISHED FOR YOU"),
    "post_published (legacy) is structurally distinct from autonomous",
  );
  assert(
    legacyHtml !== autonomousHtml &&
      publishedScheduledHtml !== autonomousHtml &&
      scheduledHtml !== publishedScheduledHtml,
    "distinct events render distinct documents",
  );

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 2: Shared 600px shell");

  const forbidden: Array<[string, RegExp]> = [
    ["<script", /<script\b/i],
    ["onclick", /\bonclick\s*=/i],
    ["javascript:", /javascript\s*:/i],
    ["<svg", /<svg\b/i],
    ["<link", /<link\b/i],
    ["@import", /@import/i],
    ["display:flex", /display\s*:\s*flex/i],
    ["display:grid", /display\s*:\s*grid/i],
    ["position:absolute", /position\s*:\s*absolute/i],
    ["position:fixed", /position\s*:\s*fixed/i],
    ["var(--", /var\(\s*--/],
    ["<iframe", /<iframe\b/i],
    ["<form", /<form\b/i],
  ];

  for (const { name, email } of CANONICAL) {
    const html = email.html;
    assert(
      html.startsWith("<!DOCTYPE html>") || /^<!doctype html>/i.test(html),
      `${name}: document starts with a doctype`,
    );
    assert(
      /<html\b[^>]*lang="en"[^>]*dir="ltr"/i.test(html),
      `${name}: <html lang="en" dir="ltr">`,
    );
    assert(
      /<meta\b[^>]*name=["']viewport["']/i.test(html) && html.includes("width=device-width"),
      `${name}: carries the mobile viewport meta`,
    );
    assert(
      html.includes('name="color-scheme"') &&
        html.includes('name="supported-color-schemes"') &&
        html.includes('content="light dark"'),
      `${name}: declares light/dark colour-scheme support`,
    );
    assert(
      html.includes('width="600"') && html.includes("max-width:600px"),
      `${name}: uses the 600px shell`,
    );
    assert(
      (html.match(/role="presentation"/g) ?? []).length >= 3,
      `${name}: layout is built from role="presentation" tables`,
    );
    assert(
      html.includes("display:none;font-size:1px") &&
        html.includes("max-height:0") &&
        html.includes("max-width:0") &&
        html.includes("mso-hide:all"),
      `${name}: hidden preheader is present`,
    );
    assert(
      (html.match(/<h1\b/gi) ?? []).length === 1,
      `${name}: contains exactly one h1`,
    );
    for (const [label, re] of forbidden) {
      assert(!re.test(html), `${name}: contains no ${label}`);
    }
  }

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 3: Responsive breakpoints");

  for (const { name, email } of CANONICAL) {
    const html = email.html;
    assert(/max-width\s*:\s*620px/i.test(html), `${name}: has the 620px breakpoint`);
    assert(/max-width\s*:\s*380px/i.test(html), `${name}: has the 380px refinement`);
    assert(/max-width\s*:\s*320px/i.test(html), `${name}: CTA is capped at 320px on mobile`);
    assert(/max-width\s*:\s*288px/i.test(html), `${name}: CTA is capped at 288px at 380px`);
    const widths = tableWidths(html);
    assert(
      widths.every((width) => width <= 600),
      `${name}: no table has a fixed width above 600px (${widths.join(",") || "none"})`,
    );
  }

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 4: Dark mode");

  for (const { name, email } of CANONICAL) {
    const html = email.html;
    const dark = darkRegion(html);
    assert(html.includes("prefers-color-scheme"), `${name}: declares prefers-color-scheme`);
    assert(html.includes("[data-ogsc]"), `${name}: emits the [data-ogsc] Outlook.com hook`);
    assert(html.includes("[data-ogsb]"), `${name}: emits the [data-ogsb] Outlook.com hook`);
    for (const selector of [
      ".email-h1",
      ".email-body-text",
      ".email-wordmark",
      ".email-footer",
      ".email-panel",
      ".email-cta-cell",
      ".email-divider",
      ".email-hero-card",
    ]) {
      assert(dark.includes(selector), `${name}: dark override for ${selector}`);
    }
    assert(dark.includes("#2A1420"), `${name}: dark hero card is lifted to #2A1420`);
    assert(
      dark.includes("#12100E") && dark.includes("#1A1613") && dark.includes("#FFC24B"),
      `${name}: dark canvas/shell/CTA palette is present`,
    );
    assert(
      html.split(BRAND_GRADIENT).length - 1 === 2,
      `${name}: exactly two exact brand-gradient accent rules`,
    );
  }

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 5: Accessibility");

  for (const { name, email } of CANONICAL) {
    const html = email.html;
    const anchors = parseAnchors(html);
    const external = anchors.filter((anchor) => /^https?:\/\//i.test(anchor.href));
    for (const anchor of external) {
      assert(
        attr(anchor.tag, "target") === "_blank" &&
          (attr(anchor.tag, "rel") ?? "").includes("noopener") &&
          (attr(anchor.tag, "rel") ?? "").includes("noreferrer"),
        `${name}: external link "${anchor.text}" has target=_blank + noopener noreferrer`,
      );
    }
    assert(
      (html.match(/<img\b/gi) ?? []).length === 0
        ? true
        : (html.match(/<img\b[^>]*\balt=/gi) ?? []).length > 0,
      `${name}: images (when present) carry alt text`,
    );
    assert(
      /<td[^>]*aria-hidden="true"[^>]*>\s*S\s*<\/td>/.test(html),
      `${name}: decorative chip (not the preheader) is aria-hidden`,
    );
    const ctas = ctaAnchors(html);
    assert(ctas.length === 1, `${name}: renders exactly one primary CTA`);
    assert(
      ctas.length > 0 && ctas[0].text.length >= 6 && !/click here/i.test(ctas[0].text),
      `${name}: CTA text is descriptive`,
    );
  }

  const stateWords: Array<[string, string[]]> = [
    ["account_created", ["YOUR WORKSPACE IS READY"]],
    ["post_scheduled", ["POST SCHEDULED", "SCHEDULED"]],
    ["post_published_scheduled", ["LIVE", "PUBLISHED · SCHEDULED"]],
    ["post_published_autonomous", ["PUBLISHED FOR YOU"]],
    ["post_published (legacy)", ["POST PUBLISHED"]],
    ["post_failed", ["NEEDS ATTENTION"]],
    ["post_cancelled", ["SCHEDULE CANCELLED"]],
  ];
  for (const { name, email } of CANONICAL) {
    const words = stateWords.find(([entry]) => entry === name)?.[1] ?? [];
    for (const word of words) {
      assert(email.html.includes(word), `${name}: state is spelled out ("${word}")`);
    }
  }

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 6: Logo contract");

  const defaultWelcome = welcome();
  assert(
    !/<img\b/i.test(defaultWelcome.html),
    "logo absent: zero <img> elements are emitted",
  );
  assert(
    />\s*SOCIQ\s*</.test(defaultWelcome.html),
    "logo absent: the visible SOCIQ wordmark is rendered",
  );

  const previousLogo = process.env.SOCIQ_LOGO_URL;
  try {
    process.env.SOCIQ_LOGO_URL = "https://cdn.sociq.live/assets/sociq-mark.png";
    const withLogo = welcome();
    assert(
      withLogo.html.includes('src="https://cdn.sociq.live/assets/sociq-mark.png"'),
      "verified HTTPS raster: <img src> is emitted",
    );
    assert(
      /<img\b[^>]*\bwidth="26"[^>]*\bheight="26"/i.test(withLogo.html) ||
        /<img\b[^>]*\bheight="26"[^>]*\bwidth="26"/i.test(withLogo.html),
      "verified HTTPS raster: the image is 26×26",
    );
    assert(
      /<img\b[^>]*\balt="SOCIQ"/i.test(withLogo.html),
      "verified HTTPS raster: the image has alt=\"SOCIQ\"",
    );
    assert(
      />\s*SOCIQ\s*</.test(withLogo.html),
      "verified HTTPS raster: the wordmark still renders beside the image",
    );

    const rejected = [
      "http://localhost:3000/logo.png",
      "https://localhost/logo.png",
      "https://127.0.0.1/logo.png",
      "https://cdn.local/logo.png",
      "https://cdn.sociq.live/logo.svg",
      "data:image/png;base64,iVBORw0KGgo=",
      "https://user:pass@cdn.sociq.live/logo.png",
      "https://cdn.sociq.live/logo.png ",
      "/email/sociq-mark.png",
      "https://localhost./logo.png",
      "https://cdn.local./logo.png",
      "https://10.0.0.1/logo.png",
      "https://192.168.1.20/logo.png",
      "https://169.254.169.254/logo.png",
      "https://[::ffff:127.0.0.1]/logo.png",
      "https://[::]/logo.png",
      "https://cdn.sociq.live/logo.svg/",
      "https://cdn.sociq.live/lo\u200Ego.png",
      "https://cdn.sociq.live/lo\u2060go.png",
    ];
    for (const candidate of rejected) {
      process.env.SOCIQ_LOGO_URL = candidate;
      const rendered = welcome();
      assert(
        !/<img\b/i.test(rendered.html),
        `logo rejected: ${JSON.stringify(candidate)} emits no <img>`,
      );
    }
  } finally {
    if (previousLogo !== undefined) process.env.SOCIQ_LOGO_URL = previousLogo;
    else delete process.env.SOCIQ_LOGO_URL;
  }

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 7: Escaping and XSS");

  const injectedName = '<img src=x onerror="alert(1)">';
  const xssName = welcome({ name: injectedName });
  assert(xssName.html.includes("&lt;img"), "welcome: an injected name is escaped");
  assert(!/onerror\s*=/i.test(xssName.html), "welcome: no live onerror handler is injected");
  assert(
    !/<img\b[^>]*onerror/i.test(xssName.html),
    "welcome: the injected name never becomes a live <img>",
  );
  assert(
    !HTML_TAG_IN_TEXT.test(xssName.text) && xssName.text.includes("‹img"),
    "welcome: the text alternative brackets the injected name",
  );

  // workspaceName is an existing payload field, so it stays personalized in
  // the welcome body. It must be escaped exactly like every other user value.
  const xssWorkspace = welcome({ workspaceName: "<script>steal()</script>" });
  assert(
    !/<script\b/i.test(xssWorkspace.html) &&
      xssWorkspace.html.includes("&lt;script&gt;steal()&lt;/script&gt;"),
    "welcome: an injected workspace name is escaped, never live markup",
  );

  const xssPlatform = autonomous({ platform: "LinkedIn<script>" });
  assert(
    !/<script\b/i.test(xssPlatform.html) && xssPlatform.html.includes("LinkedIn&lt;script&gt;"),
    "autonomous: a script tag in the platform is escaped",
  );
  assert(
    !HTML_TAG_IN_TEXT.test(xssPlatform.text) && xssPlatform.text.includes("LinkedIn‹script›"),
    "autonomous: the text alternative brackets the injected platform",
  );

  const xssExcerpt = publishedScheduled({ contentPreview: '<b>bold</b> & "quotes"' });
  assert(
    xssExcerpt.html.includes("&lt;b&gt;bold&lt;/b&gt;") && xssExcerpt.html.includes("&amp;"),
    "published: excerpt markup and ampersands are escaped",
  );
  assert(
    !xssExcerpt.html.includes("<b>bold</b>") && !HTML_TAG_IN_TEXT.test(xssExcerpt.text),
    "published: excerpt markup never becomes live HTML or a text tag",
  );
  assert(
    xssExcerpt.text.includes("bold") && xssExcerpt.text.includes('"quotes"'),
    "published: the escaped excerpt keeps its readable content",
  );

  const xssReason = failed({ reason: "<script>alert(1)</script>", nextStep: '<img src=x onerror="y">' });
  assert(
    !/<script\b/i.test(xssReason.html) &&
      !/<img\b/i.test(xssReason.html) &&
      !/<[a-z][^>]*\sonerror\s*=/i.test(xssReason.html),
    "failed: reason and nextStep cannot inject live elements",
  );
  assert(
    xssReason.html.includes("&lt;script&gt;") && xssReason.html.includes("&lt;img"),
    "failed: reason and nextStep are escaped to text",
  );

  const xssManage = scheduledEvent(null, { manageUrl: "javascript:alert(1)" });
  assert(
    !xssManage.html.includes("javascript:") && xssManage.html.includes(`href="${FALLBACK_DASHBOARD}"`),
    "scheduled: a javascript: manageUrl falls back to the dashboard",
  );
  const offDomainManage = scheduledEvent(null, {
    manageUrl: "https://evil.example/dashboard",
  });
  assert(
    !offDomainManage.html.includes("evil.example") &&
      offDomainManage.html.includes(`href="${FALLBACK_DASHBOARD}"`),
    "scheduled: an off-origin manageUrl falls back to the app dashboard",
  );
  const offDomainDashboard = publishedScheduled({
    dashboardUrl: "https://evil.example/dashboard",
  });
  assert(
    !offDomainDashboard.html.includes("evil.example") &&
      offDomainDashboard.html.includes(`href="${FALLBACK_DASHBOARD}"`),
    "published: an off-origin dashboardUrl falls back to the app dashboard",
  );
  const xssPermalink = publishedScheduled({ permalink: "javascript:alert(1)" });
  assert(
    !xssPermalink.html.includes("javascript:") &&
      xssPermalink.html.includes(`href="${FALLBACK_DASHBOARD}"`),
    "published: a javascript: permalink falls back to the dashboard",
  );

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 8: Unicode safety and truncation");

  const unicodeExcerpt = "🚀 Déjà vu — 日本語 𝄞";
  const unicodeEmail = autonomous({ contentPreview: unicodeExcerpt });
  assert(unicodeEmail.html.includes(unicodeExcerpt), "html preserves emoji/CJK/astral verbatim");
  assert(unicodeEmail.text.includes(unicodeExcerpt), "text preserves emoji/CJK/astral verbatim");
  assert(
    !LONE_HIGH_SURROGATE.test(unicodeEmail.html) && !LONE_LOW_SURROGATE.test(unicodeEmail.html),
    "html contains no unpaired surrogate",
  );

  const unicodeName = welcome({ name: "🚀Maya 山田" });
  assert(unicodeName.html.includes("🚀Maya"), "welcome: an astral first name survives in the greeting");
  assert(
    !LONE_HIGH_SURROGATE.test(unicodeName.html) && !LONE_LOW_SURROGATE.test(unicodeName.html),
    "welcome: an astral name never becomes a lone surrogate",
  );

  const longEmail = publishedScheduled({ contentPreview: "L".repeat(500) });
  assert(
    longEmail.html.includes(`${"L".repeat(279)}…`),
    "a 500-code-point excerpt is clipped to 279 + ellipsis",
  );
  assert(!/L{280,}/.test(longEmail.html), "the rendered excerpt never exceeds 280 code points");
  assert(
    longEmail.text.includes(`${"L".repeat(279)}…`),
    "the plain-text alternative applies the same truncation",
  );
  assert(
    !LONE_HIGH_SURROGATE.test(longEmail.html) && !LONE_LOW_SURROGATE.test(longEmail.html),
    "truncating 500 code points splits no surrogate pair",
  );

  const straddling = `${"A".repeat(278)}🚀TAILMARK`;
  const straddlingEmail = autonomous({ contentPreview: straddling });
  assert(
    straddlingEmail.html.includes(`${"A".repeat(278)}🚀`),
    "an emoji straddling the 280th code point survives intact",
  );
  assert(
    !straddlingEmail.html.includes("TAILMARK") && !straddlingEmail.text.includes("TAILMARK"),
    "everything past the 280-code-point budget is dropped",
  );
  assert(
    !LONE_HIGH_SURROGATE.test(straddlingEmail.html) &&
      !LONE_LOW_SURROGATE.test(straddlingEmail.html) &&
      !LONE_HIGH_SURROGATE.test(straddlingEmail.text) &&
      !LONE_LOW_SURROGATE.test(straddlingEmail.text),
    "a boundary-truncated emoji is not split into a lone surrogate",
  );

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 9: URL safety and CTA / text agreement");

  const unsafePermalinks = [
    "javascript:alert(1)",
    "data:text/html,x",
    "//evil.com",
    "https://user:pass@evil.com",
    "https://x.com/status/1 with-space",
    "",
  ];
  for (const bad of unsafePermalinks) {
    const rendered = publishedScheduled({ permalink: bad });
    const label = bad === "" ? "(empty)" : JSON.stringify(bad);
    assert(
      rendered.html.includes(`href="${FALLBACK_DASHBOARD}"`),
      `permalink ${label} falls back to the dashboard CTA`,
    );
    assert(
      rendered.text.includes(`Open your dashboard: ${FALLBACK_DASHBOARD}`),
      `permalink ${label} agrees in the text alternative`,
    );
    if (bad) {
      assert(
        !rendered.html.includes(bad) && !rendered.text.includes(bad),
        `permalink ${label} never appears in the rendered message`,
      );
    }
  }
  assert(
    publishedScheduled({ permalink: undefined }).html.includes(`href="${FALLBACK_DASHBOARD}"`),
    "a missing permalink falls back to the dashboard CTA",
  );

  const validPermalink = "https://x.com/user/status/1";
  const validEmail = publishedScheduled({ permalink: validPermalink });
  assert(
    validEmail.html.includes(`href="${validPermalink}"`),
    "a valid permalink is used verbatim in the CTA",
  );
  assert(
    ctaAnchors(validEmail.html)[0]?.text === "View the post on LinkedIn",
    "a valid permalink keeps the descriptive CTA label",
  );
  assert(
    validEmail.text.includes(validPermalink),
    "a valid permalink appears in the text alternative",
  );
  assert(
    countSecondaryDashboardLinks(validEmail.html) === 1,
    "a valid permalink adds exactly one secondary dashboard link",
  );
  assert(
    countSecondaryDashboardLinks(publishedScheduled({ permalink: undefined }).html) === 0,
    "no secondary dashboard link is added without a permalink",
  );

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 10: Missing and invalid optional data");

  const noName = welcome({ name: undefined });
  assert(
    visibleText(noName.html).includes("Hey there,"),
    "a missing name falls back to the neutral greeting",
  );
  assert(
    noName.text.includes("Hey there,") &&
      noName.text.trim().startsWith("Welcome to SOCIQ, there."),
    "a missing name falls back in the text alternative too",
  );
  const blankName = welcome({ name: "   " });
  assert(
    visibleText(blankName.html).includes("Hey there,"),
    "a blank name is treated as missing",
  );

  const blankPlatformScheduled = scheduledEvent(null, { platform: "" });
  assert(
    blankPlatformScheduled.subject === "Your social post is scheduled",
    "a blank platform produces a sentence-safe scheduled subject",
  );
  const blankPlatformFailed = failed({ platform: "   " });
  assert(
    blankPlatformFailed.subject === "Action needed: your social post didn't publish",
    "a blank platform produces a sentence-safe failed subject",
  );
  const blankPlatformCancelled = cancelled({ platform: "" });
  assert(
    blankPlatformCancelled.subject === "Your scheduled social post was cancelled",
    "a blank platform produces a sentence-safe cancelled subject",
  );
  for (const [label, email] of [
    ["scheduled", blankPlatformScheduled],
    ["failed", blankPlatformFailed],
    ["cancelled", blankPlatformCancelled],
  ] as const) {
    assert(
      !email.subject.includes("your your") &&
        !visibleText(email.html).toLowerCase().includes("your your"),
      `a blank platform never doubles "your" (${label})`,
    );
  }

  const noWorkspace = welcome({ workspaceName: undefined });
  assert(
    !UNDEFINED_OR_NULL.test(visibleText(noWorkspace.html)) &&
      !noWorkspace.html.includes("()") &&
      visibleText(noWorkspace.html).includes("You’re all set up."),
    "a missing workspace name uses the neutral sentence, with no empty parentheses",
  );

  const longWorkspace = welcome({ workspaceName: "W".repeat(5000) });
  assert(
    longWorkspace.html.length < 60_000 && !longWorkspace.html.includes("W".repeat(100)),
    "an oversized workspace name is capped so the document cannot be clipped",
  );

  const noExcerptAutonomous = autonomous({ contentPreview: undefined });
  assert(
    !noExcerptAutonomous.html.includes("THE POST"),
    "a missing excerpt renders no empty excerpt card (autonomous)",
  );
  const noExcerptPublished = publishedScheduled({ contentPreview: "   " });
  assert(
    !noExcerptPublished.html.includes("WHAT YOU SHARED"),
    "a missing excerpt renders no empty excerpt card (published-scheduled)",
  );
  const noExcerptFailed = failed({ contentPreview: undefined });
  assert(
    !noExcerptFailed.html.includes("YOUR POST"),
    "a missing excerpt renders no empty excerpt card (failed)",
  );
  const bareCancelled = cancelled({ reason: undefined, contentPreview: undefined });
  assert(
    !bareCancelled.html.includes("WHY IT WAS CANCELLED") &&
      !bareCancelled.html.includes("YOUR POST"),
    "a cancelled email with no optional data renders no empty card",
  );

  const invalidDate = autonomous({ publishedAt: "not-a-real-date" });
  assert(
    !INVALID_DATE.test(visibleText(invalidDate.html)) && !INVALID_DATE.test(invalidDate.text),
    "an invalid publishedAt never renders 'Invalid Date'",
  );
  assert(
    !/>Published</.test(invalidDate.html) && !invalidDate.text.includes("Published:"),
    "an invalid publishedAt drops the Published row",
  );
  assert(
    invalidDate.html.includes(">Platform<"),
    "an invalid publishedAt keeps the known facts (Platform)",
  );

  for (const { name, email } of [
    ...CANONICAL,
    { name: "no-name welcome", email: noName },
    { name: "no-workspace welcome", email: noWorkspace },
    { name: "no-excerpt autonomous", email: noExcerptAutonomous },
    { name: "invalid-date autonomous", email: invalidDate },
    { name: "bare cancelled", email: bareCancelled },
  ]) {
    assert(
      !UNDEFINED_OR_NULL.test(visibleText(email.html)),
      `${name}: HTML never contains undefined/null`,
    );
    assert(
      !INVALID_DATE.test(visibleText(email.html)) && !INVALID_DATE.test(email.text),
      `${name}: HTML and text never contain Invalid Date`,
    );
    assert(!UNDEFINED_OR_NULL.test(email.text), `${name}: text never contains undefined/null`);
    assert(!TOKEN.test(email.html) && !TOKEN.test(email.text), `${name}: no unresolved {{token}}`);
  }

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 11: Plain-text alternative and footer");

  const year = String(new Date().getFullYear());
  const legal = `© SOCIQ ${year}. This is a transactional message about your SOCIQ account.`;
  for (const { name, email } of CANONICAL) {
    assert(email.text.trim().length > 100, `${name}: plain-text alternative is substantive`);
    assert(!HTML_TAG_IN_TEXT.test(email.text), `${name}: text contains no HTML tags`);
    assert(
      email.text.includes(`${FALLBACK_APP_URL}/dashboard`),
      `${name}: text carries the dashboard URL`,
    );
    assert(!UNDEFINED_OR_NULL.test(email.text), `${name}: text never leaks undefined/null`);
    assert(
      !LONE_HIGH_SURROGATE.test(email.text) && !LONE_LOW_SURROGATE.test(email.text),
      `${name}: text contains no unpaired surrogate`,
    );
    assert(email.html.includes("mailto:support@sociq.live"), `${name}: footer links support`);
    assert(email.text.includes("support@sociq.live"), `${name}: text footer lists support`);
    assert(email.html.includes(legal), `${name}: footer legal line is byte-exact`);
    assert(
      email.html.includes(FALLBACK_DASHBOARD) && email.text.includes(FALLBACK_DASHBOARD),
      `${name}: footer carries the dashboard link`,
    );
    assert(
      !/unsubscribe|privacy|terms/i.test(email.html) &&
        !/unsubscribe|privacy|terms/i.test(email.text),
      `${name}: footer links no unsubscribe/privacy/terms page`,
    );
  }

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 12: Frozen copy contract");

  const welcomeEmail = welcome();
  const welcomeVisible = visibleText(welcomeEmail.html);
  assert(welcomeVisible.includes("YOUR WORKSPACE IS READY"), "welcome: eyebrow is exact");
  assert(headingText(welcomeEmail.html) === "Welcome to SOCIQ.", "welcome: h1 is exact");
  assert(welcomeVisible.includes("I’m Rahul Kumar, and I want to personally welcome you to SOCIQ."), "welcome: personal intro is exact");
  assert(
    welcomeVisible.includes("Hey Maya,"),
    "welcome: greeting is exact",
  );
  assert(welcomeVisible.includes("Explore your workspace"), "welcome: CTA label is exact");
  assert(
    welcomeVisible.includes("I started building SOCIQ because showing up consistently on social media shouldn’t feel like a second job.") &&
      welcomeEmail.text.includes("I started building SOCIQ because showing up consistently on social media shouldn’t feel like a second job."),
    "welcome: personal body is verbatim in HTML and text",
  );
  assert(
    !welcomeVisible.includes("I’m Rahul Kumar, creator of SOCIQ."),
    "welcome: no separate founder note card",
  );
  assert(
    welcomeEmail.text.trim().startsWith("Welcome to SOCIQ, Maya Chen."),
    "welcome: text alternative starts with the full name",
  );
  assert(ctaAnchors(welcomeEmail.html).length === 1, "welcome: exactly one CTA");
  assert(welcomeVisible.includes("A PERSONAL NOTE"), "welcome: personal note label present");
  assert(welcomeVisible.includes("Rahul Kumar"), "welcome: author name present");
  assert(welcomeVisible.includes("Founder, SOCIQ"), "welcome: author title present");
  assert(welcomeVisible.includes("What's worth sharing today?"), "welcome: composer preview present");
  assert(welcomeVisible.includes("IDEAS") && welcomeVisible.includes("DRAFTS") && welcomeVisible.includes("SCHEDULE"), "welcome: product chips present");
  assert(welcomeVisible.includes("Your ideas. Your voice. Your choice."), "welcome: preview footer present");
  assert(!welcomeVisible.includes("HOW IT WORKS") && !welcomeVisible.includes("STEP 1"), "welcome: no numbered tutorial");

  const modeCopy: Array<{
    label: string;
    email: RenderedEmail;
    serif: string;
    body: string;
    forbidden: string[];
  }> = [
    {
      label: "assisted",
      email: scheduledEvent("assisted"),
      serif: "We'll remind you when it's time.",
      body: "review and publish",
      forbidden: ["SOCIQ will take it from here.", "automatically through your connected account"],
    },
    {
      label: "api",
      email: scheduledEvent("api"),
      serif: "SOCIQ will take it from here.",
      body: "automatically through your connected account",
      forbidden: ["We'll remind you when it's time.", "review and publish"],
    },
    {
      label: "neutral",
      email: scheduledEvent(null),
      serif: "We'll let you know when it's time.",
      body: "change or cancel",
      forbidden: ["SOCIQ will take it from here.", "We'll remind you when it's time.", "review and publish"],
    },
  ];
  for (const mode of modeCopy) {
    const text = visibleText(mode.email.html);
    assert(text.includes("POST SCHEDULED"), `scheduled (${mode.label}): eyebrow is POST SCHEDULED`);
    assert(
      headingText(mode.email.html) === "Your LinkedIn post is scheduled.",
      `scheduled (${mode.label}): h1 is exact`,
    );
    assert(text.includes("SCHEDULED"), `scheduled (${mode.label}): pill says SCHEDULED`);
    assert(text.includes(mode.serif), `scheduled (${mode.label}): serif aside is exact`);
    assert(text.includes(mode.body), `scheduled (${mode.label}): body carries mode copy`);
    for (const other of mode.forbidden) {
      assert(!text.includes(other), `scheduled (${mode.label}): never borrows "${other}"`);
    }
    assert(
      ctaAnchors(mode.email.html)[0]?.text === "View scheduled post",
      `scheduled (${mode.label}): CTA is exact when manageUrl exists`,
    );
  }
  assert(
    ctaAnchors(scheduledEvent(null, { manageUrl: undefined }).html)[0]?.text ===
      "Open your dashboard",
    "scheduled: CTA falls back to 'Open your dashboard' without a manageUrl",
  );

  const publishedVisible = visibleText(publishedScheduled().html);
  assert(publishedVisible.includes("PUBLISHED · SCHEDULED"), "published-scheduled: eyebrow is exact");
  assert(
    headingText(publishedScheduled().html) === "Your scheduled post is live on LinkedIn.",
    "published-scheduled: h1 is exact",
  );
  assert(publishedVisible.includes("Right on time."), "published-scheduled: serif is exact");
  assert(
    ctaAnchors(publishedScheduled().html)[0]?.text === "View the post on LinkedIn",
    "published-scheduled: CTA is exact",
  );

  const autonomousVisible = visibleText(autonomous().html);
  assert(autonomousVisible.includes("PUBLISHED FOR YOU"), "autonomous: eyebrow is exact");
  assert(
    headingText(autonomous().html) === "SOCIQ published a post for you on X.",
    "autonomous: h1 is exact",
  );
  assert(!/class="email-serif"/i.test(autonomous().html), "autonomous: no serif aside");

  const legacyVisible = visibleText(legacy().html);
  assert(legacyVisible.includes("POST PUBLISHED"), "legacy: eyebrow is exact");
  assert(headingText(legacy().html) === "Your post is live on Instagram.", "legacy: h1 is exact");
  assert(!/class="email-serif"/i.test(legacy().html), "legacy: no serif aside");

  const failedEmail = failed();
  const failedVisible = visibleText(failedEmail.html);
  assert(failedVisible.includes("NEEDS ATTENTION"), "failed: eyebrow is exact");
  assert(
    headingText(failedEmail.html) === "We couldn't publish your LinkedIn post.",
    "failed: h1 is exact",
  );
  assert(failedVisible.includes("Let's get it back on track."), "failed: serif is exact");
  assert(
    ctaAnchors(failedEmail.html)[0]?.text === "Review in your dashboard",
    "failed: CTA is exact",
  );
  assert(!failedVisible.includes("ACTION REQUIRED"), "failed: the duplicate alarm pill is gone");
  assert(
    failedVisible.indexOf("WHAT TO DO NEXT") >= 0 &&
      failedVisible.indexOf("WHAT TO DO NEXT") < failedVisible.indexOf("WHAT HAPPENED"),
    "failed: WHAT TO DO NEXT appears before WHAT HAPPENED",
  );

  const cancelledVisible = visibleText(cancelled().html);
  assert(cancelledVisible.includes("SCHEDULE CANCELLED"), "cancelled: eyebrow is exact");
  assert(
    headingText(cancelled().html) === "Your scheduled X post was cancelled.",
    "cancelled: h1 is exact",
  );
  assert(cancelledVisible.includes("Nothing was published."), "cancelled: serif is exact");
  assert(
    ctaAnchors(cancelled().html)[0]?.text === "Open your dashboard",
    "cancelled: CTA is exact",
  );

  /* ---------------------------------------------------------------------- */
  console.log("\nSuite 13: Rendering is pure");

  const templateDir = path.join(process.cwd(), "lib", "email", "templates");
  const templateSources = fs
    .readdirSync(templateDir)
    .filter((file) => file.endsWith(".ts"))
    .map((file) => stripComments(fs.readFileSync(path.join(templateDir, file), "utf-8")))
    .join("\n");
  assert(
    !/\bfetch\s*\(/.test(templateSources),
    "templates never call fetch() (no network)",
  );
  assert(
    !/sendNotification|emailService/.test(templateSources),
    "templates never reach the notification service or a provider",
  );

  console.log("\n========================================================");
  console.log(`Results: ${passed} passed, ${failureCount} failed`);
  console.log("========================================================\n");

  if (failureCount > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Test runner threw an unexpected error:", err);
  process.exit(1);
});
