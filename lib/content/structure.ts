/**
 * Structural diversity analysis (Angle Experiment v1, §8).
 *
 * Detects whether generated posts are converging on a rigid template
 * ("SOCIQ voice" becoming formula). Pure measurement — no production
 * behavior. Shared by the writer benchmark (live) and offline analysis of
 * stored posts, so both paths report identical shapes.
 */
export type OpeningForm =
  | "question"
  | "stat"
  | "story"
  | "contrarian"
  | "announcement"
  | "quote"
  | "other";

export type ClosingType =
  | "question"
  | "cta"
  | "takeaway"
  | "hashtags-only"
  | "statement"
  | "other";

export interface StructureFeatures {
  chars: number;
  paragraphs: number;
  sentences: number;
  wordsPerSentenceMean: number;
  bullets: number;
  bulletUsage: boolean;
  questionMarks: number;
  rhetoricalQuestions: number;
  /** §3 telemetry: does the post END on a question? */
  questionEnding: boolean;
  ctaCount: number;
  /** §3 telemetry: is a call-to-action present anywhere in the post? */
  ctaPresent: boolean;
  /** §3 telemetry: how the post ends, independent of questionEnding. */
  closingType: ClosingType;
  hashtags: number;
  openingForm: OpeningForm;
  firstLine: string;
  lastLine: string;
}

const CTA_PATTERNS = [
  /\bcomment\b/i, /\bshare\b/i, /\brepost\b/i, /\bfollow\b/i,
  /\bsubscribe\b/i, /\bDM\b/, /\blink in\b/i, /\bcheck out\b/i,
  /\bread more\b/i, /\bsign up\b/i, /\btry it\b/i, /\bdrop\b.*\bcomment\b/i,
  /\bthoughts\?/i, /\bagree\?/i,
];

const CONTRARIAN_OPEN = /^(unpopular opinion|hot take|controversial|myth|everyone|nobody|stop |forget |nobody talks|the (common|popular) (take|advice|wisdom)|actually|wrong about)/i;
const ANNOUNCE_OPEN = /^(excited|thrilled|honored|humbled|big news|announc|launch|introducing|we (just |recently )?(shipped|launched|released)|today (we|i))/i;

function nonEmptyLines(text: string): string[] {
  return (text || "").split("\n").map((l) => l.trim()).filter(Boolean);
}

