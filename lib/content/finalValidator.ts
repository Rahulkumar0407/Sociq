/**
 * Final publishability validator (Provider Resilience V2, P0-1 / P0-2).
 *
 * Runs on the ACTUAL FINAL TEXT after generation and after any permitted
 * rewrite, identically for every provider (Gemini, Groq, Mistral — no
 * provider-specific bar). It is a backstop, not a replacement: the quality
 * gate still runs first and still owns the rewrite decision. This validator
 * answers one question: may this exact text become publishable content?
 *
 * Outcomes:
 * - accepted: text (possibly after bounded deterministic repair) may publish.
 * - blocked:  text must NOT silently become publishable. The caller persists
 *             a review-required result; nothing is auto-published.
 *
 * Bounded repairs only (strip bracket tags, unfold markdown links, strip
 * emphasis markers, trim excessive trailing hashtags, drop orphan filler
 * lines). No LLM calls, no cross-provider cascade, no loops: one repair
 * pass, then re-scan, then a verdict.
 *
 * URL provenance: a URL is accepted only when traceable to an allowed
 * source (the research source URL's host, the user's own idea text, the
 * bounded evidence facts, verified stories, or explicitly supplied user
 * URLs). Reserved/example domains are never real references.
 */

export type FinalValidationSeverity = "low" | "medium" | "high";

export interface FinalValidationIssue {
  code: string;
  severity: FinalValidationSeverity;
  /** True when the verdict is "blocked" because of this issue. */
  blocking: boolean;
  /** True when a deterministic repair resolved this occurrence. */
  repaired: boolean;
  message: string;
}

export interface FinalValidationInput {
  text: string;
  /**
   * Platform this text is intended for. Shared factual/provenance checks are
   * platform-independent; platform-specific length/format rules are applied by
   * the caller using resolveContentTargets. An unknown or unsupported platform
   * fails closed here so a validation result can never be minted for a platform
   * SOCIQ does not recognise.
   */
  platform?: string;
  /** The user's own idea text — URLs and facts originating here are trusted. */
  idea?: string;
  /** Bounded evidence facts the writer was told to ground on. */
  evidenceFacts?: string[];
  /** Verified stories the writer was allowed to reference. */
  stories?: Array<{ title: string; detail: string; metrics?: string; category: string; url?: string }>;
  /** Research source URL the writer was given (host is trusted). */
  sourceUrl?: string;
  /** Additional URLs the user explicitly supplied (trusted verbatim). */
  userUrls?: string[];
}

export interface FinalValidationResult {
  /** Final text after any bounded repair (=== input when untouched). */
  text: string;
  accepted: boolean;
  repaired: boolean;
  blocked: boolean;
  issues: FinalValidationIssue[];
}

/* ------------------------------------------------------------------ */
/* 1. Provenance labels: internal metadata must never reach the reader  */
/* ------------------------------------------------------------------ */

/** `[FACT]`-style bracket tags: never prose, always safe to strip. */
const BRACKET_TAG_RE = /\[(?:FACT|OPINION|INTERPRETATION|CLAIM|EVIDENCE|RESEARCH|STORY|USER|FACTS)\]/gi;

/** Bare internal labels embedded in prose: ambiguous to strip -> block. */
const BARE_LABEL_RE =
  /(^|[\s(•\-*])(STORY_BANK|RESEARCH_BACKED|USER_PROVIDED|INTERPRETATION|Research[-‑]backed|research[-‑]backed)($|[\s).:,])|^ *(Interpretation|Opinion) *:/m;

/* ------------------------------------------------------------------ */
/* 2. URL provenance                                                   */
/* ------------------------------------------------------------------ */

/** RFC 2606 reserved + loopback: never a real citation. */
const RESERVED_HOST_RE =
  /(^|\.)(example\.com|example\.org|example\.net|example\.edu|test|invalid|localhost|127\.0\.0\.1)$/i;

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Raw URL-ish tokens, including bare `example.com/path` without scheme. */
function extractUrlTokens(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/https?:\/\/[^\s)>\]"']+/gi)) {
    out.add(m[0].replace(/[.,;:!?]+$/g, ""));
  }
  // Bare reserved-domain references without a scheme are still citations.
  for (const m of text.matchAll(/(?<![\w@/-])(?:example\.(?:com|org|net|edu))[^\s)>\]"']*/gi)) {
    out.add(m[0].replace(/[.,;:!?]+$/g, ""));
  }
  return [...out];
}

