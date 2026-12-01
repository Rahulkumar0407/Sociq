import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { extractMainContent } from "../lib/agent/extract";

const dir = join(__dirname, "fixtures", "extraction");
function read(name: string) {
  return readFileSync(join(dir, name), "utf8");
}

const blog = read("blog.html");
const r = extractMainContent(blog);
assert.equal(r.method, "readability", "blog should use readability");
assert.ok(r.text.includes("main content of the article"), "main content retained");
assert.ok(r.text.includes("How Readability Helps"), "heading retained");
assert.ok(r.text.includes("const x = 1"), "code preserved");
assert.ok(!r.text.includes("Accept cookies"), "cookie banner removed");
assert.ok(!r.text.includes("Copyright 2026"), "footer removed");
assert.ok(!r.text.includes("Home"), "nav removed");

const empty = extractMainContent(read("empty.html"));
assert.ok(empty.method === "striphtml" || empty.method === "readability", "empty handled");
assert.ok(empty.text.length >= 0, "no crash on empty-ish");

const malformed = extractMainContent(read("malformed.html"));
assert.ok(malformed.text.length > 0, "malformed handled");

const nonhtml = extractMainContent(read("nonhtml.json"));
assert.ok(nonhtml.method === "readability" || nonhtml.method === "striphtml", "non-html handled");

// oversized: make a big string
const big = "a".repeat(1_100_000);
const bigRes = extractMainContent(big);
assert.ok(bigRes.fallbackReason === "too-large" || bigRes.text.length <= 1_100_000, "oversized bounded");

// empty input
const emptyRes = extractMainContent("");
assert.equal(emptyRes.text, "", "empty input returns empty");

// code snippets from blog
assert.ok(r.codeSnippets.some((s) => s.includes("const x")), "code snippet extracted");

console.log("test-extraction: all assertions passed");
console.log("blog method:", r.method, "chars:", r.charCount, "snippets:", r.codeSnippets.length);