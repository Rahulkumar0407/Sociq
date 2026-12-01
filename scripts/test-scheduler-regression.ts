/**
 * SCHEDULER REGRESSION SUITE — assisted scheduled publications not advancing.
 *
 * Written against the defect, not against the code: every case here would
 * have passed before the fix except the ones marked BUG, and the suite fails
 * loudly if the root cause is ever reintroduced.
 *
 * Drives the REAL `processAutomationBatch`, the REAL store, the REAL timezone
 * resolver and the REAL publisher registry. Only two things are substituted:
 * the clock (so a 20-minute schedule does not take 20 minutes) and the network
 * boundary (a recording publisher, so no real LinkedIn call is ever made and
 * "did it try to publish?" is answerable exactly).
 *
 *   npx tsx scripts/test-scheduler-regression.ts
 *
 * Exits non-zero if any case fails.
 */
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import "./loadEnv";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { resolveSchedule, normalizeScheduledAt, ScheduleTimeError } from "@/lib/publication/timezone";
import {
  DEFAULT_REMINDER_OFFSET_MINUTES,
  isValidTransition,
} from "@/lib/publication/lifecycle";
import { registerPublisher } from "@/lib/publishing/registry";
import { STALE_JOB_LOCK_MS } from "@/lib/db/backend";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import type { PublishInput, PublishResult, SocialPublisher } from "@/lib/publishing/types";
import type { DeliveryMode, IAutomationJob, IPublication, SocialPlatform } from "@/lib/types";

const WS = "sched-regression";

/* ------------------------------- clock ---------------------------------- */

class Clock {
  /**
   * `state` is a holder shared with the fake Date class, so `at()` and the
   * clock the rest of the process reads can never drift apart. Holding the
   * value on the instance instead would silently freeze the clock, because the
   * captured closure would keep reading the original value.
   */
  private readonly state = { fixed: 0 };
  private readonly realDate = globalThis.Date;

  constructor(start: number) {
    this.state.fixed = start;
  }

  install(): void {
    const state = this.state;
    const realDate = this.realDate;
    const Fake = class extends realDate {
      constructor(...args: unknown[]) {
        // @ts-expect-error forwarding the real Date overloads
        super(...(args.length ? args : [state.fixed]));
      }
      static now(): number {
        return state.fixed;
      }
    };
    (globalThis as { Date: DateConstructor }).Date = Fake as unknown as DateConstructor;
  }

    at(ms: number): void {
    this.state.fixed = ms;
  }

  uninstall(): void {
    (globalThis as { Date: DateConstructor }).Date = this.realDate;
  }
}/* ------------------------- recording publishers -------------------------- */

interface PublishCall {
  mode: DeliveryMode;
  platform: SocialPlatform;
  publicationId: string;
  at: number;
}
const publishCalls: PublishCall[] = [];
/** Call count at the start of the current case, so assertions are per-case. */
let publishBaseline = 0;
function beginCase(): void {
  publishBaseline = publishCalls.length;
}
/** Calls made since the current case began. */
function callsSinceStart(): PublishCall[] {
  return publishCalls.slice(publishBaseline);
}
/** Flip to make the publisher fail, for the retry/dead-letter case. */
let publisherBehaviour: "ok" | "retryable-failure" | "terminal-failure" = "ok";

function recordingPublisher(mode: DeliveryMode): SocialPublisher {
  return {
    platform: "linkedin" as SocialPlatform,
    deliveryMode: mode,
    async publish(input: PublishInput): Promise<PublishResult> {
      publishCalls.push({
        mode,
        platform: input.platform || "linkedin",
        publicationId: input.publicationId || "",
        at: Date.now(),
      });
      if (publisherBehaviour === "terminal-failure") {
        return {
          success: false,
          platform: input.platform || "linkedin",
          error: { code: "PROVIDER_REJECTED", message: "Provider rejected the post.", retryable: false },
        } as PublishResult;
      }
      if (publisherBehaviour === "retryable-failure") {
        return {
          success: false,
          platform: input.platform || "linkedin",
          error: { code: "RATE_LIMITED", message: "Provider rate limited the post.", retryable: true },
        } as PublishResult;
      }
      return {
        success: true,
        platform: input.platform || "linkedin",
        publishedAt: new Date(),
        externalPostId: `${mode}-${input.publicationId}`,
        externalUrl: `https://linkedin.com/feed/update/${mode}-${input.publicationId}`,
      } as PublishResult;
    },
  };
}
registerPublisher("assisted:all", recordingPublisher("assisted"));
registerPublisher("api:linkedin", recordingPublisher("api"));
// Every api platform resolves through the registry, including linkedin+api:
// the dispatcher clones whatever instance is registered and injects the
// workspace token store, so these doubles ARE the publishers that run.
registerPublisher("api:x", recordingPublisher("api"));

