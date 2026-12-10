/**
 * PART C — Mandatory end-to-end autonomous lifecycle test.
 *
 * REAL code, REAL PostgreSQL (disposable local DB, migrations 0001-0034):
 *   runPublicationPreparationSweep  -> createAutomationJob / reserve_scheduled_slot_occurrence
 *   processAutomationBatch          -> claim_automation_jobs (FOR UPDATE SKIP LOCKED) + handlers
 *   executeAutonomousCycleForWorkspace / runAutonomousCycle / publishTopic
 *   sweepDueMidnightWorkspaces      -> daily discovery
 *   handlePublishJob                -> consent re-check, eligibility, lease fencing, idempotency
 *
 * MOCKED (external providers only):
 *   - trend discovery sources  (fetch layer: Hacker News JSON; GitHub/arXiv/RSS answer HTTP 503)
 *   - LLM provider             (fetch layer: Groq chat-completions for the editorial judge;
 *                               research/generate injected through the documented `dependencies` hook)
 *   - LinkedIn                 (registerPublisher("api:linkedin", CountingLinkedIn))
 *
 * CLOCK: global Date + the audit DB clock shim are moved together (see simClock.ts), so
 * the SQL due-gate (`run_at <= now()`) and the 15-minute lease staleness agree with the
 * application clock.
 *
 *   scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"
 *   npx tsx scripts/test-autonomous-lifecycle-e2e.ts
 *   (env: E2E_DAYS=4  E2E_TICK_MIN=10  E2E_CONCURRENCY=3)
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  blockRawNetwork,
  blockedRawRequests,
  purgeAuditTenants,
  check,
  cleanupTenants,
  closePg,
  connectPg,
  connectLinkedIn,
  createTenant,
  saveLLMCredential,
  sql,
  store,
  summary,
  type Tenant,
} from "./lib/auditPg";
import { clearSimNow, installSimClock, realNow, restoreRealClock, setSimNow } from "./lib/simClock";
import { registerPublisher } from "@/lib/publishing/registry";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import { sweepDueMidnightWorkspaces } from "@/lib/trending/service";
import { NextRequest } from "next/server";
import { GET as prepareRouteHandler } from "@/app/api/cron/prepare/route";
import { GET as agentRunHandler } from "@/app/api/agent/run/route";
import { resolveWritingPreferences } from "@/lib/writing-preferences";
import type { ITopic, IPersona, WritingPreferences } from "@/lib/types";
import type { ResearchData } from "@/lib/agent/research";

const DAYS = Number(process.env.E2E_DAYS || 4);
const TICK_MIN = Number(process.env.E2E_TICK_MIN || 10);
const CONCURRENCY = Number(process.env.E2E_CONCURRENCY || 3);
// Hacker News adapter returns at most 12 items per fetch (lib/agent/discovery.ts limits), so the
// per-workspace story counts below sum to exactly 12.
process.env.TRENDING_CACHE_TTL_HOURS = "1"; // shared batch must expire between daily discoveries (1h: NY catch-up+midnight runs are 5h apart, inside the production 6h TTL would legitimately reuse the same stories)
const DAY_MS = 24 * 3600_000;
const T0 = new Date("2027-03-12T00:00:00.000Z"); // covers the US DST change (2027-03-14)
const END = new Date(T0.getTime() + DAYS * DAY_MS);
const DRAIN_MS = 3 * 3600_000;

/* =============================== oracle (independent of production) ============================== */
function tzOffsetMs(utcMs: number, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}
/** local wall-clock (y,m,d,hh,mm) in tz -> UTC ms (iterative; valid for non-gap times). */
function zonedToUtcMs(y: number, m: number, d: number, hh: number, mm: number, tz: string): number {
  const naive = Date.UTC(y, m - 1, d, hh, mm);
  let guess = naive - tzOffsetMs(naive, tz);
  for (let i = 0; i < 3; i++) guess = naive - tzOffsetMs(guess, tz);
  return guess;
}
function localDateKey(utcMs: number, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(utcMs));
}
function slotInstants(tz: string, slots: string[], fromMs: number, toMs: number): number[] {
  const out: number[] = [];
  const seen = new Set<string>();
  for (let ms = fromMs - 2 * DAY_MS; ms <= toMs + 2 * DAY_MS; ms += DAY_MS / 2) {
    const key = localDateKey(ms, tz);
    if (seen.has(key)) continue;
    seen.add(key);
    const [y, m, d] = key.split("-").map(Number);
    for (const s of slots) {
      const [hh, mm] = s.split(":").map(Number);
      const inst = zonedToUtcMs(y, m, d, hh, mm, tz);
      if (inst >= fromMs && inst <= toMs) out.push(inst);
    }
  }
  return [...new Set(out)].sort((a, b) => a - b);
}
function distinctLocalDates(tz: string, fromMs: number, toMs: number): number {
  const s = new Set<string>();
  for (let ms = fromMs; ms <= toMs; ms += 30 * 60_000) s.add(localDateKey(ms, tz));
  return s.size;
}

/* =============================== workspace matrix ============================== */
interface Spec {
  key: string;
  tz: string;
  slots: string[];
  mode: "autonomous" | "manual";
  autoPublish: boolean;
  consent: boolean;
  hasAI: boolean;
  /** day offset (from T0) at which AI credentials are added later; undefined = never / n.a. */
  aiAddedAtMs?: number;
  interest: string;
  prefs: Partial<WritingPreferences>;
  /** true when the workspace is allowed to auto-publish at some point in the run. */
  mayPublish: boolean;
  /** qualified HN stories the mock provider offers this workspace per discovery run */
  perDay: number;
}
const SPECS: Spec[] = [
  { key: "ny-full", tz: "America/New_York", slots: ["09:00", "19:30"], mode: "autonomous", autoPublish: true, consent: true, hasAI: true,
    interest: "kubernetes", prefs: { writingMode: "simple", useEmojis: false, includeHashtags: true, highlightImportantText: false }, mayPublish: true, perDay: 3 },
  { key: "kolkata-full", tz: "Asia/Kolkata", slots: ["09:00", "13:00", "18:50"], mode: "autonomous", autoPublish: true, consent: true, hasAI: true,
    interest: "postgres", prefs: { writingMode: "advanced", useEmojis: true, includeHashtags: false, highlightImportantText: true }, mayPublish: true, perDay: 4 },
  { key: "auckland-no-consent", tz: "Pacific/Auckland", slots: ["08:15", "21:05"], mode: "autonomous", autoPublish: true, consent: false, hasAI: true,
    interest: "rust", prefs: { writingMode: "simple", useEmojis: false, includeHashtags: false, highlightImportantText: false }, mayPublish: false, perDay: 1 },
  { key: "la-manual", tz: "America/Los_Angeles", slots: ["10:00"], mode: "manual", autoPublish: true, consent: true, hasAI: true,
    interest: "wasm", prefs: { writingMode: "advanced", useEmojis: false, includeHashtags: true, highlightImportantText: false }, mayPublish: false, perDay: 1 },
  { key: "kathmandu-no-ai", tz: "Asia/Kathmandu", slots: ["07:30", "17:45"], mode: "autonomous", autoPublish: true, consent: true, hasAI: false,
    aiAddedAtMs: T0.getTime() + 2 * DAY_MS, interest: "graphql", prefs: { writingMode: "simple", useEmojis: false, includeHashtags: true, highlightImportantText: true }, mayPublish: true, perDay: 3 },
];

interface Ws extends Spec { t: Tenant; apiKey: string; accountId: string; ownerId: string }
const wsByKey = new Map<string, Ws>();
const wsById = new Map<string, Ws>();

