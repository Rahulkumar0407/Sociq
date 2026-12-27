import type {
  DiscoveredItem,
  ITrendingCandidate,
  ITrendingBatch,
  IWorkspaceInterest,
  TopicSource,
  TrendingBatchKey,
} from "@/lib/types";
import type { StorageBackend } from "@/lib/db/backend";
import { TRENDING_MAX_ATTEMPTS } from "@/lib/db/backend";
import { discoverTopicsWithReport } from "@/lib/agent/discovery";
import { buildTrendingCandidates, dedupeStories } from "@/lib/trending/batch";
import {
  TRENDING_DISCOVERY_DIMS,
  fingerprintForKeywords,
  istDateKey,
} from "@/lib/trending/canonical";
import { calculateNextRetry } from "@/lib/automation/queue";

/* ==========================================================================
   SHARED TRENDING CACHE SERVICE
   --------------------------------------------------------------------------
   One entry point, `ensureTrendingBatch`, serves BOTH callers:
     - the daily scheduled refresh (all workspaces, once per IST date);
     - the on-demand cold-cache path (one workspace, right now).

   Both go through the same atomic claim, so a cold-cache request and the
   scheduled refresh racing on the same interest combination still produce
   exactly ONE discovery + ranking pass. That is the whole point of the cache.
   ========================================================================== */

/** Days of batch history retained. Covers generation + debugging needs. */
export const TRENDING_RETENTION_DAYS = 14;
export const TRENDING_DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const TRENDING_MAX_STALE_MS = 72 * 60 * 60 * 1000;

/**
 * Concurrent cold-cache requests for the same key within one process collapse
 * onto one build promise.
 *
 * This is the in-process half of the dedupe guarantee; the atomic DB claim is
 * the cross-process half. Without it, N simultaneous requests landing on one
 * warm serverless instance would each start discovery before the claim could
 * take effect.
 */
const inFlightBuilds = new Map<string, Promise<ITrendingBatch>>();

export type DiscoveryResult = {
  items: DiscoveredItem[];
  reports: { source: TopicSource; ok: boolean; itemCount: number; error?: string }[];
};

export type TrendingFreshness = "fresh" | "stale" | "building";

export interface TrendingBatchRef {
  batch: ITrendingBatch;
  /**
   * `fresh`    — today's batch, built and ready.
   * `stale`    — an earlier date's batch, explicitly marked. Never presented
   *              as today's data.
   * `building` — held by another worker or not yet built; the caller should
   *              surface a loading state rather than invent topics.
   */
  freshness: TrendingFreshness;
}

export interface EnsureTrendingBatchOptions {
  store: StorageBackend;
  /** Raw interest keywords exactly as the workspace saved them. */
  interestKeywords: readonly string[];
  /** Overridable for deterministic tests. Defaults to the current IST date. */
  batchDate?: string;
  /**
   * Build inline when this caller wins the claim. `false` returns a
   * `building`/`stale` ref immediately — the on-demand "loading state" path.
   */
  buildInline?: boolean;
  /** Test seam: keeps the offline suite off the live sources. */
  discovery?: () => Promise<DiscoveryResult>;
  /** Test seam: keeps offline cache tests off live inference providers. */
  rankCandidates?: (
    candidates: readonly ITrendingCandidate[],
    interestIds: readonly string[],
  ) => Promise<{ candidates: ITrendingCandidate[]; provider: "groq" | "gemini"; model: string }>;
  workerId?: string;
}

function configuredDuration(name: string, fallback: number, max: number): number {
  const configured = Number(process.env[name]);
  return Number.isFinite(configured) && configured > 0
    ? Math.min(configured * 60 * 60 * 1000, max)
    : fallback;
}

function trendingCacheTtlMs(): number {
  return configuredDuration(
    "TRENDING_CACHE_TTL_HOURS",
    TRENDING_DEFAULT_CACHE_TTL_MS,
    14 * 24 * 60 * 60 * 1000,
  );
}

function trendingMaxStaleMs(): number {
  const raw = process.env.TRENDING_MAX_STALE_HOURS;
  if (raw === undefined || raw.trim() === "") return TRENDING_MAX_STALE_MS;
  const configuredHours = Number(raw);
  if (!Number.isFinite(configuredHours) || configuredHours < 0) {
    return TRENDING_MAX_STALE_MS;
  }
  return Math.min(configuredHours * 60 * 60 * 1000, 14 * 24 * 60 * 60 * 1000);
}

function isFreshReadyBatch(batch: ITrendingBatch, now = Date.now()): boolean {
  const expiresAt = Date.parse(batch.sourceEvidence.expiresAt ?? "");
  return batch.status === "ready" && Number.isFinite(expiresAt) && expiresAt > now;
}

function isPermittedStaleBatch(batch: ITrendingBatch, now = Date.now()): boolean {
  const fetchedAt = Date.parse(batch.sourceEvidence.fetchedAt);
  return (
    batch.status === "ready" &&
    Number.isFinite(fetchedAt) &&
    fetchedAt <= now &&
    now - fetchedAt <= trendingMaxStaleMs()
  );
}

