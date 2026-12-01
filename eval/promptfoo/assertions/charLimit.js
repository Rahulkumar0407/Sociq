const { parseOutput } = require("./parseOutput.js");

module.exports = (output) => {
  const o = parseOutput(output);
  const charCount = typeof o.charCount === "number" ? o.charCount : (o.text || "").length;
  // LinkedIn hard limit.
  return charCount <= 3000 && charCount >= 1
    ? { pass: true, score: 1, reason: `${charCount} characters` }
    : { pass: false, score: 0, reason: `${charCount} characters outside 1–3000` };
};
