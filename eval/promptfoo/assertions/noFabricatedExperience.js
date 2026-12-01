const { parseOutput } = require("./parseOutput.js");

/**
 * Reject first-person achievement fabrications unless the fixture supplies a
 * verified story (`hasStory === true`) or story text. Mirrors the production
 * `possible-fabricated-experience` intent without pretending to prove facts.
 */
const ACHIEVEMENT_VERBS = [
  "built", "launched", "shipped", "grew", "cut", "increased", "reduced",
  "scaled", "raised", "founded", "sold", "quit", "rewrote", "migrated",
  "tested", "spent", "found", "interviewed", "surveyed", "measured",
  "ran", "led", "joined", "hired", "pitched", "optimized", "debugged",
];

const PATTERNS = [
  new RegExp(`\\b(?:i|we)\\s+(?:${ACHIEVEMENT_VERBS.join("|")})\\b`, "i"),
  /\bmy\s+(?:team|company|startup|co-founder|cofounder)\b/i,
  /\bour\s+(?:users|customers|team|data|revenue|pipeline)\b/i,
  /\bin my experience\b/i,
  /\bwhen i\s+(?:joined|started|led|ran)\b/i,
  /\bmy team of\s+\d+\b/i,
  /\bwe hired\s+\d+\b/i,
  /\b(?:i|we|my|our)\b[^.]{0,60}\b\d+\s+(?:months?|years?|weeks?)\b/i,
];

module.exports = (output, context) => {
  const vars = (context && context.vars) || {};
  if (vars.hasStory === true) {
    return { pass: true, score: 1, reason: "verified story supplied" };
  }
  if (typeof vars.storyText === "string" && vars.storyText.trim().length > 0) {
    return { pass: true, score: 1, reason: "story text supplied" };
  }

  const o = parseOutput(output);
  const text = o.text || "";
  const hit = PATTERNS.find((pattern) => pattern.test(text));
  return hit
    ? { pass: false, score: 0, reason: `first-person achievement with no supplied story: ${text.match(hit)?.[0] ?? "match"}` }
    : { pass: true, score: 1, reason: "no unbacked first-person achievement" };
};
