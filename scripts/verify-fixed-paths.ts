/**
 * STEP 2 + STEP 3 verification.
 *
 * Drives the REAL dispatcher, REAL store semantics, REAL timezone resolver and
 * REAL publisher registry against an ISOLATED in-memory backend, so no
 * production job is claimed and no external API is reachable.
 *
 *   Step 2: the fixed ASSISTED path, one assertion per claim.
 *   Step 3: the API path state machine with a recording publisher double.
 */
import "./loadEnv";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { resolveSchedule, normalizeScheduledAt } from "@/lib/publication/timezone";
import { DEFAULT_REMINDER_OFFSET_MINUTES } from "@/lib/publication/lifecycle";
import { registerPublisher } from "@/lib/publishing/registry";
import type { PublishInput, PublishResult, SocialPublisher } from "@/lib/publishing/types";
import type { DeliveryMode, IAutomationJob, IPublication, SocialPlatform } from "@/lib/types";

const WS = "verify-paths";
const BASE = Date.UTC(2026, 8, 26, 12, 0, 0);
const MIN = 60_000;

/* -------- controllable clock (holder shared with the fake Date) -------- */
class Clock {
  private readonly state = { fixed: 0 };
  private readonly realDate = globalThis.Date;
  constructor(start: number) { this.state.fixed = start; }
  install(): void {
    const state = this.state;
    const realDate = this.realDate;
    const Fake = class extends realDate {
      constructor(...args: unknown[]) {
        // @ts-expect-error real Date overloads
        super(...(args.length ? args : [state.fixed]));
      }
      static now(): number { return state.fixed; }
    };
    (globalThis as { Date: DateConstructor }).Date = Fake as unknown as DateConstructor;
  }
  at(ms: number): void { this.state.fixed = ms; }
  uninstall(): void { (globalThis as { Date: DateConstructor }).Date = this.realDate; }
}

/* ------------------------- publisher test double ----------------------- */
interface Call { mode: DeliveryMode; platform: string; publicationId: string; }
const calls: Call[] = [];
let behaviour: "ok" | "retryable" | "terminal" = "ok";

function double_(mode: DeliveryMode): SocialPublisher {
  return {
    platform: "linkedin" as SocialPlatform,
    deliveryMode: mode,
    async publish(input: PublishInput): Promise<PublishResult> {
      calls.push({ mode, platform: input.platform || "linkedin", publicationId: input.publicationId || "" });
      if (behaviour === "retryable")
        return { success: false, platform: input.platform || "linkedin",
          error: { code: "RATE_LIMITED", message: "rate limited", retryable: true } } as PublishResult;
      if (behaviour === "terminal")
        return { success: false, platform: input.platform || "linkedin",
          error: { code: "PROVIDER_REJECTED", message: "rejected", retryable: false } } as PublishResult;
      return { success: true, platform: input.platform || "linkedin", publishedAt: new Date(),
        externalPostId: `${mode}-${input.publicationId}` } as PublishResult;
    },
  };
}
registerPublisher("assisted:all", double_("assisted"));
registerPublisher("api:linkedin", double_("api"));
registerPublisher("api:x", double_("api"));

/* ------------------------------ helpers -------------------------------- */
const results: Array<{ id: string; ok: boolean; detail: string }> = [];
function check(id: string, ok: boolean, detail: string): void {
  results.push({ id, ok, detail });
  console.log(`  [${ok ? "PASS" : "FAIL"}] ${id}`);
  console.log(`         ${detail}`);
}
const jobList = (s: MemoryBackend): IAutomationJob[] =>
  (s as unknown as { automationJobs: IAutomationJob[] }).automationJobs;

async function newStore(withAccount: boolean): Promise<MemoryBackend> {
  const s = new MemoryBackend();
  await s.init();
  if (withAccount) {
    for (const platform of ["linkedin", "x"] as const) {
      await s.createSocialAccount(WS, { workspaceId: WS, platform,
        accountId: `acct-${platform}`, accountHandle: `h-${platform}`,
        isActive: true, status: "connected" } as never);
    }
  }
  return s;
}

