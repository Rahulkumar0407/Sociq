import {
  type DiscoveredItem,
  type ITopic,
  type TopicStatus,
} from "@/lib/types";
import { ensureStore } from "@/lib/db/connect";
import {
  TITLE_SIMILARITY_THRESHOLD,
  calculateTitleSimilarity,
  generateTitleHash,
  generateUrlHash,
} from "@/lib/agent/deduplication";

const RECENCY_WINDOW_DAYS = 7;

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

export async function isDuplicateTopic(
  workspaceId: string,
  item: DiscoveredItem,
): Promise<{
  isDuplicate: boolean;
  reason?: string;
}> {
  const store = await ensureStore();
  const urlHash = generateUrlHash(item.url);
  const titleHash = generateTitleHash(item.title);

  const existing = await store.getTopicByHash(workspaceId, urlHash, titleHash);
  if (existing) {
    return {
      isDuplicate: true,
      reason: `Already tracked as ${existing.status} (title: "${existing.title}").`,
    };
  }

  const recent = await store.getTopicsSince(
    workspaceId,
    daysAgo(RECENCY_WINDOW_DAYS),
  );
  for (const topic of recent) {
    const sim = calculateTitleSimilarity(item.title, topic.title);
    if (sim >= TITLE_SIMILARITY_THRESHOLD) {
      return {
        isDuplicate: true,
        reason: `Near-duplicate of "${topic.title}" (similarity ${(sim * 100).toFixed(0)}% > ${TITLE_SIMILARITY_THRESHOLD * 100}%).`,
      };
    }
  }

  return { isDuplicate: false };
}

export async function saveDiscoveredTopic(
  workspaceId: string,
  item: DiscoveredItem,
  status: TopicStatus = "DISCOVERED",
  trendEvidence?: ITopic["trendEvidence"],
): Promise<ITopic> {
  const store = await ensureStore();
  const topic: ITopic = {
    workspaceId,
    title: item.title,
    url: item.url,
    urlHash: generateUrlHash(item.url),
    titleHash: generateTitleHash(item.title),
    source: item.source,
    snippet: item.snippet,
    discoveredAt: item.retrievedAt ?? new Date(),
    status,
    trendEvidence,
  };
  return store.saveTopic(workspaceId, topic);
}
