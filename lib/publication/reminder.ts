import { ensureStore } from "@/lib/db/connect";
import type { StorageBackend } from "@/lib/db/backend";

export interface ReminderProcessResult {
  processedCount: number;
  updatedPublicationIds: string[];
  errors: Array<{ id: string; error: string }>;
}

/**
 * Sweeps all scheduled publications across workspaces where reminder_at <= now()
 * and transitions their status to 'ready_to_publish'.
 */
export async function processScheduledReminders(
  now: Date = new Date(),
  workspaceId?: string,
  customStore?: StorageBackend,
): Promise<ReminderProcessResult> {
  const store = customStore ?? (await ensureStore());
  await store.init();

  const due = await store.getPublicationsReadyForReminder(now, workspaceId);
  const updatedPublicationIds: string[] = [];
  const errors: Array<{ id: string; error: string }> = [];

  for (const pub of due) {
    if (!pub._id) continue;
    if (pub.deliveryMode === "api") {
      // API delivery mode is handled via automated publish jobs, not manual reminders
      continue;
    }
    try {
      // Transition publication status from scheduled -> ready_to_publish
      const updated = await store.updatePublication(pub.workspaceId, pub._id, {
        status: "ready_to_publish",
        readyAt: now,
      });

      // Log activity event for observability & in-app notifications
      await store.saveActivity(pub.workspaceId, {
        workspaceId: pub.workspaceId,
        timestamp: now,
        event: "publication_ready",
        postId: pub._id,
        metadata: {
          publicationId: pub._id,
          platform: pub.platform,
          contentId: pub.contentId,
          contentVariantId: pub.contentVariantId,
          scheduledAt: pub.scheduledAt,
          deliveryMode: pub.deliveryMode,
        },
      });

      updatedPublicationIds.push(updated._id!);
    } catch (err) {
      errors.push({
        id: pub._id,
        error: (err as Error).message,
      });
    }
  }

  return {
    processedCount: updatedPublicationIds.length,
    updatedPublicationIds,
    errors,
  };
}
