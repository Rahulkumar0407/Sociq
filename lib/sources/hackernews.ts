import type { DiscoveredItem, TopicSource } from "@/lib/types";
import { fetchJson } from "@/lib/agent/http";
import { truncate } from "@/lib/agent/text";
import { decodeHtmlEntities } from "@/lib/utils/html";

export const AI_KEYWORDS = [
  "llm",
  "large language model",
  "ai",
  "inference",
  "gpu",
  "tpu",
  "transformer",
  "pytorch",
  "tensorflow",
  "model",
  "benchmark",
  "vllm",
  "compiler",
  "agent",
  "agents",
  "weights",
  "paper",
  "neural",
  "deep learning",
  "open source",
  "cuda",
  "rag",
  "fine-tune",
  "fine-tune",
  "embedding",
  "ml ",
  "machine learning",
  "diffusion",
  "llama",
  "gpt",
  "gemini",
  "claude",
  "mistral",
  "quantization",
  "kv cache",
  "attention",
  "training",
  "inference optimization",
  "kernel",
  "serving",
];

function matchesKeywords(text: string): boolean {
  const lower = text.toLowerCase();
  return AI_KEYWORDS.some((raw) => {
    const k = raw.trim();
    if (!k) return false;
    // Short tokens ("ai", "gpu", "rag") must match as whole words. The old
    // substring test made "ai" match "said", "email" and "domain", which is
    // how unrelated stories entered discovery.
    if (k.length <= 3) {
      return new RegExp(
        `(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-z0-9])`,
        "i",
      ).test(lower);
    }
    return lower.includes(k);
  });
}

interface HNItem {
  id: number;
  type?: string;
  title?: string;
  url?: string;
  text?: string;
  time?: number;
  score?: number;
  descendants?: number;
}

/**
 * Map one raw HN item to the discovery contract.
 *
 * Exported so tests can prove which provider fields survive without a network
 * call. Points are the provider's own current popularity signal; comments are
 * kept on the activity label rather than fabricated into a second metric.
 */
export function mapHackerNewsItem(
  item: HNItem,
  retrievedAt: Date = new Date(),
): DiscoveredItem | null {
  if (!item || item.type !== "story") return null;
  const title = decodeHtmlEntities(item.title ?? "");
  if (!title) return null;
  const url = item.url ?? `https://news.ycombinator.com/item?id=${item.id}`;
  const rawSnippet = item.text ? stripHtmlLite(item.text) : title;
  const activity =
    typeof item.score === "number" && Number.isFinite(item.score)
      ? {
          kind: "points" as const,
          value: item.score,
          label:
            typeof item.descendants === "number"
              ? `Hacker News points at discovery (${item.descendants} comments)`
              : "Hacker News points at discovery",
          qualifiesAsTrendSignal: true,
        }
      : undefined;

  return {
    title,
    url,
    source: "HackerNews" as TopicSource,
    snippet: truncate(decodeHtmlEntities(rawSnippet), 400),
    publishedAt: item.time ? new Date(item.time * 1000) : undefined,
    providerId: `hn:${item.id}`,
    sourceKey: "HackerNews",
    retrievedAt,
    activity,
  };
}

export async function fetchHackerNews(
  limit = 12,
): Promise<DiscoveredItem[]> {
  const ids = await fetchJson<number[]>(
    "https://hacker-news.firebaseio.com/v0/topstories.json",
    {},
    8000,
  );
  const top = ids.slice(0, 60);
  const items = await Promise.allSettled(
    top.map((id) =>
      fetchJson<HNItem>(
        `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
        {},
        6000,
      ),
    ),
  );

  const results: DiscoveredItem[] = [];
  const retrievedAt = new Date();
  for (const r of items) {
    if (r.status !== "fulfilled") continue;
    const item = r.value;
    if (!item || item.type !== "story") continue;
    const title = decodeHtmlEntities(item.title ?? "");
    const combined = `${title} ${item.text ?? ""}`;
    if (!matchesKeywords(combined)) continue;
    const mapped = mapHackerNewsItem(item, retrievedAt);
    if (mapped) results.push(mapped);
  }
  return results.slice(0, limit);
}

function stripHtmlLite(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
