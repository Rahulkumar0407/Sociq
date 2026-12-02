import type { IActivity, IPost, ITopic } from "@/lib/types";
import { ensureStore } from "@/lib/db/connect";

const CYCLE_INTERVAL_MS = 30 * 60 * 1000;

export interface FeedPost extends IPost {
  topic?: { title: string; url: string; source: string };
}

export async function getFeed(
  workspaceId: string,
  limit = 50,
): Promise<FeedPost[]> {
  const store = await ensureStore();
  await store.init();
  const posts = await store.getPosts(workspaceId, limit);
  const topics = await store.getTopics(workspaceId);
  const topicMap = new Map<string, ITopic>();
  topics.forEach((t) => topicMap.set(t._id!, t));

  return posts.map((p) => {
    const t = topicMap.get(p.topicId);
    return {
      ...p,
      topic: t
        ? { title: t.title, url: t.url, source: t.source }
        : { title: p.title, url: "", source: "RSS" },
    };
  });
}

export interface StatusView {
  status: "idle" | "processing";
  isProcessing: boolean;
  persona: string;
  lastDiscoveryAt?: Date;
  lastPublicationAt?: Date;
  lastRunAt?: Date;
  nextScheduledRun: Date;
  metrics: {
    topicsDiscovered: number;
    topicsRejected: number;
    topicsQueued: number;
    postsPublished: number;
    duplicatesAvoided: number;
    rejectionRate: string;
  };
}

const STALE_LOCK_MS = 15 * 60 * 1000;

export async function getStatus(workspaceId: string): Promise<StatusView> {
  const store = await ensureStore();
  await store.init();
  const state = await store.getAgentState(workspaceId);

  // A crash or a killed worker can leave `isProcessing` stuck true. Treat a
  // lock older than STALE_LOCK_MS as stale: report idle (and clear the flag
  // best-effort) instead of an indefinite "Working" state in the UI.
  const lastUpdate = state.updatedAt ? new Date(state.updatedAt).getTime() : 0;
  const lockStale =
    Boolean(state.isProcessing) && Date.now() - lastUpdate > STALE_LOCK_MS;
  if (lockStale) {
    try {
      await store.updateAgentState(workspaceId, { isProcessing: false });
    } catch {
      // Best-effort; reporting idle is still correct.
    }
    state.isProcessing = false;
  }
  const m = {
    topicsDiscovered: state.topicsDiscovered,
    topicsRejected: state.topicsRejected,
    topicsQueued: state.topicsQueued,
    postsPublished: state.postsPublished,
    duplicatesAvoided: state.duplicatesAvoided,
  };
  const rate =
    m.topicsDiscovered > 0
      ? ((m.topicsRejected / m.topicsDiscovered) * 100).toFixed(1) + "%"
      : "0.0%";

  const base = state.lastRunAt ? new Date(state.lastRunAt).getTime() : Date.now();
  const next = new Date(base + CYCLE_INTERVAL_MS);

  return {
    status: state.isProcessing ? "processing" : "idle",
    isProcessing: state.isProcessing,
    persona: state.agentName,
    lastDiscoveryAt: state.lastDiscoveryAt,
    lastPublicationAt: state.lastPublicationAt,
    lastRunAt: state.lastRunAt,
    nextScheduledRun: next,
    metrics: { ...m, rejectionRate: rate },
  };
}

export async function getActivities(
  workspaceId: string,
  limit = 50,
): Promise<IActivity[]> {
  const store = await ensureStore();
  await store.init();
  return store.getActivities(workspaceId, limit);
}

export interface TopicView extends ITopic {
  decision: "ACCEPT" | "REJECT" | "PENDING";
}

export async function getTopicViews(
  workspaceId: string,
  limit = 200,
  opts?: { includeRejected?: boolean; includeDismissed?: boolean },
): Promise<TopicView[]> {
  const store = await ensureStore();
  await store.init();
  const topics = await store.getTopics(workspaceId, { limit });
  const filtered = topics.filter((t) => {
    if (!opts?.includeDismissed && t.status === "DISMISSED") return false;
    if (!opts?.includeRejected && t.status === "REJECTED") return false;
    return true;
  });

  return filtered.map((t) => {
    let decision: TopicView["decision"] = "PENDING";
    if (t.status === "REJECTED") decision = "REJECT";
    else if (["ACCEPTED", "PUBLISHED", "EVALUATED"].includes(t.status)) decision = "ACCEPT";
    return { ...t, decision };
  });
}

export async function getCounts(workspaceId: string): Promise<{
  posts: number;
  topics: number;
  rejected: number;
  activities: number;
}> {
  const store = await ensureStore();
  await store.init();
  const [posts, topics, activities] = await Promise.all([
    store.getPosts(workspaceId),
    store.getTopics(workspaceId),
    store.getActivities(workspaceId),
  ]);
  return {
    posts: posts.length,
    topics: topics.length,
    rejected: topics.filter((t) => t.status === "REJECTED").length,
    activities: activities.length,
  };
}
