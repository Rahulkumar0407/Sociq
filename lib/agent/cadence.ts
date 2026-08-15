import { ensureStore } from "@/lib/db/connect";

const MIN_GAP_MS = 3 * 60 * 60 * 1000; // 3 hours
const MAX_POSTS_PER_24H = 4;
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;

function hoursSince(date: Date): number {
  return (Date.now() - new Date(date).getTime()) / (60 * 60 * 1000);
}

export async function checkPublishingCadence(workspaceId: string): Promise<{
  canPublish: boolean;
  reason?: string;
  nextAvailableAt?: Date;
}> {
  const store = await ensureStore();
  const posts = await store.getPosts(workspaceId);
  if (posts.length === 0) {
    return { canPublish: true };
  }

  const lastPost = posts[0]; // posts are sorted desc by publishedAt
  const sinceLast = hoursSince(lastPost.publishedAt);

  if (sinceLast < 3) {
    const next = new Date(
      new Date(lastPost.publishedAt).getTime() + MIN_GAP_MS,
    );
    return {
      canPublish: false,
      reason: `Cadence limit: Last post published ${sinceLast.toFixed(1)}h ago (min 3h required).`,
      nextAvailableAt: next,
    };
  }

  const cutoff = Date.now() - WINDOW_24H_MS;
  const last24 = posts.filter(
    (p) => new Date(p.publishedAt).getTime() >= cutoff,
  );
  if (last24.length >= MAX_POSTS_PER_24H) {
    const oldestInWindow = last24[last24.length - 1];
    const next = new Date(
      new Date(oldestInWindow.publishedAt).getTime() + WINDOW_24H_MS,
    );
    return {
      canPublish: false,
      reason: `Cadence limit: ${last24.length} posts published in the last 24h (max ${MAX_POSTS_PER_24H}).`,
      nextAvailableAt: next,
    };
  }

  return { canPublish: true };
}
