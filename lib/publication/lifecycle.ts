import type { PublicationStatus } from "@/lib/types";

/**
 * Valid state transitions for the Publication state machine.
 */
const VALID_TRANSITIONS: Record<PublicationStatus, PublicationStatus[]> = {
  draft: ["approved", "scheduled", "cancelled"],
  approved: ["scheduled", "ready_to_publish", "cancelled"],
  scheduled: ["ready_to_publish", "scheduled", "cancelled", "missed"],
  ready_to_publish: ["user_published", "scheduled", "missed", "cancelled"],
  user_published: [], // Terminal published state
  api_published: [],  // Terminal published state
  missed: ["scheduled", "cancelled"],
  cancelled: [],      // Terminal cancelled state

  // Legacy status support:
  queued: ["scheduled", "publishing", "published", "failed", "cancelled"],
  publishing: ["published", "failed", "cancelled"],
  published: [],
  failed: ["queued", "scheduled", "cancelled"],
};

/**
 * Checks if a state transition is valid according to the publication lifecycle.
 */
export function isValidTransition(
  fromStatus: PublicationStatus,
  toStatus: PublicationStatus,
): boolean {
  if (fromStatus === toStatus) return true;
  const allowed = VALID_TRANSITIONS[fromStatus];
  return !!allowed && allowed.includes(toStatus);
}

/**
 * Asserts that a state transition is valid, throwing an Error if prohibited.
 */
export function assertValidTransition(
  fromStatus: PublicationStatus,
  toStatus: PublicationStatus,
): void {
  if (!isValidTransition(fromStatus, toStatus)) {
    throw new Error(
      `Invalid publication state transition: cannot change status from '${fromStatus}' to '${toStatus}'.`,
    );
  }
}

/**
 * Standard reminder offset presets in minutes.
 */
export const REMINDER_OFFSET_PRESETS = [5, 15, 30, 60] as const;
export type ReminderOffsetMinutes = (typeof REMINDER_OFFSET_PRESETS)[number];
export const DEFAULT_REMINDER_OFFSET_MINUTES = 15;

/**
 * Calculates reminder time given a scheduled publication timestamp and offset minutes.
 */
export function computeReminderAt(
  scheduledAt: Date | string,
  offsetMinutes: number = DEFAULT_REMINDER_OFFSET_MINUTES,
): Date {
  const schedTime = new Date(scheduledAt).getTime();
  if (isNaN(schedTime)) {
    throw new Error("Invalid scheduledAt timestamp provided.");
  }
  const offsetMs = Math.max(0, offsetMinutes) * 60 * 1000;
  return new Date(schedTime - offsetMs);
}
