import { NextRequest } from "next/server";
import {
  AuthenticationRequiredError,
  WorkspaceAccessDeniedError,
  forbiddenResponse,
  getAuthenticatedContext,
  unauthorizedResponse,
} from "@/lib/auth/context";
import { ensureStore } from "@/lib/db/connect";
import { getSafeErrorMessage } from "@/lib/utils/errors";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await segmentData.params;
    if (!id) {
      return Response.json(
        { success: false, error: "Job ID is required." },
        { status: 400 },
      );
    }

    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    const store = await ensureStore();
    await store.init();

    const job = await store.getAutomationJob(workspaceId, id);
    if (!job) {
      return Response.json(
        { success: false, error: "Job not found in active workspace." },
        { status: 404 },
      );
    }

    // Determine real progress stage based on verified execution pipeline events
    let stage: "Queued" | "Discovering" | "Evaluating" | "Researching" | "Writing" | "Saving" | "Completed" | "Failed" | "Working…" = "Working…";

    if (job.status === "queued") {
      stage = "Queued";
    } else if (job.status === "completed") {
      stage = "Completed";
    } else if (job.status === "failed" || job.status === "dead_letter") {
      stage = "Failed";
    } else if (job.status === "processing") {
      const jobStartTime = job.startedAt ? new Date(job.startedAt).getTime() : Date.now() - 60000;
      const activities = await store.getActivities(workspaceId, 15);
      const recentActivities = activities.filter(
        (a) => new Date(a.timestamp).getTime() >= jobStartTime - 2000,
      );

      const events = new Set(recentActivities.map((a) => a.event));

      if (events.has("cycle_completed")) {
        stage = "Saving";
      } else if (events.has("post_generated") || events.has("content_generation_started")) {
        stage = "Writing";
      } else if (events.has("research_completed")) {
        stage = "Researching";
      } else if (events.has("topic_evaluated")) {
        stage = "Evaluating";
      } else if (events.has("discovery_started") || events.has("topic_discovered")) {
        stage = "Discovering";
      } else {
        stage = "Working…";
      }
    }

    return Response.json({
      success: true,
      job: {
        id: job._id,
        type: job.jobType,
        status: job.status,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
        failedAt: job.failedAt,
        attempts: job.attempts,
        safeError: job.lastError ? getSafeErrorMessage(job.lastError) : undefined,
        progress: {
          stage,
          message:
            stage === "Queued"
              ? "Queued in automation pipeline…"
              : stage === "Discovering"
              ? "Discovering and filtering fresh signals…"
              : stage === "Evaluating"
              ? "Evaluating editorial alignment with your voice…"
              : stage === "Researching"
              ? "Researching verified details and citations…"
              : stage === "Writing"
              ? "Drafting post variations…"
              : stage === "Saving"
              ? "Saving updates to your workspace…"
              : stage === "Completed"
              ? "Check complete! New topics and posts are ready."
              : stage === "Failed"
              ? "Last run couldn't complete."
              : "Working…",
        },
      },
    });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: getSafeErrorMessage(error) },
      { status: 500 },
    );
  }
}
