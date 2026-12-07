import type {
  DiscoveredItem,
  ITrendingCandidate,
  TopicSource,
} from "@/lib/types";
import { scoreTopicDeterministically } from "@/lib/agent/judge";
import {
  buildSourceEvidence,
  evidenceSignalRank,
} from "@/lib/trending/evidence";
import {
  canonicalizeUrl,
  calculateTitleSimilarity,
  generateTitleHash,
  generateUrlHash,
  TITLE_SIMILARITY_THRESHOLD,
} from "@/lib/agent/deduplication";

/* ==========================================================================
   BATCH BUILDER
   Turns one discovery pass into ranked, persona-free candidates for exactly
   one canonical interest combination.

   Deliberately contains NO LLM call. Ranking is deterministic and runs once
   per batch (not once per user, not once per topic). `llmRankingCalls` is
   persisted as 0 on every batch so the "at most once per batch" cost rule is
   observable rather than merely asserted.
   ========================================================================== */

/** Cap candidates stored per batch. Bounds JSONB size and the downstream
 *  per-workspace judge budget without starving niche interest sets. */
export const TRENDING_CANDIDATE_LIMIT = 40;

/**
 * Human-readable match terms for a canonical interest ID.
 *
 * The deterministic scorer matches raw substrings, so it needs words, not
 * `ai-llms` / `custom:llm-routing`. Splitting on the ID separators gives terms
 * that actually occur in a title or snippet, and keeps the shared batch
 * persona-free.
 */
export function interestMatchTerms(interestIds: readonly string[]): string[] {
  const terms = new Set<string>();
  for (const id of interestIds) {
    for (const part of id.split(/[^a-z0-9]+/i)) {
      const word = part.trim();
      // Very short words match everywhere and would flatten the ranking.
      if (word.length >= 3) terms.add(word.toLowerCase());
    }
  }
  return [...terms];
}

/** Which canonical interest IDs actually matched this item's text. */
function matchedInterestIds(
  item: DiscoveredItem,
  interestIds: readonly string[],
): string[] {
  const text = `${item.title} ${item.snippet ?? ""}`.toLowerCase();
  return interestIds.filter((id) => {
    const terms = interestMatchTerms([id]);
    return terms.some((t) => text.includes(t));
  });
}

interface GroupedItem {
  /** Highest-signal item wins; see compareSignal. */
  primary: DiscoveredItem;
  /** Every source that carried this story, for cross-source corroboration. */
  sources: TopicSource[];
  /** Every member, retained so per-source evidence is never discarded. */
  members: DiscoveredItem[];
}

/**
 * Order two copies of the same story so the most informative copy is kept.
 *
 * Contract: a POSITIVE return means `a` is more informative than `b`. Callers
 * pass the challenger first (`compareSignal(item, target.primary) > 0`), so
 * every term is `a - b`; subtracting in the other direction inverts the merge
 * and keeps the least informative copy.
 *
 * Higher evidence signal rank wins first (current popularity via
 * `evidenceSignalRank`); then richer snippets beat emptier ones; then source
 * quality (arXiv > GitHub > RSS > HN, matching the editorial scorer); then
 * title length as a proxy for specificity. Exact ties on all terms keep the
 * incumbent, i.e. the copy that arrived first — arrival order is the final
 * tie-break.
 */
function compareSignal(a: DiscoveredItem, b: DiscoveredItem): number {
  const bySignalRank = evidenceSignalRank(a.activity) - evidenceSignalRank(b.activity);
  if (bySignalRank !== 0) return bySignalRank;

  const snippetLen = (a.snippet?.length ?? 0) - (b.snippet?.length ?? 0);
  if (snippetLen !== 0) return snippetLen;

  const quality = (i: DiscoveredItem) =>
    i.source === "arXiv" ? 4 : i.source === "GitHub" ? 3 : i.source === "RSS" ? 2 : 1;
  const byQuality = quality(a) - quality(b);
  if (byQuality !== 0) return byQuality;

  return a.title.length - b.title.length;
}

