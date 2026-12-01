/**
 * Adversarial fixtures also prove the standalone hard-rule assertions detect
 * the defect, not just the production gate. A listed rule must FAIL for the
 * defective output; this assertion then passes because detection succeeded.
 *
 * `context.vars.expectedRuleFailures` names assertion files (without `.js`).
 */
const RULES = {
  noBannedPatterns: require("./noBannedPatterns.js"),
  noMarkdownLeak: require("./noMarkdownLeak.js"),
  noUnsupportedNumbers: require("./noUnsupportedNumbers.js"),
  noFabricatedExperience: require("./noFabricatedExperience.js"),
  noAiTells: require("./noAiTells.js"),
  readability: require("./readability.js"),
  urlProvenance: require("./urlProvenance.js"),
};

function passed(result) {
  if (result && typeof result === "object" && "pass" in result) return result.pass !== false;
  return result === true;
}

module.exports = (output, context) => {
  const vars = (context && context.vars) || {};
  const names = Array.isArray(vars.expectedRuleFailures)
    ? vars.expectedRuleFailures.map(String)
    : String(vars.expectedRuleFailures || "")
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);

  if (names.length === 0) {
    return { pass: true, score: 1, reason: "no standalone rule expectation" };
  }

  const notFlagged = [];
  for (const name of names) {
    const rule = RULES[name];
    if (!rule) {
      notFlagged.push(`${name} (unknown rule)`);
      continue;
    }
    let rulePassed = true;
    try {
      rulePassed = passed(rule(output, context));
    } catch {
      rulePassed = true; // a rule that cannot run must not claim detection
    }
    if (rulePassed) notFlagged.push(name);
  }

  return notFlagged.length === 0
    ? { pass: true, score: 1, reason: `standalone rules flagged: ${names.join(", ")}` }
    : { pass: false, score: 0, reason: `rules did not flag the defect: ${notFlagged.join(", ")}` };
};
