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
  assertValidTransition,
  computeReminderAt,
  DEFAULT_REMINDER_OFFSET_MINUTES,
} from "@/lib/publication/lifecycle";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  segmentData: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await segmentData.params;
    if (!id) {
      return Response.json(
        { success: false, error: "Publication ID is required." },
        { status: 400 },
      );
    }

    const { workspace } = await getAuthenticatedContext();
    const workspaceId = workspace._id!;

    let body: { scheduledAt?: string; reminderOffsetMinutes?: number };
    try {
      body = await req.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 },
      );
    }

    if (!body?.scheduledAt) {
      return Response.json(
        { success: false, error: "scheduledAt is required for rescheduling." },
        { status: 400 },
      );
    }

    const newScheduledAt = new Date(body.scheduledAt);
    if (isNaN(newScheduledAt.getTime())) {
      return Response.json(
        { success: false, error: "Invalid scheduledAt format." },
        { status: 400 },
      );
    }

    if (newScheduledAt.getTime() <= Date.now()) {
      return Response.json(
        { success: false, error: "Rescheduled time must be in the future." },
        { status: 400 },
      );
    }

    const store = await ensureStore();
    await store.init();

    const existing = await store.getPublicationById(workspaceId, id);
    if (!existing) {
      return Response.json(
        { success: false, error: "Publication not found in active workspace." },
        { status: 404 },
      );
    }

    assertValidTransition(existing.status, "scheduled");

    const offsetMinutes = body.reminderOffsetMinutes ?? DEFAULT_REMINDER_OFFSET_MINUTES;
    const newReminderAt = computeReminderAt(newScheduledAt, offsetMinutes);

    const updated = await store.updatePublication(workspaceId, id, {
      status: "scheduled",
      scheduledAt: newScheduledAt,
      reminderAt: newReminderAt,
      readyAt: undefined,
    });

    await store.saveActivity(workspaceId, {
      workspaceId,
      timestamp: new Date(),
      event: "publication_rescheduled",
      postId: updated._id,
      metadata: {
        publicationId: updated._id,
        platform: updated.platform,
        scheduledAt: updated.scheduledAt,
        reminderAt: updated.reminderAt,
      },
    });

    // Synchronize timing on active automation job (Requirement 20)
    await store.updateAutomationJobTiming(workspaceId, id, newScheduledAt).catch((err) => {
      console.warn(`[reschedule/route] Failed to update automation job timing for pub ${id}:`, err);
    });

    return Response.json({ success: true, publication: updated });
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return unauthorizedResponse();
    if (error instanceof WorkspaceAccessDeniedError) return forbiddenResponse();
    return Response.json(
      { success: false, error: (error as Error).message },
      { status: 400 },
    );
  }
}
