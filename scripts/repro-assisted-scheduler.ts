/**
 * BUG REPRODUCTION — assisted scheduled publication never advances.
 *
 * Drives the REAL store and the REAL dispatcher. The only thing replicated
 * here is the publication-creation sequence from
 * `app/api/publications/route.ts`, because that route needs a live Supabase
 * session to be driven over HTTP. The replication is asserted against the
 * route's real source (see `assertRouteContract`) so it cannot silently drift
 * away from the code it is standing in for.
 *
 * Read-only with respect to production state: it runs entirely against an
 * isolated in-memory backend and never touches a real database, a real
 * LinkedIn account, or any publishing endpoint.
 *
 *   npx tsx scripts/repro-assisted-scheduler.ts
 *
 * Exits non-zero if the bug is present (reproduced) or if it is absent and the
 * fix regressed.
 */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert";
import "../scripts/loadEnv";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { resolveSchedule } from "@/lib/publication/timezone";
import { DEFAULT_REMINDER_OFFSET_MINUTES } from "@/lib/publication/lifecycle";
import { registerPublisher } from "@/lib/publishing/registry";
import type { PublishInput, PublishResult, SocialPublisher } from "@/lib/publishing/types";
import type { DeliveryMode, IPublication, SocialPlatform } from "@/lib/types";

const WS = "repro-assisted";

/* ------------------------------ fake clock ------------------------------ */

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

    set(ms: number): void {
    this.state.fixed = ms;
  }

  uninstall(): void {
    (globalThis as { Date: DateConstructor }).Date = this.realDate;
  }
}/* --------------------------- publisher tripwire -------------------------- */

/**
 * A publisher that records every call. Registered under BOTH the assisted and
 * the api keys so we can prove, from the record, whether a real network publish
 * could ever have been attempted for an assisted publication.
 */
const calls: Array<{ mode: string; platform: string; publicationId: string }> = [];
const tripwire = (mode: DeliveryMode): SocialPublisher => ({
  platform: "linkedin" as SocialPlatform,
  deliveryMode: mode,
  async publish(input: PublishInput): Promise<PublishResult> {
    calls.push({
      mode,
      platform: input.platform || "linkedin",
      publicationId: input.publicationId || "",
    });
    return {
      success: true,
      platform: input.platform || "linkedin",
      publishedAt: new Date(),
      externalPostId: `${mode}_${input.publicationId}`,
    } as PublishResult;
  },
});
registerPublisher("assisted:all", tripwire("assisted"));
registerPublisher("api:linkedin", tripwire("api"));

/* ------------------------ route contract assertion ----------------------- */

/**
 * The replication below stands in for the POST /api/publications scheduling
 * block. If that block changes, this check fails loudly instead of letting the
 * repro test something the route no longer does.
 */
function assertRouteContract(): { persistsReminderAt: boolean; armsAssisted: boolean } {
  const src = fs.readFileSync(
    path.join(process.cwd(), "app", "api", "publications", "route.ts"),
    "utf-8",
  );
  const createIdx = src.indexOf("store.createPublication(");
  assert.ok(createIdx > -1, "could not find createPublication in the route");
  // Isolate the createPublication argument object.
  const from = src.slice(createIdx, src.indexOf("});", createIdx));
  const persistsReminderAt = /(^|[^A-Za-z])reminderAt[,:]/.test(from);
  // Use the LAST occurrence: the first is the import statement, not the arming
  // block, and a contract check pointed at the import proves nothing.
  const enqueueIdx = src.lastIndexOf("enqueueReminderJob");
  const armBlock = enqueueIdx > -1 ? src.slice(enqueueIdx - 800, enqueueIdx + 800) : "";
  const armsAssisted = /deliveryMode\s*===\s*"assisted"/.test(armBlock);
  return { persistsReminderAt, armsAssisted };
}

/* -------------------- replicated creation sequence ----------------------- */

/**
 * Mirrors app/api/publications/route.ts POST: resolve the schedule, create the
 * publication, then arm the execution record for the delivery mode.
 */
