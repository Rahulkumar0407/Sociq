const { parseOutput } = require("./parseOutput.js");

/**
 * Deterministic "AI tell" hard rules. These are style constructions, not an
 * AI detector: not-X-but-Y, repeated triads, stacked qualifiers, dash
 * overload, dramatic one-line closers, bold-label filler, signposting, and
 * generic conclusions.
 */
const NOT_X_BUT_Y =
  /\bnot\s+(?!only\b)(?:just\s+)?[^,;.!?\n]{1,70},?\s+but\s+(?!also\b)/i;
const SPLIT_NOT_X =
  /\bis(?:n't| not)\s+[^.!?]{3,80}[.!?]\s*(?:it(?:'s| is)|that's|this is)\b/i;
const NOT_JUST_ITS =
  /\bnot\s+(?:just|only)\b[^.!?\n]{0,80}[.;!?]\s*(?:it|that|this)['’]?s\b/i;
const STACKED_QUALIFIERS =
  /\b(?:could|would|might|may|can|really|very|quite|somewhat|potentially|possibly|extremely|incredibly|highly|deeply|truly|arguably)\s+(?:(?:could|would|might|may|can|really|very|quite|somewhat|potentially|possibly|extremely|incredibly|highly|deeply|truly|arguably)\s+){1,2}\w+/i;
const SIGNPOSTING =
  /\b(?:here'?s the thing|let'?s dive in|let me explain|imagine this|picture this|here'?s why|the key is|the bottom line is)\b/i;
const BOLD_LABEL = /\*\*[^*\n]{2,60}\*\*:?/;
const GENERIC_CONCLUSION =
  /\b(?:in conclusion|at the end of the day|the future looks bright|only time will tell|let that sink in|ultimately|in the end|one thing is clear|the bottom line|and that'?s the point|net positive)\b/i;
const DRAMATIC_CLOSER =
  /\b(?:read that again|full stop|that'?s the whole game|everything else is noise|think about that|let that sink in)\b/i;

function supportText(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !/^(#[\p{L}\p{N}_]+\s*)+$/u.test(line))
    .join("\n");
}

function wordTokens(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((word) => word.length > 2);
}

function overlapRatio(left, right) {
  const a = new Set(wordTokens(left));
  const b = new Set(wordTokens(right));
  if (a.size === 0 || b.size === 0) return 0;
  return [...a].filter((word) => b.has(word)).length / Math.min(a.size, b.size);
}

function listTriples(text) {
  const triples = [];
  for (const sentence of text.match(/[^.!?\n]+[.!?]?/g) || []) {
    const match = sentence.match(
      /([^,;]{2,50}),\s*([^,;]{2,50}),\s*(?:and\s+)?([^,;.!?]{2,50})/i,
    );
    if (match) triples.push([match[1], match[2], match[3]].map((item) => item.trim()));
  }
  return triples;
}

function hasRedundantTriad(text) {
  return listTriples(text).some((items) => {
    for (let left = 0; left < items.length; left += 1) {
      for (let right = left + 1; right < items.length; right += 1) {
        if (overlapRatio(items[left], items[right]) >= 0.8) return true;
      }
    }
    return false;
  });
}

function lastContentLine(text) {
  const lines = supportText(text).split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.length > 0 ? lines[lines.length - 1] : "";
}

module.exports = (output) => {
  const o = parseOutput(output);
  const text = o.text || "";
  const support = supportText(text);
  const dashes = (text.match(/[—–]/g) || []).length;
  const closer = lastContentLine(text);
  const closerWords = (closer.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu) || []).length;

  const reasons = [];
  if (NOT_X_BUT_Y.test(text) || SPLIT_NOT_X.test(text) || NOT_JUST_ITS.test(text)) {
    reasons.push("not-X-but-Y contrast");
  }
  if (hasRedundantTriad(text)) reasons.push("repeated three-part list");
  if (STACKED_QUALIFIERS.test(text)) reasons.push("stacked qualifiers");
  if (dashes >= 3) reasons.push(`${dashes} em/en dashes`);
  if (BOLD_LABEL.test(text)) reasons.push("bold-label formatting");
  if (SIGNPOSTING.test(text)) reasons.push("mechanical signposting");
  if (GENERIC_CONCLUSION.test(support)) reasons.push("generic conclusion");
  if (closerWords > 0 && closerWords <= 6 && DRAMATIC_CLOSER.test(closer)) {
    reasons.push("dramatic one-line closer");
  }

  return reasons.length === 0
    ? { pass: true, score: 1, reason: "no AI-tell constructions" }
    : { pass: false, score: 0, reason: reasons.join("; ") };
};
