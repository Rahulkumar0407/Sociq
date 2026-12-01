/**
 * TRENDING RANKING — direction-sensitive regression suite.
 *
 * Pins the contract of `compareSignal` in `lib/trending/batch.ts`: when two
 * copies of the same story are merged, the MORE informative copy must become
 * the group's primary. A positive comparator result means the FIRST argument
 * is more informative, which is how `dedupeStories` reads it:
 *
 *   if (compareSignal(item, target.primary) > 0) target.primary = item;
 *
 * Every winner assertion below is checked in BOTH input orders and compares by
 * value (url / source / snippet / title), never by object identity. The suite
 * is therefore direction-sensitive: inverting any comparator term makes the
 * relevant case fail.
 *
 * Runs entirely in-memory. No network, no database, no LLM, no credentials.
 *
 *   npx tsx scripts/test-trending-ranking-regression.ts
 */
import assert from "node:assert/strict";
import { buildTrendingCandidates, dedupeStories } from "@/lib/trending/batch";
import { calculateTitleSimilarity } from "@/lib/agent/deduplication";
import { fetchGitHub } from "@/lib/sources/github";
import type { DiscoveredItem, TopicSource } from "@/lib/types";

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void | Promise<void>) {
  return (async () => {
    try {
      await fn();
      passed++;
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failed++;
      console.error(`  ✗ ${name}`);
      console.error(`      ${(err as Error).message}`);
    }
  })();
}

/* ---------------------------------------------------------------- helpers */

const ITEM = (
  title: string,
  source: TopicSource,
  snippet: string,
  url: string,
): DiscoveredItem => ({ title, url, source, snippet });

function groupOnce(items: readonly DiscoveredItem[]) {
  const groups = dedupeStories(items);
  assert.equal(groups.length, 1, `expected one group, got ${groups.length}`);
  return groups[0];
}

/** Assert the winner by VALUE for both arrival orders. */
function expectWinner(
  items: readonly [DiscoveredItem, DiscoveredItem],
  expected: DiscoveredItem,
) {
  const orders: [string, readonly DiscoveredItem[]][] = [
    ["forward", items],
    ["reverse", [items[1], items[0]]],
  ];

  for (const [label, pair] of orders) {
    const group = groupOnce(pair);
    assert.equal(group.primary.url, expected.url, `${label}: wrong copy survived`);
    assert.equal(group.primary.source, expected.source, `${label}: wrong source survived`);
    assert.equal(group.primary.title, expected.title, `${label}: wrong title survived`);
    assert.equal(group.primary.snippet, expected.snippet, `${label}: wrong snippet survived`);
  }
}

/* --------------------------------------------------------------- fixtures */

const SAME_TITLE = "Speculative decoding cuts inference latency";
const PAPER_URL = "https://arxiv.org/abs/2603.01234";
const HN_URL = "https://news.ycombinator.com/item?id=42";

// (a/e) Identical titles, distinct URLs, EQUAL snippet lengths, different
// source quality. Only the source-quality term can decide this merge.
const paper = ITEM(SAME_TITLE, "arXiv", "Paper abstract.", PAPER_URL);
const hn = ITEM(SAME_TITLE, "HackerNews", "Thread comments", HN_URL);

// (b) Identical titles and source, distinct URLs, snippets of different
// length. Only the snippet-length term can decide this merge.
const richSnippet = ITEM(
  SAME_TITLE,
  "arXiv",
  "A detailed abstract explaining the method, results, and limitations.",
  "https://arxiv.org/abs/2603.05678",
);
const thinSnippet = ITEM(
  SAME_TITLE,
  "arXiv",
  "Short.",
  "https://example.com/short-copy",
);

// (c) Same source, equal snippet lengths, distinct URLs. Titles share enough
// words to group via Jaccard but differ in length, so only the title-length
// term can decide this merge.
const longTitle = "Speculative decoding cuts inference latency dramatically";
const shortTitle = "Speculative decoding cuts inference latency";
const longTitleCopy = ITEM(
  longTitle,
  "arXiv",
  "Paper abstract.",
  "https://arxiv.org/abs/2603.09999",
);
const shortTitleCopy = ITEM(
  shortTitle,
  "arXiv",
  "Paper abstract.",
  "https://example.com/short-title-copy",
);

/* ------------------------------------------------------------------ suite */