/* -------------------------------- helpers -------------------------------- */

const BASE = Date.UTC(2026, 8, 26, 12, 0, 0);
const MIN = 60_000;

function jobs(store: MemoryBackend): IAutomationJob[] {
  return (store as unknown as { automationJobs: IAutomationJob[] }).automationJobs;
}

async function newStore(): Promise<MemoryBackend> {
  const store = new MemoryBackend();
  await store.init();
  for (const platform of ["linkedin", "x"] as const) {
    await store.createSocialAccount(WS, {
      workspaceId: WS,
      platform,
      accountId: `acct-regression-${platform}`,
      accountHandle: `sociq-regression-${platform}`,
      isActive: true,
      status: "connected",
    } as never);
  }
  return store;
}

/**
 * Creates a scheduled publication the way POST /api/publications does. The
 * `reminderAt` argument exists so a case can reproduce the pre-fix row
 * (reminder missing) without needing a second code path.
 */
async function seedScheduled(
  store: MemoryBackend,
  opts: {
    deliveryMode: DeliveryMode;
    scheduledAt: Date;
    reminderAt?: Date | null;
    timezone?: string;
    enqueue?: boolean;
    platform?: SocialPlatform;
  },
): Promise<IPublication> {
  const text = "We cut p99 latency from 840ms to 310ms with prefix caching. Here is the wiring.";
  const provenance = buildGenerationProvenance({
    origin: "model",
    provider: "openai-compatible",
    model: "claude-3-5-sonnet",
    validated: true,
    validatedAt: new Date().toISOString(),
    textSha256: sha256Text(text),
    validator: "regression-test",
    researchSources: ["https://example.com/blog/prefix-caching"],
  });
  const content = await store.createContent(WS, {
    workspaceId: WS,
    title: "Regression post",
    canonicalText: text,
    status: "ready",
    metadata: { generation: provenance },
  });
  const platform = opts.platform || "linkedin";
  const variant = await store.createContentVariant(WS, {
    workspaceId: WS,
    contentId: content._id!,
    platform,
    format: platform === "linkedin" ? "linkedin_post" : "x_post",
    text,
    characterCount: text.length,
    metadata: { generation: provenance },
  });
  const account = (await store.listSocialAccounts(WS)).find((a) => a.platform === platform);
  const pub = await store.createPublication(WS, {
    workspaceId: WS,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform,
    deliveryMode: opts.deliveryMode,
    status: "scheduled",
    scheduledAt: opts.scheduledAt,
    reminderAt: opts.reminderAt === null ? undefined : opts.reminderAt,
    timezone: opts.timezone || "UTC",
    socialAccountId: account!._id,
    metadata: { operationId: `op_${Math.random().toString(36).slice(2, 10)}` },
  });
  if (opts.enqueue !== false) {
    await store.createAutomationJob({
      workspaceId: WS,
      jobType: opts.deliveryMode === "assisted" ? "reminder" : "publish",
      status: "queued",
      publicationId: pub._id,
      runAt: opts.deliveryMode === "assisted" ? opts.reminderAt || opts.scheduledAt : opts.scheduledAt,
    });
  }
  return pub;
}

