import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

export type ExtractionMethod = "readability" | "striphtml" | "snippet";

export interface ExtractionResult {
  text: string;
  codeSnippets: string[];
  method: ExtractionMethod;
  fallbackReason?: "non-html" | "too-large" | "readability-null" | "readability-too-short" | "parse-error";
  charCount: number;
}

const MAX_HTML_BYTES = 1_000_000;
const MIN_READABILITY_CHARS = 200;

function stripDangerous(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<template[\s\S]*?<\/template>/gi, " ")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<object[\s\S]*?<\/object>/gi, " ")
    .replace(/<embed[^>]*>/gi, " ")
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son\w+\s*=\s*'[^']*'/gi, "");
}

function stripHtmlFallback(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function extractCodeSnippetsFromHtml(html: string): string[] {
  const out: string[] = [];
  const fenced = html.match(/```(?:[a-z]+)?\n([\s\S]*?)```/g) ?? [];
  for (const block of fenced) {
    const cleaned = block.replace(/```(?:[a-z]+)?\n/, "").replace(/```$/, "").trim();
    if (cleaned && !out.includes(cleaned)) out.push(cleaned.slice(0, 600));
    if (out.length >= 5) break;
  }
  const preMatches = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/gi) ?? [];
  for (const pre of preMatches) {
    const text = pre.replace(/<[^>]+>/g, "").trim();
    if (text && !out.includes(text)) out.push(text.slice(0, 600));
    if (out.length >= 5) break;
  }
  return out;
}

export function extractMainContent(
  html: string,
  options?: { url?: string; maxChars?: number; minReadabilityChars?: number },
): ExtractionResult {
  const minChars = options?.minReadabilityChars ?? MIN_READABILITY_CHARS;

  if (!html || typeof html !== "string") {
    return { text: "", codeSnippets: [], method: "striphtml", fallbackReason: "non-html", charCount: 0 };
  }
  if (html.length > MAX_HTML_BYTES) {
    const fallback = stripHtmlFallback(html.slice(0, MAX_HTML_BYTES));
    return {
      text: fallback,
      codeSnippets: extractCodeSnippetsFromHtml(html),
      method: "striphtml",
      fallbackReason: "too-large",
      charCount: fallback.length,
    };
  }

  const cleaned = stripDangerous(html);

  let parsedText = "";
  let parsedHtml = "";
  try {
    const { document } = parseHTML(cleaned);
    // Readability mutates the document; clone via re-parse of cleaned is fine.
    const article = new Readability(document, { charThreshold: 500 }).parse();
    if (!article) {
      const fb = stripHtmlFallback(cleaned);
      return {
        text: fb,
        codeSnippets: extractCodeSnippetsFromHtml(cleaned),
        method: "striphtml",
        fallbackReason: "readability-null",
        charCount: fb.length,
      };
    }
    parsedText = (article.textContent ?? "").replace(/\s+/g, " ").trim();
    parsedHtml = article.content ?? "";
    if (parsedText.length < minChars) {
      const fb = stripHtmlFallback(cleaned);
      return {
        text: fb,
        codeSnippets: extractCodeSnippetsFromHtml(cleaned),
        method: "striphtml",
        fallbackReason: "readability-too-short",
        charCount: fb.length,
      };
    }
  } catch {
    const fb = stripHtmlFallback(cleaned);
    return {
      text: fb,
      codeSnippets: extractCodeSnippetsFromHtml(cleaned),
      method: "striphtml",
      fallbackReason: "parse-error",
      charCount: fb.length,
    };
  }

  const codeSnippets = extractCodeSnippetsFromHtml(parsedHtml || cleaned);
  return {
    text: parsedText,
    codeSnippets,
    method: "readability",
    charCount: parsedText.length,
  };
}