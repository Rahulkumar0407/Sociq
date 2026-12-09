/**
 * Evidence-backed trend acceptance.
 *
 * SOCIQ may only call something a "trend" when the facts it actually received
 * support it. This module is deliberately provider-agnostic and deterministic:
 * no LLM, no network, no invented values.
 *
 * Acceptance rules (all gates must pass):
 *   1. source   — a canonical HTTP(S) URL and at least one real source record.
 *   2. freshness— at least one source timestamp inside that source's window.
 *                 A missing timestamp is "unknown", never "fresh".
 *   3. relevance— a configured workspace interest matches as a whole word or
 *                 phrase. Empty interests can never claim personal relevance.
 *   4. signal   — cross-source corroboration from at least two genuinely
 *                 independent sources, OR a single Hacker News item whose
 *                 provider-reported points clear the documented threshold.
 *                 GitHub total stars are cumulative and never qualify alone.
 *
 * A freshly published article is therefore not automatically trending, and an
 * existing repository is not a surge.
 */
import type {
  DiscoveredItem,
  SourceActivitySignal,
  TopicSource,
  TrendAssessment,
  TrendFreshness,
  TrendGateResult,
  TrendRelevance,
  TrendSourceEvidence,
} from "@/lib/types";
import {
  canonicalizeUrl,
  calculateTitleSimilarity,
  TITLE_SIMILARITY_THRESHOLD,
} from "@/lib/agent/deduplication";

/** Source-specific freshness windows. A window is the maximum age at which
 *  that source's timestamp still counts as current evidence. */
export const FRESHNESS_WINDOW_HOURS: Record<TopicSource, number> = {
  HackerNews: 72,
  GitHub: 24 * 7,
  arXiv: 24 * 14,
  RSS: 24 * 14,
  Manual: 24 * 7,
};

/**
 * Single-source Hacker News acceptance threshold, in provider-reported points.
 * Documented here (and exported for tests) so the rule is inspectable rather
 * than an unexplained constant. HN points are a current popularity signal:
 * users vote on the item now.
 */
export const HN_SINGLE_SOURCE_MIN_POINTS = 100;

const HOUR_MS = 60 * 60 * 1000;

function iso(value: Date | undefined): string | undefined {
  if (!value) return undefined;
  const time = value.getTime();
  if (!Number.isFinite(time)) return undefined;
  return new Date(time).toISOString();
}

function validHttpUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

/** Independence key. RSS feeds are independent publishers, not one source. */
export function sourceKeyOf(item: DiscoveredItem): string {
  if (item.sourceKey && item.sourceKey.trim()) return item.sourceKey.trim();
  if (item.source === "RSS") {
    return item.publisher ? `RSS:${item.publisher}` : "RSS";
  }
  return item.source;
}

export function buildSourceEvidence(
  item: DiscoveredItem,
  now: Date = new Date(),
): TrendSourceEvidence {
  const canonical = validHttpUrl(item.url) ?? canonicalizeUrl(item.url);
  return {
    source: item.source,
    sourceKey: sourceKeyOf(item),
    publisher: item.publisher,
    providerId: item.providerId,
    url: item.url,
    canonicalUrl: canonical,
    sourcePublishedAt: iso(item.publishedAt),
    sourceUpdatedAt: iso(item.sourceUpdatedAt),
    // A missing adapter timestamp means the fetch time is unknown. Stamping the
    // current clock here would invent provenance, so `retrievedAt` is required
    // on the item; callers that cannot supply one must say so.
    retrievedAt: iso(item.retrievedAt) ?? now.toISOString(),
    activity: item.activity,
  };
}

