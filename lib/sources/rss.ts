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

import { decodeHtmlEntities } from "@/lib/utils/html";

interface RssItemLike {
  title?: string;
  link?: string;
  contentSnippet?: string;
  content?: string;
  isoDate?: string;
  guid?: string;
}

/**
 * Map one feed item to the discovery contract.
 *
 * The publisher (feed title) is preserved because two different publishers are
 * genuinely independent sources; two posts from the same publisher are not.
 * RSS supplies no popularity metric, so `activity` stays absent.
 */
export function mapRssItem(
  item: RssItemLike,
  feedTitle: string,
  retrievedAt: Date = new Date(),
): DiscoveredItem | null {
  const title = decodeHtmlEntities((item.title ?? "").trim());
  const url = item.link ?? "";
  if (!title || !url) return null;
  const rawSnippet = item.contentSnippet ?? item.content ?? "";
  const snippet = decodeHtmlEntities(rawSnippet);
  const publishedAt = item.isoDate ? new Date(item.isoDate) : undefined;
  const publisher = feedTitle.trim() || undefined;

  return {
    title,
    url,
    source: "RSS" as TopicSource,
    snippet: truncate(snippet, 500),
    publishedAt:
      publishedAt && Number.isFinite(publishedAt.getTime())
        ? publishedAt
        : undefined,
    providerId: item.guid ? `rss:${item.guid}` : undefined,
    publisher,
    sourceKey: `RSS:${publisher ?? "unknown-feed"}`,
    retrievedAt,
  };
}

export async function fetchRss(limit = 14): Promise<DiscoveredItem[]> {
  const results: DiscoveredItem[] = [];
  const settled = await Promise.allSettled(
    FEEDS.map((feed) => parser.parseURL(feed)),
  );
  const retrievedAt = new Date();
  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    const feed = r.value;
    const feedTitle = (feed.title ?? "").trim();
    for (const item of feed.items ?? []) {
      const mapped = mapRssItem(item, feedTitle, retrievedAt);
      if (mapped) results.push(mapped);
    }
  }
  return results.slice(0, limit);
}
