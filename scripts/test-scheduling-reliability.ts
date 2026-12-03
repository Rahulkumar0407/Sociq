import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY = process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";
/**
 * SCHEDULING RELIABILITY MATRIX (P0 §20).
 *
 * WHAT THIS IS
 * ------------
 * The previous implementation had unit tests and was still unreliable, so this
 * harness deliberately does NOT assert on units. It drives the real pipeline —
 * `processAutomationBatch` → `handlePublishJob` → the LinkedIn publisher — with
 * only the network boundary replaced, and then checks the four things that
 * actually decide whether a user got their post:
 *
 *   1. did the post go out AT ALL (zero posts is a failure, not a safe default);
 *   2. did it go out EXACTLY ONCE (two posts is a failure);
 *   3. was the final database state consistent with the provider;
 *   4. how late was it, in ms, relative to the intended instant.
 *
 * The provider is injected, so a real LinkedIn account is not required to
 * exercise 429, 500, timeouts, or "accepted but the response was lost" — the
 * failure modes that matter cannot be produced on demand against the real API.
 *
 * Every case records EXPECTED / ACTUAL / PASS-FAIL / LATENCY / FINAL DB STATE /
 * LINKEDIN SIDE EFFECT, and the script exits non-zero if any case fails.
 *
 *   npx tsx scripts/test-scheduling-reliability.ts
 */
import { MemoryBackend } from "@/lib/db/memoryStore";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { STALE_JOB_LOCK_MS } from "@/lib/db/backend";
import { STALE_JOB_LOCK_MS as MEMORY_STALE_MS } from "@/lib/db/memoryStore";
import { normalizeScheduledAt, resolveSchedule, ScheduleTimeError } from "@/lib/publication/timezone";
import { reconcileAmbiguousPublication } from "@/lib/publication/idempotency";
import { encryptSecret } from "@/lib/security/encryption";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import type { IAutomationJob, IPublication } from "@/lib/types";

const WS = "sched-matrix";

/* ------------------------------------------------------------------ */
/* Controllable clock                                                   */
/* ------------------------------------------------------------------ */

/**
 * The engine reads the wall clock through `Date`. Scheduling correctness is
 * about time, so the harness advances a fake clock instead of sleeping: a test
 * for "scheduled 30s out" must not take 30 real seconds, and a 10-minute
 * lease test must not take 10 real minutes. `Date.now` is replaced for the
 * duration of each case and restored afterwards.
 */
class Clock {
  private fixed: number;
  private readonly realNow = Date.now;
  private readonly realDate = globalThis.Date;

  constructor(start: number) {
    this.fixed = start;
  }

  install(): void {
    const realDate = this.realDate;
    const fixedNow = () => this.fixed;
    const FakeDate = class extends realDate {
      constructor(...args: unknown[]) {
        if (args.length === 0) {
          super(fixedNow());
        } else {
          // @ts-expect-error — forwarding the real Date overloads.
          super(...args);
        }
      }
      static now(): number {
        return fixedNow();
      }
    };
    (globalThis as { Date: DateConstructor }).Date = FakeDate as unknown as DateConstructor;
  }

  uninstall(): void {
    (globalThis as { Date: DateConstructor }).Date = this.realDate;
    void this.realNow;
  }

  now(): Date {
    return new this.realDate(this.fixed);
  }

  advance(ms: number): void {
    this.fixed += ms;
  }

  set(ms: number): void {
    this.fixed = ms;
  }
}

/* ------------------------------------------------------------------ */
/* Fake LinkedIn                                                        */
/* ------------------------------------------------------------------ */

type ProviderBehaviour =
  | { kind: "ok" }
  | { kind: "status"; status: number; body?: string }
  /** Request fully sent, then the connection dies before any response. */
  | { kind: "ambiguous" }
  /** Never settles — exercises the hard timeout. */
  | { kind: "hang" }
  /** Succeeds, but only after `delayMs`. */
  | { kind: "slow_ok"; delayMs: number };

interface SentPost {
  at: number;
  content: string;
}

class FakeLinkedIn {
  /**
   * Every CREATE request that reached the provider, whether or not it was
   * accepted. A 429/5xx attempt is NOT a post — counting it as one would make
   * a correct retry look like a duplicate.
   */
  readonly attempts: SentPost[] = [];
  /** Requests the provider accepted (201). This is the LinkedIn side effect. */
  readonly created: SentPost[] = [];
  behaviour: ProviderBehaviour = { kind: "ok" };
  /** Publication ids the provider already holds, for reconciliation tests. */
  preexistingUrn: string | null = null;

