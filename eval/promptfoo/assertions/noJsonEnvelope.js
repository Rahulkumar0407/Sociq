const { parseOutput } = require("./parseOutput.js");

module.exports = (output) => {
  const o = parseOutput(output);
  const text = o.text || "";
  // JSON envelope leakage in public text.
  return !/\{\s*"(?:canonical|variants)"\s*:/.test(text);
};
