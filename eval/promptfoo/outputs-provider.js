const fs = require("fs");
const path = require("path");

const OUTPUTS = JSON.parse(
  fs.readFileSync(path.join(__dirname, "outputs.json"), "utf8")
);
const BY_ID = new Map(OUTPUTS.map((o) => [o.id, o]));

module.exports = function () {
  return {
    id: () => "sociq-deterministic",
    callApi: async (prompt, options, context) => {
      const vars = (context && context.vars) || (options && options.vars) || {};
      const caseId = vars.caseId || (typeof prompt === "string" ? prompt.trim() : "");
      const out = BY_ID.get(caseId);
      if (!out) {
        return { error: `Unknown caseId: ${caseId}` };
      }
      return {
        output: JSON.stringify(out),
        metadata: { charCount: out.charCount, gatePassed: out.gatePassed },
      };
    },
  };
};