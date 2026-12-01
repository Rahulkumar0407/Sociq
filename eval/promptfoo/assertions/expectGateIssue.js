const { parseOutput } = require("./parseOutput.js");

/**
 * Adversarial fixtures pass only when the production gate or final validator
 * actually flagged the crafted defect. `context.vars.expectedCodes` lists the
 * required code(s); every one must be present.
 */
module.exports = (output, context) => {
  const o = parseOutput(output);
  const vars = (context && context.vars) || {};
  const expected = Array.isArray(vars.expectedCodes)
    ? vars.expectedCodes.map(String)
    : String(vars.expectedCodes || "")
        .split(",")
        .map((code) => code.trim())
        .filter(Boolean);

  if (expected.length === 0) {
    return { pass: false, score: 0, reason: "adversarial case has no expectedCodes" };
  }

  const observed = new Set([...(o.gateIssues || []), ...(o.finalIssues || [])]);
  const missing = expected.filter((code) => !observed.has(code));

  return missing.length === 0
    ? { pass: true, score: 1, reason: `flagged: ${expected.join(", ")}` }
    : {
        pass: false,
        score: 0,
        reason: `missing ${missing.join(", ")}; observed ${[...observed].join(", ") || "none"}`,
      };
};
