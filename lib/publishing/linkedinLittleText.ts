export const LINKEDIN_CHAR_LIMIT = 3000;

export const UNICODE_EMPHASIS_ACCESSIBILITY_NOTE =
  "Optional Unicode bold converts ASCII letters and digits to Mathematical Sans-Serif Bold characters. Keep disabled by default for maximum screen-reader accessibility.";

export interface FormatLinkedInLittleTextOptions {
  /** Opt-in only (default: false). Converts `**phrase**` spans to Unicode bold, never altering URLs or technical identifiers. */
  highlightImportantText?: boolean;
  /** Default: true. Converts `#tag` into LinkedIn Little Text `{hashtag|\#|tag}` annotations. */
  includeHashtags?: boolean;
}

export interface LinkedInFormattedResult {
  /** Unmodified canonical input text (preserves approval sha256 hash integrity). */
  canonicalText: string;
  /** Exact Little Text `commentary` string for LinkedIn POST /rest/posts. */
  commentary: string;
  /** Accurate human-readable preview of what LinkedIn renders on screen. */
  previewText: string;
  /** Hashtags detected in order (without `#`). */
  hashtags: string[];
  canonicalLength: number;
  commentaryLength: number;
  exceedsLimit: boolean;
}

const RESERVED_LITTLE_TEXT_CHARS = new Set([
  "\\",
  "|",
  "{",
  "}",
  "@",
  "[",
  "]",
  "(",
  ")",
  "<",
  ">",
  "#",
  "*",
  "_",
  "~",
]);