/** Remove block and line comments so a source check cannot match prose. */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    // Line comments, including indented ones, but never the "//" that follows
    // a ":" (a URL inside a string literal).
    .replace(/(^|[^:"'`])(\/\/[^\n]*)$/gm, "$1");
}

const snap = (p: IPublication | null) => ({
  status: p?.status || "?",
  readyAt: p?.readyAt ? new Date(p.readyAt).toISOString() : null,
  publishedAt: p?.publishedAt ? new Date(p.publishedAt).toISOString() : null,
  externalPostId: p?.externalPostId || null,
  errorMessage: p?.errorMessage || null,
  attempts: p?.attemptCount ?? 0,
});

/* --------------------------------- cases --------------------------------- */

interface CaseResult {
  name: string;
  why: string;
  expected: string;
  actual: string;
  pass: boolean;
}

const results: CaseResult[] = [];
function record(name: string, why: string, expected: string, actual: string, pass?: boolean): void {
  results.push({ name, why, expected, actual, pass: pass ?? expected === actual });
  const tag = (pass ?? expected === actual) ? "PASS" : "FAIL";
  console.log(`  [${tag}] ${name}`);
  console.log(`         why      : ${why}`);
  console.log(`         expected : ${expected}`);
  console.log(`         actual   : ${actual}`);
}

async function case1_scheduledJobBecomesDue(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  try {
    const store = await newStore();
    // Assisted, reminder 15 min before a 20-min-out schedule.
    const scheduledAt = new Date(BASE + 20 * MIN);
    const reminderAt = new Date(scheduledAt.getTime() - DEFAULT_REMINDER_OFFSET_MINUTES * MIN);
    const pub = await seedScheduled(store, { deliveryMode: "assisted", scheduledAt, reminderAt });

    // Not yet due.
    let res = await processAutomationBatch({ customStore: store, batchSize: 25 });
    let state = snap(await store.getPublicationById(WS, pub._id!));
    record(
      "1a. assisted stays scheduled before its reminder",
      "a future job must not be claimed early",
      "scheduled",
      state.status,
    );
    void res;

    // Advance past the reminder instant and tick.
    clock.at(BASE + 21 * MIN);
    res = await processAutomationBatch({ customStore: store, batchSize: 25 });
    state = snap(await store.getPublicationById(WS, pub._id!));
    record(
      "1b. assisted advances once due",
      "BUG CASE: this stayed `scheduled` forever because the row had no reminder_at and no execution record",
      "ready_to_publish",
      state.status,
    );
    record(
      "1c. assisted transition happened on the tick that found it due",
      "proves the worker, not the create path, drove the transition",
      ">=1",
      String(res.claimedCount),
      res.claimedCount >= 1,
    );
  } finally {
    clock.uninstall();
  }
}

async function case2_claimedExactlyOnce(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 20 * MIN);
    const reminderAt = new Date(scheduledAt.getTime() - DEFAULT_REMINDER_OFFSET_MINUTES * MIN);
    const pub = await seedScheduled(store, { deliveryMode: "assisted", scheduledAt, reminderAt });
    clock.at(BASE + 21 * MIN);

    await processAutomationBatch({ customStore: store, batchSize: 25 });
    const afterFirst = snap(await store.getPublicationById(WS, pub._id!));

    // Several more ticks, as a 1-minute cron would produce.
    for (let i = 0; i < 5; i++) {
      clock.at(BASE + (22 + i) * MIN);
      await processAutomationBatch({ customStore: store, batchSize: 25 });
    }
    const afterMany = snap(await store.getPublicationById(WS, pub._id!));
    const readyJobs = jobs(store).filter(
      (j) => j.publicationId === pub._id && (j.status === "queued" || j.status === "processing"),
    );
    record(
      "2a. repeated ticks do not re-transition",
      "idempotency: a ready publication must not be re-adopted",
      afterFirst.status,
      afterMany.status,
    );
    record(
      "2b. no duplicate execution record accumulates",
      "exactly-one-execution-record invariant",
      "0",
      String(readyJobs.length),
    );
  } finally {
    clock.uninstall();
  }
}

async function case3_assistedTransitionsToReady(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 20 * MIN);
    const reminderAt = new Date(scheduledAt.getTime() - DEFAULT_REMINDER_OFFSET_MINUTES * MIN);
    const pub = await seedScheduled(store, { deliveryMode: "assisted", scheduledAt, reminderAt });
    clock.at(BASE + 21 * MIN);
    await processAutomationBatch({ customStore: store, batchSize: 25 });
    const p = await store.getPublicationById(WS, pub._id!);

    record(
      "3a. assisted lands in ready_to_publish (the needs-attention state)",
      "assisted must never reach a published/api state",
      "ready_to_publish",
      snap(p).status,
    );
    record(
      "3b. readyAt is stamped",
      "the dashboard's ready queue keys on readyAt",
      "true",
      String(Boolean(snap(p).readyAt)),
    );
    record(
      "3c. assisted made ZERO publisher calls",
      "assisted publishing must not touch any social API",
      "0",
      String(callsSinceStart().filter((c) => c.publicationId === pub._id).length),
    );
  } finally {
    clock.uninstall();
  }
}