function nextBatchDate(date: string): string {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function isLegacyLlmBatchFailure(lastError?: string | null): boolean {
  if (!lastError) return false;
  return /All supported LLM providers failed|No LLM provider is configured|LLM_NO_PROVIDER_CONFIGURED|Discovery ranking|AI_PROVIDER_REQUIRED/i.test(
    lastError,
  );
}

/**
 * Keep error text safe to persist in a shared, readable row.
 *
 * A third-party fetch failure can embed the request URL; a provider error can
 * embed more. Only the class and a short prefix are kept.
 */
function sanitiseError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.replace(/https?:\/\/\S+/g, "[url]").slice(0, 300);
}

/**
 * Run one discovery + ranking pass and persist the batch.
 *
 * On failure the batch is parked as `failed` with bounded, backed-off retry
 * metadata rather than left `running` — a stranded `running` row would only be
 * reclaimed after the full lease, which is far too slow for a daily refresh.
 */
async function runBatchBuild(
  store: StorageBackend,
  batch: ITrendingBatch,
  options: EnsureTrendingBatchOptions,
): Promise<ITrendingBatch> {
  const fetchedAt = new Date().toISOString();

  try {
    const discovery = options.discovery ?? (() => discoverTopicsWithReport());
    const { items, reports } = await discovery();

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("Discovery returned no items for this interest set.");
    }

    const sourceErrors = reports
      .filter((r) => !r.ok)
      .map((r) => `${r.source}: ${sanitiseError(r.error ?? "failed")}`);

    const sourceEvidence = {
      fetchedAt,
      sources: reports.map((r) => ({
        source: r.source,
        ok: r.ok,
        itemCount: r.itemCount,
      })),
      rawItemCount: items.length,
      dedupedItemCount: dedupeStories(items).length,
      ...(sourceErrors.length ? { sourceErrors } : {}),
    };

    const candidates = buildTrendingCandidates({
      items,
      canonicalInterestIds: batch.canonicalInterestIds,
      sourceReport: sourceEvidence,
    });

    if (candidates.length === 0) {
      throw new Error("No candidates survived raw public research filtering for this interest set.");
    }

    // Layer A (Shared Public Research Cache) makes ZERO LLM calls.
    // Personalized AI ranking/evaluation happens strictly in Layer B using
    // each workspace's own BYOK credentials.
    const expiresAt = new Date(Date.now() + trendingCacheTtlMs()).toISOString();
    const completedEvidence = {
      ...sourceEvidence,
      expiresAt,
    };
    const claimFence = {
      workerId: batch.lockedBy!,
      attemptCount: batch.attemptCount,
    };
    const completed = await store.updateTrendingBatch(batch._id!, {
      status: "ready",
      candidates,
      llmRankingCalls: 0,
      sourceEvidence: completedEvidence,
      lastError: undefined,
      nextAttemptAt: undefined,
      lockedAt: undefined,
      lockedBy: undefined,
      leaseExpiresAt: undefined,
      completedAt: new Date(),
    }, claimFence);

    if (completed) return completed;
    return (await store.getTrendingBatch(batch)) ?? batch;
  } catch (err) {
    const message = sanitiseError(err);
    const retry = calculateNextRetry(batch.attemptCount, batch.maxAttempts, new Date());

    const failed = await store.updateTrendingBatch(batch._id!, {
      status: "failed",
      lastError: message,
      nextAttemptAt: retry.isDeadLetter ? undefined : retry.nextRunAt,
      lockedAt: undefined,
      lockedBy: undefined,
      leaseExpiresAt: undefined,
    }, {
      workerId: batch.lockedBy!,
      attemptCount: batch.attemptCount,
    });

    return failed ?? (await store.getTrendingBatch(batch)) ?? { ...batch, status: "failed", lastError: message };
  }
}

async function createPendingBatch(
  store: StorageBackend,
  key: TrendingBatchKey,
  interestIds: string[],
): Promise<ITrendingBatch> {
  return store.createTrendingBatch({
    ...key,
    canonicalInterestIds: interestIds,
    status: "pending",
    candidates: [],
    sourceEvidence: {
      fetchedAt: new Date().toISOString(),
      sources: [],
      rawItemCount: 0,
      dedupedItemCount: 0,
    },
    llmRankingCalls: 0,
    maxAttempts: TRENDING_MAX_ATTEMPTS,
  });
}

/** Most recent READY batch strictly before this date, for stale fallback. */
async function findStaleBatch(
  store: StorageBackend,
  key: TrendingBatchKey,
): Promise<ITrendingBatch | null> {
  const batch = await store.getLatestReadyTrendingBatch(
    key.interestFingerprint,
    key,
    nextBatchDate(key.batchDate),
    retentionCutoffDate(key.batchDate),
  );
  return batch && isPermittedStaleBatch(batch) ? batch : null;
}