function normalizeUrl(u: string): string {
  const withScheme = /^https?:\/\//i.test(u) ? u : `https://${u}`;
  try {
    const parsed = new URL(withScheme);
    return `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, "") || "/"}`;
  } catch {
    return u.toLowerCase();
  }
}

/* ------------------------------------------------------------------ */
/* 3. Markdown that breaks in a plain-text LinkedIn post                */
/* ------------------------------------------------------------------ */

const CODE_FENCE_RE = /```/;
const MARKDOWN_LINK_RE = /\[([^\]\n]+)\]\((https?:[^)\s]+)\)/;
const MALFORMED_LINK_RE = /\[[^\]\n]+\]\([^)]*$/m;
const EMPHASIS_RE = /\*\*([^*\n]+)\*\*/g;
const ITALIC_RE = /(?<![*\w])\*([^*\n]+)\*(?![*\w])/g;
const HEADING_RE = /^#{1,6}\s+/gm;
const TABLE_ROW_RE = /^\s*\|.*\|\s*$/m;
const IMAGE_RE = /!\[[^\]]*\]\([^)]*\)/;

/* ------------------------------------------------------------------ */
/* 4. Filler CTA + hashtag-only endings                                 */
/* ------------------------------------------------------------------ */

const FILLER_CTA_RE =
  /(you may see|and watch (?:your )?\w+ (?:climb|improve|disappear)|let the data confirm|watch your \w+ climb|start measuring them today|try this quick win)/i;

function nonEmptyLines(text: string): string[] {
  return (text || "").split("\n").map((l) => l.trim()).filter(Boolean);
}

function hashtagsIn(line: string): string[] {
  return line.match(/#[\p{L}\p{N}_]+/gu) || [];
}

/* ------------------------------------------------------------------ */
/* 5. Orphan trailing label: a dangling topic word, never content       */
/* ------------------------------------------------------------------ */

function isOrphanTrailingLine(last: string): boolean {
  return (
    last.length > 0 &&
    last.length <= 28 &&
    !/[.!?]/.test(last) &&
    !/^#/u.test(last) &&
    !/^[•\-*\d]/u.test(last) &&
    !/^https?:\/\//i.test(last)
  );
}

/* ------------------------------------------------------------------ */
/* 6. Leaked model JSON envelope (mirrors the quality-gate check)       */
/* ------------------------------------------------------------------ */

function looksLikeJsonEnvelope(text: string): boolean {
  let t = (text || "").trim();
  const fenced = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) t = fenced[1].trim();
  if (!t.startsWith("{")) return false;
  if (!/"(canonical|variants|characterCount)"\s*:/.test(t.slice(0, 2000))) return false;
  try {
    const parsed = JSON.parse(t) as { canonical?: unknown; variants?: unknown };
    return !!parsed && typeof parsed === "object" && "canonical" in parsed && "variants" in parsed;
  } catch {
    return /^\{\s*"canonical"\s*:/.test(t);
  }
}

/**
 * Provider-neutral final acceptance check with one bounded repair pass.
 * Deterministic. No I/O, no LLM, no provider knowledge.
 */
export function validateFinalPost(input: FinalValidationInput): FinalValidationResult {
  const issues: FinalValidationIssue[] = [];
  let text = (input.text || "").trim();
  let repaired = false;
  const push = (issue: FinalValidationIssue): void => {
    issues.push(issue);
  };

  // Fail closed on an unknown/unsupported platform: a validation result must
  // never be minted for a platform SOCIQ does not recognise. Known-but-disabled
  // platforms still receive the shared factual/provenance checks so the contract
  // is ready when they are explicitly re-enabled.
  const ALLOWED_PLATFORMS = new Set([
    "linkedin",
    "x",
    "instagram",
    "facebook",
    "threads",
    "generic",
  ]);
  const platform = (input.platform || "linkedin").toLowerCase().trim();
  if (!ALLOWED_PLATFORMS.has(platform)) {
    push({
      code: "unsupported-platform",
      severity: "high",
      blocking: true,
      repaired: false,
      message: `Final validation is not available for platform '${input.platform}'. Failing closed.`,
    });
    return { text, accepted: false, repaired: false, blocked: true, issues };
  }

  if (!text) {
    push({
      code: "empty-text",
      severity: "high",
      blocking: true,
      repaired: false,
      message: "Final text is empty; nothing publishable was produced.",
    });
    return { text: "", accepted: false, repaired: false, blocked: true, issues };
  }

  if (looksLikeJsonEnvelope(text)) {
    push({
      code: "json-envelope",
      severity: "high",
      blocking: true,
      repaired: false,
      message: "Final text is a model JSON envelope, not post prose.",
    });
    return { text, accepted: false, repaired: false, blocked: true, issues };
  }

  /* ---- Repair pass (bounded, deterministic, order matters) ---- */

  // (a) Bracket provenance tags are never prose: strip them.
  if (BRACKET_TAG_RE.test(text)) {
    BRACKET_TAG_RE.lastIndex = 0;
    text = text.replace(BRACKET_TAG_RE, "").replace(/[ \t]{2,}/g, " ").trim();
    repaired = true;
    push({
      code: "leaked-provenance-tag",
      severity: "high",
      blocking: false,
      repaired: true,
      message: "Stripped internal bracket provenance tag(s); internal labels must stay metadata.",
    });
  }

  // (b) Markdown links: unfold to `label url` when the URL is allowed.
  // Unallowed URLs are handled by the provenance scan below (block).
  {
    const m = text.match(MARKDOWN_LINK_RE);
    if (m && urlAllowed(m[2], input)) {
      text = text.replace(MARKDOWN_LINK_RE, "$1 ($2)");
      repaired = true;
      push({
        code: "markdown-link",
        severity: "medium",
        blocking: false,
        repaired: true,
        message: "Unfolded a markdown link to plain text; LinkedIn renders brackets literally.",
      });
    }
  }

  // (c) Emphasis / heading / fence markers render literally: strip markers.
  if (EMPHASIS_RE.test(text) || ITALIC_RE.test(text) || HEADING_RE.test(text) || CODE_FENCE_RE.test(text)) {
    EMPHASIS_RE.lastIndex = 0;
    ITALIC_RE.lastIndex = 0;
    HEADING_RE.lastIndex = 0;
    text = text
      .replace(EMPHASIS_RE, "$1")
      .replace(ITALIC_RE, "$1")
      .replace(HEADING_RE, "")
      .replace(/^```.*$/gm, "")
      .trim();
    repaired = true;
    push({
      code: "stray-markdown",
      severity: "medium",
      blocking: false,
      repaired: true,
      message: "Stripped markdown markers that would render as literal characters.",
    });
  }

  // (d) Orphan trailing label: a template slot never filled — drop the line.
  {
    const lines = nonEmptyLines(text);
    if (lines.length >= 2 && isOrphanTrailingLine(lines[lines.length - 1])) {
      lines.pop();
      text = lines.join("\n").trim();
      repaired = true;
      push({
        code: "orphan-trailing-label",
        severity: "medium",
        blocking: false,
        repaired: true,
        message: "Dropped a dangling trailing label line with no sentence content.",
      });
    }
  }

  // (e) Trailing hashtag-only line: allowed (usually 3-5), trimmed when excessive (>5).
  {
    const lines = nonEmptyLines(text);
    const last = lines.length > 0 ? lines[lines.length - 1] : "";
    if (lines.length >= 2 && /^(#[\p{L}\p{N}_]+\s*)+$/u.test(last)) {
      const tags = hashtagsIn(last);
      if (tags.length > 5) {
        lines[lines.length - 1] = tags.slice(0, 5).join(" ");
        text = lines.join("\n").trim();
        repaired = true;
        push({
          code: "excessive-trailing-hashtags",
          severity: "low",
          blocking: false,
          repaired: true,
          message: `Trimmed a trailing hashtag line from ${tags.length} to 5 tags.`,
        });
      } else {
        push({
          code: "hashtag-only-ending",
          severity: "low",
          blocking: false,
          repaired: false,
          message: "Post ends on a hashtag-only line; a strong closing sentence is a complete ending.",
        });
      }
    }
  }

  /* ---- Blocking scan on the repaired text ---- */

  if (BARE_LABEL_RE.test(text)) {
    push({
      code: "leaked-provenance-label",
      severity: "high",
      blocking: true,
      repaired: false,
      message: "Post prints an internal provenance label (STORY_BANK / RESEARCH_BACKED / Interpretation:).",
    });
  }

  // URL provenance: every URL must trace to an allowed source.
  for (const token of extractUrlTokens(text)) {
    if (!urlAllowed(token, input)) {
      push({
        code: "fabricated-url",
        severity: "high",
        blocking: true,
        repaired: false,
        message: `Post cites a URL with no grounding in the idea, evidence, stories, or source (${token.slice(0, 60)}).`,
      });
      break;
    }
  }

  // Markdown links whose URL is NOT allowed are fabrication, not formatting.
  {
    const m = text.match(MARKDOWN_LINK_RE);
    if (m && !urlAllowed(m[2], input)) {
      push({
        code: "fabricated-url",
        severity: "high",
        blocking: true,
        repaired: false,
        message: "Post hides an ungrounded URL inside a markdown link.",
      });
    } else if (MALFORMED_LINK_RE.test(text) || IMAGE_RE.test(text)) {
      push({
        code: "malformed-markdown-link",
        severity: "medium",
        blocking: true,
        repaired: false,
        message: "Post contains a malformed markdown link or image that cannot be repaired safely.",
      });
    }
  }

  if (TABLE_ROW_RE.test(text)) {
    push({
      code: "markdown-table",
      severity: "medium",
      blocking: true,
      repaired: false,
      message: "Post contains a markdown table row; tables render as raw pipes on LinkedIn.",
    });
  }

  if (FILLER_CTA_RE.test(text)) {
    push({
      code: "filler-cta",
      severity: "medium",
      blocking: true,
      repaired: false,
      message: "Post ends on engagement bait with no information; it cannot be deleted safely by a machine.",
    });
  }

  const blocked = issues.some((i) => i.blocking);
  return { text, accepted: !blocked, repaired, blocked, issues };
}

