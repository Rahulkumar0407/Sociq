/**
 * Parse the provider output. The offline provider returns a JSON string of
 * the eval record; a real provider may return plain text, so never throw.
 */
function parseOutput(output) {
  try {
    const parsed = JSON.parse(output);
    if (parsed && typeof parsed === "object") {
      return { ...parsed, text: typeof parsed.text === "string" ? parsed.text : "" };
    }
  } catch {
    // Plain-text output.
  }
  return { text: typeof output === "string" ? output : "" };
}

module.exports = { parseOutput };