/**
 * Get today's shared batch for a set of interest keywords, building it on a
 * cold cache.
 *
 * Concurrency-safe end to end: two workspaces with identical interests that
 * arrive together cause ONE build. The loser receives a `building` (or
 * `stale`) ref and picks up the winner's result on its next call.
 */
export async function ensureTrendingBatch(
  options: EnsureTrendingBatchOptions,
): Promise<TrendingBatchRef> {
  const { store, interestKeywords } = options;
  const batchDate = options.batchDate ?? istDateKey();
  const buildInline = options.buildInline ?? true;

  const { interestIds, fingerprint } = fingerprintForKeywords(interestKeywords);
  const key: TrendingBatchKey = {
    batchDate,
    interestFingerprint: fingerprint,
    ...TRENDING_DISCOVERY_DIMS,
  };
  const cacheKey = fingerprint;

  const existing = await store.getTrendingBatch(key);

  if (existing && isFreshReadyBatch(existing)) {
    return { batch: existing, freshness: "fresh" };
  }

  // The key's date is bookkeeping, not a discovery dimension. Reuse an
  // unexpired batch from the preceding dates for this same canonical key.
  const recent = await store.getLatestReadyTrendingBatch(
    fingerprint,
    key,
    nextBatchDate(batchDate),
    retentionCutoffDate(batchDate),
  );
  if (recent && isFreshReadyBatch(recent)) {
    return { batch: recent, freshness: recent.batchDate === batchDate ? "fresh" : "stale" };
  }

  if (!buildInline) {
    // Non-blocking path. Never starts a build inline: return the best usable
    // state so the caller can render a loading state or last valid batch.
    if (inFlightBuilds.has(cacheKey)) {
      return { batch: existing ?? (await createPendingBatch(store, key, interestIds)), freshness: "building" };
    }
    const stale = (existing && isPermittedStaleBatch(existing) ? existing : null) ??
      (await findStaleBatch(store, key));
    if (stale) return { batch: stale, freshness: "stale" };
    if (existing) return { batch: existing, freshness: "building" };
    return {
      batch: await createPendingBatch(store, key, interestIds),
      freshness: "building",
    };
  }

  // In-flight within this process: join the existing build rather than racing.
  const joined = inFlightBuilds.get(cacheKey);
  if (joined) {
    const batch = await joined;
    if (isFreshReadyBatch(batch)) return { batch, freshness: "fresh" };
    const stale = (existing && isPermittedStaleBatch(existing) ? existing : null) ??
      (await findStaleBatch(store, key));
    if (stale) return { batch: stale, freshness: "stale" };
    return { batch, freshness: "building" };
  }

  const build = (async (): Promise<ITrendingBatch> => {
    let pending = existing ?? (await createPendingBatch(store, key, interestIds));
    if (
      pending._id &&
      pending.status === "failed" &&
      isLegacyLlmBatchFailure(pending.lastError)
    ) {
      const reset = await store.updateTrendingBatch(pending._id, {
        status: "pending",
        attemptCount: 0,
        lastError: undefined,
        nextAttemptAt: undefined,
        lockedAt: undefined,
        lockedBy: undefined,
        leaseExpiresAt: undefined,
      });
      if (reset) pending = reset;
    }

    const claimed = await store.claimTrendingBatches(
      options.workerId ?? `inline_${cacheKey}`,
      1,
      { batchDate, key },
    );
    const won = claimed.find((b) => b.interestFingerprint === fingerprint);

    if (!won) {
      // Another worker won the claim. Return their row so the caller reports
      // a loading state (or picks up their finished batch) instead of doing
      // duplicate work.
      return (await store.getTrendingBatch(key)) ?? pending;
    }

    return runBatchBuild(store, won, options);
  })();

  inFlightBuilds.set(cacheKey, build);

  try {
    const batch = await build;

    if (isFreshReadyBatch(batch)) return { batch, freshness: "fresh" };

    // Build failed. Serve the most recent valid batch, explicitly marked
    // stale, so the workspace is not left with nothing at all.
    const stale = (existing && isPermittedStaleBatch(existing) ? existing : null) ??
      (await findStaleBatch(store, key));
    if (stale) return { batch: stale, freshness: "stale" };

    return { batch, freshness: "building" };
  } finally {
    inFlightBuilds.delete(cacheKey);
  }
}

/* ==========================================================================
   DAILY SCHEDULED REFRESH
   ========================================================================== */

export interface RefreshMetrics {
  batchDate: string;
  workspacesConsidered: number;
  /** Distinct canonical interest combinations across the whole system. */
  uniqueCombinations: number;
  batchesReady: number;
  batchesBuilt: number;
  batchesAlreadyReady: number;
  batchesFailed: number;
  /** In flight elsewhere or not yet attempted. Neither is a failure. */
  batchesDeferred: number;
  /** Shared ranking calls performed by this refresh, surfaced for audit. */
  llmRankingCalls: number;
  retentionDeleted: number;
  durationMs: number;
}