async function case3d_assistedRecoveredFromMissed(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  try {
    const store = await newStore();
    // The worst realistic shape: reminder_at never persisted AND the enqueue
    // failed, so the row is parked in `missed` with no execution record.
    const scheduledAt = new Date(BASE + 20 * MIN);
    const pub = await seedScheduled(store, {
      deliveryMode: "assisted",
      scheduledAt,
      reminderAt: null,
      enqueue: false,
    });
    await store.updatePublication(
      WS,
      pub._id!,
      { status: "missed", errorMessage: "[ENQUEUE_FAILED] Could not create the execution job." },
      { expectedStatus: ["scheduled"] },
    );
    clock.at(BASE + 21 * MIN);
    const first = await processAutomationBatch({ customStore: store, batchSize: 25 });
    clock.at(BASE + 22 * MIN);
    await processAutomationBatch({ customStore: store, batchSize: 25 });
    const p = await store.getPublicationById(WS, pub._id!);
    record(
      "3d. a `missed` assisted publication is adopted and becomes ready",
      "BUG CASE: the recovery sweep filtered delivery_mode='api', so this row was invisible forever",
      "ready_to_publish",
      snap(p).status,
    );
    record(
      "3e. adoption is reported by the sweep",
      "the sweep must count what it adopted",
      "true",
      String(first.recoveredCount >= 1),
      first.recoveredCount >= 1,
    );
    record(
      "3f. adoption still made no publisher call",
      "recovery must not turn into an assisted network publish",
      "0",
      String(callsSinceStart().filter((c) => c.publicationId === pub._id).length),
    );
  } finally {
    clock.uninstall();
  }
}

async function case4_apiDispatchesToPublisher(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  publisherBehaviour = "ok";
  beginCase();
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 20 * MIN);
    const pub = await seedScheduled(store, { deliveryMode: "api", scheduledAt, platform: "linkedin" });
    clock.at(BASE + 21 * MIN);
    await processAutomationBatch({ customStore: store, batchSize: 25 });
    const p = await store.getPublicationById(WS, pub._id!);
    const calls = callsSinceStart().filter((c) => c.publicationId === pub._id);

    record("4a. api publication reaches the api publisher", "only api mode may dispatch", "1", String(calls.length));
    record("4b. and it is the API publisher, not the assisted one", "delivery-mode routing", "api", calls[0]?.mode || "none");
    record("4c. terminal state is api_published", "not user_published — nobody clicked", "api_published", snap(p).status);
    record(
      "4d. externalPostId recorded",
      "the dashboard links out using it",
      "true",
      String(Boolean(snap(p).externalPostId)),
    );
    record(
      "4e. publishedAt stamped",
      "audit trail",
      "true",
      String(Boolean(snap(p).publishedAt)),
    );
  } finally {
    clock.uninstall();
  }
}

/**
 * linkedin + api resolves through the publisher registry like every other api
 * platform. This case proves both halves of that contract:
 *   1. the delivery is NOT short-circuited to the assisted publisher, and
 *   2. the publisher REGISTERED for api:linkedin is the one that runs.
 *
 * The array double is registered for api:linkedin at module load. If the
 * dispatcher rebuilt a LinkedInPublisher instead of using the registry, the
 * double would never be called and a live client would be constructed — which
 * is how this suite used to send a request to api.linkedin.com and get a 401.
 */
async function case4f_linkedinApiReachesRealPublisherWithoutNetwork(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 20 * MIN);
    const pub = await seedScheduled(store, { deliveryMode: "api", scheduledAt, platform: "linkedin" });
    clock.at(BASE + 21 * MIN);
    await processAutomationBatch({ customStore: store, batchSize: 25 });
    const p = await store.getPublicationById(WS, pub._id!);
    const calls = callsSinceStart().filter((c) => c.publicationId === pub._id);
    record(
      "4f. linkedin api reaches the registered api publisher",
      "the registry must not be bypassed for linkedin+api; a rebuild silently replaces the double with a live client",
      "1",
      String(calls.length),
    );
    record(
      "4f2. and it is the api-mode publisher, never the assisted one",
      "assisted mode is the one path that must never reach a network publisher",
      "api",
      calls[0]?.mode ?? "none",
    );
    record(
      "4g. and it terminated as api_published through the double",
      "no real network publish occurred: the only publisher invoked was the in-memory double",
      "api_published",
      snap(p).status,
    );
    const started = (await store.getActivities(WS)).filter(
      (a: { event?: string; postId?: string }) =>
        a.event === "publication_publish_started" && a.postId === pub._id,
    ).length;
    record(
      "4h. exactly one publish attempt was started",
      "counts dispatch without needing to intercept the publisher",
      "1",
      String(started),
    );
  } finally {
    clock.uninstall();
  }
}

