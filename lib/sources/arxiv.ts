import type { DiscoveredItem, TopicSource } from "@/lib/types";
import { fetchText } from "@/lib/agent/http";
import { truncate } from "@/lib/agent/text";

const ARXIV_URL =
  "http://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.CL+OR+cat:cs.SE&sortBy=submittedDate&sortOrder=descending&max_results=15";

function cleanXml(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extract(tag: string, block: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
  return m ? cleanXml(m[1]) : "";
}

/**
 * Parse an arXiv Atom response into discovery items.
 *
 * Exported so tests can prove publication/update timestamps and the stable
 * arXiv identifier survive without a network call. arXiv supplies no
 * popularity signal, so `activity` stays absent — it is never synthesised.
 */
export function parseArxivEntries(
  xml: string,
  retrievedAt: Date = new Date(),
): DiscoveredItem[] {
  const parts = xml
    .split(/<entry>/i)
    .slice(1)
    .map((p) => p.split(/<\/entry>/i)[0]);

  const results: DiscoveredItem[] = [];
  for (const block of parts) {
    const title = extract("title", block);
    const id = extract("id", block);
    const summary = extract("summary", block);
    const published = extract("published", block);
    const updated = extract("updated", block);
    if (!title || !id) continue;
    results.push({
      title,
      url: id,
      source: "arXiv" as TopicSource,
      snippet: truncate(summary, 500),
      publishedAt: published ? new Date(published) : undefined,
      sourceUpdatedAt: updated ? new Date(updated) : undefined,
      providerId: `arxiv:${id}`,
      sourceKey: "arXiv",
      retrievedAt,
    });
  }
  return results;
}

export async function fetchArxiv(limit = 12): Promise<DiscoveredItem[]> {
  const xml = await fetchText(ARXIV_URL, {}, 12000);
  return parseArxivEntries(xml, new Date()).slice(0, limit);
}