/**
 * A URL is legitimate only when traceable to an allowed source. Reserved
 * domains are never legitimate references. Matching is by normalized
 * host+path against the source host, or verbatim containment in
 * user-supplied material (idea, evidence, stories, explicit user URLs) —
 * so a legitimate research URL is never removed merely for being a URL.
 */
export function urlAllowed(token: string, input: Pick<FinalValidationInput, "idea" | "evidenceFacts" | "stories" | "sourceUrl" | "userUrls">): boolean {
  const host = hostOf(token.startsWith("http") ? token : `https://${token}`);
  if (!host || RESERVED_HOST_RE.test(host)) return false;

  if (input.sourceUrl) {
    const sourceHost = hostOf(input.sourceUrl);
    if (sourceHost && host === sourceHost) return true;
  }
  const norm = normalizeUrl(token);
  const haystacks: string[] = [
    input.idea || "",
    ...(input.evidenceFacts || []),
    ...(input.stories || []).map((s) => `${s.title} ${s.detail} ${s.metrics || ""} ${s.url || ""}`),
    ...(input.userUrls || []),
  ];
  const pool = haystacks.join("\n").toLowerCase();
  if (pool.includes(token.toLowerCase()) || pool.includes(norm)) return true;
  // Host-level trust for domains the user explicitly supplied.
  for (const u of input.userUrls || []) {
    const uh = hostOf(u);
    if (uh && host === uh) return true;
  }
  return false;
}
