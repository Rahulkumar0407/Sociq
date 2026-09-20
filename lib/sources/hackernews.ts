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
  return AI_KEYWORDS.some((k) => lower.includes(k));
}

interface HNItem {
  id: number;
  type?: string;
  title?: string;
  url?: string;
  text?: string;
  time?: number;
  score?: number;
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
  for (const r of items) {
    if (r.status !== "fulfilled") continue;
    const item = r.value;
    if (!item || item.type !== "story") continue;
    const title = decodeHtmlEntities(item.title ?? "");
    const url = item.url ?? `https://news.ycombinator.com/item?id=${item.id}`;
    const combined = `${title} ${item.text ?? ""}`;
    if (!matchesKeywords(combined)) continue;
    const rawSnippet = item.text ? stripHtmlLite(item.text) : title;
    results.push({
      title,
      url,
      source: "HackerNews" as TopicSource,
      snippet: truncate(decodeHtmlEntities(rawSnippet), 400),
      publishedAt: item.time ? new Date(item.time * 1000) : undefined,
    });
  }
  return results.slice(0, limit);
}

function stripHtmlLite(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
