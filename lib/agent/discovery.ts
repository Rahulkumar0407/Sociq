import type { DiscoveredItem } from "@/lib/types";
import { fetchArxiv } from "@/lib/sources/arxiv";
import { fetchGitHub } from "@/lib/sources/github";
import { fetchHackerNews } from "@/lib/sources/hackernews";
import { fetchRss } from "@/lib/sources/rss";
import { decodeHtmlEntities } from "@/lib/utils/html";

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
  interests?: string[] | null,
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
      for (const item of r.value) {
        collected.push({
          ...item,
          title: decodeHtmlEntities(item.title),
          snippet: item.snippet ? decodeHtmlEntities(item.snippet) : item.snippet,
        });
      }
    }
  }

  const deduped = dedupeByUrl(collected);

  // If workspace interests are provided, prioritize items with interest matches
  if (interests && interests.length > 0) {
    const lowerInterests = interests.map((i) => i.toLowerCase().trim()).filter(Boolean);
    return deduped.sort((a, b) => {
      const aText = `${a.title} ${a.snippet ?? ""}`.toLowerCase();
      const bText = `${b.title} ${b.snippet ?? ""}`.toLowerCase();
      const aMatches = lowerInterests.filter((k) => aText.includes(k)).length;
      const bMatches = lowerInterests.filter((k) => bText.includes(k)).length;
      return bMatches - aMatches;
    });
  }

  return deduped;
}