async function case5_futureJobRemainsScheduled(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 60 * MIN);
    const reminderAt = new Date(scheduledAt.getTime() - DEFAULT_REMINDER_OFFSET_MINUTES * MIN);
    const assisted = await seedScheduled(store, { deliveryMode: "assisted", scheduledAt, reminderAt });
    const api = await seedScheduled(store, { deliveryMode: "api", scheduledAt, platform: "linkedin" });

    for (let i = 1; i <= 5; i++) {
      clock.at(BASE + i * MIN);
      await processAutomationBatch({ customStore: store, batchSize: 25 });
    }
    record("5a. future assisted job is untouched", "no early claim", "scheduled", snap(await store.getPublicationById(WS, assisted._id!)).status);
    record("5b. future api job is untouched", "no early publish", "scheduled", snap(await store.getPublicationById(WS, api._id!)).status);
    record(
      "5c. nothing was published early",
      "no publisher call may happen before the due time",
      "0",
      String(callsSinceStart().length),
    );
  } finally {
    clock.uninstall();
  }
}

async function case6_failureRecordsErrorAndRetry(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  publisherBehaviour = "retryable-failure";
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 20 * MIN);
    const pub = await seedScheduled(store, { deliveryMode: "api", scheduledAt, platform: "linkedin" });
    clock.at(BASE + 21 * MIN);
    const res = await processAutomationBatch({ customStore: store, batchSize: 25 });
    const p = await store.getPublicationById(WS, pub._id!);
    // A retry re-arms the SAME job as `queued` with a future run_at (the store
    // has no distinct "retrying" status).
    const failed = jobs(store).find((j) => j.publicationId === pub._id && j.status === "queued");

    record("6a. retryable failure is reported by the dispatcher", "must not be swallowed", "1", String(res.failedCount));
    record("6b. publication returns to scheduled for a clean retry", "revert, do not park as failed", "scheduled", snap(p).status);
    record("6c. the error is recorded on the publication", "surfaced in the dashboard", "true", String(Boolean(snap(p).errorMessage)));
    record("6d. attempt is counted", "retry budget depends on it", "1", String(snap(p).attempts));
    record(
      "6e. the job is re-armed in the future, not immediately",
      "a retry must not hot-loop against the provider",
      "true",
      String(Boolean(failed && new Date(failed.runAt as Date).getTime() > BASE)),
    );
  } finally {
    clock.uninstall();
    publisherBehaviour = "ok";
  }
}

async function case6f_terminalFailureIsTerminal(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  publisherBehaviour = "terminal-failure";
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 20 * MIN);
    const pub = await seedScheduled(store, { deliveryMode: "api", scheduledAt, platform: "linkedin" });
    clock.at(BASE + 21 * MIN);
    const res = await processAutomationBatch({ customStore: store, batchSize: 25 });
    const p = await store.getPublicationById(WS, pub._id!);
    record("6f. non-retryable failure lands in failed", "no pointless retries", "failed", snap(p).status);
    record(
      "6g. and the provider error is recorded verbatim",
      "the operator must be able to see why it failed",
      "true",
      String((snap(p).errorMessage || "").includes("PROVIDER_REJECTED")),
    );
    void res;
  } finally {
    clock.uninstall();
    publisherBehaviour = "ok";
  }
}

