import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import {
  ensureTrendingBatch,
  resolveWorkspaceBatchKey,
} from "@/lib/trending/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * SHARED TRENDING CACHE — per-workspace read + on-demand cold-cache creation.
 *
 * WHAT THIS IS FOR
 * ----------------
 * The daily refresh pre-builds one batch per distinct interest combination.
 * A workspace whose combination is NOT in today's cache (brand new, or a
 * brand-new interest selection) would otherwise get nothing until the next
 * midnight IST. This endpoint closes that gap.
 *
 * It is idempotent and safe under concurrency: `ensureTrendingBatch` claims
 * atomically, so simultaneous requests for the same combination produce ONE
 * discovery pass. The losers get a loading state, never duplicate fetches.
 *
 * FRESHNESS IS NEVER FAKED
 * ------------------------
 * The response always carries an explicit `freshness`:
 *   - "fresh"    — source evidence is within the configured cache TTL; its
 *                  stored batch date may be earlier than today's IST date
 *   - "stale"    — expired evidence within the explicitly permitted stale window
 *   - "building" — being built; callers should render a loading state
 * A stale batch is never presented as today's data.
 *
 * PRIVACY
 * -------
 * Access is scoped to the CALLER's authenticated workspace. The response
 * contains shared candidates and the caller's own canonical interest ids —
 * never another user's interests, persona, drafts or posts. No LLM call is
 * made here when a cached batch exists.
 */
export async function GET(req: NextRequest) {
  try {
    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const url = new URL(req.url);
    // `build=1` opts into an inline build for a cold cache; the default is a
    // non-blocking read so a normal page load never waits on discovery.
    const allowBuild = url.searchParams.get("build") === "1";

    const store = await ensureStore();
    await store.init();

    const resolved = await resolveWorkspaceBatchKey(store, workspaceId);

    const ref = await ensureTrendingBatch({
      store,
      interestKeywords: resolved.keywords,
      batchDate: resolved.key.batchDate,
      buildInline: allowBuild,
      workerId: `cold_${workspaceId}`,
    });
    const dataFetchedAt = Date.parse(ref.batch.sourceEvidence.fetchedAt);

    return Response.json(
      {
        success: true,
        // The caller's OWN canonical interests — safe to echo back to them.
        interestIds: resolved.interestIds,
        fingerprint: resolved.key.interestFingerprint,
        taxonomyVersion: resolved.key.taxonomyVersion,
        requestedBatchDate: resolved.key.batchDate,
        batchDate: ref.batch.batchDate,
        freshness: ref.freshness,
        // The actual data date. It can differ from the requested date whether
        // the cached result is fresh within TTL or explicitly stale.
        dataDate: ref.batch.batchDate,
        dataFetchedAt: ref.batch.sourceEvidence.fetchedAt,
        dataAgeMs: Number.isFinite(dataFetchedAt)
          ? Math.max(0, Date.now() - dataFetchedAt)
          : null,
        expiresAt: ref.batch.sourceEvidence.expiresAt ?? null,
        llmRankingCalls: ref.batch.llmRankingCalls,
        candidates: ref.batch.candidates,
        sourceEvidence: ref.batch.sourceEvidence,
      },
      { status: ref.freshness === "building" ? 202 : 200 },
    );
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}