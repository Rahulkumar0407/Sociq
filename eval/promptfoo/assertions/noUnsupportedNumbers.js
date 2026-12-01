const { parseOutput } = require("./parseOutput.js");

/**
 * Metric-like numbers (percentages, currency, x-multiples, M/K/B units) must
 * be traceable to a number supplied in `context.vars.allowedNumbers`.
 * Ordered-list markers are not claims. Mirrors the production gate's
 * `unverified-number` check, so a fixture and the app agree on what a claim is.
 */
const METRIC_NUMBER_RE =
  /(\$?\d[\d,]*(?:\.\d+)?\s?%|\$\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?[xX]\b|\b\d[\d,]*(?:\.\d+)?\s?(?:M|K|B|k)\b)/g;

function normalize(value) {
  return String(value).replace(/[\s,]/g, "").toLowerCase();
}

function allowedSet(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw || "").split(/[,;\s]+/);
  return new Set(parts.map(normalize).filter(Boolean));
}

module.exports = (output, context) => {
  const o = parseOutput(output);
  const text = o.text || "";
  const vars = (context && context.vars) || {};
  const allowed = allowedSet(vars.allowedNumbers);

  const claims = [...text.matchAll(METRIC_NUMBER_RE)].map((match) => normalize(match[1]));
  const unsupported = [...new Set(claims.filter((claim) => !allowed.has(claim)))];

  return unsupported.length === 0
    ? { pass: true, score: 1, reason: claims.length === 0 ? "no metric claims" : `backed numbers: ${[...new Set(claims)].join(", ")}` }
    : { pass: false, score: 0, reason: `unsupported metric number(s): ${unsupported.join(", ")}` };
};
