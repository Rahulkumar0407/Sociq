import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
import assert from "node:assert/strict";
import { matchInterests, assessTrendCandidate, buildSourceEvidence } from "@/lib/trending/evidence";
import { parseArxivEntries } from "@/lib/sources/arxiv";
import type { DiscoveredItem } from "@/lib/types";

const interests = ["AI agents", "Model Context Protocol", "Agentic workflows", "Large language models"];

// 1. Meaningful keyword overlap (not exact phrase)
const r1 = matchInterests("New agentic workflow framework for LLM tool use", interests);
assert.ok(r1.matchedInterests.length > 0, "partial overlap should match");

// 2. Exact phrase still matches
const r2 = matchInterests("Model Context Protocol server implementation", interests);
assert.ok(r2.matchedInterests.includes("Model Context Protocol"));

// 3. Unrelated text does not match
const r3 = matchInterests("Cooking recipes for pasta", interests);
assert.equal(r3.matchedInterests.length, 0);

// 4. arXiv research accepted without popularity signal
const xml = `<entry><title>Agentic workflow benchmark for LLMs</title><id>http://arxiv.org/abs/2501.00001</id><summary>benchmark</summary><published>2026-12-01T00:00:00Z</published><updated>2026-12-01T00:00:00Z</updated></entry>`;
const arxivItem = parseArxivEntries(xml, new Date())[0];
const evidence = buildSourceEvidence(arxivItem, new Date());
const assessment = assessTrendCandidate(
  { primary: arxivItem, members: [arxivItem], canonicalUrl: arxivItem.url, evidence: [evidence] },
  interests,
);
const trendGate = assessment.gates.find((g: any) => g.gate === "trend_signal");
assert.equal(trendGate?.passed, true, "arXiv research should pass trend signal without popularity");
assert.equal(assessment.qualified, true, "arXiv research candidate should qualify");

console.log("✅ Discovery relevance tests passed.");