const PROTECTED_TOKEN_REGEX =
  /(\{hashtag\|\\#\|[A-Za-z][A-Za-z0-9_]{0,49}\}|\{hashtag\|\\#[A-Za-z][A-Za-z0-9_]{0,49}\|[A-Za-z][A-Za-z0-9_]{0,49}\}|\{hashtag\|\\#[A-Za-z][A-Za-z0-9_]{0,49}\}|@\[[^\]]+\]\(urn:li:(?:person|organization):[A-Za-z0-9_-]+\)|https?:\/\/[^\s<>"'`]+|www\.[^\s<>"'`]+)/g;

const HASHTAG_TOKEN_REGEX =
  /(^|[\s\n\r(\[—–-])#([A-Za-z][A-Za-z0-9_]{0,49})(?=$|[\s\n\r.,!?;:)\]—–-])/g;

function splitTrailingUrlPunctuation(url: string): { cleanUrl: string; trailing: string } {
  let clean = url;
  let trailing = "";
  while (clean.length > 0) {
    const last = clean[clean.length - 1];
    if (last === "." || last === "," || last === "!" || last === "?" || last === ":" || last === ";") {
      trailing = last + trailing;
      clean = clean.slice(0, -1);
    } else if (last === ")") {
      const openCount = (clean.match(/\(/g) ?? []).length;
      const closeCount = (clean.match(/\)/g) ?? []).length;
      if (closeCount > openCount) {
        trailing = last + trailing;
        clean = clean.slice(0, -1);
      } else {
        break;
      }
    } else {
      break;
    }
  }
  return { cleanUrl: clean, trailing };
}

function isTechnicalIdentifierToken(token: string): boolean {
  if (/^(https?:\/\/|www\.|urn:li:|[@#])/i.test(token)) return true;
  if (/[_/:\\]|->|::/.test(token)) return true;
  if (/^[A-Z0-9_]{2,}$/.test(token) && token.includes("_")) return true;
  if (/^v?\d+\.\d+(?:\.\d+)?/.test(token)) return true;
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(token)) return true;
  return false;
}

function toUnicodeSansBoldChar(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 65 && code <= 90) {
    return String.fromCodePoint(0x1d5d4 + (code - 65)); // A-Z
  }
  if (code >= 97 && code <= 122) {
    return String.fromCodePoint(0x1d5ee + (code - 97)); // a-z
  }
  if (code >= 48 && code <= 57) {
    return String.fromCodePoint(0x1d7ec + (code - 48)); // 0-9
  }
  return ch;
}

/**
 * Convert explicit `**phrase**` emphasis to Unicode Sans-Serif Bold when opted in,
 * while never altering technical identifiers, URLs, mentions, hashtags, or code.
 */
export function applyAccessibleUnicodeEmphasis(text: string): string {
  if (!text) return "";
  return text.replace(/\*\*([^*\n]+?)\*\*/g, (_match, inner: string) => {
    const parts = inner.split(/(\s+)/);
    return parts
      .map((part) => {
        if (!part || /^\s+$/.test(part) || isTechnicalIdentifierToken(part)) {
          return part;
        }
        return Array.from(part).map(toUnicodeSansBoldChar).join("");
      })
      .join("");
  });
}

function escapeLittleTextSegment(segment: string): string {
  let out = "";
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (ch === "\\" && i + 1 < segment.length && RESERVED_LITTLE_TEXT_CHARS.has(segment[i + 1])) {
      // Preserve existing valid Little Text escape without double-escaping.
      out += ch + segment[i + 1];
      i++;
      continue;
    }
    if (RESERVED_LITTLE_TEXT_CHARS.has(ch)) {
      out += "\\" + ch;
    } else {
      out += ch;
    }
  }
  return out;
}

function unescapeLittleTextForPreview(commentary: string): string {
  // Render {hashtag|\#|Tag} -> #Tag and @[Name](urn:li:...) -> @Name
  let preview = commentary.replace(
    /\{hashtag\|\\#\|([A-Za-z][A-Za-z0-9_]{0,49})\}/g,
    "#$1",
  );
  // Fallback: legacy malformed {hashtag|\#Tag} and {hashtag|\#Tag|Tag} forms -> #Tag
  preview = preview.replace(
    /\{hashtag\|\\#[A-Za-z][A-Za-z0-9_]{0,49}\|([A-Za-z][A-Za-z0-9_]{0,49})\}/g,
    "#$1",
  );
  preview = preview.replace(
    /\{hashtag\|\\#([A-Za-z][A-Za-z0-9_]{0,49})\}/g,
    "#$1",
  );
  preview = preview.replace(
    /@\[([^\]]+)\]\(urn:li:(?:person|organization):[A-Za-z0-9_-]+\)/g,
    "@$1",
  );
  // Unescape backslash-escaped reserved characters
  let out = "";
  for (let i = 0; i < preview.length; i++) {
    if (
      preview[i] === "\\" &&
      i + 1 < preview.length &&
      RESERVED_LITTLE_TEXT_CHARS.has(preview[i + 1])
    ) {
      out += preview[i + 1];
      i++;
    } else {
      out += preview[i];
    }
  }
  return out;
}

/**
 * Format canonical post text into LinkedIn Posts API Little Text `commentary`
 * and an accurate UI `previewText`, preserving `canonicalText` untouched for
 * approval sha256 hash integrity.
 */
export function formatLinkedInLittleText(
  text: string,
  options: FormatLinkedInLittleTextOptions = {},
): LinkedInFormattedResult {
  const canonicalText = text ?? "";
  const highlightImportantText = options.highlightImportantText === true;
  const includeHashtags = options.includeHashtags !== false;
  const hashtags: string[] = [];

  // Process protected tokens (URLs, existing Little Text hashtags, mentions)
  // separately from plain prose so URLs and existing tokens are never corrupted
  // or double-escaped.
  let commentary = "";
  let lastIndex = 0;
  PROTECTED_TOKEN_REGEX.lastIndex = 0;

  const processProseChunk = (chunk: string): string => {
    if (!chunk) return "";

    // Handle **emphasis** spans in prose: either convert to opt-in Unicode bold
    // or strip paired ** markers so raw Markdown never leaks to LinkedIn.
    const emphasized = highlightImportantText
      ? applyAccessibleUnicodeEmphasis(chunk)
      : chunk.replace(/\*\*([^*\n]+?)\*\*/g, "$1");

    if (!includeHashtags) {
      return escapeLittleTextSegment(emphasized);
    }

    let result = "";
    let chunkCursor = 0;
    HASHTAG_TOKEN_REGEX.lastIndex = 0;
    let hMatch: RegExpExecArray | null;
    while ((hMatch = HASHTAG_TOKEN_REGEX.exec(emphasized)) !== null) {
      const prefix = hMatch[1];
      const tag = hMatch[2];
      const matchStart = hMatch.index;
      const before = emphasized.slice(chunkCursor, matchStart);
      result += escapeLittleTextSegment(before);
      result += escapeLittleTextSegment(prefix);
      result += `{hashtag|\\#|${tag}}`;
      hashtags.push(tag);
      chunkCursor = matchStart + hMatch[0].length;
    }
    result += escapeLittleTextSegment(emphasized.slice(chunkCursor));
    return result;
  };

  let match: RegExpExecArray | null;
  while ((match = PROTECTED_TOKEN_REGEX.exec(canonicalText)) !== null) {
    const tokenStart = match.index;
    const rawToken = match[0];
    commentary += processProseChunk(canonicalText.slice(lastIndex, tokenStart));

    if (rawToken.startsWith("{hashtag|\\#")) {
      // Correct form {hashtag|\#|Tag}; legacy {hashtag|\#Tag} and
      // {hashtag|\#Tag|Tag} normalize to the correct canonical template.
      const tagMatch = rawToken.match(
        /^\{hashtag\|\\#(?:\|([A-Za-z][A-Za-z0-9_]{0,49})|[A-Za-z][A-Za-z0-9_]{0,49}\|([A-Za-z][A-Za-z0-9_]{0,49})|([A-Za-z][A-Za-z0-9_]{0,49}))\}$/,
      );
      const tag = tagMatch?.[1] ?? tagMatch?.[2] ?? tagMatch?.[3];
      if (tag) {
        hashtags.push(tag);
        commentary += `{hashtag|\\#|${tag}}`;
      } else {
        commentary += rawToken;
      }
    } else if (rawToken.startsWith("@[")) {
      commentary += rawToken;
    } else {
      const { cleanUrl, trailing } = splitTrailingUrlPunctuation(rawToken);
      commentary += cleanUrl;
      if (trailing) {
        commentary += escapeLittleTextSegment(trailing);
      }
    }

    lastIndex = tokenStart + rawToken.length;
  }

  commentary += processProseChunk(canonicalText.slice(lastIndex));

  const previewText = unescapeLittleTextForPreview(commentary);
  return {
    canonicalText,
    commentary,
    previewText,
    hashtags,
    canonicalLength: canonicalText.length,
    commentaryLength: commentary.length,
    exceedsLimit: commentary.length > LINKEDIN_CHAR_LIMIT,
  };
}

/**
 * UI preview helper returning exact LinkedIn Little Text commentary, rendered
 * preview text, character count, and limit status without mutating canonical text.
 */
export function buildLinkedInPreview(
  text: string,
  options: FormatLinkedInLittleTextOptions = {},
): LinkedInFormattedResult {
  return formatLinkedInLittleText(text, options);
}
