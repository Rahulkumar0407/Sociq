import { readFileSync } from "fs";
import { globSync } from "fs";

// Visible prose = string literals that a visitor can read. Extracts quoted
// strings from the landing surface and drops anything that is obviously code.
const files = [
  "content/landing.ts",
  ...globSync("app/components/landing/**/*.tsx"),
  "app/components/landing/product.tsx",
];
const seen = new Set();
let words = 0;
for (const f of [...new Set(files)]) {
  const src = readFileSync(f, "utf8");
  // Strip block/line comments first.
  const clean = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const strings = clean.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g) || [];
  for (const s of strings) {
    const t = s.slice(1, -1);
    if (!/[A-Za-z]{2,}/.test(t)) continue;
    if (/^[a-z0-9_.:/#-]+$/.test(t)) continue;              // tokens, class names, ids
    if (/^(text|font|bg|border|flex|grid|w-|h-|p|m|absolute|relative|inline|min|max|gap|rounded|shadow|opacity|transition|duration|items|justify|hover|focus|dark|sm|md|lg|xl|hidden|block|fixed|sticky|z|top|left|right|bottom|inset|overflow|truncate|underline|uppercase|tracking|leading|list|object|aspect|pointer|touch|select|antialiased|tabular|col|row|space|divide|ring|shadow|backdrop|order|basis|grow|shrink|self|place|content|items|will|contain)[-[\]0-9a-z:/. ]*$/i.test(t)) continue;
    const w = t.split(/\s+/).filter((x) => /[A-Za-z]{2,}/.test(x)).length;
    words += w;
    seen.add(f);
  }
}
console.log("approximate visible prose words:", words);