/* =============================== external-provider mocks ============================== */
const PARAGRAPHS = [
  "Connection pools fail quietly when idle timeouts differ between the client library and the proxy in front of the database, so the first query after a quiet period pays for a reconnect that nobody planned for.",
  "Backpressure works only when every stage can say no. A queue that accepts everything simply moves the failure to memory, where it arrives later and with far less context about which producer caused it.",
  "Idempotency keys turn a retry from a risk into a routine. The server stores the outcome under the key, and a repeated request returns the stored outcome instead of repeating the side effect.",
  "Schema migrations that add a column with a default rewrite the whole table on older engines, while newer engines store the default in the catalog and finish instantly. Knowing which one is running changes the rollout plan.",
  "A lease with a fencing token protects shared state better than a lock with a timeout, because the storage layer can reject a write from a holder whose token is older than the current one.",
  "Structured logs become useful when the same correlation identifier travels through every hop. Without it, a slow request is a pile of unrelated lines; with it, the slow hop is obvious in one query.",
  "Feature flags reduce deployment risk only when they are removed. Every flag that stays forever becomes another branch that nobody tests and another state the next incident has to rule out.",
  "Read replicas offload queries but introduce staleness, so any workflow that reads its own write must either route to the primary or carry a position marker that the replica can wait for.",
  "Rate limiters behave best when they shed load early and say why. A clear rejection with a retry hint lets well-behaved clients slow down, while silent timeouts make them retry harder.",
  "Compaction and vacuum jobs compete with foreground traffic for disk bandwidth. Scheduling them against measured idle windows is more reliable than scheduling them against the clock.",
  "Dead letter queues are only a safety net when someone owns the alarm. A queue that fills silently is the same outage with better bookkeeping and a longer recovery.",
  "Time zones belong at the edges of a system. Storing instants in UTC and converting at the boundary keeps daylight saving changes from leaking into scheduling logic and into the database.",
];
let genSeq = 0;
function bodyFor(topicKey: string): string {
  const h = createHash("sha256").update(topicKey).digest();
  const n = ++genSeq;
  const pick = (i: number) => PARAGRAPHS[(h[i % h.length] + n * 5 + i * 3) % PARAGRAPHS.length];
  const idx = new Set<string>();
  const paras: string[] = [];
  for (let i = 0; i < 40 && paras.length < 5; i++) {
    const p = pick(i);
    if (!idx.has(p)) { idx.add(p); paras.push(p); }
  }
  const opener = `${topicKey.replace(/[^A-Za-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()} deserves a closer look from engineers who run production systems.`;
  return [opener, ...paras].join("\n\n");
}

interface GenCall { ws: string; topicId?: string; topicTitle: string; groqKey?: string; prefs: unknown; resolved: ReturnType<typeof resolveWritingPreferences> }
const genCalls: GenCall[] = [];
const researchCalls: { ws: string; groqKey?: string }[] = [];
const groqCalls: { key: string; at: number }[] = [];
const fetchLog: { url: string; allowed: boolean }[] = [];
const hnState = { block: 0 };

async function mockResearch(topic: ITopic, creds?: { groqApiKey?: string }): Promise<ResearchData> {
  researchCalls.push({ ws: topic.workspaceId, groqKey: creds?.groqApiKey });
  const body = bodyFor(topic.title);
  return {
    fullText: body,
    keyTakeaways: [topic.snippet || topic.title],
    codeSnippets: [],
    origin: "model", provider: "groq", model: "mock-research",
    extraction: { method: "readability", charCount: body.length },
  } as ResearchData;
}
async function mockGenerate(topic: ITopic, research: ResearchData, persona?: IPersona | null, creds?: { groqApiKey?: string }, opts?: { workspacePreferences?: Partial<WritingPreferences> }) {
  const resolved = resolveWritingPreferences({ workspacePreferences: opts?.workspacePreferences });
  genCalls.push({ ws: topic.workspaceId, topicId: topic._id, topicTitle: topic.title, groqKey: creds?.groqApiKey, prefs: opts?.workspacePreferences, resolved });
  let content = research.fullText;
  if (resolved.useEmojis) content = `⚡ ${content}`;
  if (resolved.includeHashtags) content = `${content}\n\n#Engineering #Reliability`;
  return {
    title: topic.title,
    content,
    summary: (topic.snippet || topic.title).slice(0, 160),
    whySelected: `Matches the workspace focus on ${persona?.expertise?.[0] ?? "engineering"} with concrete mechanisms.`,
    whyNow: "Relevant to this week's production reliability decisions.",
    keyTakeaways: [topic.snippet || topic.title],
    sources: [topic.url],
    persona: persona?.name || "Creator",
    generation: {
      origin: "model" as const, provider: "groq" as const, model: "mock-writer", fallbackUsed: false,
      validated: false, validator: "pending", researchSources: [topic.url],
    },
  };
}
const DEPS = { research: mockResearch as never, generate: mockGenerate as never };

const RealFetch = globalThis.fetch;
// Slot vocabularies sized 13 / 11 / 7 (pairwise coprime): any two 3-hour blocks (< 64 of them) differ in
// at least two title words, so word-level Jaccard similarity stays below the 0.75 duplicate threshold.
const ADJ = ["resilient", "bursty", "partial", "idempotent", "adaptive", "lazy", "strict", "stale", "hybrid", "incremental", "ordered", "sharded", "elastic"];
const NOUN = ["connection pools", "lease fencing", "schema rollouts", "cache invalidation", "retry budgets", "backpressure", "read replicas", "feature flags", "correlation ids", "rate limiters", "vacuum windows"];
const CTX = ["during failover", "under load spikes", "across regions", "after deploys", "with tight budgets", "inside proxies", "on cold starts"];
const AIW = ["inference agent", "llm agent", "model serving", "agent framework"];
function hnStories() {
  // 3-hour blocks: every discovery run (of any workspace) sees stories that workspace has never seen.
  const b = hnState.block;
  const items: Record<number, { id: number; type: string; title: string; url: string; score: number; descendants: number; time: number }> = {};
  const ids: number[] = [];
  SPECS.forEach((s, wi) => {
    for (let k = 0; k < s.perDay; k++) {
      const id = 700000 + b * 1000 + wi * 10 + k;
      const phrase = `${ADJ[(b + wi + 3 * k) % 13]} ${NOUN[(b + 2 * wi + 3 * k) % 11]} ${CTX[(b + wi + 2 * k) % 7]}`;
      const title = `${s.interest} ${AIW[k % 4]} ${phrase}`;
      items[id] = { id, type: "story", title, url: `https://example.org/${s.interest}/${b}/${k}`, score: 180 + k, descendants: 40, time: Math.floor(Date.now() / 1000) - 3600 };
      ids.push(id);
    }
  });
  return { ids, items };
}
function installFetchMock() {
  const AUDIT = process.env.AUDIT_REST_URL!;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : (input as Request).url;
    if (url.startsWith(AUDIT)) return RealFetch(input as never, init);
    fetchLog.push({ url, allowed: true });
    if (url === "https://hacker-news.firebaseio.com/v0/topstories.json") {
      return new Response(JSON.stringify(hnStories().ids), { status: 200, headers: { "content-type": "application/json" } });
    }
    const m = url.match(/^https:\/\/hacker-news\.firebaseio\.com\/v0\/item\/(\d+)\.json$/);
    if (m) {
      const it = hnStories().items[Number(m[1])];
      return new Response(JSON.stringify(it ?? null), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.startsWith("https://example.org/")) {
      // Real-research path (direct agent/run cycles without DEPS injection):
      // serve paragraph text so extraction yields grounded evidence.
      return new Response(`<html><body>${PARAGRAPHS.join("\n\n")}</body></html>`, { status: 200, headers: { "content-type": "text/html" } });
    }
    if (url.startsWith("https://api.github.com/") || url.startsWith("http://export.arxiv.org/") || /^https:\/\/(huggingface|pytorch|research\.google|blog\.vllm|bair|openai|www\.deepmind|machinelearningmastery)/.test(url)) {
      return new Response("provider outage (mock)", { status: 503, headers: { "content-type": "text/plain" } });
    }
    if (url.startsWith("https://api.groq.com/openai/v1/chat/completions")) {
      const auth = String((init?.headers as Record<string, string> | undefined)?.Authorization ?? (init?.headers as Record<string, string> | undefined)?.authorization ?? "");
      groqCalls.push({ key: auth.replace(/^Bearer\s+/i, ""), at: Date.now() });
      const reqBody = typeof init?.body === "string" ? init.body : "";
      // Writer/research-synthesis calls (real generatePost via the prepare
      // endpoint's own batch) get writer-shaped JSON; judge calls keep the
      // verdict shape. Discriminator: judge prompts name technicalSignificance.
      const content = reqBody.includes("technicalSignificance")
        ? JSON.stringify({
            technicalSignificance: 18, novelty: 16, practicalImpact: 16, personaAlignment: 17, sourceQuality: 16,
            totalScore: 83, decision: "ACCEPT", rationale: "Concrete mechanism with direct operational impact.",
          })
        : JSON.stringify({
            content: `${PARAGRAPHS.slice(0, 5).join("\n\n")}`,
            hook: "Lease fencing prevents duplicate publishing",
            keyTakeaways: ["Lease fencing makes concurrent workers safe"],
            whySelected: "Matches the workspace focus with concrete mechanisms.",
            whyNow: "Relevant to production reliability decisions.",
            sources: ["https://example.org/lease"],
          });
      return new Response(JSON.stringify({ id: "mock", model: "openai/gpt-oss-120b", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }), { status: 200, headers: { "content-type": "application/json" } });
    }
    fetchLog[fetchLog.length - 1].allowed = false;
    throw new Error(`BLOCKED external fetch in lifecycle e2e: ${url}`);
  }) as typeof fetch;
}