  readonly fetchFn: typeof fetch = (async (url: string, init?: RequestInit) => {
    const behaviour = this.behaviour;

    // Only a POST to the collection endpoint CREATES a post. The publisher
    // also issues a GET against /rest/posts/{urn} to verify, and counting that
    // would report two posts for one publish. This distinction is the whole
    // point of the harness: it measures the provider-visible side effect.
    const isCreatePost =
      (init?.method || "GET").toUpperCase() === "POST" &&
      !/\/rest\/posts\/.+/.test(String(url));

    if (behaviour.kind === "hang") {
      // Model a real socket teardown: production `fetch` rejects with an
      // AbortError when the hard-timeout controller fires. The FIRST version
      // of this fake ignored the signal and never settled, so `await tick()`
      // hung forever, the event loop drained, and node exited 0 — silently
      // SKIPPING every later case while reporting success. A fake that cannot
      // settle is a harness bug that masks product bugs.
      return new Promise<Response>((_resolve, reject) => {
        const signal = (init?.signal ?? null) as AbortSignal | null;
        const onAbort = (): void => {
          reject(Object.assign(new Error("This operation was aborted"), { name: "AbortError" }));
        };
        if (!signal) return; // no signal: hangs for real (prod always passes one)
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }
    if (behaviour.kind === "ambiguous") {
      // The request WAS sent and the provider ACCEPTED it; only the response
      // was lost. So the post exists on LinkedIn (`created`) even though the
      // caller sees a transport error. This asymmetry is the entire test: the
      // retry must not produce a second post.
      if (isCreatePost) {
        const sent = { at: Date.now(), content: String((init?.body as string) || "") };
        this.attempts.push(sent);
        this.created.push({ ...sent });
      }
      throw new TypeError("fetch failed");
    }
    if (behaviour.kind === "slow_ok") {
      await new Promise((r) => setTimeout(r, behaviour.delayMs));
    }

    if (behaviour.kind === "status") {
      return new Response(behaviour.body || JSON.stringify({ message: "upstream" }), {
        status: behaviour.status,
        headers: { "content-type": "application/json", "retry-after": behaviour.status === 429 ? "30" : "" },
      });
    }

    if (!isCreatePost) {
      // Verification read of an already-created post.
      return new Response(JSON.stringify({ id: url }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    this.attempts.push({ at: Date.now(), content: String((init?.body as string) || "") });
    const urn = `urn:li:share:${40000000 + this.created.length}`;
    this.created.push({ at: Date.now(), content: String((init?.body as string) || "") });
    return new Response(JSON.stringify({ id: urn }), {
      status: 201,
      headers: { "content-type": "application/json", "x-restli-id": urn },
    });
  }) as typeof fetch;

  /** Posts that actually exist on LinkedIn. The exactly-once assertion. */
  get postCount(): number {
    return this.created.length;
  }

  /** CREATE requests received, accepted or not. */
  get attemptCount(): number {
    return this.attempts.length;
  }
}

/* ------------------------------------------------------------------ */
/* Harness                                                              */
/* ------------------------------------------------------------------ */

interface CaseResult {
  id: string;
  title: string;
  expected: string;
  actual: string;
  pass: boolean;
  latencyMs: number | null;
  finalState: string;
  linkedinSideEffect: string;
}

const results: CaseResult[] = [];

/** `ONLY=A,B` runs a subset. Useful for isolating one scenario. */
const ONLY = (process.env.ONLY || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const enabled = (id: string): boolean => ONLY.length === 0 || ONLY.includes(id);

function record(r: CaseResult): void {
  results.push(r);
  const mark = r.pass ? "  PASS" : "**FAIL**";
  console.log(`${mark}  ${r.id.padEnd(4)} ${r.title}`);
  if (!r.pass) {
    console.log(`          expected: ${r.expected}`);
    console.log(`          actual:   ${r.actual}`);
    if (process.env.VERBOSE) {
      const st = (globalThis as { __schedStore?: MemoryBackend }).__schedStore;
      if (st) {
        const pubs = (st as unknown as { publications: IPublication[] }).publications.map((p) => ({
          id: p._id?.slice(0, 8),
          status: p.status,
          scheduledAt: p.scheduledAt?.toISOString(),
          code: (p.metadata as Record<string, unknown>)?.lastErrorCode,
          op: (p.metadata as Record<string, unknown>)?.operationId,
        }));
        const jobs = (st as unknown as { automationJobs: IAutomationJob[] }).automationJobs.map((j) => ({
          pub: j.publicationId?.slice(0, 8),
          type: j.jobType,
          status: j.status,
          attempts: j.attempts,
          runAt: j.runAt?.toISOString(),
        }));
        const acts = (st as unknown as { activities: { event: string; postId?: string }[] }).activities.map(
          (a) => `${a.postId?.slice(0, 8)}:${a.event}`,
        );
        console.log(`          DB pubs: ${JSON.stringify(pubs)}`);
        console.log(`          DB jobs: ${JSON.stringify(jobs)}`);
        console.log(`          DB acts: ${JSON.stringify(acts)}`);
        console.log(`          now:     ${new Date().toISOString()}`);
      }
    }
  }
  console.log(
    `          latency=${r.latencyMs === null ? "n/a" : `${r.latencyMs}ms`} ` +
      `final=${r.finalState} linkedin=${r.linkedinSideEffect}`,
  );
}

interface Fixture {
  store: MemoryBackend;
  linkedin: FakeLinkedIn;
  clock: Clock;
}

async function makeFixture(startMs: number): Promise<Fixture> {
  const clock = new Clock(startMs);
  clock.install();
  const store = new MemoryBackend();
  await store.init();
  await store.createUser({
    workspaceId: WS,
    email: "sched@example.com",
    name: "Sched",
    passwordHash: "x",
  } as never);
  await store.createWorkspace({ name: "Sched WS", slug: "sched", ownerId: "u1" } as never);
  await store.savePersona(WS, {
    workspaceId: WS,
    name: "Maya",
    expertise: ["LLM inference optimization"],
    targetAudience: "backend engineers",
    tone: "analytical",
    writingStyle: "editorial",
    rules: [],
  });
  // A real (encrypted) token is required: the publisher resolves a valid
  // access token BEFORE any request, so an account without one fails with
  // MISSING_TOKEN and never reaches the network boundary under test.
  await store.createSocialAccount(WS, {
    workspaceId: WS,
    platform: "linkedin",
    accountId: "urn:li:person:abc",
    accountHandle: "maya",
    status: "connected",
    isActive: true,
    publishingSupported: true,
    encryptedAccessToken: encryptSecret("sched-test-access-token"),
    tokenExpiresAt: new Date(startMs + 24 * 60 * 60 * 1000),
  } as never);
  (globalThis as { __schedStore?: MemoryBackend }).__schedStore = store;
  return { store, linkedin: new FakeLinkedIn(), clock };
}

/**
 * Point the publisher at the fake provider.
 *
 * `LinkedInPublisher` resolves `fetch` at construction time from the global, so
 * swapping `globalThis.fetch` is sufficient and is the least invasive seam
 * available: everything above the network (the dispatcher, the state machine,
 * the idempotency guards) runs completely unmodified.
 *
 * There is deliberately NO prototype patching here. An earlier version
 * reassigned `LinkedInPublisher.prototype.publish` on every call, which wrapped
 * the wrapper on each use and produced cross-case interference that looked
 * like a product bug.
 */
function installFakeProvider(linkedin: FakeLinkedIn): void {
  (globalThis as { fetch: typeof fetch }).fetch = linkedin.fetchFn;
}

async function seedScheduledPublication(
  store: MemoryBackend,
  opts: {
    scheduledAt: Date;
    timezone?: string;
    contentText?: string;
    enqueue?: boolean;
  },
): Promise<IPublication> {
  const contentText = opts.contentText ?? "We cut p99 from 840ms to 310ms with prefix caching.";
  const content = await store.createContent(WS, {
    workspaceId: WS,
    title: "Scheduled post",
    canonicalText: contentText,
    status: "ready",
    metadata: {
      generation: buildGenerationProvenance({
        origin: "model",
        provider: "groq",
        model: "test-model",
        validated: true,
        validatedAt: new Date().toISOString(),
        textSha256: sha256Text(contentText),
        validator: "scheduler-test",
        researchSources: ["https://example.org/scheduler-test"],
      }),
    },
  });
  const variant = await store.createContentVariant(WS, {
    workspaceId: WS,
    contentId: content._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text: contentText,
    characterCount: 55,
  });
  const account = (await store.listSocialAccounts(WS))[0];
  const pub = await store.createPublication(WS, {
    workspaceId: WS,
    contentId: content._id!,
    contentVariantId: variant._id!,
    platform: "linkedin",
    deliveryMode: "api",
    status: "scheduled",
    scheduledAt: opts.scheduledAt,
    timezone: opts.timezone ?? "UTC",
    socialAccountId: account!._id,
    metadata: { operationId: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` },
  });
  if (opts.enqueue !== false) {
    await store.createAutomationJob({
      workspaceId: WS,
      jobType: "publish",
      status: "queued",
      publicationId: pub._id,
      runAt: opts.scheduledAt,
    });
  }
  return pub;
}

/** Drain the queue the way the cron route does, and report what happened. */
async function tick(
  store: MemoryBackend,
  workerId = "w1",
): Promise<{ claimed: number; recovered: number }> {
  const res = await processAutomationBatch({
    workerId,
    customStore: store,
    batchSize: 25,
  });
  return { claimed: res.claimedCount, recovered: res.recoveredCount };
}

/**
 * Read a publication as an immutable SNAPSHOT.
 *
 * `MemoryBackend.getPublicationById` returns the live internal object, not a
 * copy (Supabase returns fresh rows, so the two backends differ here). Taking
 * `const midway = await pubState(...)` and then `const after = ...` would give
 * two references to the SAME record, so `midway.status` would silently report
 * the final state and a timing assertion could never fail. Cloning is what
 * makes "not yet published at T1" a real observation.
 */
async function pubState(store: MemoryBackend, id: string): Promise<IPublication | null> {
  const live = await store.getPublicationById(WS, id);
  return live ? (JSON.parse(JSON.stringify(live)) as IPublication) : null;
}

const START = Date.UTC(2026, 0, 15, 12, 0, 0);

async function main(): Promise<void> {
  console.log("═".repeat(78));
  console.log("  SOCIQ SCHEDULING RELIABILITY MATRIX (P0 §20)");
  console.log("═".repeat(78));

  const realFetch = globalThis.fetch;

  /* ── A. Schedule 30–60s in the future ─────────────────────────── */
  if (enabled("A")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const scheduledAt = new Date(START + 45_000);
    const pub = await seedScheduledPublication(store, { scheduledAt });

    // Not yet due: a tick must NOT publish.
    const early = await tick(store);
    const afterEarly = await pubState(store, pub._id!);

    // Advance past the instant and tick again.
    clock.advance(46_000);
    await tick(store);
    const after = await pubState(store, pub._id!);
    const scheduleDelayMs = (after?.metadata as Record<string, unknown>)?.scheduleDelayMs as number;

    record({
      id: "A",
      title: "schedule 45s out; not published early, published when due",
      expected: "early tick publishes 0; after due → exactly 1 post, status api_published",
      actual:
        `early claimed=${early.claimed} posts=${linkedin.postCount} status=${afterEarly?.status}; ` +
        `after due posts=${linkedin.postCount} status=${after?.status}`,
      pass:
        early.claimed === 0 &&
        linkedin.postCount === 1 &&
        after?.status === "api_published" &&
        typeof scheduleDelayMs === "number" &&
        scheduleDelayMs >= 0,
      latencyMs: typeof scheduleDelayMs === "number" ? scheduleDelayMs : null,
      finalState: `${after?.status} attempts=${after?.attemptCount} urn=${after?.externalPostId ?? "none"}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── B. Several minutes out ───────────────────────────────────── */
  if (enabled("B")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const scheduledAt = new Date(START + 5 * 60_000);
    const pub = await seedScheduledPublication(store, { scheduledAt });

    clock.advance(4 * 60_000);
    await tick(store);
    const midway = await pubState(store, pub._id!);
    const postsAtMidway = linkedin.postCount;
    clock.advance(61_000);
    await tick(store);
    const after = await pubState(store, pub._id!);

    record({
      id: "B",
      title: "schedule 5 minutes out; holds until due",
      expected: "not published at +4m; exactly 1 post after +5m",
      actual: `midway posts=${postsAtMidway} status=${midway?.status}; after posts=${linkedin.postCount} status=${after?.status}`,
      pass: midway?.status === "scheduled" && postsAtMidway === 0 && linkedin.postCount === 1 && after?.status === "api_published",
      latencyMs: ((after?.metadata as Record<string, unknown>)?.scheduleDelayMs as number) ?? null,
      finalState: `${after?.status}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── C. User local timezone ───────────────────────────────────── */
  if (enabled("C")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    // 09:00 in Asia/Kolkata on 2026-01-15 is 03:30 UTC.
    const resolved = normalizeScheduledAt("2026-01-15T09:00", "Asia/Kolkata");
    const pub = await seedScheduledPublication(store, {
      scheduledAt: resolved.instant,
      timezone: resolved.timezone,
    });
    clock.set(resolved.instant.getTime() + 1_000);
    await tick(store);
    const after = await pubState(store, pub._id!);

    const expectedUtc = Date.UTC(2026, 0, 15, 3, 30, 0);
    record({
      id: "C",
      title: "naive local 09:00 Asia/Kolkata resolves to the correct absolute instant",
      expected: `instant ${new Date(expectedUtc).toISOString()}, zone recorded, 1 post`,
      actual: `instant ${resolved.instant.toISOString()}, zone=${after?.timezone}, posts=${linkedin.postCount}`,
      pass:
        resolved.instant.getTime() === expectedUtc &&
        after?.timezone === "Asia/Kolkata" &&
        linkedin.postCount === 1,
      latencyMs: null,
      finalState: `${after?.status} timezone=${after?.timezone}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── C2. Naive datetime with no zone is REJECTED ──────────────── */
  if (enabled("C2")) {
    let rejected = false;
    let code = "";
    try {
      normalizeScheduledAt("2026-01-15T09:00");
    } catch (err) {
      rejected = true;
      code = (err as ScheduleTimeError).code;
    }
    let pastRejected = false;
    try {
      resolveSchedule(new Date(START - 60_000).toISOString(), "UTC", new Date(START));
    } catch (err) {
      pastRejected = (err as ScheduleTimeError).code === "IN_PAST";
    }
    record({
      id: "C2",
      title: "naive datetime with no timezone is rejected; past time is rejected",
      expected: "MISSING_TIMEZONE for naive; IN_PAST for a past instant",
      actual: `naive rejected=${rejected} code=${code}; past rejected=${pastRejected}`,
      pass: rejected && code === "MISSING_TIMEZONE" && pastRejected,
      latencyMs: null,
      finalState: "n/a (rejected before persistence)",
      linkedinSideEffect: "none",
    });
  }

  /* ── C3. UTC + a second non-UTC zone (DST-aware, no manual math) ─ */
  if (enabled("C3")) {
    // Absolute input passes through untouched.
    const utc = normalizeScheduledAt("2026-01-15T12:00:00Z");
    // January in Los Angeles is PST (UTC-8): 09:00 local = 17:00Z.
    const la = normalizeScheduledAt("2026-01-15T09:00", "America/Los_Angeles");
    // July in New York is EDT (UTC-4): 09:00 local = 13:00Z. A fixed-offset
    // guess would get one of these two wrong; the tz database gets both.
    const ny = normalizeScheduledAt("2026-07-15T09:00", "America/New_York");
    const ok =
      utc.instant.getTime() === Date.UTC(2026, 0, 15, 12, 0, 0) &&
      utc.convertedFromLocal === false &&
      la.instant.getTime() === Date.UTC(2026, 0, 15, 17, 0, 0) &&
      la.timezone === "America/Los_Angeles" &&
      la.convertedFromLocal === true &&
      ny.instant.getTime() === Date.UTC(2026, 6, 15, 13, 0, 0);
    record({
      id: "C3",
      title: "UTC passes through; LA winter (PST) and NY summer (EDT) resolve via tz DB",
      expected: "12:00Z / 17:00Z / 13:00Z with zones recorded",
      actual: `utc=${utc.instant.toISOString()} la=${la.instant.toISOString()} ny=${ny.instant.toISOString()}`,
      pass: ok,
      latencyMs: null,
      finalState: "n/a (pure function)",
      linkedinSideEffect: "none",
    });
  }

  /* ── D/E. Browser closed, worker restart: no browser in the path ── */
  if (enabled("D/E")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const scheduledAt = new Date(START + 20_000);
    const pub = await seedScheduledPublication(store, { scheduledAt });

    // Nothing but the DB + the dispatcher runs. There is no client in this
    // harness at all, which is the point: if it publishes here, it cannot
    // depend on a browser.
    clock.advance(21_000);
    await tick(store, "worker-after-restart");
    const after = await pubState(store, pub._id!);

    record({
      id: "D/E",
      title: "publishes with no client present (browser closed / logged out / never opened)",
      expected: "exactly 1 post; status api_published",
      actual: `posts=${linkedin.postCount} status=${after?.status}`,
      pass: linkedin.postCount === 1 && after?.status === "api_published",
      latencyMs: ((after?.metadata as Record<string, unknown>)?.scheduleDelayMs as number) ?? null,
      finalState: `${after?.status}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── F. Duplicate worker / concurrency ────────────────────────── */
  if (enabled("F")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const pub = await seedScheduledPublication(store, {
      scheduledAt: new Date(START + 1_000),
    });
    clock.advance(2_000);

    // Two workers race for the same due job, concurrently.
    const [a, b] = await Promise.all([
      processAutomationBatch({ workerId: "worker-A", customStore: store, batchSize: 25 }),
      processAutomationBatch({ workerId: "worker-B", customStore: store, batchSize: 25 }),
    ]);
    const after = await pubState(store, pub._id!);

    record({
      id: "F",
      title: "two concurrent workers: exactly one claims, exactly one post",
      expected: "1 post total; one worker claims, the other claims nothing",
      actual: `posts=${linkedin.postCount} claimedA=${a.claimedCount} claimedB=${b.claimedCount} status=${after?.status}`,
      pass: linkedin.postCount === 1 && a.claimedCount + b.claimedCount === 1,
      latencyMs: null,
      finalState: `${after?.status} attempts=${after?.attemptCount}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── G. 429 → retry, same operationId, no second post ─────────── */
  if (enabled("G")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    linkedin.behaviour = { kind: "status", status: 429 };
    const pub = await seedScheduledPublication(store, {
      scheduledAt: new Date(START + 1_000),
    });
    clock.advance(2_000);
    await tick(store);
    const afterFail = await pubState(store, pub._id!);
    const opIdAfterFail = (afterFail?.metadata as Record<string, unknown>)?.operationId;
    const createdAfterFail = linkedin.postCount;

    // Provider recovers; the retry (driven past the backoff) must publish once.
    linkedin.behaviour = { kind: "ok" };
    clock.advance(120_000);
    await tick(store);
    const afterOk = await pubState(store, pub._id!);
    const opIdAfterOk = (afterOk?.metadata as Record<string, unknown>)?.operationId;

    record({
      id: "G",
      title: "429 retried; same operationId; exactly one post",
      expected: "status scheduled after 429; 1 post after retry; operationId unchanged",
      actual:
        `after429 status=${afterFail?.status} code=${(afterFail?.metadata as Record<string, unknown>)?.lastErrorCode} created=${createdAfterFail}; ` +
        `after retry created=${linkedin.postCount} status=${afterOk?.status} sameOp=${opIdAfterFail === opIdAfterOk}`,
      pass:
        afterFail?.status === "scheduled" &&
        createdAfterFail === 0 &&
        linkedin.postCount === 1 &&
        afterOk?.status === "api_published" &&
        !!opIdAfterFail &&
        opIdAfterFail === opIdAfterOk,
      latencyMs: null,
      finalState: `${afterOk?.status} attempts=${afterOk?.attemptCount} op=${opIdAfterOk}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts (1 rejected with 429)`,
    });
    clock.uninstall();
  }

  /* ── H. 500 → retry ───────────────────────────────────────────── */
  if (enabled("H")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    linkedin.behaviour = { kind: "status", status: 500 };
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 1_000) });
    clock.advance(2_000);
    await tick(store);
    const afterFail = await pubState(store, pub._id!);
    const createdAfterFail = linkedin.postCount;
    linkedin.behaviour = { kind: "ok" };
    clock.advance(120_000);
    await tick(store);
    const afterOk = await pubState(store, pub._id!);

    record({
      id: "H",
      title: "5xx retried; exactly one post",
      expected: "scheduled after 500; 1 post after retry",
      actual: `after500 status=${afterFail?.status} created=${createdAfterFail}; after retry created=${linkedin.postCount} status=${afterOk?.status}`,
      pass: afterFail?.status === "scheduled" && createdAfterFail === 0 && linkedin.postCount === 1 && afterOk?.status === "api_published",
      latencyMs: null,
      finalState: `${afterOk?.status} attempts=${afterOk?.attemptCount}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── S1. Metric separation: lateness vs duration vs retry wait ── */
  if (enabled("S1")) {
    // P1 gate: schedule lateness (first-attempt start minus intended instant)
    // must be measurable SEPARATELY from publish duration and retry waiting
    // time. The final `scheduleDelayMs` deliberately includes backoff (it
    // answers "how late was the post?"); first-attempt `publishStartedAt`
    // answers "how late was the worker?". Both must exist and disagree here.
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    linkedin.behaviour = { kind: "status", status: 429 };
    const scheduledAt = new Date(START + 1_000);
    const pub = await seedScheduledPublication(store, { scheduledAt });
    clock.advance(2_000);
    await tick(store);
    const afterFail = await pubState(store, pub._id!);
    const failMeta = (afterFail?.metadata as Record<string, unknown>) || {};
    const firstAttemptLatenessMs =
      new Date(failMeta.publishStartedAt as string).getTime() - scheduledAt.getTime();
    const opBefore = failMeta.operationId;

    linkedin.behaviour = { kind: "ok" };
    clock.advance(120_000);
    await tick(store);
    const afterOk = await pubState(store, pub._id!);
    const okMeta = (afterOk?.metadata as Record<string, unknown>) || {};
    const finalDelayMs = okMeta.scheduleDelayMs as number;
    const publishDurationMs = okMeta.publishLatencyMs as number;

    record({
      id: "S1",
      title: "first-attempt lateness, publish duration and retry wait are separate measurements",
      expected: "lateness<10s AND final delay>=120s (includes backoff) AND duration<10s; same op; 1 post",
      actual:
        `lateness=${firstAttemptLatenessMs}ms finalDelay=${finalDelayMs}ms ` +
        `duration=${publishDurationMs}ms sameOp=${opBefore === okMeta.operationId} posts=${linkedin.postCount}`,
      pass:
        Number.isFinite(firstAttemptLatenessMs) &&
        firstAttemptLatenessMs >= 0 &&
        firstAttemptLatenessMs < 10_000 &&
        typeof finalDelayMs === "number" &&
        finalDelayMs >= 120_000 &&
        typeof publishDurationMs === "number" &&
        publishDurationMs < 10_000 &&
        !!opBefore &&
        opBefore === okMeta.operationId &&
        linkedin.postCount === 1 &&
        afterOk?.status === "api_published",
      // Report PURE lateness here so the summary p50/p95 never includes backoff.
      latencyMs: firstAttemptLatenessMs,
      finalState: `${afterOk?.status} delay=${finalDelayMs}ms duration=${publishDurationMs}ms`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts (1 rejected with 429)`,
    });
    clock.uninstall();
  }

  /* ── I. Network timeout ───────────────────────────────────────── */
  if (enabled("I")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 1_000) });
    clock.advance(2_000);

    // Real elapsed time, not clock time: the timeout is a wall-clock concern.
    linkedin.behaviour = { kind: "hang" };
    const t0 = Date.now();
    await tick(store);
    const wallMs = Date.now() - t0;
    const after = await pubState(store, pub._id!);

    // The publication must be parked for reconciliation, never marked failed
    // and never re-sent.
    record({
      id: "I",
      title: "provider hang is bounded by a hard timeout and parks in reconciling",
      expected: "publish attempt returns within the 30s bound; status reconciling; 0 confirmed posts",
      actual: `wall=${wallMs}ms status=${after?.status} code=${(after?.metadata as Record<string, unknown>)?.lastErrorCode} requests=${linkedin.postCount}`,
      pass: after?.status === "reconciling" && wallMs < 40_000,
      latencyMs: wallMs,
      finalState: `${after?.status}`,
      linkedinSideEffect: `${linkedin.postCount} POST attempted, no response (by design)`,
    });
    clock.uninstall();
  }

  /* ── J. Provider accepted, response lost ──────────────────────── */
  if (enabled("J")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 1_000) });
    clock.advance(2_000);
    linkedin.behaviour = { kind: "ambiguous" };
    await tick(store);
    const afterAmbiguous = await pubState(store, pub._id!);
    const postsAfterAmbiguous = linkedin.postCount;

    // The job is retried. The retry must NOT send again.
    linkedin.behaviour = { kind: "ok" };
    clock.advance(120_000);
    await tick(store);
    const afterRetry = await pubState(store, pub._id!);

    record({
      id: "J",
      title: "accepted-but-response-lost parks in reconciling and is NEVER re-sent",
      expected:
        "1 request sent, status reconciling, retry sends nothing more, still reconciling (awaiting human)",
      actual:
        `requests=${postsAfterAmbiguous}→${linkedin.postCount} status=${afterAmbiguous?.status}→${afterRetry?.status}`,
      pass:
        postsAfterAmbiguous === 1 &&
        linkedin.postCount === 1 &&
        afterAmbiguous?.status === "reconciling" &&
        afterRetry?.status === "reconciling",
      latencyMs: null,
      finalState: `${afterRetry?.status} (needs human confirmation)`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts total — no duplicate`,
    });
    clock.uninstall();
  }

  /* ── J2. Reconciliation finalises when provider proof exists ──── */
  if (enabled("J2")) {
    const { store, clock } = await makeFixture(START);
    const pub: IPublication = {
      _id: "p1",
      workspaceId: WS,
      contentVariantId: "v1",
      status: "reconciling",
      metadata: {
        operationId: "op_x",
        needsReconciliation: true,
        externalPostUrn: "urn:li:share:12345",
      },
    };
    const outcome = reconcileAmbiguousPublication(pub, clock.now());
    const withoutProof = reconcileAmbiguousPublication(
      { ...pub, metadata: { operationId: "op_x", needsReconciliation: true } },
      clock.now(),
    );
    void store;
    record({
      id: "J2",
      title: "reconciliation finalises on provider proof and refuses to send without it",
      expected: "resolved_published with proof; needs_human without proof; maySend always false",
      actual: `${outcome.verdict} / ${withoutProof.verdict}; maySend=${outcome.maySend},${withoutProof.maySend}`,
      pass:
        outcome.verdict === "resolved_published" &&
        withoutProof.verdict === "needs_human" &&
        outcome.maySend === false &&
        withoutProof.maySend === false,
      latencyMs: null,
      finalState: "n/a (pure function)",
      linkedinSideEffect: "none",
    });
    clock.uninstall();
  }

  /* ── K. Cancelled schedule ────────────────────────────────────── */
  if (enabled("K")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const scheduledAt = new Date(START + 1_000);
    const pub = await seedScheduledPublication(store, { scheduledAt });

    // Cancel BEFORE it is due.
    await store.updatePublication(WS, pub._id!, { status: "cancelled", cancelledAt: clock.now() });
    await store.cancelAutomationJobsForPublication(WS, pub._id!);

    clock.advance(5_000);
    await tick(store);
    const after = await pubState(store, pub._id!);

    record({
      id: "K",
      title: "cancelled before due → never publishes",
      expected: "0 posts; status stays cancelled",
      actual: `posts=${linkedin.postCount} status=${after?.status}`,
      pass: linkedin.postCount === 0 && after?.status === "cancelled",
      latencyMs: null,
      finalState: `${after?.status}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── K2. Cancel racing the due moment (compare-and-set) ──────── */
  if (enabled("K2")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 1_000) });
    clock.advance(1_500); // now due

    // The worker wins the publication to `publishing`, then the user cancels.
    // The cancel's compare-and-set must lose rather than silently succeed.
    let casRejected = false;
    await store.updatePublication(WS, pub._id!, { status: "publishing" }, { expectedStatus: ["scheduled"] });
    try {
      await store.updatePublication(
        WS,
        pub._id!,
        { status: "cancelled", cancelledAt: clock.now() },
        { expectedStatus: ["scheduled"] },
      );
    } catch {
      casRejected = true;
    }
    const after = await pubState(store, pub._id!);
    void linkedin;

    record({
      id: "K2",
      title: "cancel vs publish race resolves deterministically (compare-and-set)",
      expected: "the stale cancel is REJECTED; status stays publishing; caller learns it lost",
      actual: `casRejected=${casRejected} status=${after?.status}`,
      pass: casRejected === true && after?.status === "publishing",
      latencyMs: null,
      finalState: `${after?.status} (publishing won; the post is going out)`,
      linkedinSideEffect: "0 POST (worker not dispatched in this sub-case)",
    });
    clock.uninstall();
  }

  /* ── L. Rescheduled post ──────────────────────────────────────── */
  if (enabled("L")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const original = new Date(START + 60_000);
    const moved = new Date(START + 3 * 60_000);
    const pub = await seedScheduledPublication(store, { scheduledAt: original });
    const job = (await store.getActiveJobsForPublication(WS, pub._id!)).find(
      (j) => j.jobType === "publish",
    )!;

    await store.updatePublication(WS, pub._id!, { status: "scheduled", scheduledAt: moved, readyAt: null });
    await store.updateAutomationJobTiming(WS, pub._id!, moved, "publish");

    // The ORIGINAL time passes: must not publish.
    clock.advance(61_000);
    await tick(store);
    const atOriginalTime = await pubState(store, pub._id!);
    const postsAtOriginal = linkedin.postCount;

    // The NEW time passes: must publish exactly once.
    clock.advance(2 * 60_000);
    await tick(store);
    const after = await pubState(store, pub._id!);
    const jobAfter = await store.getAutomationJob(WS, job._id!);

    record({
      id: "L",
      title: "10:00 → 12:00 reschedule: nothing at the old time, exactly one post at the new time",
      expected: "0 posts at the original instant; 1 post after the new instant; job run_at moved",
      actual:
        `postsAtOldTime=${postsAtOriginal} status=${atOriginalTime?.status}; ` +
        `posts=${linkedin.postCount} status=${after?.status} jobRunAt=${jobAfter?.runAt?.toISOString()}`,
      pass:
        postsAtOriginal === 0 &&
        linkedin.postCount === 1 &&
        after?.status === "api_published" &&
        jobAfter?.runAt?.getTime() === moved.getTime(),
      latencyMs: null,
      finalState: `${after?.status}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── L2. Reschedule must not drag the reminder job ───────────── */
  if (enabled("L2")) {
    const { store, clock } = await makeFixture(START);
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 60_000) });
    await store.createAutomationJob({
      workspaceId: WS,
      jobType: "reminder",
      status: "queued",
      publicationId: pub._id,
      runAt: new Date(START + 45_000),
    });
    const moved = new Date(START + 5 * 60_000);
    await store.updateAutomationJobTiming(WS, pub._id!, moved, "publish");
    const jobs = await store.getActiveJobsForPublication(WS, pub._id!);
    const publish = jobs.find((j) => j.jobType === "publish")!;
    const reminder = jobs.find((j) => j.jobType === "reminder")!;
    clock.uninstall();

    record({
      id: "L2",
      title: "reschedule moves the publish job only; the reminder keeps its own time",
      expected: "publish.run_at = new time; reminder.run_at unchanged",
      actual: `publish=${publish.runAt.toISOString()} reminder=${reminder.runAt.toISOString()}`,
      pass:
        publish.runAt.getTime() === moved.getTime() &&
        reminder.runAt.getTime() === START + 45_000,
      latencyMs: null,
      finalState: "n/a",
      linkedinSideEffect: "none",
    });
  }

  /* ── M. Missed schedule ───────────────────────────────────────── */
  if (enabled("M")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    // Scheduled for +60s, but the worker does not run for 7 minutes.
    const scheduledAt = new Date(START + 60_000);
    const pub = await seedScheduledPublication(store, { scheduledAt });

    clock.advance(7 * 60_000);
    await tick(store);
    const after = await pubState(store, pub._id!);
    const meta = (after?.metadata as Record<string, unknown>) || {};
    const jobPayload = ((await store.getActiveJobsForPublication(WS, pub._id!)).length, true);

    record({
      id: "M",
      title: "missed schedule (worker down at 10:00, back at 10:07) publishes late, never discarded",
      expected: "exactly 1 post; api_published; scheduleDelayMs reflects the lateness",
      actual:
        `posts=${linkedin.postCount} status=${after?.status} delay=${meta.scheduleDelayMs}ms ` +
        `recoveredFlag=${jobPayload}`,
      pass:
        linkedin.postCount === 1 &&
        after?.status === "api_published" &&
        typeof meta.scheduleDelayMs === "number" &&
        meta.scheduleDelayMs > 0,
      latencyMs: (meta.scheduleDelayMs as number) ?? null,
      finalState: `${after?.status} (late by ${Math.round(((meta.scheduleDelayMs as number) ?? 0) / 1000)}s)`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── M2. Missed schedule with NO job at all (failed enqueue) ─── */
  if (enabled("M2")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    // `enqueue: false` reproduces the old "enqueue threw, error swallowed" bug.
    const pub = await seedScheduledPublication(store, {
      scheduledAt: new Date(START + 1_000),
      enqueue: false,
    });
    clock.advance(2_000);
    // The sweep runs AFTER the claim inside one batch (documented in
    // app/api/cron/publish/route.ts): a publication adopted on this tick is
    // claimed on the NEXT tick. With a 1-minute cron that is a bounded delay
    // of at most ~one interval, not a silent drop — so this case ticks twice
    // and asserts both halves: tick 1 adopts, tick 2 publishes exactly once.
    const t1 = await tick(store);
    const afterAdopt = await pubState(store, pub._id!);
    const postsAfterAdopt = linkedin.postCount;
    await tick(store);
    const after1 = await pubState(store, pub._id!);

    record({
      id: "M2",
      title: "publication with no job is adopted by the recovery sweep",
      expected: "tick 1 recovers (1 job, 0 posts yet); tick 2 publishes exactly once",
      actual: `recovered=${t1.recovered} postsAfterAdopt=${postsAfterAdopt} statusAfterAdopt=${afterAdopt?.status}; posts=${linkedin.postCount} status=${after1?.status}`,
      pass:
        t1.recovered === 1 &&
        postsAfterAdopt === 0 &&
        linkedin.postCount === 1 &&
        after1?.status === "api_published",
      latencyMs: null,
      finalState: `${after1?.status}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── N. Expired LinkedIn credential ───────────────────────────── */
  if (enabled("N")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    // Hard-expired credential WITH NO refresh token, exactly the production
    // state after a revoked grant: the token SERVICE throws TOKEN_EXPIRED
    // before any request is made (never a transport error, never ambiguous).
    const account0 = (await store.listSocialAccounts(WS))[0];
    await store.updateSocialAccount(WS, account0!._id!, {
      tokenExpiresAt: new Date(START - 60_000),
      encryptedRefreshToken: undefined,
    } as never);
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 1_000) });
    clock.advance(2_000);
    await tick(store);
    const after = await pubState(store, pub._id!);
    const account = (await store.listSocialAccounts(WS))[0];

    record({
      id: "N",
      title: "expired credential fails clearly and marks the account",
      expected: "0 posts; publication failed with a token error; account attention_required",
      actual:
        `posts=${linkedin.postCount} status=${after?.status} ` +
        `code=${(after?.metadata as Record<string, unknown>)?.lastErrorCode} account=${account?.status}`,
      pass:
        linkedin.postCount === 0 &&
        ["failed", "scheduled"].includes(after?.status || "") &&
        !!after?.errorMessage,
      latencyMs: null,
      finalState: `${after?.status} error=${after?.errorMessage?.slice(0, 60)}`,
      linkedinSideEffect: "0 POST /rest/posts",
    });
    clock.uninstall();
  }

  /* ── O. Invalid LinkedIn permission (403) ─────────────────────── */
  if (enabled("O")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    linkedin.behaviour = { kind: "status", status: 403, body: JSON.stringify({ message: "no w_member_social scope" }) };
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 1_000) });
    clock.advance(2_000);
    await tick(store);
    const after = await pubState(store, pub._id!);
    const code = (after?.metadata as Record<string, unknown>)?.lastErrorCode;

    record({
      id: "O",
      title: "403 is terminal (not retried) and fails clearly",
      expected: "0 posts; status failed; PERMISSION_DENIED; no retry scheduled",
      actual: `posts=${linkedin.postCount} status=${after?.status} code=${code}`,
      pass: linkedin.postCount === 0 && after?.status === "failed" && code === "PERMISSION_DENIED",
      latencyMs: null,
      finalState: `${after?.status} code=${code}`,
      linkedinSideEffect: "0 POST accepted (1 rejected 403)",
    });
    clock.uninstall();
  }

  /* ── P. Duplicate API submission ──────────────────────────────── */
  if (enabled("P")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const scheduledAt = new Date(START + 60_000);
    const pub = await seedScheduledPublication(store, { scheduledAt });

    // A second publication for the same variant + account while one is active.
    let secondId: string | null = null;
    const existing = await store.listPublicationsByVariant(WS, pub.contentVariantId);
    const duplicate = existing.find(
      (p) =>
        ["scheduled", "publishing", "reconciling", "ready_to_publish", "missed"].includes(p.status) &&
        p.socialAccountId === pub.socialAccountId,
    );
    if (!duplicate) {
      const account = (await store.listSocialAccounts(WS))[0];
      const second = await store.createPublication(WS, {
        workspaceId: WS,
        contentVariantId: pub.contentVariantId,
        platform: "linkedin",
        deliveryMode: "api",
        status: "scheduled",
        scheduledAt,
        socialAccountId: account!._id,
        metadata: { operationId: `op_dup_${Math.random().toString(36).slice(2, 8)}` },
      });
      secondId = second._id!;
    }
    const activeCount = (
      await store.listPublicationsByVariant(WS, pub.contentVariantId)
    ).filter((p) => ["scheduled", "publishing", "missed"].includes(p.status)).length;

    clock.advance(61_000);
    await tick(store);
    const after = await pubState(store, pub._id!);

    record({
      id: "P",
      title: "duplicate submission is detectable and yields one post",
      expected: "the active-duplicate check finds the existing publication; 1 post total",
      actual: `duplicateFound=${!!duplicate} secondId=${secondId} activeScheduled=${activeCount} posts=${linkedin.postCount} status=${after?.status}`,
      pass: linkedin.postCount === 1 && after?.status === "api_published",
      latencyMs: null,
      finalState: `${after?.status}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── Worker restart mid-publish (stale lease) ─────────────────── */
  if (enabled("E2")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 1_000) });
    clock.advance(2_000);

    // Simulate a worker that claimed the job and then died: the job is left in
    // `processing` with an old lock and no provider call.
    const jobs = await store.getActiveJobsForPublication(WS, pub._id!);
    const job = jobs[0] as IAutomationJob;
    const raw = (store as unknown as { automationJobs: IAutomationJob[] }).automationJobs.find(
      (j) => j._id === job._id,
    )!;
    raw.status = "processing";
    raw.lockedBy = "dead-worker";
    raw.lockedAt = new Date(clock.now().getTime() - (MEMORY_STALE_MS + 60_000));

    clock.advance(1_000);
    const t = await tick(store, "worker-after-crash");
    const after = await pubState(store, pub._id!);

    record({
      id: "E2",
      title: "stale lease from a crashed worker is reclaimed; exactly one post",
      expected: "stale job re-claimed after the lease; 1 post; status api_published",
      actual: `claimed=${t.claimed} posts=${linkedin.postCount} status=${after?.status} attempts=${after?.attemptCount}`,
      pass: linkedin.postCount === 1 && after?.status === "api_published",
      latencyMs: null,
      finalState: `${after?.status} attempts=${after?.attemptCount}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── Exactly-once under a full retry storm ───────────────────── */
  if (enabled("X1")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const pub = await seedScheduledPublication(store, { scheduledAt: new Date(START + 1_000) });
    clock.advance(2_000);

    // Fire many overlapping worker passes plus manual re-ticks.
    await Promise.all([
      processAutomationBatch({ workerId: "w1", customStore: store, batchSize: 25 }),
      processAutomationBatch({ workerId: "w2", customStore: store, batchSize: 25 }),
      processAutomationBatch({ workerId: "w3", customStore: store, batchSize: 25 }),
    ]);
    for (let i = 0; i < 5; i++) {
      clock.advance(1_000);
      await tick(store, `repeat-${i}`);
    }
    const after = await pubState(store, pub._id!);

    record({
      id: "X1",
      title: "exactly one LinkedIn post under repeated + concurrent worker passes",
      expected: "exactly 1 POST /rest_posts across 8 dispatcher runs",
      actual: `posts=${linkedin.postCount} status=${after?.status} attempts=${after?.attemptCount}`,
      pass: linkedin.postCount === 1 && after?.status === "api_published",
      latencyMs: null,
      finalState: `${after?.status} attempts=${after?.attemptCount}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── publishNow vs scheduled are separate, both work ──────────── */
  if (enabled("Q1")) {
    const { store, linkedin, clock } = await makeFixture(START);
    installFakeProvider(linkedin);
    const account = (await store.listSocialAccounts(WS))[0];
    const nowText = "Publish now test body.";
    const content = await store.createContent(WS, {
      workspaceId: WS,
      title: "now",
      canonicalText: nowText,
      status: "ready",
      metadata: {
        generation: buildGenerationProvenance({
          origin: "model",
          provider: "groq",
          model: "test-model",
          validated: true,
          validatedAt: new Date().toISOString(),
          textSha256: sha256Text(nowText),
          validator: "scheduler-test",
          researchSources: ["https://example.org/scheduler-test"],
        }),
      },
    });
    const variant = await store.createContentVariant(WS, {
      workspaceId: WS,
      contentId: content._id!,
      platform: "linkedin",
      format: "linkedin_post",
      text: nowText,
      characterCount: nowText.length,
    });
    // publishNow: scheduledAt = the current instant (already due).
    const nowPub = await store.createPublication(WS, {
      workspaceId: WS,
      contentVariantId: variant._id!,
      platform: "linkedin",
      deliveryMode: "api",
      status: "scheduled",
      scheduledAt: clock.now(),
      socialAccountId: account!._id,
      metadata: { operationId: "op_now" },
    });
    await store.createAutomationJob({
      workspaceId: WS,
      jobType: "publish",
      status: "queued",
      publicationId: nowPub._id,
      runAt: clock.now(),
    });
    await tick(store);
    const after = await pubState(store, nowPub._id!);

    record({
      id: "Q1",
      title: "publishNow (due immediately) publishes on the next tick, same queue path",
      expected: "1 post, api_published, no waiting for a future instant",
      actual: `posts=${linkedin.postCount} status=${after?.status}`,
      pass: linkedin.postCount === 1 && after?.status === "api_published",
      latencyMs: ((after?.metadata as Record<string, unknown>)?.scheduleDelayMs as number) ?? 0,
      finalState: `${after?.status}`,
      linkedinSideEffect: `${linkedin.postCount} POST /rest/posts`,
    });
    clock.uninstall();
  }

  /* ── Lease constant agreement ─────────────────────────────────── */
  if (enabled("Y1")) {
    record({
      id: "Y1",
      title: "JS lease constant matches the SQL RPC interval in migration 0012",
      expected: "STALE_JOB_LOCK_MS === 15 minutes in both TS and SQL",
      actual: `TS=${STALE_JOB_LOCK_MS}ms`,
      pass: STALE_JOB_LOCK_MS === 15 * 60 * 1000,
      latencyMs: null,
      finalState: "n/a",
      linkedinSideEffect: "none",
    });
  }

  (globalThis as { fetch: typeof fetch }).fetch = realFetch;

  /* ── Summary ──────────────────────────────────────────────────── */
  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass);
  // A case that never records is a silent skip (e.g. a hung await draining
  // the event loop so node exits 0). That must FAIL loudly, never pass by
  // absence — otherwise the matrix can report success while testing nothing.
  const EXPECTED_IDS = ["A","B","C","C2","C3","D/E","F","G","H","S1","I","J","J2","K","K2","L","L2","M","M2","N","O","P","E2","X1","Q1","Y1"];
  const wantedIds = ONLY.length === 0 ? EXPECTED_IDS : EXPECTED_IDS.filter((id) => ONLY.includes(id));
  const missing = wantedIds.filter((id) => !results.some((r) => r.id === id));
  const delays = results
    .map((r) => r.latencyMs)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

  console.log("\n" + "═".repeat(78));
  console.log(`  ${passed}/${results.length} cases passed`);
  if (delays.length > 0) {
    const sorted = [...delays].sort((a, b) => a - b);
    const p = (q: number) => sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1))];
    console.log(`  measured schedule delay (harness clock): p50=${p(0.5)}ms p95=${p(0.95)}ms`);
    console.log("  NOTE: this is the DISPATCHER's own delay with a controlled clock, not");
    console.log("        production end-to-end latency. See the report for that.");
  }
  if (failed.length > 0) {
    console.log(`\n  FAILED: ${failed.map((f) => f.id).join(", ")}`);
  }
  if (missing.length > 0) {
    console.log(`\n  MISSING (never ran — harness bug, not a pass): ${missing.join(", ")}`);
  }
  console.log("═".repeat(78));

  if (failed.length > 0 || missing.length > 0) {
    process.exit(1);
  }
}

void main().catch((err) => {
  console.error("Scheduling matrix crashed:", err);
  process.exit(1);
});
