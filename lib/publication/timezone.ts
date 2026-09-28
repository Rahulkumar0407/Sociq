/**
 * Absolute-time normalization for scheduling (P0 §3).
 *
 * THE BUG THIS FIXES
 * ------------------
 * `new Date("2026-01-01T10:00")` — a naive local datetime string, exactly what
 * an `<input type="datetime-local">` produces — is NOT rejected and NOT read
 * as UTC. JavaScript parses it in the HOST's timezone. Measured on the dev
 * machine:
 *
 *   new Date("2026-01-01T10:00")   -> 2026-01-01T04:30:00.000Z  (Asia/Calcutta)
 *   new Date("2026-01-01T10:00Z")  -> 2026-01-01T10:00:00.000Z
 *
 * So a naive string silently becomes a different ABSOLUTE INSTANT depending
 * on where the server runs. A user in San Francisco asking for "10:00" gets
 * 10:00 Asia/Kolkata if the server is in India and 10:00 UTC if it is not.
 * Same request, same intent, different post time — and the stored record
 * carries no evidence of which interpretation was used.
 *
 * THE RULE
 * --------
 * A schedule must be an UNAMBIGUOUS ABSOLUTE INSTANT. Therefore:
 *
 *   1. An explicit offset (`Z`, `+05:30`, `-04:00`) is accepted as-is. This
 *      is what the dashboard already sends (`toISOString()`), so the existing
 *      client keeps working with no UI change.
 *   2. A naive string is REJECTED unless the caller also supplies an IANA
 *      `timezone` (e.g. "America/Los_Angeles"), in which case the local
 *      wall-clock fields are interpreted in THAT zone and converted to UTC.
 *   3. No manual offset arithmetic anywhere. Zone → instant conversion goes
 *      through `Intl.DateTimeFormat`, which owns the tz database, so DST is
 *      handled by the platform rather than by hand.
 *
 * The intended zone is recorded alongside the instant so the schedule can be
 * audited and re-displayed ("the user meant 09:00 in Europe/London") instead
 * of only existing as an anonymous UTC value.
 */

/** A schedule is only actionable if it is unambiguously in the future. */
export const MIN_SCHEDULE_LEAD_MS = 5_000;

export class ScheduleTimeError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "ScheduleTimeError";
    this.code = code;
  }
}

export interface NormalizedSchedule {
  /** Canonical absolute instant. The only value the engine ever compares. */
  instant: Date;
  /** IANA zone the local wall-clock was expressed in, or "UTC". */
  timezone: string;
  /** True when the input carried no offset and a zone was supplied. */
  convertedFromLocal: boolean;
}

const HAS_EXPLICIT_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
/** "2026-01-01T10:00" / "2026-01-01 10:00" / "2026-01-01T10:00:00.000" */
const NAIVE_DATETIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;

/** True when `zone` is an IANA zone this runtime actually understands. */
export function isValidTimezone(zone: string | undefined | null): boolean {
  if (!zone || typeof zone !== "string") return false;
  const trimmed = zone.trim();
  if (!trimmed) return false;
  try {
    // Throws RangeError on an unknown zone.
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  /**
   * Offset of `timeZone` at `instant`, in ms, computed by asking Intl what
   * the wall-clock reads in that zone and differencing against UTC. This is
   * the standard trick and it delegates DST to the platform tz database.
   */
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = dtf.formatToParts(instant);
  const get = (type: string): number => {
    const found = parts.find((p) => p.type === type);
    return found ? Number(found.value) : 0;
  };
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour") % 24,
    get("minute"),
    get("second"),
  );
  return asUtc - instant.getTime();
}

/**
 * Convert a LOCAL wall-clock reading in `timeZone` to the absolute instant it
 * denotes. Two passes, because the offset depends on the instant we are
 * solving for: the first pass uses the offset at the naive-as-UTC guess, the
 * second corrects it. This is the standard resolution and is exact except for
 * the ~1 hour windows either side of a DST jump, where the local time does
 * not exist or occurs twice — those are reported rather than guessed.
 */
export function zonedWallClockToInstant(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  millisecond: number,
  timeZone: string,
): { instant: Date; ambiguous: boolean; nonexistent: boolean } {
  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const firstOffset = zoneOffsetMs(new Date(naiveUtc), timeZone);
  const firstGuess = new Date(naiveUtc - firstOffset);
  const secondOffset = zoneOffsetMs(firstGuess, timeZone);
  if (secondOffset === firstOffset) {
    return { instant: firstGuess, ambiguous: false, nonexistent: false };
  }
  const secondGuess = new Date(naiveUtc - secondOffset);
  if (secondOffset !== zoneOffsetMs(secondGuess, timeZone)) {
    return { instant: secondGuess, ambiguous: false, nonexistent: true };
  }
  // Both offsets map to a real instant: the local time is ambiguous (the
  // repeated hour at the end of DST). We pick the earlier instant, which is
  // the conventional "first occurrence", and flag it.
  return {
    instant: firstGuess < secondGuess ? firstGuess : secondGuess,
    ambiguous: true,
    nonexistent: false,
  };
}

