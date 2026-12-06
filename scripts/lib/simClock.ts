import { sql } from "./auditPg";

/**
 * Injected clock for multi-day replays.
 *
 * Application side: replaces the global `Date` so every `new Date()` /
 * `Date.now()` inside production code (pipeline, cadence, trend evidence,
 * dispatcher, ...) sees the simulated instant. Dates built from an argument
 * behave exactly like the real Date; `instanceof Date` stays true for both
 * real and simulated instances.
 *
 * Database side: the disposable DB's audit clock shim (scripts/audit-clock.sql)
 * is moved to the same instant, so SQL `now()` inside the queue RPCs agrees
 * with the application clock (due-gate `run_at <= now()`, 15-minute lease
 * staleness, ...). `real()` and `restore()` give the true wall clock back.
 */
const RealDate = Date;
let current: number | null = null;

class SimDate extends RealDate {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(...args: any[]) {
    if (args.length === 0) {
      super(current ?? RealDate.now());
    } else {
      // @ts-expect-error spread into overloaded Date constructor
      super(...args);
    }
  }
  static now(): number {
    return current ?? RealDate.now();
  }
  static [Symbol.hasInstance](x: unknown): boolean {
    return x instanceof RealDate;
  }
}

export function installSimClock(): void {
  (globalThis as unknown as { Date: DateConstructor }).Date = SimDate as unknown as DateConstructor;
}
export function restoreRealClock(): void {
  (globalThis as unknown as { Date: DateConstructor }).Date = RealDate;
  current = null;
}
export function realNow(): number {
  return RealDate.now();
}
export function simNow(): Date {
  return new RealDate(current ?? RealDate.now());
}
export async function setSimNow(at: Date): Promise<void> {
  current = at.getTime();
  await sql(`update audit_clock.state set t = $1 where id = 1`, [new RealDate(current).toISOString()]);
}
export async function clearSimNow(): Promise<void> {
  current = null;
  await sql(`update audit_clock.state set t = null where id = 1`);
}