function sentencesOf(text: string): string[] {
  return (text || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function classifyOpening(firstLine: string): OpeningForm {  const t = (firstLine || "").trim();
  if (!t) return "other";
  if (/^["“]/.test(t)) return "quote";
  if (/\?\s*$/.test(t)) return "question";
  if (/^[$\d]/.test(t) || /^\d[\d,.]*\s?(%|x\b|ms\b|hrs?\b|days?\b)/i.test(t)) return "stat";
  if (/^(i|we|my|when i|last |in \d{4}|two |three |after )/i.test(t)) return "story";
  if (CONTRARIAN_OPEN.test(t)) return "contrarian";
  if (ANNOUNCE_OPEN.test(t)) return "announcement";
  return "other";
}

/**
 * How the post ends. A question is ONE valid ending among several: the
 * writer prompt no longer mandates a discussion prompt, so this is telemetry
 * for measuring whether closings actually vary, not a target to satisfy.
 */
export function classifyConclusion(lastLine: string): ClosingType {
  const t = (lastLine || "").trim();
  if (!t) return "other";
  if (/^(#[\p{L}\p{N}_]+\s*)+$/u.test(t)) return "hashtags-only";
  if (/\?\s*(#[\p{L}\p{N}_]+\s*)*$/u.test(t)) return "question";
  if (CTA_PATTERNS.some((re) => re.test(t))) return "cta";
  if (/(my read|my take|takeaway|bottom line|the lesson|the point|in short|net:)/i.test(t)) return "takeaway";
  // A declarative, substantive last line — the "conclusion / observation /
  // memorable statement" close the prompt now explicitly allows.
  if (/[.!]$/.test(t) && t.split(/\s+/).length >= 4) return "statement";
  return "other";
}

export function analyzeStructure(text: string): StructureFeatures {
  const lines = nonEmptyLines(text);
  const firstLine = lines[0] || "";
  const lastLine = lines.length > 1 ? lines[lines.length - 1] : "";
  const paragraphs = (text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).length;
  const sentences = sentencesOf(text);
  const wordsPer = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  const bullets = lines.filter((l) => /^(\d+[.)]|[-•*])\s+/.test(l)).length;
  const questionMarks = (text.match(/\?/g) || []).length;
  // Rhetorical questions: interrogatives beyond the closing line.
  const bodyQuestions = sentences.filter((s) => /\?\s*$/.test(s)).length;
  const questionEnding = /\?\s*(#[\p{L}\p{N}_]+\s*)*$/u.test((text || "").trim());
  const rhetoricalQuestions = Math.max(0, bodyQuestions - (questionEnding ? 1 : 0));
  let ctaCount = 0;
  for (const re of CTA_PATTERNS) {
    const m = text.match(new RegExp(re.source, re.flags.includes("i") ? "gi" : "g"));
    if (m) ctaCount += m.length;
  }
  return {
    chars: (text || "").length,
    paragraphs,
    sentences: sentences.length,
    wordsPerSentenceMean: wordsPer.length
      ? Math.round((wordsPer.reduce((a, b) => a + b, 0) / wordsPer.length) * 10) / 10
      : 0,
    bullets,
    bulletUsage: bullets > 0,
    questionMarks,
    rhetoricalQuestions,
    questionEnding,
    ctaCount,
    ctaPresent: ctaCount > 0,
    hashtags: (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length,
    openingForm: classifyOpening(firstLine),
    closingType: lines.length > 1 ? classifyConclusion(lastLine) : "other",
    firstLine: firstLine.slice(0, 120),
    lastLine: lastLine.slice(0, 120),
  };
}

export interface StructureSummary {
  n: number;
  questionEndingRate: number;
  ctaRate: number;
  bulletRate: number;
  rhetoricalQuestionRate: number;
  openingForms: Record<string, number>;
  closingTypes: Record<string, number>;
  paragraphs: { p50: number; p95: number; mean: number };
  sentencesPerPost: { p50: number; p95: number; mean: number };
  wordsPerSentence: { p50: number; p95: number; mean: number };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1))];
}

function dist(values: number[]): { p50: number; p95: number; mean: number } {
  const s = [...values].sort((a, b) => a - b);
  const mean = s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10 : 0;
  return { p50: percentile(s, 50), p95: percentile(s, 95), mean };
}

export function summarizeStructures(features: StructureFeatures[]): StructureSummary {
  const n = features.length;
  const count = (f: (x: StructureFeatures) => boolean): number =>
    n ? features.filter(f).length / n : 0;
  const openingForms: Record<string, number> = {};
  const closingTypes: Record<string, number> = {};
  for (const f of features) {
    openingForms[f.openingForm] = (openingForms[f.openingForm] || 0) + 1;
    closingTypes[f.closingType] = (closingTypes[f.closingType] || 0) + 1;
  }
  return {
    n,
    questionEndingRate: Math.round(count((f) => f.questionEnding) * 100) / 100,
    ctaRate: Math.round(count((f) => f.ctaPresent) * 100) / 100,
    bulletRate: Math.round(count((f) => f.bulletUsage) * 100) / 100,
    rhetoricalQuestionRate: Math.round(count((f) => f.rhetoricalQuestions > 0) * 100) / 100,
    openingForms,
    closingTypes,
    paragraphs: dist(features.map((f) => f.paragraphs)),
    sentencesPerPost: dist(features.map((f) => f.sentences)),
    wordsPerSentence: dist(features.map((f) => f.wordsPerSentenceMean)),
  };
}