/**
 * Normalize an inbound schedule value into an unambiguous absolute instant.
 *
 * Parsing only — recency is `assertScheduleIsFuture`'s job, deliberately
 * separated so "is this a well-formed absolute time?" and "is it in the
 * future?" can be answered and tested independently.
 *
 * @param raw             ISO string, or a Date, or epoch millis.
 * @param timezone        IANA zone to interpret a NAIVE `raw` in. Required for
 *                        naive input; ignored for input that already has an
 *                        offset.
 */
export function normalizeScheduledAt(
  raw: unknown,
  timezone?: string | null,
): NormalizedSchedule {
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      throw new ScheduleTimeError("INVALID_FORMAT", "scheduledAt is not a valid date.");
    }
    return { instant: raw, timezone: timezone?.trim() || "UTC", convertedFromLocal: false };
  }

  if (typeof raw === "number" && Number.isFinite(raw)) {
    return { instant: new Date(raw), timezone: timezone?.trim() || "UTC", convertedFromLocal: false };
  }

  if (typeof raw !== "string" || !raw.trim()) {
    throw new ScheduleTimeError("INVALID_FORMAT", "scheduledAt is required.");
  }

  const value = raw.trim();

  // Case 1: explicit offset or Z — already absolute, accept verbatim.
  if (HAS_EXPLICIT_OFFSET.test(value)) {
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) {
      throw new ScheduleTimeError("INVALID_FORMAT", `scheduledAt is not a valid ISO-8601 instant: ${value}`);
    }
    return { instant, timezone: timezone?.trim() || "UTC", convertedFromLocal: false };
  }

  // Case 2: naive wall-clock. Requires an explicit IANA zone — this is the
  // whole point of the module. Silently assuming the host zone is the bug.
  const m = NAIVE_DATETIME.exec(value);
  if (!m) {
    throw new ScheduleTimeError(
      "INVALID_FORMAT",
      `scheduledAt must be ISO-8601 with an explicit offset (e.g. 2026-01-01T10:00:00Z) or a naive local time plus a timezone. Received: ${value}`,
    );
  }
  const zone = (timezone || "").trim();
  if (!zone) {
    throw new ScheduleTimeError(
      "MISSING_TIMEZONE",
      "scheduledAt has no UTC offset. Send an absolute instant (…Z / ±HH:MM) or supply the IANA `timezone` the local time is expressed in.",
    );
  }
  if (!isValidTimezone(zone)) {
    throw new ScheduleTimeError("INVALID_TIMEZONE", `Unknown IANA timezone: ${zone}`);
  }

  const [, y, mo, d, h, mi, s, ms] = m;
  const resolved = zonedWallClockToInstant(
    Number(y),
    Number(mo),
    Number(d),
    Number(h),
    Number(mi),
    Number(s || "0"),
    Number((ms || "0").padEnd(3, "0")),
    zone,
  );
  if (resolved.nonexistent) {
    throw new ScheduleTimeError(
      "NONEXISTENT_LOCAL_TIME",
      `${value} does not exist in ${zone} (the local clock skipped it during a daylight-saving change). Send an absolute instant instead.`,
    );
  }
  return {
    instant: resolved.instant,
    timezone: zone,
    convertedFromLocal: true,
  };
}

/** Reject past/present times so `scheduledAt <= now` is never accepted. */
export function assertScheduleIsFuture(
  instant: Date,
  now: Date = new Date(),
  minLeadMs: number = MIN_SCHEDULE_LEAD_MS,
): void {
  if (instant.getTime() <= now.getTime()) {
    throw new ScheduleTimeError(
      "IN_PAST",
      "Scheduled time must be in the future.",
    );
  }
  if (instant.getTime() - now.getTime() < minLeadMs) {
    throw new ScheduleTimeError(
      "TOO_SOON",
      `Scheduled time must be at least ${Math.ceil(minLeadMs / 1000)}s in the future so a worker can pick it up.`,
    );
  }
}

/** Convenience: normalize + future-check + reminder derivation in one call. */
export function resolveSchedule(
  raw: unknown,
  timezone: string | null | undefined,
  now: Date = new Date(),
  reminderOffsetMinutes = 15,
): { instant: Date; timezone: string; convertedFromLocal: boolean; reminderAt: Date } {
  const normalized = normalizeScheduledAt(raw, timezone);
  assertScheduleIsFuture(normalized.instant, now);
  return {
    ...normalized,
    reminderAt: new Date(normalized.instant.getTime() - Math.max(0, reminderOffsetMinutes) * 60_000),
  };
}