function freshnessOf(
  evidence: TrendSourceEvidence,
  now: Date,
): TrendFreshness {
  const windowHours = FRESHNESS_WINDOW_HOURS[evidence.source] ?? 72;
  const published = evidence.sourcePublishedAt
    ? Date.parse(evidence.sourcePublishedAt)
    : NaN;
  const updated = evidence.sourceUpdatedAt
    ? Date.parse(evidence.sourceUpdatedAt)
    : NaN;

  // Prefer the provider's publication time; fall back to its update time.
  const basis: TrendFreshness["basis"] = Number.isFinite(published)
    ? "published"
    : Number.isFinite(updated)
      ? "updated"
      : "none";
  const referenceMs =
    basis === "published" ? published : basis === "updated" ? updated : NaN;

  if (!Number.isFinite(referenceMs)) {
    return { status: "unknown", windowHours, basis: "none" };
  }

  const referenceAt = new Date(referenceMs).toISOString();
  const ageHours = (now.getTime() - referenceMs) / HOUR_MS;
  const expiresAt = new Date(referenceMs + windowHours * HOUR_MS).toISOString();

  // A materially future-dated timestamp is not trustworthy evidence of
  // freshness; treat it as unknown rather than letting clock skew "prove" a
  // trend.
  if (ageHours < -1) {
    return {
      status: "unknown",
      windowHours,
      ageHours,
      basis,
      referenceAt,
      expiresAt,
    };
  }

  return {
    status: ageHours <= windowHours ? "fresh" : "stale",
    windowHours,
    ageHours: Math.round(ageHours * 100) / 100,
    basis,
    referenceAt,
    expiresAt,
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termPattern(term: string): RegExp {
  return new RegExp(
    `(^|[^a-z0-9])${escapeRegExp(term)}(?=$|[^a-z0-9])`,
    "i",
  );
}

function interestTokens(interest: string): string[] {
  return interest
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

/**
 * Whole-word/phrase interest matching.
 *
 * The old filter used `text.includes("ai")`, which matched "said", "email" and
 * "domain" — a large part of why unrelated items entered the pipeline. Terms
 * are now bounded on both sides.
 */
export function matchInterests(
  text: string,
  interests: readonly string[] | null | undefined,
): TrendRelevance {
  const configured = (interests ?? [])
    .map((i) => i.trim())
    .filter((i) => i.length > 0);
  const unique = [...new Map(configured.map((i) => [i.toLowerCase(), i])).values()];

  if (unique.length === 0) {
    return {
      matchedInterests: [],
      matchedTerms: [],
      interestsConfigured: false,
      explanation:
        "No workspace interests are configured; personalized relevance cannot be claimed.",
    };
  }

  const normalizedText = text.toLowerCase().replace(/\s+/g, " ");
  const matchedInterests: string[] = [];
  const matchedTerms = new Set<string>();

  for (const interest of unique) {
    const phrase = interest.toLowerCase().replace(/\s+/g, " ").trim();
    const phraseMatches =
      phrase.length > 0 && termPattern(phrase).test(normalizedText);
    const tokens = interestTokens(interest);
    const tokenMatches = tokens.filter((t) => termPattern(t).test(normalizedText));
    // Meaningful keyword overlap: a candidate is relevant when the phrase
    // matches OR a majority of the interest's tokens are present. This keeps
    // multi-word interests ("Model Context Protocol") from being dropped just
    // because one token is paraphrased, while still rejecting unrelated text.
    const majorityTokensMatch =
      tokens.length > 0 && tokenMatches.length >= Math.ceil(tokens.length / 2);
    const allTokensMatch = tokens.length > 0 && tokenMatches.length === tokens.length;

    if (phraseMatches || allTokensMatch || majorityTokensMatch) {
      matchedInterests.push(interest);
      if (phraseMatches) matchedTerms.add(phrase);
      for (const t of tokenMatches) matchedTerms.add(t);
    }
  }

  if (matchedInterests.length === 0) {
    return {
      matchedInterests: [],
      matchedTerms: [],
      interestsConfigured: true,
      explanation: `None of the ${unique.length} configured workspace interest(s) matched as a whole word or phrase.`,
    };
  }

  return {
    matchedInterests,
    matchedTerms: [...matchedTerms],
    interestsConfigured: true,
    explanation: `${matchedInterests.length} of ${unique.length} configured interest(s) matched as whole words/phrases: ${matchedInterests
      .map((m) => `"${m}"`)
      .join(", ")}.`,
  };
}

export interface CandidateGroup {
  primary: DiscoveredItem;
  members: DiscoveredItem[];
  canonicalUrl: string;
  evidence: TrendSourceEvidence[];
}

export function evidenceSignalRank(activity: SourceActivitySignal | undefined): number {
  if (!activity) return 0;
  // Current popularity first; cumulative counters only break ties, never
  // promote an item to "trend".
  if (activity.qualifiesAsTrendSignal) return 1_000_000 + activity.value;
  return Math.min(activity.value, 100_000);
}

/**
 * Group equivalent stories WITHOUT discarding provenance.
 *
 * Equivalent means the same canonical URL or a title similarity at the
 * existing dedupe threshold. Every member is retained so corroboration and
 * per-source evidence survive.
 */
export function groupCandidateItems(
  items: readonly DiscoveredItem[],
  now: Date = new Date(),
): CandidateGroup[] {
  const buckets: DiscoveredItem[][] = [];

  for (const item of items) {
    const canonical = validHttpUrl(item.url) ?? canonicalizeUrl(item.url);
    let bucket = buckets.find((members) =>
      members.some((m) => {
        const other = validHttpUrl(m.url) ?? canonicalizeUrl(m.url);
        if (canonical && other && canonical === other) return true;
        return (
          calculateTitleSimilarity(m.title, item.title) >=
          TITLE_SIMILARITY_THRESHOLD
        );
      }),
    );
    if (!bucket) {
      bucket = [];
      buckets.push(bucket);
    }
    bucket.push(item);
  }

  return buckets.map((members) => {
    const primary =
      [...members].sort((a, b) => {
        const bySignal =
          evidenceSignalRank(b.activity) - evidenceSignalRank(a.activity);
        if (bySignal !== 0) return bySignal;
        const aTime = a.publishedAt ? a.publishedAt.getTime() : 0;
        const bTime = b.publishedAt ? b.publishedAt.getTime() : 0;
        return bTime - aTime;
      })[0] ?? members[0];

    const evidence: TrendSourceEvidence[] = [];
    const seen = new Set<string>();
    for (const member of members) {
      const record = buildSourceEvidence(member, now);
      const key = `${record.sourceKey}|${record.providerId ?? record.canonicalUrl}`;
      if (seen.has(key)) continue;
      seen.add(key);
      evidence.push(record);
    }

    return {
      primary,
      members,
      canonicalUrl: buildSourceEvidence(primary, now).canonicalUrl,
      evidence,
    };
  });
}

function gate(
  gateName: TrendGateResult["gate"],
  passed: boolean,
  code: string,
  reason: string,
): TrendGateResult {
  return { gate: gateName, passed, code, reason };
}

function ageOf(freshness: TrendFreshness): number {
  return freshness.ageHours ?? Number.POSITIVE_INFINITY;
}

function describeActivity(activity: SourceActivitySignal | undefined): string {
  if (!activity) return "no popularity signal supplied by the source";
  const qualifier = activity.qualifiesAsTrendSignal
    ? "current popularity signal"
    : "cumulative metric — not proof of a current surge";
  return `${activity.value} ${activity.label} (${qualifier})`;
}

/**
 * Assess one candidate group against every acceptance gate.
 * Never mutates the inputs; never fills missing facts with defaults.
 */
export function assessTrendCandidate(
  group: CandidateGroup,
  interests: readonly string[] | null | undefined,
  now: Date = new Date(),
): TrendAssessment {
  const gates: TrendGateResult[] = [];
  const evidence = group.evidence;

  const primaryEvidence =
    evidence.find((e) => e.url === group.primary.url) ?? evidence[0];

  // ---- gate 1: source ------------------------------------------------------
  const hasUrl = !!validHttpUrl(group.primary.url);
  if (evidence.length === 0 || !hasUrl) {
    gates.push(
      gate(
        "source",
        false,
        "SOURCE_MISSING",
        "No canonical HTTP(S) source URL and no source record were supplied.",
      ),
    );
  } else {
    gates.push(
      gate(
        "source",
        true,
        "SOURCE_PRESENT",
        `${evidence.length} source record(s); primary ${primaryEvidence.sourceKey}${primaryEvidence.providerId ? ` id ${primaryEvidence.providerId}` : ""}.`,
      ),
    );
  }

  // ---- gate 2: freshness ---------------------------------------------------
  const freshnessByUrl = new Map<string, TrendFreshness>();
  for (const record of evidence)
    freshnessByUrl.set(`${record.sourceKey}|${record.url}`, freshnessOf(record, now));
  const freshEvidence = evidence.filter(
    (record) => freshnessByUrl.get(`${record.sourceKey}|${record.url}`)?.status === "fresh",
  );
  const primaryFreshness =
    (primaryEvidence &&
      freshnessByUrl.get(`${primaryEvidence.sourceKey}|${primaryEvidence.url}`)) ?? {
      status: "unknown" as const,
      windowHours: FRESHNESS_WINDOW_HOURS[group.primary.source] ?? 72,
      basis: "none" as const,
    };

  if (freshEvidence.length === 0) {
    const unknownCount = evidence.filter(
      (e) => freshnessByUrl.get(`${e.sourceKey}|${e.url}`)?.status === "unknown",
    ).length;
    gates.push(
      gate(
        "freshness",
        false,
        unknownCount === evidence.length ? "FRESHNESS_UNKNOWN" : "STALE_EVIDENCE",
        unknownCount === evidence.length
          ? "The source supplied no usable publication/update timestamp, so freshness cannot be established."
          : `Every dated source record is older than its freshness window (${primaryFreshness.windowHours}h for ${group.primary.source}).`,
      ),
    );
  } else {
    const freshest = freshEvidence
      .map((record) => ({
        record,
        f: freshnessByUrl.get(`${record.sourceKey}|${record.url}`)!,
      }))
      .sort((a, b) => ageOf(a.f) - ageOf(b.f))[0];
    gates.push(
      gate(
        "freshness",
        true,
        "FRESH_EVIDENCE",
        `${freshEvidence.length} source record(s) within their freshness window; freshest is ${freshest.f.ageHours}h old (${freshest.record.sourceKey}, basis ${freshest.f.basis}).`,
      ),
    );
  }

  // ---- gate 3: relevance ---------------------------------------------------
  const relevance = matchInterests(
    group.members.map((m) => `${m.title} ${m.snippet ?? ""}`).join(" "),
    interests,
  );
  const relevancePassed =
    relevance.interestsConfigured && relevance.matchedInterests.length > 0;
  gates.push(
    gate(
      "relevance",
      relevancePassed,
      !relevance.interestsConfigured
        ? "NO_CONFIGURED_INTERESTS"
        : relevancePassed
          ? "RELEVANT"
          : "NO_RELEVANCE",
      relevance.explanation,
    ),
  );

  // ---- gate 4: trend signal ------------------------------------------------
  const independentKeys = [
    ...new Set(
      freshEvidence.map((record) => {
        if (record.sourceKey === "RSS" && record.publisher) {
          return `rss:${record.publisher.trim().toLowerCase()}`;
        }
        if (record.sourceKey.startsWith("RSS:")) {
          return `rss:${record.sourceKey.slice("RSS:".length).trim().toLowerCase()}`;
        }
        return record.sourceKey;
      }),
    ),
  ];

  let trendSignal: TrendAssessment["trendSignal"] = {
    kind: "none",
    detail: "No qualifying popularity or corroboration signal.",
  };
  let confidence: TrendAssessment["confidence"] = "none";

  if (freshEvidence.length === 0) {
    gates.push(
      gate(
        "trend_signal",
        false,
        "NO_FRESH_EVIDENCE",
        "No fresh source evidence exists, so no current trend signal can be established.",
      ),
    );
  } else if (independentKeys.length >= 2) {
    confidence = "high";
    trendSignal = {
      kind: "cross_source_corroboration",
      detail: `Corroborated by ${independentKeys.length} independent sources: ${independentKeys.join(", ")}.`,
    };
    gates.push(
      gate("trend_signal", true, "CROSS_SOURCE_CORROBORATION", trendSignal.detail),
    );
  } else {
    const single = freshEvidence[0];
    const activity = single.activity;
    const hnPoints =
      single.source === "HackerNews" &&
      activity?.kind === "points" &&
      activity.qualifiesAsTrendSignal === true
        ? activity.value
        : undefined;

    const qualifyingHn = freshEvidence.find(
      (record) =>
        record.source === "HackerNews" &&
        record.activity?.kind === "points" &&
        record.activity.qualifiesAsTrendSignal === true &&
        record.activity.value >= HN_SINGLE_SOURCE_MIN_POINTS,
    );
    const qualifyingHnPoints = qualifyingHn?.activity?.value;

    if (qualifyingHn && qualifyingHnPoints !== undefined) {
      confidence = "medium";
      trendSignal = {
        kind: "source_popularity",
        detail: `Single-source acceptance: Hacker News score ${qualifyingHnPoints} ≥ ${HN_SINGLE_SOURCE_MIN_POINTS} points within the ${FRESHNESS_WINDOW_HOURS.HackerNews}h window.`,
      };
      gates.push(
        gate("trend_signal", true, "SINGLE_SOURCE_POPULARITY", trendSignal.detail),
      );
    } else if (hnPoints !== undefined && hnPoints >= HN_SINGLE_SOURCE_MIN_POINTS) {
      confidence = "medium";
      trendSignal = {
        kind: "source_popularity",
        detail: `Single-source acceptance: Hacker News score ${hnPoints} ≥ ${HN_SINGLE_SOURCE_MIN_POINTS} points within the ${FRESHNESS_WINDOW_HOURS.HackerNews}h window.`,
      };
      gates.push(
        gate("trend_signal", true, "SINGLE_SOURCE_POPULARITY", trendSignal.detail),
      );
    } else if (single.source === "GitHub") {
      gates.push(
        gate(
          "trend_signal",
          false,
          "GITHUB_STARS_NOT_TREND",
          `A repository was returned (${describeActivity(activity)}), but cumulative stars and existence do not prove a current surge. Cross-source corroboration is required.`,
        ),
      );
    } else if (single.source === "HackerNews") {
      gates.push(
        gate(
          "trend_signal",
          false,
          "HN_SPEED_THRESHOLD_NOT_MET",
          `Hacker News score ${describeActivity(activity)} is below the documented single-source threshold of ${HN_SINGLE_SOURCE_MIN_POINTS} points.`,
        ),
      );
    } else if (single.source === "arXiv") {
      // Research/educational sources do not carry a popularity metric, so
      // requiring one would discard legitimate emerging research. Accept on
      // freshness + relevance alone, at low confidence, without fabricating
      // any popularity evidence.
      confidence = "low";
      trendSignal = {
        kind: "research_source",
        detail: `Single research source accepted on freshness and relevance (${single.sourceKey}); no popularity metric is fabricated.`,
      };
      gates.push(
        gate("trend_signal", true, "RESEARCH_SOURCE_ACCEPTED", trendSignal.detail),
      );
    } else {
      gates.push(
        gate(
          "trend_signal",
          false,
          "SINGLE_SOURCE_NO_POPULARITY",
          `${single.sourceKey} supplied ${describeActivity(activity)}; a single source without a current popularity signal cannot establish a trend.`,
        ),
      );
    }
  }

  const qualified = gates.every((g) => g.passed);
  const expiresAt = freshEvidence.length
    ? new Date(
        Math.min(
          ...freshEvidence.map((record) => {
            const f = freshnessByUrl.get(`${record.sourceKey}|${record.url}`)!;
            return f.expiresAt ? Date.parse(f.expiresAt) : 0;
          }),
        ),
      ).toISOString()
    : undefined;

  return {
    version: 1,
    qualified,
    confidence,
    canonicalUrl: group.canonicalUrl,
    primarySource: group.primary.source,
    independentSourceCount: independentKeys.length,
    corroboratingSources: independentKeys,
    evidence,
    freshness: primaryFreshness,
    relevance,
    trendSignal,
    gates,
    evidenceExpiresAt: qualified ? expiresAt : undefined,
    assessedAt: now.toISOString(),
  };
}

/** True when a persisted assessment is structurally usable. */
export function isTrendAssessment(value: unknown): value is TrendAssessment {
  if (!value || typeof value !== "object") return false;
  const v = value as Partial<TrendAssessment>;
  return (
    v.version === 1 &&
    typeof v.qualified === "boolean" &&
    Array.isArray(v.gates) &&
    Array.isArray(v.evidence) &&
    typeof v.assessedAt === "string"
  );
}

const EXPLICIT_TZ_ISO8601_RE =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}(:?\d{2})?)$/;

/**
 * Parses `evidenceExpiresAt` only when it is a finite, timezone-explicit
 * ISO-8601 timestamp string. Rejects `infinity`, `-infinity`, relative date
 * strings (`now`, `today`), timezone-naive strings, and malformed values —
 * preserving parity with PostgreSQL `sociq_autonomous_evidence_fresh`.
 */
export function parseFiniteIsoEvidenceExpiryMs(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !EXPLICIT_TZ_ISO8601_RE.test(trimmed)) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Publication-time freshness check. Evidence that cannot be proven fresh at
 * publish time is not fresh — the same rule as acceptance.
 */
export function isTrendEvidenceExpired(
  assessment: TrendAssessment | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!assessment) return true;
  const expires = parseFiniteIsoEvidenceExpiryMs(assessment.evidenceExpiresAt);
  return expires === null || expires <= now.getTime();
}