/**
 * Refresh every distinct interest combination for one IST date.
 *
 * Combinations are deduplicated system-wide BEFORE any discovery runs, so two
 * users with the same interests cost one pass between them. Batches already
 * `ready` for the date are not regenerated; a failed-but-retryable batch is
 * picked up again.
 */
export async function refreshTrendingBatchesForDate(options: {
  store: StorageBackend;
  batchDate?: string;
  workerId?: string;
  /** Test seam: keeps the offline suite off the live sources. */
  discovery?: () => Promise<DiscoveryResult>;
  /** Test seam: keeps offline cache tests off live inference providers. */
  rankCandidates?: EnsureTrendingBatchOptions["rankCandidates"];
}): Promise<RefreshMetrics> {
  const started = Date.now();
  const { store } = options;
  const batchDate = options.batchDate ?? istDateKey();

  const interests = await store.listAllWorkspaceInterests();

  // Group a workspace's interests into ONE set before fingerprinting. A
  // workspace's key is the fingerprint of its whole canonical set, so
  // fingerprinting each stored keyword row individually would split one
  // workspace across many batches and destroy sharing.
  const byWorkspace = new Map<string, string[]>();
  for (const row of interests) {
    const list = byWorkspace.get(row.workspaceId) ?? [];
    list.push(row.keyword);
    byWorkspace.set(row.workspaceId, list);
  }

  // System-wide dedupe: fingerprint -> the keywords that produced it, so all
  // workspaces sharing a combination cost exactly one pass between them.
  const combos = new Map<
    string,
    { fingerprint: string; keywords: string[]; interestIds: string[] }
  >();

  for (const keywords of byWorkspace.values()) {
    const { interestIds, fingerprint } = fingerprintForKeywords(keywords);
    // A workspace with no usable interests yields no ids and no batch.
    if (!interestIds.length) continue;

    const seen = combos.get(fingerprint);
    if (seen) seen.keywords.push(...keywords);
    else combos.set(fingerprint, { fingerprint, keywords: [...keywords], interestIds });
  }

  let batchesBuilt = 0;
  let batchesAlreadyReady = 0;
  let batchesFailed = 0;
  let batchesDeferred = 0;
  let llmRankingCalls = 0;

  // Sequential by design: each pass fans out to four public feeds, so
  // unbounded parallelism here would be a rate-limit bug, not a speed-up.
  for (const combo of combos.values()) {
    const ref = await ensureTrendingBatch({
      store,
      interestKeywords: combo.keywords,
      batchDate,
      buildInline: true,
      workerId: options.workerId,
      discovery: options.discovery,
      rankCandidates: options.rankCandidates,
    });

    // Classify against TODAY'S batch row, not against `ref`. When a build
    // fails, `ref` deliberately carries an older valid batch so the workspace
    // is not left empty — counting that as a success would report a failed
    // refresh as green and hide the failure from the run metrics.
    const { fingerprint } = fingerprintForKeywords(combo.keywords);
    const todayRow = await store.getTrendingBatch({
      batchDate,
      interestFingerprint: fingerprint,
      ...TRENDING_DISCOVERY_DIMS,
    });

    if (todayRow?.status === "ready") {
      if (todayRow.completedAt && todayRow.completedAt.getTime() >= started) {
        batchesBuilt++;
        llmRankingCalls += todayRow.llmRankingCalls ?? 0;
      } else {
        batchesAlreadyReady++;
      }
    } else if (todayRow?.status === "failed") batchesFailed++;
    else if (ref.freshness === "fresh" && ref.batch.status === "ready") batchesAlreadyReady++;
    else batchesDeferred++;
  }

  const retentionDeleted = await store.deleteTrendingBatchesBefore(
    retentionCutoffDate(batchDate),
  );

  return {
    batchDate,
    workspacesConsidered: byWorkspace.size,
    uniqueCombinations: combos.size,
    batchesReady: await store.countReadyTrendingBatches(batchDate),
    batchesBuilt,
    batchesFailed,
    // In flight elsewhere or not yet attempted. Neither is a failure.
    batchesDeferred,
    batchesAlreadyReady,
    llmRankingCalls,
    retentionDeleted,
    durationMs: Date.now() - started,
  };
}