async function main() {
  console.log("================================================================");
  console.log("🧪 SOCIQ — Trending ranking: informative-copy merge (offline)");
  console.log("================================================================\n");

  // ======================================================================
  // a. Source quality decides when snippet length ties
  // ======================================================================
  console.log("a. Source quality (arXiv > GitHub > RSS > HackerNews)");

  await check("the arXiv copy beats the HackerNews copy for equal snippets, both orders", () => {
    assert.equal(
      paper.snippet!.length,
      hn.snippet!.length,
      "fixture guard: snippet lengths must tie so only source quality decides",
    );
    expectWinner([paper, hn], paper);
  });

  // ======================================================================
  // b. Richer snippet decides when source quality ties
  // ======================================================================
  console.log("\nb. Snippet length (richer copy wins)");

  await check("the richer snippet beats the thin snippet, both orders", () => {
    assert.ok(
      richSnippet.snippet!.length > thinSnippet.snippet!.length,
      "fixture guard: snippets must differ in length",
    );
    expectWinner([richSnippet, thinSnippet], richSnippet);
  });

  // ======================================================================
  // c. Longer title decides when snippet and source tie
  // ======================================================================
  console.log("\nc. Title length (longer, more specific title wins)");

  await check("the longer title beats the shorter one, both orders", () => {
    const similarity = calculateTitleSimilarity(longTitle, shortTitle);
    assert.ok(
      similarity >= 0.75,
      `fixture guard: titles must group by similarity, got Jaccard ${similarity}`,
    );
    assert.ok(
      longTitleCopy.snippet!.length === shortTitleCopy.snippet!.length,
      "fixture guard: snippet lengths must tie",
    );
    assert.equal(
      longTitleCopy.source,
      shortTitleCopy.source,
      "fixture guard: source quality must tie",
    );
    expectWinner([longTitleCopy, shortTitleCopy], longTitleCopy);
  });

  // ======================================================================
  // d. The winner survives into the published candidate
  // ======================================================================
  console.log("\nd. Propagation into buildTrendingCandidates");

  await check("the published candidate is sourced from the arXiv copy, both orders", () => {
    const sourceReport = {
      fetchedAt: "2026-03-11T00:00:00.000Z",
      sources: [
        { source: "arXiv" as const, ok: true, itemCount: 1 },
        { source: "HackerNews" as const, ok: true, itemCount: 1 },
      ],
    };

    const orders: [string, readonly DiscoveredItem[]][] = [
      ["forward", [paper, hn]],
      ["reverse", [hn, paper]],
    ];

    for (const [label, items] of orders) {
      const candidates = buildTrendingCandidates({
        items,
        canonicalInterestIds: ["ai-llms"],
        sourceReport,
      });
      assert.equal(candidates.length, 1, `${label}: one story, one candidate`);
      assert.equal(candidates[0].source, "arXiv", `${label}: wrong source reached users`);
      assert.equal(candidates[0].url, PAPER_URL, `${label}: wrong URL reached users`);
      assert.equal(candidates[0].title, SAME_TITLE, `${label}: wrong title reached users`);
    }
  });

  // ======================================================================
  // e. Grouping and corroboration survive the merge
  // ======================================================================
  console.log("\ne. Cross-source grouping and corroboration");

  await check("the pair is one group carrying both sources, with the arXiv copy primary", () => {
    // The grouping/source-list assertions here are symmetric by nature; the
    // primary-source assertion is what makes the case fail under an inverted
    // comparator, so grouping cannot regress silently into "two stories".
    for (const [label, pair] of [
      ["forward", [paper, hn]],
      ["reverse", [hn, paper]],
    ] as [string, readonly DiscoveredItem[]][]) {
      const group = groupOnce(pair);
      assert.deepEqual(
        [...group.sources].sort(),
        ["HackerNews", "arXiv"],
        `${label}: both sources must be retained as corroboration`,
      );
      assert.equal(
        group.primary.source,
        "arXiv",
        `${label}: the informative copy must be the group primary`,
      );
    }
  });

  // ======================================================================
  // f. Source health is reported truthfully
  // ======================================================================
  console.log("\nf. Source health evidence");

  await check("a rate-limited GitHub reports a failed source, not a healthy empty one", async () => {
    // GitHub search is unauthenticated here, so HTTP 403 (rate limit) is a
    // routine outcome. Returning [] made discovery persist
    // { ok: true, itemCount: 0 }, overstating which sources actually ran.
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response("rate limited", { status: 403 })) as typeof fetch;
    try {
      await assert.rejects(
        () => fetchGitHub(5),
        (err: Error) => err.name === "GitHubSourceError",
      );
    } finally {
      globalThis.fetch = original;
    }
  });

  // ======================================================================
  console.log("\n================================================================");
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  console.log("================================================================");
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("\n💥 Suite crashed:");
  console.error(err);
  process.exit(1);
});