/**
 * Collapse the same story arriving from several sources.
 *
 * `discoverTopics` intentionally retains duplicate URLs (corroboration is
 * evidence); this pass collapses the same story arriving from several sources
 * (an arXiv paper and its HN thread are one story, not two), reusing the
 * repository's existing similarity helper and threshold so the notion of
 * "duplicate" stays consistent with `memory.ts`. Every member is retained for
 * evidence.
 */
export function dedupeStories(items: readonly DiscoveredItem[]): GroupedItem[] {
  const groups: GroupedItem[] = [];

  for (const item of items) {
    const titleKey = generateTitleHash(item.title);

    const target = groups.find(
      (g) =>
        canonicalizeUrl(g.primary.url) === canonicalizeUrl(item.url) ||
        generateTitleHash(g.primary.title) === titleKey ||
        calculateTitleSimilarity(g.primary.title, item.title) >=
          TITLE_SIMILARITY_THRESHOLD,
    );

    if (!target) {
      groups.push({ primary: item, sources: [item.source], members: [item] });
      continue;
    }

    target.members.push(item);
    if (!target.sources.includes(item.source)) target.sources.push(item.source);
    if (compareSignal(item, target.primary) > 0) target.primary = item;
  }

  return groups;
}

export interface BuildBatchInput {
  items: readonly DiscoveredItem[];
  canonicalInterestIds: readonly string[];
  limit?: number;
  /** Source-level outcome of the discovery pass, persisted as evidence. */
  sourceReport: {
    fetchedAt: string;
    sources: { source: TopicSource; ok: boolean; itemCount: number }[];
    sourceErrors?: string[];
  };
}

/**
 * Rank and persist-ready the candidates for one batch.
 *
 * `now` is passed in rather than read from the clock so the batch's
 * `fetchedAt` is a single consistent instant for every candidate.
 */
export function buildTrendingCandidates({
  items,
  canonicalInterestIds,
  limit = TRENDING_CANDIDATE_LIMIT,
  sourceReport,
}: BuildBatchInput): ITrendingCandidate[] {
  const matchTerms = interestMatchTerms(canonicalInterestIds);
  const grouped = dedupeStories(items);
  const fetchedAt = new Date(sourceReport.fetchedAt);

  const candidates: ITrendingCandidate[] = grouped.map((group) => {
    const item = group.primary;
    const matched = matchedInterestIds(item, canonicalInterestIds);

    // Same scorer the per-workspace judge uses, minus persona: the shared
    // batch must not encode anyone's identity or editorial preferences.
    const score = scoreTopicDeterministically(item, null, matchTerms);

    return {
      title: item.title,
      url: item.url,
      urlHash: generateUrlHash(item.url),
      titleHash: generateTitleHash(item.title),
      source: item.source,
      snippet: item.snippet,
      publishedAt: item.publishedAt ? new Date(item.publishedAt).toISOString() : undefined,
      fetchedAt: sourceReport.fetchedAt,
      editorialScore: score.totalScore,
      scoreBreakdown: {
        technicalSignificance: score.technicalSignificance,
        novelty: score.novelty,
        practicalImpact: score.practicalImpact,
        // Reuses the repo-wide `ScoreBreakdown` so the shared pre-ranking and
        // the per-workspace judge cannot drift onto different scales. The
        // field NAME is inherited from that shared type; the VALUE here is
        // interest relevance, because this scorer runs with persona = null.
        personaAlignment: score.personaAlignment,
        sourceQuality: score.sourceQuality,
      },
      interestMatches: matched,
      rationale: group.sources.length > 1
        ? `Corroborated across ${group.sources.join(", ")}.`
        : `Single-source match from ${item.source}.`,
      sources: group.sources,
      evidence: group.members.map((member) =>
        buildSourceEvidence(member, fetchedAt),
      ),
    };
  });

  // Deterministic ordering: score desc, then recency desc, then title asc.
  candidates.sort((a, b) => {
    if (b.editorialScore !== a.editorialScore) {
      return b.editorialScore - a.editorialScore;
    }
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    if (bTime !== aTime) return bTime - aTime;
    return a.title.localeCompare(b.title);
  });

  return candidates.slice(0, limit);
}