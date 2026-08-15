import { createHash } from "crypto";

export function canonicalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    const tracking = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref", "fbclid", "gclid"];
    tracking.forEach((p) => u.searchParams.delete(p));
    u.hash = "";
    let path = u.pathname.replace(/\/+$/, "");
    if (!path) path = "/";
    return `${u.protocol}//${u.host}${path}${u.search}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase().replace(/\/+$/, "");
  }
}

export function generateUrlHash(url: string): string {
  return createHash("sha256").update(canonicalizeUrl(url)).digest("hex");
}

export function generateTitleHash(title: string): string {
  const norm = (title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
  return createHash("sha256").update(norm).digest("hex");
}

function tokenize(text: string): Set<string> {
  return new Set(
    (text ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

// Word-level Jaccard overlap. Returns 0..1.
export function calculateTitleSimilarity(t1: string, t2: string): number {
  const a = tokenize(t1);
  const b = tokenize(t2);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const tok of a) if (b.has(tok)) intersection++;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export const TITLE_SIMILARITY_THRESHOLD = 0.75;
