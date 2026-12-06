import { computeNextPostingSlot } from "@/lib/agent/pipeline";
import type {
  IScheduleSlot,
  NextScheduledOccurrence,
  PostingFrequency,
} from "@/lib/types";

export function formatLocalDateInZone(instant: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(instant);
  } catch {
    return instant.toISOString().slice(0, 10);
  }
}

/**
 * Computes the next scheduled occurrence + preparation lead time for each
 * configured slot, sorted chronologically.
 */
export function computeNextScheduledOccurrences(params: {
  slots: IScheduleSlot[];
  timezone: string;
  frequency: PostingFrequency;
  now?: Date;
}): NextScheduledOccurrence[] {
  const now = params.now ?? new Date();
  const tz = params.timezone || "Asia/Kolkata";
  const results: NextScheduledOccurrence[] = [];

  for (const slot of params.slots) {
    if (!slot.enabled) continue;
    const freq =
      (slot.frequency as PostingFrequency) || params.frequency || "daily";
    const leadMinutes = slot.preparationLeadMinutes ?? 30;
    const scheduledAt = computeNextPostingSlot(now, slot.localTime, tz, freq);
    const preparationAt = new Date(scheduledAt.getTime() - leadMinutes * 60_000);
    results.push({
      slotId: slot._id,
      localTime: slot.localTime,
      localDate: formatLocalDateInZone(scheduledAt, tz),
      scheduledAt: scheduledAt.toISOString(),
      preparationAt: preparationAt.toISOString(),
      preparationLeadMinutes: leadMinutes,
      enabled: slot.enabled,
      frequency: freq,
      timezone: tz,
    });
  }

  return results.sort(
    (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime(),
  );
}

/**
 * Picks the earliest next posting slot across all configured posting times
 * after `after`, so multi-slot rescheduling distributes publications across
 * all enabled daily times instead of collapsing onto postingTimes[0].
 */
export function computeEarliestNextMultiSlot(
  after: Date,
  postingTimes: string[],
  timezone: string,
  frequency: PostingFrequency,
): { scheduledAt: Date; localTime: string } {
  const times = postingTimes.length > 0 ? postingTimes : ["09:00"];
  let bestAt: Date | null = null;
  let bestTime = times[0];

  for (const t of times) {
    const candidate = computeNextPostingSlot(after, t, timezone, frequency);
    if (!bestAt || candidate.getTime() < bestAt.getTime()) {
      bestAt = candidate;
      bestTime = t;
    }
  }

  return {
    scheduledAt: bestAt ?? computeNextPostingSlot(after, "09:00", timezone, frequency),
    localTime: bestTime,
  };
}