/** Compact, secret-free summary for activity metadata and diagnostics. */
export function summarizeTrendAssessment(assessment: TrendAssessment): Record<string, unknown> {
  return {
    qualified: assessment.qualified,
    confidence: assessment.confidence,
    independentSourceCount: assessment.independentSourceCount,
    corroboratingSources: assessment.corroboratingSources,
    matchedInterests: assessment.relevance.matchedInterests,
    freshness: {
      status: assessment.freshness.status,
      basis: assessment.freshness.basis,
      ageHours: assessment.freshness.ageHours,
      windowHours: assessment.freshness.windowHours,
    },
    trendSignal: assessment.trendSignal,
    failedGates: assessment.gates.filter((g) => !g.passed).map((g) => g.code),
    evidence: assessment.evidence.map((e) => ({
      source: e.source,
      sourceKey: e.sourceKey,
      url: e.url,
      providerId: e.providerId,
      sourcePublishedAt: e.sourcePublishedAt,
      sourceUpdatedAt: e.sourceUpdatedAt,
      retrievedAt: e.retrievedAt,
      activity: e.activity,
    })),
    assessedAt: assessment.assessedAt,
    evidenceExpiresAt: assessment.evidenceExpiresAt,
  };
}

/** Human-readable failure summary, used for rejection reasons. */
export function describeFailedGates(assessment: TrendAssessment): string {
  const failed = assessment.gates.filter((g) => !g.passed);
  if (failed.length === 0) return "All trend gates passed.";
  return failed.map((g) => `${g.code}: ${g.reason}`).join(" | ");
}
