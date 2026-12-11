import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { NextRequest } from "next/server";
import { ensureStore } from "@/lib/db/connect";
import { enqueueAutonomousCycleJob } from "@/lib/automation/queue";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { AIProviderRequiredError } from "@/lib/llm/errors";
import { resolveRequestUserLLMCredentials } from "@/lib/security/transientUserLlmCredentials";
import { canManagePublications } from "@/lib/publication/permissions";

export const dynamic = "force-dynamic";

/**
 * Asynchronous authenticated engine trigger for the dashboard.
 *
 * Enqueues an autonomous_cycle job into the Phase 3 automation queue
 * and immediately returns HTTP 202 Accepted (< 1 second).
 *
 * If a job is already queued or running for this workspace, returns the existing
 * job without creating duplicates.
 */
export async function POST(req: NextRequest) {
  try {
    const { user, workspace, membership } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;
    if (!canManagePublications(membership?.role)) return forbiddenResponse();

    // BYOK gate: require usable user AI credentials before enqueuing any job.
    await resolveRequestUserLLMCredentials(req, user._id!, workspaceId);

    const store = await ensureStore();
    await store.init();
    const url = new URL(req.url);

    // 1. Guard against duplicate running jobs
    const existingJob = await store.getActiveAutonomousJob(workspaceId);
    if (existingJob && (existingJob.status === "queued" || existingJob.status === "processing")) {
      return Response.json(
        {
          success: true,
          jobId: existingJob._id,
          status: existingJob.status,
          alreadyRunning: true,
          message: "Engine is already running",
        },
        { status: 202 },
      );
    }

    // 2. Check AUTO / MANUAL rules
    const agentState = await store.getAgentState(workspaceId);
    const isManual = agentState.automationMode === "manual";

    // 3. Enqueue autonomous cycle job
    const isDiscovery = url.searchParams.get("mode") === "discovery";
    const job = await enqueueAutonomousCycleJob(workspaceId, new Date(), {
      force: true,
      payload: {
        triggeredBy: "dashboard_button",
        triggeredByUserId: user._id,
        modeAtTrigger: isManual ? "manual" : "autonomous",
        discoveryOnly: isDiscovery,
      },
      customStore: store,
    });

    // 4. Asynchronously kick off automation processing in the background (fire-and-forget)
    // Does not block the HTTP 202 response.
    void processAutomationBatch({ workspaceId }).catch((err) => {
      console.error(`[dashboard/run] background dispatcher trigger error for ${workspaceId}:`, err);
    });

    // 5. Return HTTP 202 immediately
    return Response.json(
      {
        success: true,
        jobId: job._id,
        status: "queued",
      },
      { status: 202 },
    );
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    if (error instanceof AIProviderRequiredError) {
      return Response.json(
        {
          success: false,
          code: "AI_PROVIDER_REQUIRED",
          errorCode: "AI_PROVIDER_REQUIRED",
          error: error.message,
        },
        { status: 422 },
      );
    }
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 500 },
    );
  }
}