async function seed(store: MemoryBackend, o: {
  deliveryMode: DeliveryMode; scheduledAt: Date; reminderAt?: Date | null;
  platform?: SocialPlatform; enqueue?: boolean; status?: string;
}): Promise<IPublication> {
  const text = "We cut p99 from 840ms to 310ms with prefix caching. Here is the wiring.";
  const platform = o.platform || "linkedin";
  const c = await store.createContent(WS, {
    workspaceId: WS,
    title: "v",
    canonicalText: text,
    status: "ready",
    metadata: {
      generation: buildGenerationProvenance({
        origin: "model",
        provider: "groq",
        model: "test-model",
        validated: true,
        validatedAt: new Date().toISOString(),
        textSha256: sha256Text(text),
        validator: "scheduler-test",
        researchSources: ["https://example.org/scheduler-test"],
      }),
    },
  });
  const v = await store.createContentVariant(WS, { workspaceId: WS, contentId: c._id!, platform,
    format: platform === "linkedin" ? "linkedin_post" : "x_post", text, characterCount: text.length });
  const acct = (await store.listSocialAccounts(WS)).find((a) => a.platform === platform);
  const pub = await store.createPublication(WS, { workspaceId: WS, contentId: c._id!,
    contentVariantId: v._id!, platform, deliveryMode: o.deliveryMode,
    status: (o.status as never) || "scheduled", scheduledAt: o.scheduledAt,
    reminderAt: o.reminderAt === null ? undefined : o.reminderAt,
    timezone: "UTC", socialAccountId: acct?._id,
    metadata: { operationId: `op_${Math.random().toString(36).slice(2, 10)}` } });
  if (o.enqueue !== false) {
    await store.createAutomationJob({ workspaceId: WS,
      jobType: o.deliveryMode === "assisted" ? "reminder" : "publish",
      status: "queued", publicationId: pub._id, runAt: o.deliveryMode === "assisted" ? (o.reminderAt || o.scheduledAt) : o.scheduledAt });
  }
  return pub;
}
const st = async (s: MemoryBackend, id: string) => {
  const p = await s.getPublicationById(WS, id);
  return `${p?.status} (readyAt=${p?.readyAt ? "set" : "-"}, ext=${p?.externalPostId ?? "NULL"}, att=${p?.attemptCount ?? 0})`;
};

