/**
 * Bounded research evidence (Quality Engine v2).
 *
 * Compacts any research/source text into a small, structured evidence object
 * the writer must ground on. Never passes giant dumps to the writer.
 */
import type { ISourceContext } from "@/lib/types";

export interface Evidence {
  keyFacts: string[];
  importantClaims: string[];
  source?: { title?: string; url?: string };
  uncertainty: string[];
  usefulExamples: string[];
  caveats: string[];
}

const MAX_ITEM_CHARS = 220;

function truncateItem(s: string): string {
  const t = (s || "").replace(/\s+/g, " ").trim();
  return t.length > MAX_ITEM_CHARS ? `${t.slice(0, MAX_ITEM_CHARS - 1)}…` : t;
}

function sentences(text: string): string[] {
  return (text || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24 && s.length <= 400);
}

const CLAIM_VERBS = ["shows", "proves", "improves", "reduces", "enables", "requires", "means", "demonstrates", "achieves", "cuts", "doubles", "halves"];
const HEDGE_WORDS = ["may", "might", "could", "depends", "limitation", "however", "caveat", "unclear", "unknown", "trade-off", "tradeoff", "preliminary", "unverified", "suggests", "appears"];
const EXAMPLE_MARKERS = ["for example", "e.g.", "such as", "like ", "instance", "```", "config", "command"];

function includesAny(haystack: string, needles: string[]): boolean {
  const lower = haystack.toLowerCase();
  return needles.some((n) => lower.includes(n));
}

/**
 * Build a bounded evidence object from source context. Caps keep the writer
 * prompt small and force FACT vs INTERPRETATION discipline downstream.
 */
export function buildEvidence(
  sourceContext?: ISourceContext | null,
  idea?: string,
): Evidence {
  const text = (sourceContext?.text || "").trim();
  const out: Evidence = {
    keyFacts: [],
    importantClaims: [],
    source: undefined,
    uncertainty: [],
    usefulExamples: [],
    caveats: [],
  };
  if (sourceContext?.title || sourceContext?.url) {
    out.source = { title: sourceContext.title, url: sourceContext.url };
  }
  if (!text && !idea) return out;

  const seen = new Set<string>();
  const take = (bucket: string[], s: string, cap: number): void => {
    const key = s.toLowerCase().slice(0, 60);
    if (seen.has(key) || bucket.length >= cap) return;
    seen.add(key);
    bucket.push(truncateItem(s));
  };

  for (const s of sentences(text)) {
    if (/\d/.test(s)) take(out.keyFacts, s, 5);
    else if (includesAny(s, CLAIM_VERBS)) take(out.importantClaims, s, 3);
    else if (includesAny(s, EXAMPLE_MARKERS)) take(out.usefulExamples, s, 3);
    else if (includesAny(s, HEDGE_WORDS)) take(out.uncertainty, s, 3);
  }
  // Caveats are the cautionary subset of uncertainty + explicit warnings.
  for (const s of sentences(text)) {
    if (out.caveats.length >= 3) break;
    if (includesAny(s, ["limitation", "caveat", "however", "trade-off", "tradeoff", "not ", "fails", "risk", "warning"])) {
      take(out.caveats, s, 3);
    }
  }
  return out;
}

/** Compact, prompt-ready rendering of the evidence object. */
export function formatEvidenceForPrompt(ev: Evidence): string {
  const lines: string[] = [];
  if (ev.source?.title || ev.source?.url) {
    lines.push(`Source: ${[ev.source.title, ev.source.url].filter(Boolean).join(" — ")}`);
  }
  const section = (label: string, items: string[]) => {
    if (items.length === 0) return;
    lines.push(`${label}:`);
    items.forEach((it, i) => lines.push(`  ${i + 1}. ${it}`));
  };
  section("Key facts (treat as FACT)", ev.keyFacts);
  section("Important claims (verify before repeating)", ev.importantClaims);
  section("Useful examples", ev.usefulExamples);
  section("Uncertainty (do not present as fact)", ev.uncertainty);
  section("Caveats (state plainly where relevant)", ev.caveats);
  return lines.length > 0 ? lines.join("\n") : "(no research attached — ground only on the idea and verified stories)";
}

/** Total fact budget available to the writer (for scoring + eval). */
export function evidenceFactCount(ev: Evidence): number {
  return ev.keyFacts.length + ev.importantClaims.length + ev.usefulExamples.length;
}