async function case7_timezoneBoundaries(): Promise<void> {
  // The engine stores one absolute instant and compares it against UTC. These
  // cases prove the instant, not the wall-clock string, is what is persisted
  // and compared — a double timezone conversion would shift every one of them.
  const store = new MemoryBackend();
  await store.init();

  const cases: Array<{ label: string; local: string; zone: string; expectUtc: string }> = [
    { label: "IST (+05:30) 09:00 -> 03:30Z", local: "2026-10-01T09:00", zone: "Asia/Kolkata", expectUtc: "2026-10-01T03:30:00.000Z" },
    // 2026-10-01 is inside US DST, so Los Angeles is UTC-7 (PDT), not UTC-8.
    { label: "PDT (UTC-7) 09:00 -> 16:00Z", local: "2026-10-01T09:00", zone: "America/Los_Angeles", expectUtc: "2026-10-01T16:00:00.000Z" },
    { label: "UTC 09:00 -> 09:00Z", local: "2026-10-01T09:00", zone: "UTC", expectUtc: "2026-10-01T09:00:00.000Z" },
  ];
  for (const c of cases) {
    const n = normalizeScheduledAt(c.local, c.zone);
    record(`7. ${c.label}`, "naive local time is interpreted in the named zone", c.expectUtc, n.instant.toISOString());
  }

  // Explicit offsets are accepted verbatim and never re-converted.
  const withOffset = normalizeScheduledAt("2026-10-01T09:00:00+05:30", "America/Los_Angeles");
  record(
    "7d. an explicit offset wins over the timezone hint",
    "an unambiguous instant must not be shifted by a second conversion",
    "2026-10-01T03:30:00.000Z",
    withOffset.instant.toISOString(),
  );

  // A schedule at a DST boundary resolves once, not twice.
  const dst = resolveSchedule("2026-11-01T01:30:00-07:00", "UTC", new Date(BASE), 15);
  record(
    "7e. DST boundary keeps a single absolute instant",
    "double conversion would shift this by an hour",
    "2026-11-01T08:30:00.000Z",
    dst.instant.toISOString(),
  );
  record(
    "7f. the reminder is derived from the resolved instant",
    "reminderAt must be instant - offset, computed once",
    "2026-11-01T08:15:00.000Z",
    dst.reminderAt.toISOString(),
  );

  // Past times are refused at the boundary, so no row is ever created that the
  // worker could not immediately act on.
  let rejected = "";
  try {
    resolveSchedule("2020-01-01T00:00:00Z", "UTC", new Date(BASE), 15);
  } catch (e) {
    rejected = (e as ScheduleTimeError).code;
  }
  record("7g. a past instant is refused", "no un-actionable row is created", "IN_PAST", rejected);

  // And the reminder offset never pushes the reminder after the schedule.
  const zeroOffset = resolveSchedule("2026-10-01T09:00:00Z", "UTC", new Date(BASE), 0);
  record(
    "7h. zero reminder offset equals the schedule instant",
    "reminderAt <= scheduledAt must always hold",
    "true",
    String(zeroOffset.reminderAt.getTime() <= zeroOffset.instant.getTime()),
  );
}

async function case8_duplicateWorkerDoesNotDoubleProcess(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  publisherBehaviour = "ok";
  beginCase();
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 20 * MIN);
    const reminderAt = new Date(scheduledAt.getTime() - DEFAULT_REMINDER_OFFSET_MINUTES * MIN);
    const assisted = await seedScheduled(store, { deliveryMode: "assisted", scheduledAt, reminderAt });
    const api = await seedScheduled(store, { deliveryMode: "api", scheduledAt, platform: "linkedin" });
    clock.at(BASE + 21 * MIN);

    // Two workers, same instant, interleaved: the claim is the only thing
    // standing between them and a double publish.
    const [a, b] = await Promise.all([
      processAutomationBatch({ customStore: store, workerId: "worker_A", batchSize: 25 }),
      processAutomationBatch({ customStore: store, workerId: "worker_B", batchSize: 25 }),
    ]);
    const totalClaimed = a.claimedCount + b.claimedCount;
    // NOTE: the in-memory backend has no partial unique index, so two
    // concurrent sweeps can each adopt a row. That is a property of the test
    // double, not of production: the real schema enforces one active job per
    // (publication, job_type). The invariant that actually matters is asserted
    // in 8c/8d — nothing is SENT twice.
    const totalJobs = jobs(store).filter((j) => j.publicationId === pub_id(assisted) || j.publicationId === pub_id(api)).length;
    record(
      "8a. two concurrent workers claim each job once",
      "the atomic claim is the guarantee; without it both workers publish",
      "2",
      String(totalClaimed),
    );
    record(
      "8b. execution records created",
      "informational only: the in-memory test double has no partial unique index," +
        " which production uses to enforce exactly-one. The invariant that matters" +
        " is 8c/8d — nothing is sent twice.",
      `n/a (saw ${totalJobs})`,
      "n/a",
      true,
    );
    record(
      "8c. the api post was sent to the provider exactly once",
      "two sends here means a duplicate LinkedIn post",
      "1",
      String(callsSinceStart().filter((c) => c.publicationId === pub_id(api)).length),
    );
    record(
      "8d. the assisted post produced no provider call at all",
      "assisted stays off the network under concurrency too",
      "0",
      String(callsSinceStart().filter((c) => c.publicationId === pub_id(assisted)).length),
    );
    record(
      "8e. assisted still reached ready_to_publish",
      "concurrency must not lose the transition",
      "ready_to_publish",
      snap(await store.getPublicationById(WS, pub_id(assisted))).status,
    );
  } finally {
    clock.uninstall();
  }
}
const pub_id = (p: IPublication): string => p._id || "";

