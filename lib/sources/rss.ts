import RSSParser from "rss-parser";
import type { DiscoveredItem, TopicSource } from "@/lib/types";
import { truncate } from "@/lib/agent/text";

const FEEDS = [
  "https://huggingface.co/blog/feed.xml",
  "https://pytorch.org/feed.xml",
  "https://research.google/blog/rss/",
  "https://blog.vllm.ai/feed.xml",
  "https://bair.berkeley.edu/blog/feed.xml",
  "https://openai.com/blog/rss.xml",
  "https://www.deepmind.com/blog/rss.xml",
  "https://machinelearningmastery.com/feed/",
];

const parser: RSSParser = new RSSParser({
  timeout: 9000,
  headers: { "User-Agent": "Byte-Autonomous-Creator/1.0" },
});

export async function fetchRss(limit = 14): Promise<DiscoveredItem[]> {
  const results: DiscoveredItem[] = [];
  const settled = await Promise.allSettled(
    FEEDS.map((feed) => parser.parseURL(feed)),
  );
  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    const feed = r.value;
    for (const item of feed.items ?? []) {
      const title = (item.title ?? "").trim();
      const url = item.link ?? "";
      if (!title || !url) continue;
      const snippet =
        (item as { contentSnippet?: string }).contentSnippet ??
        (item as { content?: string }).content ??
        "";
      results.push({
        title,
        url,
        source: "RSS" as TopicSource,
        snippet: truncate(snippet, 500),
        publishedAt: item.isoDate ? new Date(item.isoDate) : undefined,
      });
    }
  }
  return results.slice(0, limit);
}