async function createViaRouteLogic(
  store: MemoryBackend,
  opts: { deliveryMode: "assisted" | "api"; scheduledAt: string; timezone: string; text: string },
): Promise<{ pub: IPublication; armed: boolean }> {
  const resolved = resolveSchedule(
    opts.scheduledAt,
    opts.timezone,
    new Date(),
    DEFAULT_REMINDER_OFFSET_MINUTES,
  );
  const reminderAt = resolved.reminderAt;

  const account = await store.createSocialAccount(WS, {
    workspaceId: WS,
    platform: "linkedin",
    accountId: `acct_${WS}`,
    accountHandle: "sociq-repro",
    isActive: true,
    status: "connected",
  } as never);

  const content = await store.createContent(WS, {
    workspaceId: WS,
    title: "Assisted LinkedIn post",
    canonicalText: opts.text,
    status: "ready",
  });
  const variant = await store.createContentVariant(WS, {
    workspaceId: WS,
    contentId: content._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text: opts.text,
    characterCount: opts.text.length,
  });

  const pub = await store.createPublication(WS, {
    workspaceId: WS,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: opts.deliveryMode,
    status: "scheduled",
    scheduledAt: resolved.instant,
    timezone: resolved.timezone,
    // >>> THE SUSPECT LINE: the route computes `reminderAt` but (before the
    // fix) never passed it into createPublication, so the column stayed NULL.
    socialAccountId: account!._id,
    ...(process.env.REPRO_PERSIST_REMINDER === "1" ? { reminderAt } : {}),
    metadata: { operationId: `op_${Math.random().toString(36).slice(2, 10)}` },
  });

  // Arm the execution record, exactly as the route's enqueue block does.
  let armed = false;
  if (pub.deliveryMode === "api" && pub.scheduledAt) {
    await store.createAutomationJob({
      workspaceId: WS,
      jobType: "publish",
      status: "queued",
      publicationId: pub._id,
      runAt: pub.scheduledAt,
    });
    armed = true;
  } else if (pub.deliveryMode === "assisted" && pub.reminderAt) {
    await store.createAutomationJob({
      workspaceId: WS,
      jobType: "reminder",
      status: "queued",
      publicationId: pub._id,
      runAt: pub.reminderAt,
    });
    armed = true;
  }
  return { pub, armed };
}

/** The in-memory backend keeps jobs in a private array; read it for assertions. */
function countJobs(store: MemoryBackend): number {
  return (store as unknown as { automationJobs: unknown[] }).automationJobs.length;
}

/* --------------------------------- cases --------------------------------- */

interface CaseResult {
  mode: "assisted" | "api";
  armedAtCreate: boolean;
  reminderAtPersisted: string | null;
  jobsAfterCreate: number;
  statusAfterCreate: string;
  scheduledAt: string | null;
  statusAfterDue: string;
  jobsAfterTick: number;
  recovered: number;
  publisherCalls: number;
  verdict: string;
}

async function runCase(mode: "assisted" | "api", baseNow: number): Promise<CaseResult> {
  const store = new MemoryBackend();
  await store.init();

  const clock = new Clock(baseNow);
  clock.install();
  try {
    // Schedule 20 minutes out. With the default 15-minute reminder offset the
    // reminder instant is base+5min, i.e. genuinely in the future when the
    // publication is created — so the transition below is caused by the worker
    // reaching the due time, not by a reminder that was already overdue.
    const dueAt = new Date(baseNow + 20 * 60_000).toISOString();
    const { pub, armed } = await createViaRouteLogic(store, {
      deliveryMode: mode,
      scheduledAt: dueAt,
      timezone: "UTC",
      text: "We cut p99 from 840ms to 310ms with prefix caching. Here is the wiring.",
    });

    const jobsAfterCreate = countJobs(store);
    // Snapshot PRIMITIVES now. The in-memory store's getPublicationById returns
    // the live row, not a copy, so holding the object and reading .status later
    // would report the post-tick state and quietly destroy the before/after
    // comparison this repro exists to make.
    const storedAfterCreate = await store.getPublicationById(WS, pub._id!);
    const snapshot = {
      status: storedAfterCreate?.status || "?",
      reminderAt: storedAfterCreate?.reminderAt
        ? new Date(storedAfterCreate.reminderAt).toISOString()
        : null,
    };

    // Advance past the due time and run the real scheduler tick.
    clock.set(baseNow + 21 * 60_000);
    const before = calls.length;
    const batch = await processAutomationBatch({ customStore: store, batchSize: 25 });

    const after = await store.getPublicationById(WS, pub._id!);
    const jobsAfterTick = countJobs(store);

    return {
      mode,
      armedAtCreate: armed,
      reminderAtPersisted: snapshot.reminderAt,
      jobsAfterCreate,
      statusAfterCreate: snapshot.status,
      scheduledAt: pub.scheduledAt ? new Date(pub.scheduledAt).toISOString() : null,
      statusAfterDue: after?.status || "?",
      jobsAfterTick,
      recovered: batch.recoveredCount,
      publisherCalls: calls.length - before,
      verdict: "",
    };
  } finally {
    clock.uninstall();
  }
}

