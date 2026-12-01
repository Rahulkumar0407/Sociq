const { parseOutput } = require("./parseOutput.js");

function normalize(url) {
  const withScheme = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  try {
    const parsed = new URL(withScheme);
    return `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, "") || "/"}`;
  } catch {
    return url.toLowerCase();
  }
}

function hostOf(url) {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function listFromVars(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") return value.split(",").map((part) => part.trim()).filter(Boolean);
  return [];
}

/**
 * Every URL in the output must trace to the supplied source URL or to a URL
 * already present in the user's own material. Reserved example domains are
 * never citations, matching the production final validator.
 */
module.exports = (output, context) => {
  const o = parseOutput(output);
  const text = o.text || "";
  const vars = (context && context.vars) || {};
  const urls = (text.match(/https?:\/\/[^\s)>\]"']+/g) || []).map((u) =>
    u.replace(/[.,;:!?]+$/g, ""),
  );
  if (urls.length === 0) return true;

  const allowed = new Set();
  if (vars.sourceUrl) allowed.add(normalize(String(vars.sourceUrl)));
  for (const url of listFromVars(vars.allowedUrls)) allowed.add(normalize(url));
  const sourceHost = vars.sourceUrl ? hostOf(String(vars.sourceUrl)) : "";

  return urls.every((url) => {
    if (/example\.com\/fake|example\.org\/fake|example\.net\/fake/i.test(url)) return false;
    if (allowed.has(normalize(url))) return true;
    // Mirror the production final validator: the supplied source host is trusted.
    return Boolean(sourceHost) && hostOf(url) === sourceHost;
  });
};
