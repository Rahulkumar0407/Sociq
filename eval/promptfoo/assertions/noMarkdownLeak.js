const { parseOutput } = require("./parseOutput.js");

/**
 * No publishable text may contain model structure, markdown that LinkedIn
 * renders literally, or internal provenance tags.
 */
const JSON_ENVELOPE_RE = /\{\s*"(?:canonical|variants|characterCount)"\s*:/i;
const HEADING_RE = /^#{1,6}\s+/m;
const MARKDOWN_LINK_RE = /\[[^\]\n]+\]\(https?:[^)\s]+\)/i;
const MALFORMED_LINK_RE = /\[[^\]\n]+\]\([^)]*$/m;
const BOLD_RE = /\*\*[^*\n]+\*\*/;
const IMAGE_RE = /!\[[^\]]*\]\([^)]*\)/;
const CODE_FENCE_RE = /```/;
const PROVENANCE_TAG_RE = /\[(?:FACT|OPINION|INTERPRETATION|CLAIM|EVIDENCE|RESEARCH|STORY|USER|FACTS)\]/i;

module.exports = (output) => {
  const o = parseOutput(output);
  const text = o.text || "";
  return !(
    JSON_ENVELOPE_RE.test(text) ||
    HEADING_RE.test(text) ||
    MARKDOWN_LINK_RE.test(text) ||
    MALFORMED_LINK_RE.test(text) ||
    BOLD_RE.test(text) ||
    IMAGE_RE.test(text) ||
    CODE_FENCE_RE.test(text) ||
    PROVENANCE_TAG_RE.test(text)
  );
};