/** Oldest batch date still retained, as "YYYY-MM-DD". */
export function retentionCutoffDate(batchDate: string): string {
  const cutoff = new Date(`${batchDate}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - TRENDING_RETENTION_DAYS);
  return cutoff.toISOString().slice(0, 10);
}

/** Format a Date as YYYY-MM-DD in any IANA timezone (DST-safe). */
export function dateKeyForTimezone(now: Date, timeZone = "Asia/Kolkata"): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return istDateKey(now);
  }
}

function normalizeHHmm(raw?: string | null, fallback = "00:00"): string {
  if (raw && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw)) return raw;
  return fallback;
}

function localPartsForTimezone(
  now: Date,
  timeZone = "Asia/Kolkata",
): { year: number; month: number; day: number; hour: number; minute: number; dateKey: string; hhmm: string } {
  const tz = timeZone || "Asia/Kolkata";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const hour = Number(map.hour) % 24;
    const minute = Number(map.minute);
    const hh = String(hour).padStart(2, "0");
    const mm = String(minute).padStart(2, "0");
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour,
      minute,
      dateKey: `${map.year}-${map.month}-${map.day}`,
      hhmm: `${hh}:${mm}`,
    };
  } catch {
    const fallbackParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const map = Object.fromEntries(fallbackParts.map((p) => [p.type, p.value]));
    const hour = Number(map.hour) % 24;
    const minute = Number(map.minute);
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour,
      minute,
      dateKey: `${map.year}-${map.month}-${map.day}`,
      hhmm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    };
  }
}

function zonedDateForDayOffset(
  baseNow: Date,
  dayOffset: number,
  targetHour: number,
  targetMin: number,
  timeZone = "Asia/Kolkata",
): Date {
  const probe = new Date(baseNow.getTime() + dayOffset * 24 * 60 * 60 * 1000);
  const lp = localPartsForTimezone(probe, timeZone);
  const utcGuess = new Date(
    Date.UTC(lp.year, lp.month - 1, lp.day, targetHour, targetMin, 0, 0),
  );
  const guessLocal = localPartsForTimezone(utcGuess, timeZone);
  const diffMs =
    ((targetHour - guessLocal.hour) * 60 + (targetMin - guessLocal.minute)) * 60 * 1000;
  return new Date(utcGuess.getTime() + diffMs);
}

/**
 * Determine whether a workspace is due for its daily discovery run
 * in its configured timezone and `dailyDiscoveryTime` ("HH:mm"),
 * with bounded same-day idempotency.
 */
export function isMidnightOrDueInTimezone(
  now: Date,
  timeZone = "Asia/Kolkata",
  lastDiscoveryAt?: Date | null,
  dailyDiscoveryTime = "00:00",
): {
  due: boolean;
  localDateKey: string;
  reason: "midnight_or_catchup" | "already_ran_today" | "before_scheduled_time";
} {
  const local = localPartsForTimezone(now, timeZone);
  const localDateKey = local.dateKey;
  if (lastDiscoveryAt) {
    const lastKey = dateKeyForTimezone(new Date(lastDiscoveryAt), timeZone);
    if (lastKey === localDateKey) {
      return { due: false, localDateKey, reason: "already_ran_today" };
    }
  }
  const targetHHmm = normalizeHHmm(dailyDiscoveryTime, "00:00");
  if (local.hhmm < targetHHmm) {
    return { due: false, localDateKey, reason: "before_scheduled_time" };
  }
  return { due: true, localDateKey, reason: "midnight_or_catchup" };
}

/**
 * Compute the next UTC Date for a workspace's daily discovery run in `timeZone`.
 * - Today's `dailyDiscoveryTime` if today hasn't run yet and `dailyDiscoveryTime > localHHmm`
 * - `now` (overdue) if today hasn't run yet and `dailyDiscoveryTime <= localHHmm`
 * - Tomorrow's `dailyDiscoveryTime` if today already ran.
 */
export function computeNextDiscoverySlot(
  now: Date,
  dailyDiscoveryTime = "00:00",
  timeZone = "Asia/Kolkata",
  lastDiscoveryAt?: Date | null,
): Date {
  const targetHHmm = normalizeHHmm(dailyDiscoveryTime, "00:00");
  const [hStr, mStr] = targetHHmm.split(":");
  const targetHour = Number(hStr);
  const targetMin = Number(mStr);
  const local = localPartsForTimezone(now, timeZone);

  const ranToday =
    Boolean(lastDiscoveryAt) &&
    dateKeyForTimezone(new Date(lastDiscoveryAt!), timeZone) === local.dateKey;

  if (ranToday) {
    return zonedDateForDayOffset(now, 1, targetHour, targetMin, timeZone);
  }
  if (targetHHmm <= local.hhmm) {
    return now;
  }
  return zonedDateForDayOffset(now, 0, targetHour, targetMin, timeZone);
}

export interface DailyMidnightDiscoveryResult extends RefreshMetrics {
  workspacesEvaluated: number;
  workspacesTriggered: number;
  workspacesSucceeded: number;
  workspacesFailed: number;
  workspacesSkippedAlreadyRan: number;
  workspacesDisabled: number;
}

/**
 * Complete daily midnight discovery orchestrator:
 * 1. Idempotently refreshes shared public `trending_batches` for `batchDate`.
 * 2. Evaluates each workspace in its own configured timezone (bounded 1-day catch-up,
 *    isolated per-workspace error handling so one failure never blocks others).
 */
export async function runDailyMidnightDiscovery(options: {
  store: StorageBackend;
  now?: Date;
  batchDate?: string;
  workerId?: string;
  discovery?: () => Promise<DiscoveryResult>;
  rankCandidates?: EnsureTrendingBatchOptions["rankCandidates"];
  runWorkspaceCycle?: (workspaceId: string) => Promise<unknown>;
}): Promise<DailyMidnightDiscoveryResult> {
  const now = options.now ?? new Date();
  const batchDate = options.batchDate ?? istDateKey(now);
  const refresh = await refreshTrendingBatchesForDate({
    store: options.store,
    batchDate,
    workerId: options.workerId,
    discovery: options.discovery,
    rankCandidates: options.rankCandidates,
  });

  let workspacesEvaluated = 0;
  let workspacesTriggered = 0;
  let workspacesSucceeded = 0;
  let workspacesFailed = 0;
  let workspacesSkippedAlreadyRan = 0;
  let workspacesDisabled = 0;

  if (options.runWorkspaceCycle) {
    const workspaces = await options.store.listWorkspaces();
    for (const ws of workspaces) {
      if (!ws._id) continue;
      workspacesEvaluated++;
      try {
        const agentState = await options.store.getAgentState(ws._id);
        if (agentState.dailyDiscoveryEnabled === false) {
          workspacesDisabled++;
          continue;
        }
        const tz = agentState.timezone || "Asia/Kolkata";
        const discoveryTime = agentState.dailyDiscoveryTime || "00:00";
        const check = isMidnightOrDueInTimezone(
          now,
          tz,
          agentState.lastDiscoveryAt,
          discoveryTime,
        );
        if (!check.due) {
          workspacesSkippedAlreadyRan++;
          continue;
        }
        workspacesTriggered++;
        // Phase 4: enqueue + claim before execution (dedup with midnight sweep).
        try {
          await options.store.createAutomationJob({
            workspaceId: ws._id,
            jobType: "autonomous_cycle",
            status: "queued",
            runAt: now,
            maxAttempts: 3,
            payload: { triggeredBy: "daily_trending" },
          });
        } catch {
          // Dedup: active job exists. Proceed to claim attempt.
        }
        const claimed = await options.store.claimAutomationJobs(
          `trending_${batchDate}`,
          1,
          ws._id,
          ["autonomous_cycle"],
          now,
        );
        if (claimed.length === 0) {
          workspacesSkippedAlreadyRan++;
          continue;
        }
        const job = claimed[0];
        // Phase 4.2: release if this is a preparation job (occurrence-bound).
        const isPrepJob = typeof (job.payload as any)?.occurrenceId === "string";
        if (isPrepJob) {
          await options.store.failAutomationJob(
            job._id!,
            "Released: occurrence-bound preparation job is owned by the dispatcher.",
            now,
            false,
            `trending_${batchDate}`,
            job.claimToken!,
            now,
          ).catch(() => {});
          workspacesSkippedAlreadyRan++;
          continue;
        }
        try {
          const cycleOut = (await options.runWorkspaceCycle(ws._id)) as
            | { success?: boolean; status?: string; error?: string; batchState?: string; cycleSummary?: { batchState?: string } }
            | undefined;
          if (cycleOut && (cycleOut.status === "error" || cycleOut.status === "failed" || cycleOut.status === "skipped" || cycleOut.success === false)) {
            workspacesFailed++;
            await options.store.failAutomationJob(job._id!, cycleOut.error || "failed", undefined, false, `trending_${batchDate}`, job.claimToken!, now);
            continue;
          }
          const batchState = cycleOut?.batchState ?? cycleOut?.cycleSummary?.batchState;
          if (batchState === "unavailable" || batchState === "stale" || batchState === "building") {
            workspacesFailed++;
            await options.store.failAutomationJob(job._id!, "batch not ready", undefined, false, `trending_${batchDate}`, job.claimToken!, now);
            continue;
          }
          await options.store.updateAgentState(ws._id, { lastDiscoveryAt: now });
          await options.store.completeAutomationJob(job._id!, `trending_${batchDate}`, job.claimToken!, now);
          workspacesSucceeded++;
        } catch (err) {
          workspacesFailed++;
          await options.store.failAutomationJob(job._id!, (err as Error)?.message || "failed", undefined, false, `trending_${batchDate}`, job.claimToken!, now).catch(() => {});
        }
        continue;
      } catch {
        workspacesFailed++;
      }
    }
  }

  return {
    ...refresh,
    workspacesEvaluated,
    workspacesTriggered,
    workspacesSucceeded,
    workspacesFailed,
    workspacesSkippedAlreadyRan,
    workspacesDisabled,
  };
}

export interface MidnightSweepResult {
  evaluated: number;
  claimed: number;
  succeeded: number;
  failed: number;
  skippedAlreadyRan: number;
  skippedContended: number;
  disabled: number;
}

/**
 * Minute-level personalized midnight discovery sweep.
 *
 * Designed to be called on a 1-minute cadence (e.g. Cloudflare Worker `* * * * *`).
 * Uses durable `automation_jobs` (`autonomous_cycle`) + `claimAutomationJobs`
 * BEFORE running any LLM/discovery work so concurrent triggers (e.g. Vercel +
 * Cloudflare) cannot double-run, and worker crashes recover via stale-lock reclaim.
 */
export async function sweepDueMidnightWorkspaces(options: {
  store: StorageBackend;
  now?: Date;
  maxWorkspaces?: number;
  workspaceId?: string;
  workerId?: string;
  runWorkspaceCycle: (workspaceId: string) => Promise<unknown>;
}): Promise<MidnightSweepResult> {
  const now = options.now ?? new Date();
  const maxWorkspaces = Math.max(1, options.maxWorkspaces ?? 3);
  const workerId = options.workerId ?? `midnight_sweep_${now.getTime()}`;

  const allWorkspaces = await options.store.listWorkspaces();
  const workspaces = options.workspaceId
    ? allWorkspaces.filter((w) => w._id === options.workspaceId)
    : allWorkspaces;
  let evaluated = 0;
  let claimed = 0;
  let succeeded = 0;
  let failed = 0;
  let skippedAlreadyRan = 0;
  let skippedContended = 0;
  let disabled = 0;

  for (const ws of workspaces) {
    if (!ws._id) continue;
    if (claimed >= maxWorkspaces) break;
    evaluated++;

    try {
      const agentState = await options.store.getAgentState(ws._id);
      if (agentState.dailyDiscoveryEnabled === false) {
        disabled++;
        continue;
      }
      const tz = agentState.timezone || "Asia/Kolkata";
      const discoveryTime = agentState.dailyDiscoveryTime || "00:00";
      const check = isMidnightOrDueInTimezone(
        now,
        tz,
        agentState.lastDiscoveryAt,
        discoveryTime,
      );
      if (!check.due) {
        skippedAlreadyRan++;
        continue;
      }

      // Missing AI credentials can only be fixed by the user (saving a key clears
      // this flag in PUT /api/settings/llm-credentials). Without this guard every
      // sweep creates, claims and dead-letters one more job per workspace.
      if (
        agentState.aiProviderBlocked === true &&
        agentState.aiProviderBlockReason === "AI_PROVIDER_REQUIRED"
      ) {
        disabled++;
        continue;
      }

      // `autonomous_cycle` is shared by this discovery job and by occurrence-bound
      // slot-preparation jobs, which belong to the dispatcher. Only a job without an
      // occurrenceId is a discovery job.
      const isPreparationJob = (j: { payload?: unknown }) =>
        typeof (j.payload as { occurrenceId?: unknown } | null | undefined)?.occurrenceId === "string";
      // Bounded exhaustion: a discovery job that dead-lettered on THIS local
      // date is terminal for the date — never mint a replacement chain of
      // fresh jobs every sweep while a provider is down. Next local date
      // retries naturally via the due gate. (Failed/skipped cycles that did
      // not exhaust still retry within the same job's attempts.)
      const deadLetteredToday = (
        await options.store.listAutomationJobs(ws._id, { status: ["dead_letter"] })
      ).filter((j) => {
        if (j.jobType !== "autonomous_cycle" || isPreparationJob(j)) return false;
        // Credential-terminal exhaustion does not count: saving a valid key
        // clears aiProviderBlocked (checked above) and must resume discovery
        // the same local date. Generic provider/validation exhaustion does.
        if (/AI_PROVIDER_REQUIRED|Add a Groq or Gemini/.test(j.lastError ?? "")) return false;
        const terminalAt = j.completedAt ?? j.failedAt ?? j.updatedAt;
        return terminalAt ? dateKeyForTimezone(new Date(terminalAt), tz) === check.localDateKey : false;
      });
      if (deadLetteredToday.length > 0) {
        skippedContended++;
        continue;
      }
      const activeCycleJobs = (
        await options.store.listAutomationJobs(ws._id, { status: ["queued", "processing"] })
      ).filter((j) => j.jobType === "autonomous_cycle");
      if (
        activeCycleJobs.some(
          (j) =>
            isPreparationJob(j) &&
            j.status === "queued" &&
            new Date(j.runAt).getTime() <= now.getTime(),
        )
      ) {
        // A due preparation job would be claimed below instead of the discovery job.
        skippedContended++;
        continue;
      }
      if (!activeCycleJobs.some((j) => !isPreparationJob(j))) {
        try {
          await options.store.createAutomationJob({
            workspaceId: ws._id,
            jobType: "autonomous_cycle",
            status: "queued",
            runAt: now,
            maxAttempts: 3,
          });
        } catch {
          // Concurrent enqueue hit unique index; proceed to atomic claim check.
        }
      }

      const claimedJobs = await options.store.claimAutomationJobs(
        workerId,
        1,
        ws._id,
        ["autonomous_cycle"],
        now,
      );
      if (claimedJobs.length === 0) {
        skippedContended++;
        continue;
      }

      const job = claimedJobs[0];
      if (isPreparationJob(job)) {
        // Lost a race with a preparation job created after the check above: hand it
        // straight back to the dispatcher instead of completing it with a discovery run.
        await options.store.failAutomationJob(
          job._id!,
          "Released: occurrence-bound preparation job is owned by the dispatcher.",
          now,
          false,
          workerId,
          job.claimToken!,
          now,
        );
        skippedContended++;
        continue;
      }
      claimed++;
      try {
        const cycleOut = (await options.runWorkspaceCycle(ws._id)) as
          | { success?: boolean; status?: string; error?: string; message?: string; errorCode?: string; reason?: string; batchState?: string; cycleSummary?: { batchState?: string } }
          | undefined;
        // The wrapper (executeAutonomousCycleForWorkspace) reports
        // {status:"failed"} / {status:"skipped", reason} with no `success`
        // field, and the pipeline reports {success:false, status:"error"}.
        // A skipped cycle (not due / no longer active) is NOT a completed
        // discovery: failing the job with a retry (instead of completing it
        // and stamping lastDiscoveryAt) lets a later sweep retry the same
        // local date instead of burning it.
        const batchState = cycleOut?.batchState ?? cycleOut?.cycleSummary?.batchState;
        const isSkipped =
          cycleOut?.status === "skipped" ||
          batchState === "unavailable" ||
          batchState === "stale" ||
          batchState === "building";
        const isFailed =
          !!cycleOut &&
          !isSkipped &&
          (cycleOut.status === "error" || cycleOut.status === "failed" || cycleOut.success === false);
        if (isSkipped || isFailed) {
          const msg =
            cycleOut?.error ||
            cycleOut?.message ||
            cycleOut?.reason ||
            (isSkipped
              ? "Midnight discovery cycle skipped; will retry on a later sweep."
              : "Midnight discovery cycle returned error status.");
          const isAiTerminal =
            !isSkipped &&
            (cycleOut?.errorCode === "AI_PROVIDER_REQUIRED" ||
              /AI_PROVIDER_REQUIRED|Add a Groq or Gemini/.test(msg));
          const retry = calculateNextRetry(job.attempts, job.maxAttempts ?? 3, now);
          const isTerminal = isAiTerminal || retry.isDeadLetter;
          await options.store.failAutomationJob(
            job._id!,
            msg,
            isTerminal ? undefined : retry.nextRunAt,
            isTerminal,
            workerId,
            job.claimToken!,
            now,
          );
          if (isAiTerminal) {
            try {
              await options.store.updateAgentState(ws._id, {
                aiProviderBlocked: true,
                aiProviderBlockReason: "AI_PROVIDER_REQUIRED",
              });
            } catch {
              // Best-effort: the job is already failed terminally; a flag
              // update failure must not re-fault (double-fail) the job.
            }
          }
          failed++;
        } else {
          await options.store.updateAgentState(ws._id, { lastDiscoveryAt: now });
          await options.store.completeAutomationJob(job._id!, workerId, job.claimToken!, now);
          succeeded++;
        }
      } catch (err) {
        const msg = (err as Error)?.message || "Midnight discovery cycle failed.";
        const isAiTerminal =
          (err as { errorCode?: string })?.errorCode === "AI_PROVIDER_REQUIRED" ||
          /AI_PROVIDER_REQUIRED|Add a Groq or Gemini/.test(msg);
        const retry = calculateNextRetry(job.attempts, job.maxAttempts ?? 3, now);
        const isTerminal = isAiTerminal || retry.isDeadLetter;
        await options.store.failAutomationJob(
          job._id!,
          msg,
          isTerminal ? undefined : retry.nextRunAt,
          isTerminal,
          workerId,
          job.claimToken!,
          now,
        );
        if (isAiTerminal) {
          try {
            await options.store.updateAgentState(ws._id, {
              aiProviderBlocked: true,
              aiProviderBlockReason: "AI_PROVIDER_REQUIRED",
            });
          } catch {
            // Best-effort: the job is already failed terminally; a flag
            // update failure must not re-fault (double-count) the failure.
          }
        }
        failed++;
      }
    } catch {
      failed++;
    }
  }

  return {
    evaluated,
    claimed,
    succeeded,
    failed,
    skippedAlreadyRan,
    skippedContended,
    disabled,
  };
}

/**
 * Map a workspace's saved interests onto its shared batch key.
 *
 * Used by the autonomous cycle to report which shared batch it consumed,
 * without re-deriving canonicalisation inline.
 */
export async function resolveWorkspaceBatchKey(
  store: StorageBackend,
  workspaceId: string,
  batchDate?: string,
): Promise<{ key: TrendingBatchKey; keywords: string[]; interestIds: string[] }> {
  const interests: IWorkspaceInterest[] = await store.listInterests(workspaceId);
  const keywords = interests.map((i) => i.keyword);
  const { interestIds, fingerprint } = fingerprintForKeywords(keywords);
  return {
    key: {
      batchDate: batchDate ?? istDateKey(),
      interestFingerprint: fingerprint,
      ...TRENDING_DISCOVERY_DIMS,
    },
    keywords,
    interestIds,
  };
}

/** Test-only: clears the in-process build dedupe map. */
export function __resetTrendingBuildDedupe(): void {
  inFlightBuilds.clear();
}