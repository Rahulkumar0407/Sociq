import { NextRequest } from "next/server";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { classifyAutomationJobFailure } from "@/lib/automation/failureClassifier";
import { getAuthenticatedContext } from "@/lib/auth/context";
import { canManagePublications } from "@/lib/publication/permissions";
import { ensureStore } from "@/lib/db/connect";
import type { ActivityEvent, IPublication, JobType } from "@/lib/types";

export const dynamic = "force-dynamic";

type TriggerAction = "process" | "retry_eligible" | "acknowledge_historical";

interface TriggerBody {
  action?: TriggerAction;
  jobIds?: string[];
}

/**
 * Manual automation trigger and safe failure recovery endpoint.
 *
 * Two legitimate callers are supported:
 *   1. a scheduler, presenting `CRON_SECRET` as a bearer / x-cron-secret;
 *   2. a signed-in user, via the normal Supabase session cookie (own workspace only).
 */
export async function POST(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  let body: TriggerBody = {};
  try {
    const text = await req.text();
    if (text.trim()) {
      body = JSON.parse(text) as TriggerBody;
    }
  } catch {
    return Response.json(
      { success: false, error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const action: TriggerAction = body.action ?? "process";
  if (!["process", "retry_eligible", "acknowledge_historical"].includes(action)) {
    return Response.json(
      {
        success: false,
        error: "action must be 'process', 'retry_eligible', or 'acknowledge_historical'.",
      },
      { status: 400 },
    );
  }
  if (
    body.jobIds !== undefined &&
    (!Array.isArray(body.jobIds) || body.jobIds.some((id) => typeof id !== "string"))
  ) {
    return Response.json(
      { success: false, error: "jobIds must be an array of strings." },
      { status: 400 },
    );
  }

  // ── 1. Scheduler path: CRON_SECRET ──────────────────────────────
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    const cronHeader = req.headers.get("x-cron-secret");
    if (authHeader === `Bearer ${cronSecret}` || cronHeader === cronSecret) {
      return run(
        searchParams.get("workspaceId") || undefined,
        searchParams.get("batchSize") || undefined,
        action,
        body.jobIds,
      );
    }
  }

  // ── 2. User path: authenticated session, own workspace only ─────
  try {
    const { workspace, membership } = await getAuthenticatedContext();
    if (!canManagePublications(membership?.role)) {
      return Response.json({ success: false, error: "Forbidden." }, { status: 403 });
    }
    return run(
      workspace._id,
      searchParams.get("batchSize") || undefined,
      action,
      body.jobIds,
    );
  } catch {
    return Response.json(
      {
        success: false,
        error: "Unauthorized: a valid CRON_SECRET or signed-in session is required.",
      },
      { status: cronSecret ? 401 : 503 },
    );
  }
}

async function run(
  workspaceId: string | undefined,
  batchSizeRaw: string | undefined,
  action: TriggerAction,
  jobIds?: string[],
) {
  try {
    const batchSize = batchSizeRaw ? parseInt(batchSizeRaw, 10) : undefined;

    if (action === "process") {
      const result = await processAutomationBatch({ workspaceId, batchSize });
      return Response.json({ success: true, action, ...result });
    }

    if (!workspaceId) {
      return Response.json(
        { success: false, error: "workspaceId is required for this action." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    const [allJobs, publications, activities] = await Promise.all([
      store.listAutomationJobs(workspaceId),
      store.listPublications(workspaceId),
      store.getActivities(workspaceId, 200),
    ]);

    const acknowledgedIds = new Set<string>();
    for (const act of activities) {
      if ((act.event as string) !== "automation_failure_acknowledged") continue;
      const rawIds = (act.metadata as Record<string, unknown> | undefined)?.jobIds;
      if (Array.isArray(rawIds)) {
        for (const id of rawIds) {
          if (typeof id === "string" && id.trim()) acknowledgedIds.add(id);
        }
      }
    }

    const latestCompletedByType = new Map<JobType, number>();
    for (const j of allJobs) {
      if (j.status === "completed") {
        const ts = new Date(j.completedAt ?? j.updatedAt ?? j.createdAt ?? 0).getTime();
        const prev = latestCompletedByType.get(j.jobType) ?? 0;
        if (ts > prev) latestCompletedByType.set(j.jobType, ts);
      }
    }

    const pubById = new Map<string, IPublication>();
    for (const pub of publications) {
      if (pub._id) pubById.set(pub._id, pub);
    }

    const targetIdSet = jobIds && jobIds.length > 0 ? new Set(jobIds) : null;
    const failedJobs = allJobs.filter(
      (j) =>
        (j.status === "failed" || j.status === "dead_letter") &&
        j._id &&
        (!targetIdSet || targetIdSet.has(j._id)),
    );

    // Safety: never process thousands of historical failures in one request.
    // Cap the retry candidate set and require explicit jobIds for bulk recovery.
    const RETRY_CAP = targetIdSet ? 100 : 25;
    const cappedFailedJobs = failedJobs.slice(0, RETRY_CAP);

    if (action === "acknowledge_historical") {
      const toAckIds: string[] = [];
      for (const job of failedJobs) {
        const jobTs = new Date(
          job.failedAt ?? job.updatedAt ?? job.createdAt ?? 0,
        ).getTime();
        const newerCompletedSameType =
          (latestCompletedByType.get(job.jobType) ?? 0) > jobTs;
        const linkedPub = job.publicationId
          ? pubById.get(job.publicationId) ?? null
          : null;
        const summary = classifyAutomationJobFailure(
          job,
          linkedPub,
          acknowledgedIds,
          newerCompletedSameType,
        );
        // Only allow acknowledging genuinely historical, cancelled, or superseded jobs.
        // Active `requires_user_action` and `ambiguous` failures cannot be masked by acknowledgement.
        const isHistoricalOrSuperseded =
          summary.category === "terminal" ||
          newerCompletedSameType ||
          linkedPub?.status === "cancelled" ||
          linkedPub?.status === "api_published";
        if (!summary.resolved && isHistoricalOrSuperseded && !acknowledgedIds.has(job._id!)) {
          toAckIds.push(job._id!);
        }
      }

      if (toAckIds.length > 0) {
        await store.saveActivity(workspaceId, {
          workspaceId,
          timestamp: new Date(),
          event: "automation_failure_acknowledged" as unknown as ActivityEvent,
          metadata: { jobIds: toAckIds },
        });
      }

      return Response.json({
        success: true,
        action,
        acknowledgedCount: toAckIds.length,
        jobIds: toAckIds,
      });
    }

    // action === "retry_eligible"
    const requeuedJobIds: string[] = [];
    let skippedCount = 0;
    const now = new Date();

    for (const job of cappedFailedJobs) {
      const jobTs = new Date(
        job.failedAt ?? job.updatedAt ?? job.createdAt ?? 0,
      ).getTime();
      const newerCompletedSameType =
        (latestCompletedByType.get(job.jobType) ?? 0) > jobTs;
      const linkedPub = job.publicationId
        ? pubById.get(job.publicationId) ?? null
        : null;
      const summary = classifyAutomationJobFailure(
        job,
        linkedPub,
        acknowledgedIds,
        newerCompletedSameType,
      );

      // Never retry exhausted or superseded jobs; only transient retryable ones.
      if (summary.category === "retryable" && !summary.resolved) {
        try {
          const requeued = await store.requeueAutomationJob(
            workspaceId,
            job._id!,
            now,
          );
          if (requeued) {
            requeuedJobIds.push(job._id!);
          } else {
            skippedCount++;
          }
        } catch {
          skippedCount++;
        }
      } else {
        skippedCount++;
      }
    }

    let batchResult: { claimedCount: number; completedCount: number; failedCount: number; deadLetterCount: number } = {
      claimedCount: 0,
      completedCount: 0,
      failedCount: 0,
      deadLetterCount: 0,
    };
    let batchError: string | null = null;
    try {
      const br = await processAutomationBatch({ workspaceId, batchSize });
      batchResult = {
        claimedCount: br.claimedCount,
        completedCount: br.completedCount,
        failedCount: br.failedCount,
        deadLetterCount: br.deadLetterCount,
      };
    } catch (err) {
      batchError = err instanceof Error ? err.message : "Batch processing failed.";
    }

    return Response.json({
      success: true,
      action,
      requeuedCount: requeuedJobIds.length,
      skippedCount,
      skippedDueToCap: failedJobs.length - cappedFailedJobs.length,
      requeuedJobIds,
      ...batchResult,
      ...(batchError ? { batchError } : {}),
    });
  } catch (error) {
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
