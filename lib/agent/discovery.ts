import type { DiscoveredItem, TopicSource } from "@/lib/types";
import { fetchArxiv } from "@/lib/sources/arxiv";
import { fetchGitHub } from "@/lib/sources/github";
import { fetchHackerNews } from "@/lib/sources/hackernews";
import { fetchRss } from "@/lib/sources/rss";
import { decodeHtmlEntities } from "@/lib/utils/html";

// NOTE: discovery deliberately does NOT collapse duplicate URLs here.
//
// Two sources carrying the same story are corroboration, not noise. The old
// `dedupeByUrl` kept whichever adapter finished first and silently discarded
// the second source — the exact evidence the trend gate needs. Equivalent
// stories are now grouped in `lib/trending/evidence.ts`, which preserves every
// member and its provenance.

/** Per-source outcome of one discovery pass. Used as batch source evidence. */
export interface DiscoverySourceReport {
  source: TopicSource;
  ok: boolean;
  itemCount: number;
  /** Failure class only — never the URL, prompt or any credential. */
  error?: string;
}

export interface DiscoveryResult {
  items: DiscoveredItem[];
  reports: DiscoverySourceReport[];
}

/** Sources in a fixed order so reports are deterministic across runs. */
const SOURCE_RUNNERS: {
  source: TopicSource;
  run: (limit: number) => Promise<DiscoveredItem[]>;
}[] = [
  { source: "HackerNews", run: (n) => fetchHackerNews(n) },
  { source: "GitHub", run: (n) => fetchGitHub(n) },
  { source: "arXiv", run: (n) => fetchArxiv(n) },
  { source: "RSS", run: (n) => fetchRss(n) },
];

/**
 * Discovery pass that reports each source's outcome alongside the items.
 *
 * Shares the exact fetchers and dedupe with `discoverTopics`, and applies the
 * same interest-first ordering when interests are supplied. The only addition
 * is per-source success/failure reporting, which the shared trending cache
 * persists as source evidence. Keeping it in one place is what stops the cache
 * from growing its own parallel fetch path.
 */
export async function discoverTopicsWithReport(
  perSource = { hn: 12, github: 10, arxiv: 12, rss: 14 },
  interests?: string[] | null,
  deadlineMs?: number,
): Promise<DiscoveryResult> {
  const overallDeadline = deadlineMs ? Date.now() + deadlineMs : undefined;
  const limits: Record<TopicSource, number> = {
    HackerNews: perSource.hn,
    GitHub: perSource.github,
    arXiv: perSource.arxiv,
    RSS: perSource.rss,
    Manual: 0,
  };

  const SOURCE_TIMEOUT_MS = 15_000;
  const perSourceMs = overallDeadline
    ? Math.max(1, Math.min(SOURCE_TIMEOUT_MS, overallDeadline - Date.now()))
    : SOURCE_TIMEOUT_MS;
  const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("SourceTimeout")), ms);
      p.then(
        (v) => { clearTimeout(timer); resolve(v); },
        (e) => { clearTimeout(timer); reject(e); },
      );
    });

  const allSettledPromise = Promise.allSettled(
    SOURCE_RUNNERS.map(({ run, source }) =>
      withTimeout(run(limits[source]), perSourceMs),
    ),
  );

  const settled = overallDeadline
    ? await Promise.race([
        allSettledPromise,
        new Promise<PromiseSettledResult<any>[]>((resolve) =>
          setTimeout(() => resolve([]), Math.max(1, overallDeadline - Date.now())),
        ),
      ])
    : await allSettledPromise;

  const collected: DiscoveredItem[] = [];
  const reports: DiscoverySourceReport[] = [];

  settled.forEach((result, index) => {
    const source = SOURCE_RUNNERS[index].source;
    if (result.status === "fulfilled" && Array.isArray(result.value)) {
      const items = result.value.map((item) => ({
        ...item,
        title: decodeHtmlEntities(item.title),
        snippet: item.snippet ? decodeHtmlEntities(item.snippet) : item.snippet,
      }));
      collected.push(...items);
      reports.push({ source, ok: true, itemCount: items.length });
      return;
    }
    // Only the failure class is retained: message text from a third-party
    // fetch can contain request URLs, and this ends up in persisted evidence.
    const reason =
      result.status === "rejected" && result.reason
        ? (result.reason as Error)?.name || "SourceError"
        : "SourceError";
    reports.push({ source, ok: false, itemCount: 0, error: reason });
  });

  return { items: orderByInterest(collected, interests), reports };
}

/**
 * Stable interest-first ordering: items matching more of the caller's interest
 * keywords come first. Not a re-rank — the shared trending cache applies its
 * own scoring over the returned items, and the per-workspace judge still runs
 * afterwards. This only decides fetch order.
 */
function orderByInterest(
  items: DiscoveredItem[],
  interests?: string[] | null,
): DiscoveredItem[] {
  if (!interests || interests.length === 0) return items;

  const lowerInterests = interests.map((i) => i.toLowerCase().trim()).filter(Boolean);
  if (lowerInterests.length === 0) return items;

  return items.sort((a, b) => {
    const aText = `${a.title} ${a.snippet ?? ""}`.toLowerCase();
    const bText = `${b.title} ${b.snippet ?? ""}`.toLowerCase();
    const aMatches = lowerInterests.filter((k) => aText.includes(k)).length;
    const bMatches = lowerInterests.filter((k) => bText.includes(k)).length;
    return bMatches - aMatches;
  });
}

export async function discoverTopics(
  perSource = { hn: 12, github: 10, arxiv: 12, rss: 14 },
  interests?: string[] | null,
  deadlineMs?: number,
): Promise<DiscoveredItem[]> {
  const { items } = await discoverTopicsWithReport(perSource, interests, deadlineMs);
  return items;
}
