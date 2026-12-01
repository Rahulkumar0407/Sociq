import type { PublicationStatus } from "@/lib/types";

/**
 * Valid state transitions for the Publication state machine.
 */
const VALID_TRANSITIONS: Record<PublicationStatus, PublicationStatus[]> = {
  draft: ["approved", "scheduled", "publishing", "cancelled"],
  approved: ["scheduled", "ready_to_publish", "publishing", "cancelled"],
  scheduled: ["ready_to_publish", "scheduled", "publishing", "cancelled", "missed"],
  ready_to_publish: ["user_published", "scheduled", "publishing", "missed", "cancelled"],
  user_published: [], // Terminal published state
  api_published: [],  // Terminal published state
  // `missed` is non-terminal: it is where a publication waits to be adopted
  // by the recovery sweep (failed enqueue, or a schedule that came due while
  // no worker was running). It must be able to reach `publishing` directly,
  // because the worker claims the job and publishes without an intervening
  // `scheduled` write, and `ready_to_publish` because an adopted ASSISTED
  // publication is advanced by the reminder sweep / reminder job, which is
  // exactly what `missed -> ready_to_publish` is.
  missed: [
    "scheduled",
    "ready_to_publish",
    "publishing",
    "reconciling",
    "api_published",
    "failed",
    "cancelled",
  ],
  cancelled: [],      // Terminal cancelled state

  // Legacy status support:
  queued: ["scheduled", "publishing", "published", "failed", "cancelled"],
  publishing: ["published", "api_published", "failed", "scheduled", "reconciling", "publishing"],
  // `user_published` is the human resolution for an ambiguous publish ("I
  // published this myself" in confirm-published): terminal, human-attested,
  // and reachable only from a state the worker refuses to auto-send from.
  reconciling: ["api_published", "user_published", "publishing", "scheduled", "failed"],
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