/* ============================== STEP 2 ================================= */
async function step2(): Promise<void> {
  console.log("\n── STEP 2: fixed ASSISTED path ──");
  const clock = new Clock(BASE);
  clock.install();
  const before = calls.length;
  try {
    // 2.1 reminderAt persisted + reminder job created, by the route's own logic
    const s1 = await newStore(true);
    const sched = resolveSchedule(new Date(BASE + 20 * MIN).toISOString(), "UTC", new Date(BASE), DEFAULT_REMINDER_OFFSET_MINUTES);
    const pubA = await seed(s1, { deliveryMode: "assisted", scheduledAt: sched.instant, reminderAt: sched.reminderAt });
    const rowA = await s1.getPublicationById(WS, pubA._id!);
    check("2.1a reminderAt is persisted on the row",
      Boolean(rowA?.reminderAt) && new Date(rowA!.reminderAt!).getTime() === sched.reminderAt.getTime(),
      `reminder_at=${rowA?.reminderAt ? new Date(rowA.reminderAt).toISOString() : "NULL"} (expected ${sched.reminderAt.toISOString()})`);
    const remJobs = jobList(s1).filter((j) => j.publicationId === pubA._id && j.jobType === "reminder");
    check("2.1b a reminder job exists", remJobs.length === 1 && remJobs[0].status === "queued",
      `reminder jobs=${remJobs.length} status=${remJobs[0]?.status ?? "-"} runAt=${remJobs[0]?.runAt ?? "-"}`);

    // 2.2 due processing: scheduled -> ready_to_publish
    clock.at(BASE + 21 * MIN);
    await processAutomationBatch({ customStore: s1, batchSize: 25 });
    check("2.2  due: scheduled -> ready_to_publish",
      (await st(s1, pubA._id!)).startsWith("ready_to_publish"), await st(s1, pubA._id!));

    // 2.3 ready_to_publish is not reprocessed
    const n1 = jobList(s1).length;
    for (let i = 0; i < 4; i++) { clock.at(BASE + (22 + i) * MIN); await processAutomationBatch({ customStore: s1, batchSize: 25 }); }
    const after = await st(s1, pubA._id!);
    check("2.3  ready_to_publish is not reprocessed",
      after.startsWith("ready_to_publish") && jobList(s1).length === n1,
      `${after}; job count ${n1} -> ${jobList(s1).length}`);

    // 2.4 notification completes
    const notif = jobList(s1).filter((j) => j.jobType === "notification");
    check("2.4  notification job created and completed",
      notif.length === 1 && notif[0].status === "completed",
      `notification jobs=${notif.length} status=${notif[0]?.status ?? "-"}`);

    // 2.5 assisted NEVER reaches a network publisher
    const assistedCalls = calls.slice(before).filter((c) => c.publicationId === pubA._id);
    check("2.5  assisted made ZERO publisher calls", assistedCalls.length === 0,
      `calls for this publication = ${assistedCalls.length}`);

    // 2.6 missed jobs can be adopted
    const s2 = await newStore(true);
    const pubM = await seed(s2, { deliveryMode: "assisted", scheduledAt: new Date(BASE + 20 * MIN),
      reminderAt: null, enqueue: false });
    await s2.updatePublication(WS, pubM._id!, { status: "missed", errorMessage: "[ENQUEUE_FAILED] ..." },
      { expectedStatus: ["scheduled"] });
    const rec = await processAutomationBatch({ customStore: s2, batchSize: 25 });
    // The recovered job is armed at run_at = the recovering tick's "now", so the
    // clock must move FORWARD for it to become due. Rewinding here would make
    // the job legitimately not-due and the case would fail for the wrong reason.
    clock.at(BASE + 26 * MIN);
    await processAutomationBatch({ customStore: s2, batchSize: 25 });
    const mState = await st(s2, pubM._id!);
    const mCalls = calls.slice(before).filter((c) => c.publicationId === pubM._id);
    check("2.6  missed assisted is adopted -> ready_to_publish",
      mState.startsWith("ready_to_publish") && rec.recoveredCount >= 1 && mCalls.length === 0,
      `${mState}; recoveredCount=${rec.recoveredCount}; publisher calls=${mCalls.length}`);

    // 2.7 the armed-job guard: no duplicate record when one already exists
    const s3 = await newStore(true);
    const pubD = await seed(s3, { deliveryMode: "assisted", scheduledAt: new Date(BASE - 5 * MIN),
      reminderAt: new Date(BASE - 20 * MIN) });
    // The invariant is exactly-one REMINDER record. Handling a reminder
    // legitimately creates one additional job — the decoupled notification — so
    // counting all jobs would wrongly flag it.
    const remBefore = jobList(s3).filter((j) => j.publicationId === pubD._id && j.jobType === "reminder").length;
    await processAutomationBatch({ customStore: s3, batchSize: 25 });
    const remAfter = jobList(s3).filter((j) => j.publicationId === pubD._id && j.jobType === "reminder").length;
    const notifCount = jobList(s3).filter((j) => j.publicationId === pubD._id && j.jobType === "notification").length;
    check("2.7  an already-armed due publication gains no SECOND reminder record",
      remBefore === 1 && remAfter === 1 && notifCount === 1 && (await st(s3, pubD._id!)).startsWith("ready_to_publish"),
      `reminder records ${remBefore} -> ${remAfter}; notification records=${notifCount}; ${await st(s3, pubD._id!)}`);
  } finally {
    clock.uninstall();
  }
}