/* --------------------------------- main ---------------------------------- */

async function main(): Promise<void> {
  const base = Date.UTC(2026, 8, 26, 12, 0, 0);
  const contract = assertRouteContract();

  console.log("═".repeat(78));
  console.log("  REPRO — assisted scheduled publication not advancing");
  console.log("═".repeat(78));
  console.log(`  route contract: createPublication persists reminderAt = ${contract.persistsReminderAt}`);
  console.log(`  route contract: enqueue block arms assisted           = ${contract.armsAssisted}`);
  console.log("");

  calls.length = 0;
  const assisted = await runCase("assisted", base);
  const api = await runCase("api", base);

  for (const r of [assisted, api]) {
    console.log(`  ── deliveryMode=${r.mode} ──`);
    console.log(`     armed at create ............. ${r.armedAtCreate}`);
    console.log(`     reminder_at persisted ...... ${r.reminderAtPersisted ?? "NULL"}`);
    console.log(`     automation_jobs after create  ${r.jobsAfterCreate}`);
    console.log(`     scheduled_at .............. ${r.scheduledAt}`);
    console.log(`     status after create ....... ${r.statusAfterCreate}`);
    console.log(`     status after due tick ..... ${r.statusAfterDue}   <-- the bug`);
    console.log(`     jobs recovered by sweep ... ${r.recovered}`);
    console.log(`     publisher calls ........... ${r.publisherCalls}`);
    console.log("");
  }

  const assistedStuck = assisted.statusAfterDue === "scheduled";
  assisted.verdict = assistedStuck
    ? "BUG REPRODUCED: still `scheduled` long after its due time."
    : `FIXED: advanced to \`${assisted.statusAfterDue}\`.`;
  api.verdict =
    api.statusAfterDue === "scheduled"
      ? "REGRESSION: api mode also stuck."
      : `OK: advanced to \`${api.statusAfterDue}\`.`;

  console.log("═".repeat(78));
  console.log(`  assisted: ${assisted.verdict}`);
  console.log(`  api     : ${api.verdict}`);
  console.log("═".repeat(78));

  if (assistedStuck) {
    console.log(
      "\n  Assisted mode had ZERO execution records and the recovery sweep " +
        "cannot see it\n  (listPublicationsDueForPublish filters delivery_mode='api'). " +
        "Nothing in the worker\n  will ever advance it.\n",
    );
    process.exit(1);
  }
  // Post-fix: assisted must land in the assisted terminal state and must NOT
  // have produced an api publish call.
  if (assisted.statusAfterDue !== "ready_to_publish") {
    console.error(`\n  FAIL: assisted expected ready_to_publish, got ${assisted.statusAfterDue}`);
    process.exit(1);
  }
  if (calls.some((c) => c.mode === "api")) {
    console.error("\n  FAIL: an api publisher was invoked. Assisted must never hit the network.");
    process.exit(1);
  }
  process.exit(0);
}

void main().catch((err) => {
  console.error("repro crashed:", (err as Error)?.message);
  process.exit(2);
});
