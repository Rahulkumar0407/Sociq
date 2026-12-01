const { parseOutput } = require("./parseOutput.js");

/**
 * Deterministic readability / publishability floor.
 * - enough words to be a post
 * - at least two paragraphs
 * - average sentence length 6–28 words
 * - no single 80+ word sentence
 *
 * Hashtag-only lines are excluded from the prose measurement.
 */
const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu;

function words(text) {
  return text.match(WORD_RE) || [];
}

module.exports = (output) => {
  const o = parseOutput(output);
  const text = o.text || "";
  if (!text.trim()) {
    return { pass: false, score: 0, reason: "empty text" };
  }

  const blocks = text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .filter((block) => !/^(#[\p{L}\p{N}_]+\s*)+$/u.test(block));
  const prose = blocks.join("\n\n").trim();

  const wordCount = words(prose).length;
  const paragraphs = blocks;
  const sentences = prose
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const sentenceWordCounts = sentences.map((s) => words(s).length).filter((n) => n > 0);
  const average =
    sentenceWordCounts.length > 0
      ? sentenceWordCounts.reduce((sum, n) => sum + n, 0) / sentenceWordCounts.length
      : 0;
  const longest = sentenceWordCounts.length > 0 ? Math.max(...sentenceWordCounts) : 0;

  const failures = [];
  if (wordCount < 60) failures.push(`only ${wordCount} words`);
  if (paragraphs.length < 2) failures.push(`only ${paragraphs.length} paragraph(s)`);
  if (sentenceWordCounts.length < 3) failures.push(`only ${sentenceWordCounts.length} sentence(s)`);
  if (average < 6) failures.push(`average sentence length ${average.toFixed(1)} < 6`);
  if (average > 28) failures.push(`average sentence length ${average.toFixed(1)} > 28`);
  if (longest > 80) failures.push(`one sentence is ${longest} words (> 80)`);

  return failures.length === 0
    ? { pass: true, score: 1, reason: `${wordCount} words, ${paragraphs.length} paragraphs, avg ${average.toFixed(1)} words` }
    : { pass: false, score: 0, reason: failures.join("; ") };
};