interface PublishCall { ws: string; publicationId: string; operationId: string; account: string; accountWs?: string; sha: string; externalId: string; simAt: number }
const publishCalls: PublishCall[] = [];
let externalSeq = 0;
class CountingLinkedIn {
  readonly platform = "linkedin" as const;
  readonly deliveryMode = "api" as const;
  async publish(input: { workspaceId: string; publicationId: string; idempotencyKey: string; content: string; account: { _id?: string; workspaceId?: string } }) {
    const externalId = `urn:li:share:e2e_${++externalSeq}`;
    publishCalls.push({
      ws: input.workspaceId, publicationId: input.publicationId, operationId: input.idempotencyKey,
      account: input.account?._id ?? "?", accountWs: input.account?.workspaceId,
      sha: createHash("sha256").update(input.content).digest("hex"), externalId, simAt: Date.now(),
    });
    return {
      success: true, platform: "linkedin", publishedAt: new Date(), externalPostId: externalId,
      externalUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(externalId)}`, operationId: input.idempotencyKey,
    };
  }
  async verifyCredentials() { return { valid: true }; }
}

/* =============================== scheduler handlers (mirror app/api/cron/*) ============================== */
async function cronPrepare(now: Date) {
  // app/api/cron/prepare/route.ts
  const sweep = await runPublicationPreparationSweep(store, now, {});
  const batch = await processAutomationBatch({ customStore: store, batchSize: 2, now, dependencies: DEPS });
  return { sweep, batch };
}
async function cronPublish(now: Date) {
  // app/api/cron/publish/route.ts (+ the worker's unrestricted batch so prep jobs drain too)
  return processAutomationBatch({ customStore: store, batchSize: 25, now, jobTypes: ["publish"], dependencies: DEPS });
}
async function cronMidnight(now: Date) {
  // app/api/agent/run/route.ts?mode=midnight
  return sweepDueMidnightWorkspaces({
    store, now, maxWorkspaces: 3,
    runWorkspaceCycle: (wsId) => runAutonomousCycle(wsId, store, { dependencies: DEPS as never }),
  });
}

/* =============================== main ============================== */
async function main() {
  await connectPg();
  await purgeAuditTenants();
  blockRawNetwork();
  installFetchMock();
  registerPublisher("api:linkedin", new CountingLinkedIn() as never);
  installSimClock();
  await setSimNow(T0);

  const tenants: Tenant[] = [];
  console.log(`PART C — autonomous lifecycle E2E: ${SPECS.length} workspaces, ${DAYS} simulated days from ${T0.toISOString()}, tick ${TICK_MIN} min, ${CONCURRENCY}x concurrent schedulers`);

  // ---------------- setup (real store methods; same calls the settings routes make) ----------------
  for (const spec of SPECS) {
    const t = await createTenant(spec.key);
    tenants.push(t);
    const apiKey = `gsk_mock_${spec.key}_${t.workspaceId.slice(0, 6)}`;
    const ws: Ws = { ...spec, t, apiKey, accountId: "", ownerId: t.userId };
    await store.savePersona(t.workspaceId, {
      workspaceId: t.workspaceId, name: `Persona ${spec.key}`, bio: `Engineer writing about ${spec.interest}.`,
      tone: "Direct, practical", expertise: [spec.interest, "reliability"], writingStyle: "Clear technical breakdown", rules: [],
    } as never);
    await store.addInterest(t.workspaceId, spec.interest);
    await store.setWorkspaceAutomationPreferences(t.workspaceId, {
      mode: spec.mode, autoPublishEnabled: spec.autoPublish, publishingConsent: spec.consent,
      postingTime: spec.slots[0], postingTimes: spec.slots, timezone: spec.tz, postingFrequency: "daily",
      dailyDiscoveryEnabled: true, dailyDiscoveryTime: "00:00",
      writingPreferences: spec.prefs as never,
    });
    await store.syncScheduleSlots(t.workspaceId, { times: spec.slots, frequency: "daily", enabled: spec.mode === "autonomous" && spec.autoPublish });
    const acc = await connectLinkedIn(t, spec.key);
    ws.accountId = acc._id;
    if (spec.hasAI) await saveLLMCredential(t, "groq", apiKey);
    wsByKey.set(spec.key, ws);
    wsById.set(t.workspaceId, ws);
  }

  // ---------------- replay ----------------
  const tickMs = TICK_MIN * 60_000;
  const lastTick = END.getTime() + DRAIN_MS;
  let ticks = 0;
  let aiAdded = false;
  const t0Real = realNow();
  const tickErrors: string[] = [];
  for (let at = T0.getTime(); at <= lastTick; at += tickMs) {
    const now = new Date(at);
    await setSimNow(now);
    hnState.block = Math.floor((at - T0.getTime()) / (3 * 3600_000));

    const kath = wsByKey.get("kathmandu-no-ai")!;
    if (!aiAdded && kath.aiAddedAtMs !== undefined && at >= kath.aiAddedAtMs) {
      // identical to PUT /api/settings/llm-credentials: store credential, then clear the durable blocker
      await saveLLMCredential(kath.t, "groq", kath.apiKey);
      await store.setWorkspaceAutomationPreferences(kath.t.workspaceId, { aiProviderBlocked: false, aiProviderBlockReason: undefined, aiProviderBlockUntil: null });
      aiAdded = true;
      console.log(`  [t+${((at - T0.getTime()) / DAY_MS).toFixed(2)}d] AI credentials added for ${kath.key}`);
    }

    const inDrain = at > END.getTime();
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < CONCURRENCY; i++) {
      jobs.push(inDrain ? processAutomationBatch({ customStore: store, batchSize: 25, now, dependencies: DEPS }) : cronPrepare(now));
    }
    for (let i = 0; i < Math.max(1, CONCURRENCY - 1); i++) jobs.push(cronPublish(now));
    if (!inDrain) { jobs.push(cronMidnight(now)); jobs.push(cronMidnight(now)); }
    const settled = await Promise.allSettled(jobs);
    for (const r of settled) if (r.status === "rejected") tickErrors.push(`${now.toISOString()}: ${(r.reason as Error)?.message ?? r.reason}`);
    ticks++;
    if (ticks % 48 === 0) console.log(`  ... ${ticks} ticks (sim ${now.toISOString()}), publish calls so far ${publishCalls.length}, wall ${((realNow() - t0Real) / 1000).toFixed(0)}s`);
  }
  await setSimNow(new Date(lastTick));
  console.log(`replay finished: ${ticks} ticks, ${publishCalls.length} LinkedIn publish calls, ${genCalls.length} writer calls, ${groqCalls.length} judge calls, ${tickErrors.length} scheduler-invocation errors`);
  if (tickErrors.length) console.log("  first scheduler errors:\n   " + tickErrors.slice(0, 5).join("\n   "));

  /* =============================== assertions =============================== */
  const ids = [...wsById.keys()];
  const rowsOf = async <T,>(table: string) => sql<T>(`select * from public.${table} where workspace_id = any($1::uuid[])`, [ids]);
  const pubs = await rowsOf<{ id: string; workspace_id: string; status: string; scheduled_at: string; occurrence_id: string | null; content_variant_id: string; content_id: string; social_account_id: string | null; external_post_id: string | null; attempt_count: number; metadata: Record<string, unknown> }>("publications");
  const jobs = await rowsOf<{ id: string; workspace_id: string; job_type: string; status: string; attempts: number; max_attempts: number; run_at: string; created_at: string; publication_id: string | null; payload: Record<string, unknown> | null; locked_at: string | null; last_error: string | null }>("automation_jobs");
  const topics = await rowsOf<{ id: string; workspace_id: string; status: string; url_hash: string; title: string; trend_evidence: { qualified?: boolean } | null }>("topics");
  const occs = await rowsOf<{ id: string; workspace_id: string; slot_id: string | null; scheduled_at: string; local_date: string; status: string; publication_id: string | null; idea_id: string | null }>("scheduled_slot_occurrences");

  const nowEnd = END.getTime();
  const perWs = new Map<string, { published: number[]; expected: number[]; allSlots: number[] }>();
  for (const w of wsByKey.values()) {
    const start = Math.max(T0.getTime() + 3 * 3600_000, (w.aiAddedAtMs ?? 0) + 3 * 3600_000);
    const expected = w.mayPublish ? slotInstants(w.tz, w.slots, start, nowEnd - 2 * 3600_000) : [];
    const allSlots = slotInstants(w.tz, w.slots, T0.getTime() - DAY_MS, lastTick);
    const published = pubs.filter((p) => p.workspace_id === w.t.workspaceId && p.status === "api_published").map((p) => new Date(p.scheduled_at).getTime()).sort((a, b) => a - b);
    perWs.set(w.key, { published, expected, allSlots });
  }

  console.log("\n--- per-workspace summary ---");
  for (const w of wsByKey.values()) {
    const wid = w.t.workspaceId;
    const calls = publishCalls.filter((c) => c.ws === wid).length;
    const p = pubs.filter((x) => x.workspace_id === wid);
    const byStatus = p.reduce<Record<string, number>>((a, x) => ((a[x.status] = (a[x.status] || 0) + 1), a), {});
    const j = jobs.filter((x) => x.workspace_id === wid);
    const jt = j.reduce<Record<string, number>>((a, x) => { const k = `${x.job_type}:${x.status}`; a[k] = (a[k] || 0) + 1; return a; }, {});
    const tq = topics.filter((x) => x.workspace_id === wid);
    console.log(`  ${w.key.padEnd(20)} tz=${w.tz.padEnd(20)} publishCalls=${calls} pubs=${JSON.stringify(byStatus)} topics(total/qualified)=${tq.length}/${tq.filter((x) => x.trend_evidence?.qualified).length} jobs=${JSON.stringify(jt)}`);
  }
  console.log("");

  await check("scheduler invocations never threw (concurrent sweeps/batches/midnight)", () => {
    assert.equal(tickErrors.length, 0, tickErrors.slice(0, 3).join(" | "));
  });

  await check("no external network except the mocked providers + local DB", () => {
    assert.equal(fetchLog.filter((f) => !f.allowed).length, 0, `blocked fetches: ${fetchLog.filter((f) => !f.allowed).map((f) => f.url).join(", ")}`);
  });

  // ----- discovery counts -----
  await check("discovery: expected qualified-topic count per workspace (perDay stories per local day; none before AI credentials)", () => {
    const problems: string[] = [];
    for (const w of wsByKey.values()) {
      const from = w.aiAddedAtMs ?? T0.getTime();
      const days = w.hasAI || w.aiAddedAtMs !== undefined ? distinctLocalDates(w.tz, from, nowEnd) : 0;
      const expected = days * w.perDay;
      const got = topics.filter((x) => x.workspace_id === w.t.workspaceId && x.trend_evidence?.qualified === true).length;
      if (got !== expected) problems.push(`${w.key}: expected ${expected} qualified topics (${days} discovery days x ${w.perDay}), got ${got}`);
    }
    assert.equal(problems.length, 0, problems.join("; "));
  });
  await check("discovery: no duplicate topic rows per workspace (same url_hash)", () => {
    const seen = new Set<string>();
    for (const x of topics) {
      const k = `${x.workspace_id}:${x.url_hash}`;
      assert.ok(!seen.has(k), `duplicate topic ${k}`);
      seen.add(k);
    }
  });
  await check("no-AI workspace: zero LLM calls, zero topics, zero publish calls BEFORE credentials were added", () => {
    const w = wsByKey.get("kathmandu-no-ai")!;
    const before = T0.getTime() + 2 * DAY_MS;
    assert.equal(groqCalls.filter((g) => g.key === w.apiKey && g.at < before).length, 0);
    const pre = publishCalls.filter((c) => c.ws === w.t.workspaceId && c.simAt < before);
    assert.equal(pre.length, 0, "published before credentials existed");
  });

  // ----- publication counts, exactly-once -----
  await check("authorized workspaces: every expected slot instant published (publication count == oracle)", () => {
    const problems: string[] = [];
    for (const w of wsByKey.values()) {
      if (!w.mayPublish) continue;
      const { published, expected, allSlots } = perWs.get(w.key)!;
      const missing = expected.filter((e) => !published.includes(e));
      const extra = published.filter((p) => !allSlots.includes(p));
      if (missing.length) problems.push(`${w.key}: MISSING ${missing.length}/${expected.length} slot(s): ${missing.map((m) => new Date(m).toISOString()).join(", ")}`);
      if (extra.length) problems.push(`${w.key}: published at non-slot time(s): ${extra.map((m) => new Date(m).toISOString()).join(", ")}`);
    }
    assert.equal(problems.length, 0, problems.join("\n        "));
  });
  await check("exactly one LinkedIn publish call per publication (no duplicates, ever)", () => {
    const byPub = new Map<string, number>();
    for (const c of publishCalls) byPub.set(c.publicationId, (byPub.get(c.publicationId) || 0) + 1);
    const dup = [...byPub.entries()].filter(([, n]) => n !== 1);
    assert.equal(dup.length, 0, `publications with !=1 calls: ${JSON.stringify(dup)}`);
    const apiPublished = pubs.filter((p) => p.status === "api_published").length;
    assert.equal(byPub.size, apiPublished, `publish calls cover ${byPub.size} publications but ${apiPublished} are api_published`);
  });
  await check("exactly one publish per authorized slot occurrence (occurrence_id and instant)", () => {
    const calls = publishCalls.map((c) => pubs.find((p) => p.id === c.publicationId)!).filter(Boolean);
    const perInstant = new Map<string, number>();
    for (const p of calls) perInstant.set(`${p.workspace_id}@${p.scheduled_at}`, (perInstant.get(`${p.workspace_id}@${p.scheduled_at}`) || 0) + 1);
    const dup = [...perInstant.entries()].filter(([, n]) => n > 1);
    assert.equal(dup.length, 0, `instants published more than once: ${JSON.stringify(dup)}`);
    const perOcc = new Map<string, number>();
    for (const p of calls) if (p.occurrence_id) perOcc.set(p.occurrence_id, (perOcc.get(p.occurrence_id) || 0) + 1);
    assert.equal([...perOcc.values()].filter((n) => n > 1).length, 0, "an occurrence was published more than once");
  });
  await check("no duplicate external publish IDs; every API-published row carries its own external id", () => {
    const ext = publishCalls.map((c) => c.externalId);
    assert.equal(new Set(ext).size, ext.length, "duplicate external ids returned by provider mock");
    const persisted = pubs.filter((p) => p.status === "api_published").map((p) => p.external_post_id);
    assert.ok(persisted.every(Boolean), "api_published row without external_post_id");
    assert.equal(new Set(persisted).size, persisted.length, "duplicate external_post_id persisted");
  });
  await check("no duplicate bodies published within a workspace", () => {
    const seen = new Set<string>();
    for (const c of publishCalls) {
      const k = `${c.ws}:${c.sha}`;
      assert.ok(!seen.has(k), `identical body published twice in ${wsById.get(c.ws)?.key}`);
      seen.add(k);
    }
  });

  // ----- unauthorized -----
  await check("unauthorized workspaces (no consent / manual mode): ZERO publish calls, ZERO publish jobs, ZERO publications", () => {
    for (const key of ["auckland-no-consent", "la-manual"]) {
      const w = wsByKey.get(key)!;
      assert.equal(publishCalls.filter((c) => c.ws === w.t.workspaceId).length, 0, `${key}: publisher was called`);
      assert.equal(jobs.filter((j) => j.workspace_id === w.t.workspaceId && j.job_type === "publish").length, 0, `${key}: publish jobs exist`);
      assert.equal(pubs.filter((p) => p.workspace_id === w.t.workspaceId).length, 0, `${key}: publications exist`);
    }
  });
  await check("publisher only ever received an account that belongs to the calling workspace", () => {
    for (const c of publishCalls) {
      const w = wsById.get(c.ws)!;
      assert.equal(c.account, w.accountId, `${w.key}: wrong account ${c.account}`);
    }
  });

  // ----- bounded jobs -----
  await check("bounded job count: no retry storm (rows/attempts per workspace per sim day within stated bound)", () => {
    const problems: string[] = [];
    for (const w of wsByKey.values()) {
      const slots = w.slots.length;
      const rowBound = 2 * slots + 3; // per sim day: <=1 prep job per slot + <=1 publish per slot + discovery + catch-up + 1 slack
      const attemptsBound = 5 * rowBound;
      const mine = jobs.filter((j) => j.workspace_id === w.t.workspaceId);
      const byDay = new Map<string, { rows: number; attempts: number }>();
      for (const j of mine) {
        const day = new Date(j.created_at).toISOString().slice(0, 10); // created_at is DB real time; bucket by run_at instead
        void day;
        const d = new Date(j.run_at).toISOString().slice(0, 10);
        const e = byDay.get(d) ?? { rows: 0, attempts: 0 };
        e.rows++; e.attempts += j.attempts; byDay.set(d, e);
      }
      for (const [d, e] of byDay) {
        if (e.rows > rowBound) problems.push(`${w.key} ${d}: ${e.rows} job rows > ${rowBound}`);
        if (e.attempts > attemptsBound) problems.push(`${w.key} ${d}: ${e.attempts} attempts > ${attemptsBound}`);
      }
      const hot = mine.filter((j) => j.attempts >= 3);
      if (hot.length) problems.push(`${w.key}: ${hot.length} job(s) needed >=3 attempts (${hot.map((h) => `${h.job_type}:${h.status}:${h.attempts}:${(h.last_error || "").slice(0, 60)}`).join(" | ")})`);
    }
    assert.equal(problems.length, 0, problems.join("\n        "));
  });
  await check("no dead-lettered jobs except ONE terminal AI_PROVIDER_REQUIRED job for the workspace that had no credentials", () => {
    const dead = jobs.filter((j) => j.status === "dead_letter");
    const unexplained = dead.filter((j) => !(wsById.get(j.workspace_id)?.key === "kathmandu-no-ai" && /API key/i.test(j.last_error || "")));
    assert.equal(unexplained.length, 0, unexplained.map((j) => `${wsById.get(j.workspace_id)?.key}/${j.job_type}: ${(j.last_error || "").slice(0, 100)}`).join(" | "));
    const kath = dead.filter((j) => wsById.get(j.workspace_id)?.key === "kathmandu-no-ai");
    assert.ok(kath.length <= 1, `no-credentials workspace produced ${kath.length} dead-lettered jobs`);
  });

  // ----- isolation -----
  await check("no cross-workspace rows: every referenced row belongs to the same workspace", async () => {
    const bad = await sql<{ what: string; n: string }>(`
      select 'content_ideas.source_topic' as what, count(*) n from public.content_ideas i join public.topics t on t.id = i.source_topic_id where i.workspace_id <> t.workspace_id and i.workspace_id = any($1::uuid[])
      union all select 'contents.idea', count(*) from public.contents c join public.content_ideas i on i.id = c.idea_id where c.workspace_id <> i.workspace_id and c.workspace_id = any($1::uuid[])
      union all select 'variants.content', count(*) from public.content_variants v join public.contents c on c.id = v.content_id where v.workspace_id <> c.workspace_id and v.workspace_id = any($1::uuid[])
      union all select 'publications.variant', count(*) from public.publications p join public.content_variants v on v.id = p.content_variant_id where p.workspace_id <> v.workspace_id and p.workspace_id = any($1::uuid[])
      union all select 'publications.account', count(*) from public.publications p join public.social_accounts a on a.id = p.social_account_id where p.workspace_id <> a.workspace_id and p.workspace_id = any($1::uuid[])
      union all select 'publications.occurrence', count(*) from public.publications p join public.scheduled_slot_occurrences o on o.id = p.occurrence_id where p.workspace_id <> o.workspace_id and p.workspace_id = any($1::uuid[])
      union all select 'jobs.publication', count(*) from public.automation_jobs j join public.publications p on p.id = j.publication_id where j.workspace_id <> p.workspace_id and j.workspace_id = any($1::uuid[])
      union all select 'occurrences.slot', count(*) from public.scheduled_slot_occurrences o join public.publishing_schedule_slots s on s.id = o.slot_id where o.workspace_id <> s.workspace_id and o.workspace_id = any($1::uuid[])
      union all select 'occurrences.idea(topic)', count(*) from public.scheduled_slot_occurrences o join public.topics t on t.id = o.idea_id where o.workspace_id <> t.workspace_id and o.workspace_id = any($1::uuid[])`, [ids]);
    const viol = bad.filter((b) => Number(b.n) > 0);
    assert.equal(viol.length, 0, JSON.stringify(viol));
    // payload cross-references (occurrenceId inside job payloads)
    const payloadBad = jobs.filter((j) => typeof j.payload?.occurrenceId === "string" && !occs.some((o) => o.id === j.payload!.occurrenceId && o.workspace_id === j.workspace_id));
    assert.equal(payloadBad.length, 0, `${payloadBad.length} job(s) reference an occurrence of another workspace`);
  });
  await check("each workspace's writer/research/judge calls used ITS OWN credentials and ITS OWN writing preferences", () => {
    for (const g of genCalls) {
      const w = wsById.get(g.ws)!;
      assert.equal(g.groqKey, w.apiKey, `${w.key}: writer used another workspace's key`);
      const expected = resolveWritingPreferences({ workspacePreferences: w.prefs });
      assert.deepEqual(g.resolved, expected, `${w.key}: writer received foreign/default preferences ${JSON.stringify(g.prefs)}`);
    }
    for (const r of researchCalls) assert.equal(r.groqKey, wsById.get(r.ws)!.apiKey, "research used another workspace's key");
    const allKeys = new Set([...wsByKey.values()].map((w) => w.apiKey));
    for (const c of groqCalls) assert.ok(allKeys.has(c.key), `judge call with unknown key ${c.key.slice(0, 12)}`);
    assert.ok(genCalls.length > 0, "no writer calls observed");
  });
  await check("published bodies reflect the owning workspace's preferences (emoji / hashtags)", async () => {
    const rows = await sql<{ workspace_id: string; text: string }>(`select v.workspace_id, v.text from public.content_variants v join public.publications p on p.content_variant_id = v.id where p.workspace_id = any($1::uuid[])`, [ids]);
    assert.ok(rows.length > 0);
    for (const r of rows) {
      const w = wsById.get(r.workspace_id)!;
      const resolved = resolveWritingPreferences({ workspacePreferences: w.prefs });
      assert.equal(/⚡/.test(r.text), resolved.useEmojis, `${w.key}: emoji presence does not match its preference`);
      assert.equal(/#Engineering/.test(r.text), resolved.includeHashtags, `${w.key}: hashtag presence does not match its preference`);
    }
  });

  // ----- drain / stuck -----
  await check("after drain: no job left in processing, none queued-and-due, no stale lease", async () => {
    const stuck = await sql<{ id: string; workspace_id: string; job_type: string; status: string; run_at: string; last_error: string | null }>(
      `select id, workspace_id, job_type, status, run_at, last_error from public.automation_jobs
       where workspace_id = any($1::uuid[]) and (status = 'processing' or (status = 'queued' and run_at <= $2))`, [ids, new Date(lastTick).toISOString()]);
    assert.equal(stuck.length, 0, stuck.map((s) => `${wsById.get(s.workspace_id)?.key}/${s.job_type}/${s.status}/run_at=${s.run_at}/${(s.last_error || "").slice(0, 60)}`).join(" | "));
    const pubsStuck = pubs.filter((p) => ["publishing", "reconciling"].includes(p.status));
    assert.equal(pubsStuck.length, 0, `publications stuck in ${pubsStuck.map((p) => p.status).join(",")}`);
  });
  await check("no 'scheduled' publication is left past its slot (nothing silently missed)", () => {
    const stale = pubs.filter((p) => p.status === "scheduled" && new Date(p.scheduled_at).getTime() < nowEnd - 20 * 60_000);
    assert.equal(stale.length, 0, `${stale.length} scheduled publication(s) never dispatched`);
    const missed = pubs.filter((p) => p.status === "missed");
    assert.equal(missed.length, 0, `${missed.length} publication(s) ended 'missed' in a healthy run`);
  });

  // ----- occurrence synchronization (production defect: api_published pub left occurrence `scheduled`) -----
  await check("published publications sync their occurrence status to published", () => {
    const bad: string[] = [];
    for (const p of pubs.filter((x) => x.status === "api_published")) {
      const occ =
        occs.find((o) => o.id === p.occurrence_id) ??
        occs.find((o) => o.publication_id === p.id);
      if (occ && occ.status !== "published") {
        bad.push(`pub ${p.id} -> occ ${occ.id} status=${occ.status}`);
      }
    }
    assert.equal(bad.length, 0, bad.join("; "));
  });

  // ----- calendar parity -----
  await check("calendar data == database state (store listings used by /api/calendar vs raw SQL)", async () => {
    for (const w of wsByKey.values()) {
      const wid = w.t.workspaceId;
      const viaStore = await store.listPublications(wid, { limit: 300 });
      const raw = pubs.filter((p) => p.workspace_id === wid);
      assert.equal(viaStore.length, raw.length, `${w.key}: listPublications ${viaStore.length} vs SQL ${raw.length}`);
      const byId = new Map(raw.map((r) => [r.id, r]));
      for (const v of viaStore) {
        const r = byId.get(v._id!);
        assert.ok(r, `${w.key}: store returned publication not in SQL`);
        assert.equal(v.status, r!.status, `${w.key}: status drift ${v.status} vs ${r!.status}`);
        assert.equal(new Date(v.scheduledAt!).toISOString(), new Date(r!.scheduled_at).toISOString(), `${w.key}: scheduledAt drift`);
      }
      const occStore = await store.listSlotOccurrences(wid, {});
      assert.equal(occStore.length, occs.filter((o) => o.workspace_id === wid).length, `${w.key}: occurrence listing != SQL`);
      // every occurrence that claims a publication must point at an existing publication of the same workspace
      for (const o of occs.filter((x) => x.workspace_id === wid && x.publication_id)) {
        assert.ok(byId.has(o.publication_id!), `${w.key}: occurrence ${o.id} points at missing publication`);
      }
    }
  });

  /* ================= Part C2: exact production Hermes regression =================
   * Production fixture (2026 controlled acceptance): an old ACCEPTED topic
   * with trend_evidence=null (highest editorial score, 2 linked content
   * ideas, 1 cancelled historical publication) was reserved again for a
   * fresh autonomous occurrence; its preparation job completed without
   * creating a publication and the occurrence stayed `planned` forever.
   * Contract (updated — trend evidence OPTIONAL): qualified+fresh topics
   * are preferred, but a null-evidence ACCEPTED topic is still reservable
   * and publishes when it is the only candidate; a preparation job must
   * never complete while leaving its occurrence unpublished without an
   * explicit retry/terminal outcome; completed jobs must not block recovery.
   */
  {
    const QUALIFIED: any = {
      version: 1, qualified: true, confidence: "high",
      canonicalUrl: "https://example.org/kubernetes/lease-fencing",
      primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"],
      evidence: [], freshness: { status: "fresh" }, relevance: { qualified: true },
      trendSignal: { detail: "trend" }, gates: [],
      evidenceExpiresAt: "2027-03-21T00:00:00.000Z", assessedAt: "2027-03-19T00:00:00.000Z",
    };
    const longSnippet = PARAGRAPHS.join("\n\n");
    async function hermesWorkspace(key: string, withQualified: boolean) {
      const t = await createTenant(key);
      tenants.push(t);
      await store.savePersona(t.workspaceId, {
        workspaceId: t.workspaceId, name: `Persona ${key}`, bio: "Engineer writing about kubernetes.",
        tone: "Direct, practical", expertise: ["kubernetes", "reliability"], writingStyle: "Clear technical breakdown", rules: [],
      } as never);
      await store.setWorkspaceAutomationPreferences(t.workspaceId, {
        mode: "autonomous", autoPublishEnabled: true, publishingConsent: true,
        postingTime: "09:00", postingTimes: ["09:00"], timezone: "UTC", postingFrequency: "daily",
        dailyDiscoveryEnabled: true, dailyDiscoveryTime: "00:00",
      });
      await store.syncScheduleSlots(t.workspaceId, { times: ["09:00"], frequency: "daily", enabled: true });
      await connectLinkedIn(t, key);
      await saveLLMCredential(t, "groq", `gsk_mock_${key}`);
      await store.updateAgentState(t.workspaceId, { aiProviderBlocked: false, aiProviderBlockReason: undefined, aiProviderBlockUntil: undefined });
      const oldTopic = await store.saveTopic(t.workspaceId, {
        workspaceId: t.workspaceId, title: "Hermes Agent (legacy)", titleHash: `th-old-${key}`, urlHash: `uh-old-${key}`,
        source: "HackerNews", url: "https://example.org/hermes-agent", snippet: longSnippet,
        status: "ACCEPTED" as never, discoveredAt: new Date("2027-02-17T00:00:00Z"), editorialScore: 999,
        // trendEvidence deliberately absent (null) — the production condition
      } as never);
      const li1 = await store.createContentIdea(t.workspaceId, { workspaceId: t.workspaceId, title: "Hermes Agent (legacy)", sourceType: "autopilot", sourceTopicId: oldTopic._id } as never);
      await store.createContentIdea(t.workspaceId, { workspaceId: t.workspaceId, title: "Hermes Agent (legacy) v2", sourceType: "autopilot", sourceTopicId: oldTopic._id } as never);
      const cOld = await store.createContent(t.workspaceId, { workspaceId: t.workspaceId, ideaId: li1._id!, title: "Hermes Agent (legacy)", canonicalText: longSnippet, status: "ready", metadata: {} } as never);
      const vOld = await store.createContentVariant(t.workspaceId, { workspaceId: t.workspaceId, contentId: cOld._id!, platform: "linkedin", format: "linkedin_post", title: "Hermes", text: longSnippet, characterCount: longSnippet.length, metadata: {} } as never);
      await store.createPublication(t.workspaceId, {
        workspaceId: t.workspaceId, contentId: cOld._id!, contentVariantId: vOld._id!, platform: "linkedin",
        deliveryMode: "api", status: "cancelled" as never, scheduledAt: new Date("2027-03-19T09:00:00Z"),
        timezone: "UTC", metadata: { source: "autopilot" },
      } as never);
      const freshTopic = withQualified
        ? await store.saveTopic(t.workspaceId, {
            workspaceId: t.workspaceId, title: "Kubernetes lease fencing", titleHash: `th-fresh-${key}`, urlHash: `uh-fresh-${key}`,
            source: "HackerNews", url: "https://example.org/kubernetes/lease-fencing", snippet: longSnippet,
            status: "ACCEPTED" as never, discoveredAt: new Date("2027-03-19T12:00:00Z"), editorialScore: 10,
            trendEvidence: QUALIFIED,
          } as never)
        : null;
      return { t, oldTopic, freshTopic };
    }
    async function drainTicks(wsId: string, fromMs: number, ticks: number) {
      for (let i = 0; i < ticks; i++) {
        const at = new Date(fromMs + i * 2 * 60000);
        await setSimNow(at);
        hnState.block = Math.floor((at.getTime() - T0.getTime()) / (3 * 3600_000));
        await processAutomationBatch({ customStore: store, workspaceId: wsId, batchSize: 10, now: at, dependencies: DEPS });
      }
    }
    process.env.CRON_SECRET = "e2e-cron-secret";

    await check("Hermes regression: qualified topic reserved, exactly one publication, published once via mocked LinkedIn (actual prepare endpoint)", async () => {
      const { t, oldTopic, freshTopic } = await hermesWorkspace("hermesfx", true);
      const slotMs = new Date("2027-03-20T09:00:00Z").getTime();
      await setSimNow(new Date(slotMs - 15 * 60000));
      const req = new NextRequest(`http://localhost/api/cron/prepare?workspaceId=${t.workspaceId}`, { headers: { "x-cron-secret": "e2e-cron-secret" } });
      const res = await prepareRouteHandler(req);
      assert.equal(res.status, 200, `prepare endpoint status ${res.status}`);
      await drainTicks(t.workspaceId, slotMs - 15 * 60000, 3);
      const occ = await sql<any>(`select id,status,idea_id,publication_id from public.scheduled_slot_occurrences where workspace_id=$1`, [t.workspaceId]);
      assert.equal(occ.length, 1, "exactly one occurrence");
      assert.equal(occ[0].idea_id, freshTopic!._id, `reserved idea must be the qualified topic, got ${occ[0].idea_id} (old=${oldTopic._id})`);
      const pubs = await sql<any>(`select status,external_post_id,attempt_count from public.publications where workspace_id=$1 and status<>'cancelled'`, [t.workspaceId]);
      assert.equal(pubs.length, 1, `exactly one live publication, got ${pubs.length}`);
      await setSimNow(new Date(slotMs + 60000));
      await cronPublish(new Date(slotMs + 60000));
      const after = await sql<any>(`select status,external_post_id,attempt_count from public.publications where id=$1`, [occ[0].publication_id ?? pubs[0]?.id]);
      assert.equal(pubs[0] && after[0]?.status, "api_published", "publication published at slot");
      assert.ok(after[0]?.external_post_id, "external post id persisted");
      assert.equal(publishCalls.filter((c) => c.ws === t.workspaceId).length, 1, "exactly one external publish call for workspace");
    });

    await check("Hermes regression (null-evidence only): only null-evidence ACCEPTED topic now publishes exactly once (trend evidence optional)", async () => {
      const { t, oldTopic } = await hermesWorkspace("hermesneg", false);
      const slotMs = new Date("2027-03-21T09:00:00Z").getTime();
      await setSimNow(new Date(slotMs - 15 * 60000));
      const req = new NextRequest(`http://localhost/api/cron/prepare?workspaceId=${t.workspaceId}`, { headers: { "x-cron-secret": "e2e-cron-secret" } });
      const res = await prepareRouteHandler(req);
      assert.equal(res.status, 200, `prepare endpoint status ${res.status}`);
      await drainTicks(t.workspaceId, slotMs - 15 * 60000, 4);
      const occ = await sql<any>(`select id,status,idea_id,publication_id from public.scheduled_slot_occurrences where workspace_id=$1`, [t.workspaceId]);
      assert.equal(occ.length, 1, "exactly one occurrence");
      assert.equal(occ[0].idea_id, oldTopic._id, "null-evidence ACCEPTED topic is now reservable (fallback) and must be the reserved idea");
      assert.ok(occ[0].publication_id, "a publication must be created from the null-evidence topic (trend evidence optional)");
      const live = await sql<any>(`select id,status,external_post_id from public.publications where workspace_id=$1 and status<>'cancelled'`, [t.workspaceId]);
      assert.equal(live.length, 1, `exactly one live publication, got ${live.length}: ${JSON.stringify(live)}`);
      assert.equal(live[0].id, occ[0].publication_id, "live publication must be the occurrence-linked publication");
      const jobs = await sql<any>(`select status from public.automation_jobs where workspace_id=$1 and payload->>'occurrenceId'=$2`, [t.workspaceId, occ[0].id]);
      assert.ok(jobs.some((j: any) => j.status === "completed"), `preparation job must complete with a publication (got ${JSON.stringify(jobs)})`);
      // Advance to the slot and tick: exactly one external publish.
      await setSimNow(new Date(slotMs + 60000));
      await cronPublish(new Date(slotMs + 60000));
      const after = await sql<any>(`select status,external_post_id,attempt_count from public.publications where id=$1`, [occ[0].publication_id]);
      assert.equal(after[0]?.status, "api_published", `null-evidence publication must publish at slot, got ${after[0]?.status}`);
      assert.ok(after[0]?.external_post_id, "external post id persisted");
      assert.equal(publishCalls.filter((c) => c.ws === t.workspaceId).length, 1, "exactly one external publish call for workspace");
    });
  }

  /* ================= Part C3: empty qualified inventory replenished by discovery =================
   * Production fixture #2 (zero qualified candidates): the workspace holds
   * only REJECTED topics. A fresh discovery cycle (actual /api/agent/run
   * handler) must REASSESS the previously rejected HN story with refreshed
   * evidence (496+ points), revive it through the judge, and the following
   * preparation must schedule and publish exactly one publication.
   */
  {
    await check("Replenishment: rejected topic reassessed with fresh evidence via discovery, then scheduled + published once", async () => {
      const t = await createTenant("replenishfx");
      tenants.push(t);
      await store.savePersona(t.workspaceId, {
        workspaceId: t.workspaceId, name: "Persona replenishfx", bio: "Engineer writing about kubernetes.",
        tone: "Direct, practical", expertise: ["kubernetes", "reliability"], writingStyle: "Clear technical breakdown", rules: [],
      } as never);
      await store.addInterest(t.workspaceId, "kubernetes");
      await store.setWorkspaceAutomationPreferences(t.workspaceId, {
        mode: "autonomous", autoPublishEnabled: true, publishingConsent: true,
        postingTime: "09:00", postingTimes: ["09:00"], timezone: "UTC", postingFrequency: "daily",
        dailyDiscoveryEnabled: true, dailyDiscoveryTime: "00:00",
      });
      await store.syncScheduleSlots(t.workspaceId, { times: ["09:00"], frequency: "daily", enabled: true });
      await connectLinkedIn(t, "replenishfx");
      await saveLLMCredential(t, "groq", "gsk_mock_replenishfx");
      await store.updateAgentState(t.workspaceId, { aiProviderBlocked: false, aiProviderBlockReason: undefined, aiProviderBlockUntil: undefined });

      const discAt = new Date("2027-03-22T08:30:00Z");
      const slotMs = new Date("2027-03-22T09:00:00Z").getTime();
      await setSimNow(discAt);
      hnState.block = Math.floor((discAt.getTime() - T0.getTime()) / (3 * 3600_000));
      const B = hnState.block;
      const storyUrl = `https://example.org/kubernetes/${B}/0`;
      const storyTitle = `kubernetes ${AIW[0]} ${ADJ[B % 13]} ${NOUN[B % 11]} ${CTX[B % 7]}`;
      const seeded = await store.saveTopic(t.workspaceId, {
        workspaceId: t.workspaceId, title: storyTitle,
        titleHash: `th-rej-${B}`, urlHash: createHash("sha256").update(storyUrl).digest("hex"),
        source: "HackerNews", url: storyUrl, snippet: "old rejected copy",
        status: "REJECTED" as never, discoveredAt: new Date("2027-03-01T00:00:00Z"), editorialScore: 5,
        trendEvidence: { version: 1, qualified: false, confidence: "none", canonicalUrl: storyUrl, primarySource: "HackerNews", independentSourceCount: 1, corroboratingSources: ["HackerNews"], evidence: [], freshness: { status: "stale" }, relevance: { matchedInterests: [], matchedTerms: [], interestsConfigured: true, explanation: "old" }, trendSignal: { kind: "none", detail: "old" }, gates: [], assessedAt: "2027-03-01T00:00:00.000Z" } as never,
      } as never);
      assert.equal(seeded.status, "REJECTED");

      // 1) Actual discovery entry point (direct cycle, cron-secret auth).
      process.env.CRON_SECRET = "e2e-cron-secret";
      const req = new NextRequest(`http://localhost/api/agent/run?workspaceId=${t.workspaceId}`, { headers: { "x-cron-secret": "e2e-cron-secret" } });
      const runRes = await agentRunHandler(req);
      assert.equal(runRes.status, 200, `agent/run status ${runRes.status}`);
      const topicsAfter = await sql<any>(`select status, trend_evidence->>'qualified' q from public.topics where id=$1`, [seeded._id]);
      assert.notEqual(topicsAfter[0].status, "REJECTED", `rejected topic must be reassessed (status=${topicsAfter[0].status}, q=${topicsAfter[0].q})`);
      assert.equal(topicsAfter[0].q, "true", "revived topic carries refreshed qualified evidence");

      // 2) Actual preparation endpoint inside the slot window.
      await setSimNow(new Date(slotMs - 15 * 60000));
      const prepReq = new NextRequest(`http://localhost/api/cron/prepare?workspaceId=${t.workspaceId}`, { headers: { "x-cron-secret": "e2e-cron-secret" } });
      const prepRes = await prepareRouteHandler(prepReq);
      assert.equal(prepRes.status, 200, `prepare endpoint status ${prepRes.status}`);
      for (let i = 0; i < 3; i++) {
        const at = new Date(slotMs - 15 * 60000 + i * 2 * 60000);
        await setSimNow(at);
        hnState.block = Math.floor((at.getTime() - T0.getTime()) / (3 * 3600_000));
        await processAutomationBatch({ customStore: store, workspaceId: t.workspaceId, batchSize: 10, now: at, dependencies: DEPS });
      }
      const occ = await sql<any>(`select id,status,idea_id,publication_id from public.scheduled_slot_occurrences where workspace_id=$1`, [t.workspaceId]);
      // The direct discovery cycle may already have scheduled the slot's
      // publication inline (no occurrence), in which case the prep sweep
      // correctly skips; otherwise the occurrence must point at the revived topic.
      assert.ok(occ.length <= 1, "at most one occurrence");
      if (occ.length === 1) assert.equal(occ[0].idea_id, seeded._id, "occurrence reserved the reassessed topic");
      const pubs = await sql<any>(`select id,status,external_post_id from public.publications where workspace_id=$1`, [t.workspaceId]);
      assert.equal(pubs.length, 1, `exactly one publication, got ${pubs.length}`);

      // 3) Publish at slot via dispatcher tick (mocked LinkedIn).
      await setSimNow(new Date(slotMs + 60000));
      await cronPublish(new Date(slotMs + 60000));
      const after = await sql<any>(`select status,external_post_id,attempt_count from public.publications where id=$1`, [occ[0]?.publication_id ?? pubs[0].id]);
      assert.equal(after[0].status, "api_published", "replenished topic publication published at slot");
      assert.ok(after[0].external_post_id, "external post id persisted");
      assert.equal(publishCalls.filter((c) => c.ws === t.workspaceId).length, 1, "exactly one external publish call");
    });
  }

  if (!process.env.E2E_KEEP) await cleanupTenants(tenants);
  await clearSimNow();
  restoreRealClock();
  globalThis.fetch = RealFetch;
  const { passed, failed } = summary();
  console.log(`\nPART C RESULT: ${passed} passed, ${failed} failed (wall ${((realNow() - t0Real) / 1000).toFixed(0)}s)`);
  await closePg();
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error("FATAL:", e);
  try { await clearSimNow(); } catch { /* */ }
  restoreRealClock();
  await closePg().catch(() => undefined);
  process.exit(1);
});