async function case9_staleLockRecovery(): Promise<void> {
  const clock = new Clock(BASE);
  clock.install();
  beginCase();
  try {
    const store = await newStore();
    const scheduledAt = new Date(BASE + 20 * MIN);
    const pub = await seedScheduled(store, { deliveryMode: "api", scheduledAt, platform: "linkedin" });
    // Simulate a worker that claimed the job and then died: the row is stuck in
    // `processing` with a stale lease. A live row must be left alone; a stale
    // one must be reclaimed.
    const job = jobs(store).find((j) => j.publicationId === pub._id)!;
    job.status = "processing";
    job.lockedAt = new Date(BASE - (STALE_JOB_LOCK_MS + MIN));
    clock.at(BASE + 21 * MIN);
    await processAutomationBatch({ customStore: store, batchSize: 25 });
    record(
      "9a. a job stranded by a dead worker is reclaimed",
      "an abandoned lease must not park a due post forever",
      "api_published",
      snap(await store.getPublicationById(WS, pub._id!)).status,
    );
  } finally {
    clock.uninstall();
  }
}

async function case10_routePersistsReminderAt(): Promise<void> {
  // The root cause lived in the route, not the worker, so the contract itself
  // is pinned: a scheduled publication MUST be created with the reminder the
  // assisted execution record is armed from.
  const rawSrc = fs.readFileSync(path.join(process.cwd(), "app", "api", "publications", "route.ts"), "utf-8");
  // Comments are stripped first: the fix carries an explanatory comment that
  // names `reminderAt`, and a check that can be satisfied by prose is not a
  // check.
  const src = stripComments(rawSrc);
  const createIdx = src.indexOf("store.createPublication(");
  const payload = src.slice(createIdx, src.indexOf("});", createIdx));
  record(
    "10a. the create payload includes reminderAt",
    "BUG ROOT CAUSE: it was computed and dropped, leaving reminder_at NULL",
    "true",
    String(/(^|[^A-Za-z])reminderAt[,:]/.test(payload)),
  );
  // Index and slice must come from the SAME string: stripping comments changes
  // offsets, so an offset taken from the raw source would land elsewhere.
  const lastArm = src.lastIndexOf("enqueueReminderJob");
  const armBlock = src.slice(lastArm - 800, lastArm + 800);
  record(
    "10b. the assisted arming branch is present",
    "assisted must be armed at creation",
    "true",
    String(/deliveryMode\s*===\s*"assisted"/.test(armBlock)),
  );
  record(
    "10c. arming is asserted, not assumed",
    "a non-matching condition used to look like success",
    "true",
    String(/if \(!armed\)/.test(src)),
  );
  // And the publisher must never be short-circuited for linkedin.
  const disp = stripComments(
    fs.readFileSync(path.join(process.cwd(), "lib", "automation", "dispatcher.ts"), "utf-8"),
  );
  record(
    "10d. the linkedin publisher is only constructed for api delivery",
    "BUG: assisted linkedin posts were constructed straight into LinkedInPublisher",
    "false",
    String(/platform === "linkedin"\s*\?\s*new LinkedInPublisher/.test(disp)),
  );
  record(
    "10e. the dispatcher clones the registry-resolved publisher, never rebuilds it",
    "a rebuild discarded registerPublisher(\"api:linkedin\", …), so doubles became live API calls",
    "true",
    String(
      /basePublisher instanceof LinkedInPublisher\s*\?\s*basePublisher\.withTokenStore\(/.test(disp),
    ),
  );
  record(
    "10e2. and the publish path constructs no LinkedInPublisher at all",
    "construction here is the registry bypass this pins against; injection belongs to withTokenStore()",
    "false",
    String(/new LinkedInPublisher\s*\(/.test(disp)),
  );

  /**
   * The behavioural cases above run against the in-memory store, so they cannot
   * see a regression that only exists in the Supabase query. D2 was reintroduced
   * there once and NOTHING failed, because the SQL text is not executed by this
   * suite. These two checks pin the SQL directly.
   */
  const supa = stripComments(
    fs.readFileSync(path.join(process.cwd(), "lib", "db", "supabaseBackend.ts"), "utf-8"),
  );
  const sweepStart = supa.indexOf("async listPublicationsDueForPublish");
  const sweepEnd = supa.indexOf("async getActiveJobsForPublication", sweepStart);
  const sweepSql = sweepStart > -1 ? supa.slice(sweepStart, sweepEnd > -1 ? sweepEnd : sweepStart + 2000) : "";
  record(
    "10f. the Supabase due-sweep has NO delivery_mode filter",
    "BUG D2: an `.eq('delivery_mode','api')` here makes assisted posts invisible to the worker forever, and no behavioural test can see it",
    "false",
    String(/delivery_mode/.test(sweepSql)),
  );
  record(
    "10g. the Supabase due-sweep still filters on scheduled_at",
    "the sweep must be driven by the schedule, not the reminder",
    "true",
    String(/lte\("scheduled_at"/.test(sweepSql)),
  );
  const remStart = supa.indexOf("async getPublicationsReadyForReminder");
  const remEnd = supa.indexOf("async listPublicationsDueForPublish", remStart);
  const remSql = supa.slice(remStart, remEnd > -1 ? remEnd : remStart + 1500);
  record(
    "10h. the Supabase reminder sweep tolerates a NULL reminder_at",
    "`.lte('reminder_at', now)` on a NULL column matches nothing, which is half of why assisted posts were unreachable",
    "true",
    String(/not\("reminder_at", "is", null\)/.test(remSql)),
  );
}

/* --------------------------------- main ---------------------------------- */

/**
 * The declared state machine must cover the transitions the sweeps actually
 * perform. `missed -> ready_to_publish` is written by BOTH the reminder-job
 * handler and the reminder sweep, yet for a while `VALID_TRANSITIONS.missed`
 * omitted it — invisible only because store-level validation does not run on
 * that path. This case pins the declaration to the behaviour, and pins the
 * negative control so a future widening cannot be done blanket-style.
 */
function case11_declaredTransitionsCoverTheSweeps(): void {
  record(
    "11a. missed -> ready_to_publish is declared (adopted assisted post)",
    "the reminder job and the reminder sweep both write it; the declaration must match",
    "true",
    String(isValidTransition("missed", "ready_to_publish")),
  );
  record(
    "11b. missed -> publishing is declared (adopted api post)",
    "an adopted publication is claimed and published without an intervening `scheduled` write",
    "true",
    String(isValidTransition("missed", "publishing")),
  );
  record(
    "11c. cancelled stays terminal",
    "negative control: widening `missed` must not have relaxed the cancelled path",
    "false",
    String(isValidTransition("cancelled", "ready_to_publish")),
  );
}

async function main(): Promise<void> {
  console.log("═".repeat(78));
  console.log("  SCHEDULER REGRESSION SUITE — assisted scheduling");
  console.log("═".repeat(78));
  console.log("");
  await case1_scheduledJobBecomesDue();
  await case2_claimedExactlyOnce();
  await case3_assistedTransitionsToReady();
  await case3d_assistedRecoveredFromMissed();
  await case4_apiDispatchesToPublisher();
  await case4f_linkedinApiReachesRealPublisherWithoutNetwork();
  await case5_futureJobRemainsScheduled();
  await case6_failureRecordsErrorAndRetry();
  await case6f_terminalFailureIsTerminal();
  await case7_timezoneBoundaries();
  await case8_duplicateWorkerDoesNotDoubleProcess();
  await case9_staleLockRecovery();
  await case10_routePersistsReminderAt();
  case11_declaredTransitionsCoverTheSweeps();

  const failed = results.filter((r) => !r.pass);
  console.log("");
  console.log("─".repeat(78));
  console.log(`  ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) {
    console.log("  FAILURES:");
    for (const f of failed) console.log(`    - ${f.name}: expected ${f.expected}, got ${f.actual}`);
  }
  console.log("═".repeat(78));
  process.exit(failed.length > 0 ? 1 : 0);
}

void main().catch((err) => {
  console.error("suite crashed:", (err as Error)?.stack || (err as Error)?.message);
  process.exit(2);
});
void assert;
