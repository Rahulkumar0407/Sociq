import assert from "node:assert/strict";
import { runQualityGate } from "@/lib/content/qualityGate";

function issueCodes(text: string, platform: "linkedin" | "x" = "linkedin"): string[] {
  return runQualityGate({ text, platform }).issues.map((issue) => issue.code);
}

const repetitiveDraft = [
  "This is not a tooling problem, but a workflow problem.",
  "",
  "This is really very important because teams need to plan carefully.",
  "",
  "This is really very important because teams need to test carefully.",
  "",
  "This is really very important because teams need to review carefully.",
  "",
  "The result is more reliable releases.",
  "",
  "More reliable releases.",
].join("\n");

const repetitiveCodes = issueCodes(repetitiveDraft);
assert.ok(repetitiveCodes.includes("unnecessary-contrast"), "flags unnecessary not-X-but-Y framing");
assert.ok(repetitiveCodes.includes("stacked-qualifiers"), "flags stacked qualifiers");
assert.ok(
  repetitiveCodes.includes("repetitive-paragraph-openings"),
  "flags mechanically repeated paragraph openings",
);
assert.ok(repetitiveCodes.includes("repetitive-closer"), "flags a one-line repeated conclusion");

const shortNaturalDraft =
  "The cache key was the bottleneck.\n\nWe changed it, then measured the hit rate.\n\nThe result was a smaller p99.";
assert.deepEqual(
  issueCodes(shortNaturalDraft, "x"),
  [],
  "naturally concise writing passes without style findings",
);

const validTriad =
  "A reliable release needs three different checks:\n\n- Unit tests catch local logic errors.\n- Integration tests expose boundary mismatches.\n- A canary reveals production-only behavior.";
assert.ok(!issueCodes(validTriad).includes("forced-triad"), "keeps a meaningful three-part list");
assert.ok(
  issueCodes("Planning, careful planning, and planning ahead all happen before launch.")
    .includes("forced-triad"),
  "flags a three-part list with a redundant item",
);

const stylisticOnly = runQualityGate({
  text: "It is not just about better tools, but about better habits.",
  platform: "x",
});
assert.equal(stylisticOnly.needsRewrite, false, "style findings remain advisory");
assert.equal(stylisticOnly.passed, true, "style alone does not block a factually clean post");

const dashDraft =
  "Teams ship faster when deploys are small — reviewers can reason about each change. A rollback plan matters — it limits recovery time. A canary helps — it reveals production behavior. A runbook helps — it gives responders a next step.";
assert.ok(issueCodes(dashDraft).includes("excessive-em-dashes"), "flags excessive em/en dashes");
assert.ok(
  !issueCodes("We cut p99 by 20% — the cache key was the bottleneck.").includes("excessive-em-dashes"),
  "does not flag occasional dash use",
);

const uniformRhythm = [
  "Teams need clear ownership for every production change.",
  "Reviewers need enough context before approving a change.",
  "Operators need a rollback path before starting a release.",
  "Customers need a clear update when a release is delayed.",
  "Engineers need a stable signal before changing the system.",
].join(" ");
assert.ok(issueCodes(uniformRhythm).includes("uniform-sentence-rhythm"), "flags highly uniform sentence lengths");
assert.ok(
  !issueCodes("The canary passed. We shipped it. The slower path still needs a review before rollout.").includes("uniform-sentence-rhythm"),
  "does not flag varied sentence lengths",
);

const fillerList = [
  "**Best practice:** It is important to consider the options.",
  "**Key takeaway:** It is important to take action.",
  "**Final thought:** It is important to move forward.",
].join("\n");
assert.ok(issueCodes(fillerList).includes("bold-label-list-filler"), "flags bold-label list filler");
assert.ok(
  issueCodes("In conclusion, teams should keep testing changes.").includes("generic-conclusion"),
  "flags a generic conclusion",
);

const factuallyInvalid = runQualityGate({
  text: "The service cut latency by 92% after a small cache change.",
  platform: "linkedin",
  idea: "The service changed its cache key.",
});
assert.ok(
  factuallyInvalid.issues.some((issue) => issue.code === "unverified-number" && issue.severity === "high"),
  "style checks do not replace factual validation",
);
const factuallySupported = runQualityGate({
  text: "The service cut latency by 92% after a small cache change.",
  platform: "linkedin",
  idea: "The service cut latency by 92% after a small cache change.",
});
assert.ok(
  !factuallySupported.issues.some((issue) => issue.code === "unverified-number"),
  "accepts a numerical claim grounded in the user's idea",
);

const splitContrast = "It isn't a tooling problem. It's a workflow problem.";
assert.ok(issueCodes(splitContrast).includes("unnecessary-contrast"), "flags split-sentence contrast");

const dramaticCloser = "The cache key was the bottleneck.\n\nRead that again.";
assert.ok(issueCodes(dramaticCloser).includes("dramatic-closer"), "flags dramatic closer");

const triadOveruse = "Speed, scale, and simplicity. Speed, scale, and simplicity. Speed, scale, and simplicity.";
assert.ok(issueCodes(triadOveruse).includes("triad-overuse"), "flags repeated triads");

const commaQualifiers = "This could, potentially, possibly work.";
assert.ok(issueCodes(commaQualifiers).includes("stacked-qualifiers"), "flags comma-stacked qualifiers");

const signposting = "Here's the thing. Let's dive in. The key is. Here's the thing. Let's dive in.";
assert.ok(issueCodes(signposting).includes("mechanical-openings"), "flags signposting");

const genericConclusion = "In conclusion the future looks bright.";
assert.ok(issueCodes(genericConclusion).includes("generic-conclusion"), "flags generic conclusion");

console.log("test-linkedin-style-gate: all assertions passed");
