import type { DiscoveredItem } from "@/lib/types";
import { fetchArxiv } from "@/lib/sources/arxiv";
import { fetchGitHub } from "@/lib/sources/github";
import { fetchHackerNews } from "@/lib/sources/hackernews";
import { fetchRss } from "@/lib/sources/rss";

function dedupeByUrl(items: DiscoveredItem[]): DiscoveredItem[] {
  const seen = new Set<string>();
  const out: DiscoveredItem[] = [];
  for (const item of items) {
    const key = item.url.replace(/\/+$/, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export async function discoverTopics(
  perSource = { hn: 12, github: 10, arxiv: 12, rss: 14 },
): Promise<DiscoveredItem[]> {
  const settled = await Promise.allSettled([
    fetchHackerNews(perSource.hn),
    fetchGitHub(perSource.github),
    fetchArxiv(perSource.arxiv),
    fetchRss(perSource.rss),
  ]);

  const collected: DiscoveredItem[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      collected.push(...r.value);
    }
  }
  return dedupeByUrl(collected);
}