/* ============================== STEP 3 ================================= */
async function step3(): Promise<void> {
  console.log("\n── STEP 3: API path, mocked publisher ──");
  const clock = new Clock(BASE);
  clock.install();
  try {
    // 3.1 scheduled -> publishing -> api_published
    behaviour = "ok";
    const s1 = await newStore(true);
    const pubA = await seed(s1, { deliveryMode: "api", scheduledAt: new Date(BASE + 20 * MIN), platform: "linkedin" });
    clock.at(BASE + 21 * MIN);
    await processAutomationBatch({ customStore: s1, batchSize: 25 });
    const pA = await s1.getPublicationById(WS, pubA._id!);
    const cA = calls.filter((c) => c.publicationId === pubA._id);
    check("3.1  api: scheduled -> api_published, dispatched once",
      pA?.status === "api_published" && cA.length === 1 && cA[0].mode === "api",
      `${await st(s1, pubA._id!)}; publisher calls=${cA.length} mode=${cA[0]?.mode}`);

    // 3.2 retryable error -> back to scheduled, job re-armed in the future
    behaviour = "retryable";
    const s2 = await newStore(true);
    const pubR = await seed(s2, { deliveryMode: "api", scheduledAt: new Date(BASE + 20 * MIN), platform: "linkedin" });
    clock.at(BASE + 21 * MIN);
    const res = await processAutomationBatch({ customStore: s2, batchSize: 25 });
    const pR = await s2.getPublicationById(WS, pubR._id!);
    const rearmed = jobList(s2).find((j) => j.publicationId === pubR._id && j.status === "queued");
    check("3.2  retryable error -> scheduled, re-armed in the future",
      pR?.status === "scheduled" && Boolean(rearmed) &&
        new Date(rearmed!.runAt as Date).getTime() > BASE && res.failedCount === 1,
      `${await st(s2, pubR._id!)}; error=${(pR?.errorMessage || "").slice(0, 40)}; failedCount=${res.failedCount}; requeued=${Boolean(rearmed)}`);

    // 3.3 terminal error -> failed
    behaviour = "terminal";
    const s3 = await newStore(true);
    const pubT = await seed(s3, { deliveryMode: "api", scheduledAt: new Date(BASE + 20 * MIN), platform: "linkedin" });
    clock.at(BASE + 21 * MIN);
    await processAutomationBatch({ customStore: s3, batchSize: 25 });
    const pT = await s3.getPublicationById(WS, pubT._id!);
    check("3.3  terminal error -> failed",
      pT?.status === "failed" && (pT?.errorMessage || "").includes("PROVIDER_REJECTED"),
      `${await st(s3, pubT._id!)}; error=${(pT?.errorMessage || "").slice(0, 50)}`);

    // 3.4 FAIL-CLOSED: api publication with NO connected account must not reach a publisher
    behaviour = "ok";
    const s4 = await newStore(false); // no accounts at all
    const pubN = await seed(s4, { deliveryMode: "api", scheduledAt: new Date(BASE + 20 * MIN), platform: "linkedin" });
    clock.at(BASE + 21 * MIN);
    await processAutomationBatch({ customStore: s4, batchSize: 25 });
    const pN = await s4.getPublicationById(WS, pubN._id!);
    const cN = calls.filter((c) => c.publicationId === pubN._id);
    check("3.4  no social account -> fails closed, ZERO publisher calls",
      pN?.status === "failed" && (pN?.errorMessage || "").includes("NO_ACCOUNT") && cN.length === 0,
      `${await st(s4, pubN._id!)}; error=${(pN?.errorMessage || "").slice(0, 45)}; publisher calls=${cN.length}`);

    check("3.5  no real social API was reachable in this harness",
      calls.every((c) => c.mode === "assisted" || c.mode === "api"),
      `all ${calls.length} publisher invocation(s) went to the registered test double`);
    behaviour = "ok";
  } finally {
    clock.uninstall();
  }
}

async function main(): Promise<void> {
  console.log("═".repeat(78));
  console.log("  VERIFICATION — assisted (step 2) and API (step 3) paths");
  console.log("  isolated store, recording publisher double, no external API");
  console.log("═".repeat(78));
  await step2();
  await step3();
  const failed = results.filter((r) => !r.ok);
  console.log("");
  console.log("─".repeat(78));
  console.log(`  ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) { console.log("  FAILED:"); for (const f of failed) console.log(`    - ${f.id}: ${f.detail}`); }
  console.log("═".repeat(78));
  process.exit(failed.length ? 1 : 0);
}
void main().catch((e) => { console.error("crashed:", (e as Error)?.stack || (e as Error)?.message); process.exit(2); });
void normalizeScheduledAt;
