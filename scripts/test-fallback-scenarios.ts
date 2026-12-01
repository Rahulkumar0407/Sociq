/**
 * FALLBACK SCENARIO VERIFICATION (Provider Resilience V2.1 P1).
 *
 * Seven controlled end-to-end scenarios through the REAL pipeline
 * (generateContentFromIdea + failover layer), with every provider behind a
 * scripted mock fetch. No network, no quota, no billing.
 *
 *   1. Gemini succeeds normally.
 *   2. Gemini quota failure -> Groq produces acceptable content.
 *   3. Gemini quota failure -> Groq produces rejected content (blocked).
 *   4. Gemini and Groq fail -> qualified tertiary (Mistral) is attempted.
 *   5. All providers fail -> clean normalized error, bounded attempts.
 *   6. Rewrite produces invalid output -> original stands, no loop.
 *   7. Final validation blocks a rewritten draft -> needs-review, no variants.
 *
 * Each scenario asserts: bounded LLM calls (no infinite retry loop), no
 * quality-check bypass, and no publishable variant from blocked content.
 * The production provider order (gemini -> groq -> mistral) is never changed.
 *
 *   npx tsx scripts/test-fallback-scenarios.ts
 */
import "./loadEnv";
import { generateContentFromIdea } from "@/lib/content/generator";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { __resetLLMCircuits } from "@/lib/llm/providers";
import { LLMServiceUnavailableError } from "@/lib/llm/errors";

const MANAGED_ENV = [
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "MISTRAL_API_KEY",
  "GEMINI_MODEL",
  "GROQ_MODEL",
  "MISTRAL_MODEL",
  "LLM_PROVIDER_ORDER",
  "LLM_DISABLED_PROVIDERS",
  "LLM_RETRY_BACKOFF_MS",
  "LLM_PROVIDER_TIMEOUT_MS",
  "LLM_GEMINI_HEADERS_TIMEOUT_MS",
  "LLM_MAX_INFLIGHT",
  "LLM_ALLOW_PAID_PRIMARY",
  "LLM_ALLOW_PAID_FALLBACK",
];

type ProviderScript =
  | { kind: "ok"; text: string; isRewrite?: boolean }
  | { kind: "status"; status: number; message?: string; code?: string | number };

interface CallRecord {
  provider: "gemini" | "groq" | "mistral";
  url: string;
  body: string;
}

const calls: CallRecord[] = [];
const scripts = new Map<string, ProviderScript[]>();

function providerOf(url: string): CallRecord["provider"] | null {
  if (url.includes("generativelanguage.googleapis.com")) return "gemini";
  if (url.includes("api.groq.com")) return "groq";
  if (url.includes("api.mistral.ai")) return "mistral";
  return null;
}

function geminiOk(text: string): Response {
  return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
}

function openAiOk(text: string): Response {
  return Response.json({ choices: [{ message: { content: text }, finish_reason: "stop" }] });
}

/** Generation calls ask for JSON; rewrite calls do not. Route queued payloads accordingly. */
function isGenerationCall(provider: string, body: string): boolean {
  if (provider === "gemini") return body.includes("responseMimeType");
  return body.includes("json_object") || body.includes("response_format");
}

function installMockFetch(): void {
  (globalThis as { fetch: typeof fetch }).fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = String(input);
    const provider = providerOf(url);
    if (!provider) throw new Error(`mock: unexpected URL ${url}`);
    const body = String(init?.body || "");
    calls.push({ provider, url, body });
    const queue = scripts.get(provider) || [];
    // Prefer a queued payload matching this call kind; fall back to FIFO.
    const wantRewrite = !isGenerationCall(provider, body);
    let idx = queue.findIndex((s) => s.kind === "ok" && Boolean(s.isRewrite) === wantRewrite);
    if (idx === -1) idx = 0;
    const behavior: ProviderScript = queue.length > 0 ? queue.splice(idx, 1)[0] : { kind: "ok", text: '{"ok":true}' };
    if (behavior.kind === "ok") {
      return provider === "gemini" ? geminiOk(behavior.text) : openAiOk(behavior.text);
    }
    if (provider === "gemini") {
      return new Response(
        JSON.stringify({ error: { code: behavior.status, message: behavior.message || "Gemini error" } }),
        { status: behavior.status },
      );
    }
    return new Response(
      JSON.stringify({ error: { message: behavior.message || "Provider error", code: behavior.code || "error" } }),
      { status: behavior.status },
    );
  }) as typeof fetch;
}

function baseEnv(overrides: Record<string, string | undefined> = {}): void {
  for (const key of MANAGED_ENV) delete process.env[key];
  process.env.GEMINI_API_KEY = "test-gemini-key";
  process.env.GROQ_API_KEY = "test-groq-key";
  process.env.MISTRAL_API_KEY = "test-mistral-key";
  process.env.LLM_RETRY_BACKOFF_MS = "0";
  // This suite exercises paid-provider fallback mechanics, so the fixture
  // explicitly authorizes the paid primary and paid failover paths it asserts
  // on. The production DEFAULT remains denied; overrides can still opt out.
  process.env.LLM_ALLOW_PAID_PRIMARY = "true";
  process.env.LLM_ALLOW_PAID_FALLBACK = "true";
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  scripts.clear();
  calls.length = 0;
  __resetLLMCircuits();
}

function restoreEnv(saved: Record<string, string | undefined>): void {
  for (const key of MANAGED_ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key] as string;
  }
}

const callsTo = (p: CallRecord["provider"]): number => calls.filter((c) => c.provider === p).length;

interface CaseResult {
  id: string;
  title: string;
  expected: string;
  actual: string;
  pass: boolean;
}

const results: CaseResult[] = [];

function record(r: CaseResult): void {
  results.push(r);
  console.log(`${r.pass ? "  PASS" : "**FAIL**"}  ${r.id}  ${r.title}`);
  if (!r.pass) {
    console.log(`          expected: ${r.expected}`);
    console.log(`          actual:   ${r.actual}`);
  }
}

function envelope(linkedinText: string): string {
  return JSON.stringify({
    canonical: { title: "T", text: "Canonical text for the test draft.", summary: "Summary." },
    variants: [{ platform: "linkedin", format: "linkedin_post", title: null, text: linkedinText }],
  });
}

/** Draft with no material claims, no markdown, no URLs: accepted as-is. */
const CLEAN_DRAFT =
  "Small batches keep releases boring in the best way.\n\nWe ship daily with confidence because each change is small enough to reason about.\n\nKeep batches small and ship daily.";

/** Third-person unbacked factual claim: survives no rewrite, must block. */
const UNSUPPORTED_DRAFT =
  "Industry benchmarks show cached builds deliver 48% faster deploys. Cached builds are the best solution for slow pipelines.\n\nThe change took one afternoon and paid for itself quickly.\n\nStart caching today.";

async function freshStore(): Promise<MemoryBackend> {
  const store = new MemoryBackend();
  await store.init();
  return store;
}

async function blockedActivity(store: MemoryBackend, ws: string): Promise<boolean> {
  const acts = await store.getActivities(ws, 20);
  return acts.some((a) => a.event === "content_generation_blocked" && typeof a.reason === "string" && a.reason.length > 0);
}

async function main(): Promise<void> {
  console.log("═".repeat(74));
  console.log("  FALLBACK SCENARIOS — controlled end-to-end verification (mock providers)");
  console.log("═".repeat(74));
  const savedEnv: Record<string, string | undefined> = {};
  for (const k of MANAGED_ENV) savedEnv[k] = process.env[k];
  const realFetch = globalThis.fetch;
  const realConsoleError = console.error;
  console.error = (() => {}) as typeof console.error;
  installMockFetch();
  const keeper = setInterval(() => {}, 10_000);

  /* ---- S1: Gemini succeeds normally ---- */
  {
    baseEnv({});
    scripts.set("gemini", [{ kind: "ok", text: envelope(CLEAN_DRAFT) }]);
    const store = await freshStore();
    const res = await generateContentFromIdea({
      workspaceId: "s1",
      request: { idea: "Small batches keep releases boring.", title: "Batches", platforms: ["linkedin"] },
      backend: store,
    });
    const meta = (res.content.metadata || {}) as Record<string, unknown>;
    record({
      id: "S1",
      title: "gemini succeeds normally",
      expected: "ready, linkedin variant, provider gemini, no fallback, 1 gemini call",
      actual: `status=${res.content.status} variant=${Boolean(res.variants.linkedin?.text)} provider=${meta.provider} fallback=${meta.fallbackTriggered} geminiCalls=${callsTo("gemini")} total=${calls.length}`,
      pass:
        res.content.status === "ready" &&
        Boolean(res.variants.linkedin?.text) &&
        meta.provider === "gemini" &&
        meta.fallbackTriggered === false &&
        callsTo("gemini") === 1 &&
        calls.length === 1,
    });
  }

  /* ---- S2: Gemini quota -> Groq acceptable ---- */
  {
    baseEnv({});
    scripts.set("gemini", [{ kind: "status", status: 429, message: "Quota exceeded for quota metric." }]);
    scripts.set("groq", [{ kind: "ok", text: envelope(CLEAN_DRAFT) }]);
    const store = await freshStore();
    const res = await generateContentFromIdea({
      workspaceId: "s2",
      request: { idea: "Small batches keep releases boring.", title: "Batches", platforms: ["linkedin"] },
      backend: store,
    });
    const meta = (res.content.metadata || {}) as Record<string, unknown>;
    record({
      id: "S2",
      title: "gemini quota -> groq acceptable content",
      expected: "ready via groq, fallback gemini->groq, bounded (1+1 calls)",
      actual: `status=${res.content.status} provider=${meta.provider} fallback=${meta.fallbackUsed ?? meta.fallbackTriggered}/${meta.fallbackFrom} g=${callsTo("gemini")} q=${callsTo("groq")} m=${callsTo("mistral")}`,
      pass:
        res.content.status === "ready" &&
        Boolean(res.variants.linkedin?.text) &&
        meta.provider === "groq" &&
        meta.fallbackTriggered === true &&
        meta.fallbackFrom === "gemini" &&
        callsTo("gemini") === 1 &&
        callsTo("groq") === 1 &&
        callsTo("mistral") === 0,
    });
  }

  /* ---- S3: Gemini quota -> Groq rejected content (blocked, never publishable) ---- */
  {
    baseEnv({});
    scripts.set("gemini", [{ kind: "status", status: 429, message: "Quota exceeded for quota metric." }]);
    scripts.set("groq", [
      { kind: "ok", text: envelope(UNSUPPORTED_DRAFT) },
      { kind: "ok", text: UNSUPPORTED_DRAFT, isRewrite: true },
    ]);
    const store = await freshStore();
    const res = await generateContentFromIdea({
      workspaceId: "s3",
      request: { idea: "Cached builds speed up deploys.", title: "Cache wins", platforms: ["linkedin"] },
      backend: store,
    });
    const meta = (res.content.metadata || {}) as Record<string, unknown>;
    const fv = meta.finalValidation as { blocked?: boolean; blockingCodes?: string[] } | undefined;
    const variants = await store.listContentVariantsByContent("s3", res.content._id!);
    const pubs = await store.listPublications("s3");
    record({
      id: "S3",
      title: "gemini quota -> groq rejected content blocks",
      expected: "needs-review, zero variants, blocked activity, no publications/jobs, bounded calls",
      actual: `status=${res.content.status} variants=${Object.keys(res.variants).length}/${variants.length} blocking=${JSON.stringify(fv?.blockingCodes)} pubs=${pubs.length} calls=${calls.length}`,
      pass:
        res.content.status === "needs-review" &&
        Object.keys(res.variants).length === 0 &&
        variants.length === 0 &&
        (fv?.blockingCodes || []).includes("unsupported-claim") &&
        pubs.length === 0 &&
        (await blockedActivity(store, "s3")) &&
        calls.length <= 6,
    });
  }

  /* ---- S4: Gemini + Groq fail -> tertiary (Mistral) attempted ---- */
  {
    baseEnv({});
    scripts.set("gemini", [{ kind: "status", status: 429, message: "Quota exceeded for quota metric." }]);
    scripts.set("groq", [
      { kind: "status", status: 500, message: "boom" },
      { kind: "status", status: 500, message: "boom" },
    ]);
    scripts.set("mistral", [{ kind: "ok", text: envelope(CLEAN_DRAFT) }]);
    const store = await freshStore();
    const res = await generateContentFromIdea({
      workspaceId: "s4",
      request: { idea: "Small batches keep releases boring.", title: "Batches", platforms: ["linkedin"] },
      backend: store,
    });
    const meta = (res.content.metadata || {}) as Record<string, unknown>;
    const trace = (meta.providerTrace || []) as Array<{ provider: string }>;
    record({
      id: "S4",
      title: "gemini+groq fail -> mistral tertiary serves",
      expected: "ready via mistral, order gemini->groq->mistral preserved, bounded",
      actual: `status=${res.content.status} provider=${meta.provider} from=${meta.fallbackFrom} trace=[${trace.map((t) => t.provider).join(",")}] calls=${calls.length}`,
      pass:
        res.content.status === "ready" &&
        meta.provider === "mistral" &&
        meta.fallbackFrom === "gemini" &&
        callsTo("gemini") === 1 &&
        callsTo("groq") === 2 &&
        callsTo("mistral") === 1 &&
        calls.length === 4,
    });
  }

  /* ---- S5: all providers fail ---- */
  {
    baseEnv({});
    scripts.set("gemini", [{ kind: "status", status: 429, message: "Quota exceeded." }]);
    scripts.set("groq", [{ kind: "status", status: 429, message: "Rate limit exceeded." }]);
    scripts.set("mistral", [{ kind: "status", status: 429, message: "Rate limit exceeded." }]);
    const store = await freshStore();
    let err: unknown = null;
    try {
      await generateContentFromIdea({
        workspaceId: "s5",
        request: { idea: "Small batches keep releases boring.", title: "Batches", platforms: ["linkedin"] },
        backend: store,
      });
    } catch (e) {
      err = e;
    }
    const contents = await store.listContents("s5");
    const failed = contents.find((c) => c.status === "failed");
    const blob = `${(err as Error)?.message || ""} ${JSON.stringify((err as { providerTrace?: unknown })?.providerTrace || [])}`;
    record({
      id: "S5",
      title: "all providers fail -> clean bounded error",
      expected: "SERVICE_UNAVAILABLE, 3 attempts (quota: no same-provider retry), failed content, no secrets",
      actual: `${(err as Error)?.constructor?.name} attempts=${calls.length} failedContent=${Boolean(failed)} msg=${((err as Error)?.message || "").slice(0, 50)}`,
      pass:
        err instanceof LLMServiceUnavailableError &&
        calls.length === 3 &&
        Boolean(failed) &&
        !/test-.*-key/i.test(blob),
    });
    console.error = realConsoleError;
    console.error = (() => {}) as typeof console.error;
  }

  /* ---- S6: rewrite produces invalid output -> original stands, no loop ---- */
  {
    baseEnv({});
    const rewriteNeeding =
      "We ship **daily** with confidence — small batches — every single day — without exception — boring releases.\n\nSmall batches keep every release boring in the best way.\n\nKeep batches small and ship daily.";
    scripts.set("gemini", [
      { kind: "ok", text: envelope(rewriteNeeding) },
      { kind: "ok", text: JSON.stringify({ canonical: { title: "X" }, variants: [] }), isRewrite: true },
    ]);
    const store = await freshStore();
    const res = await generateContentFromIdea({
      workspaceId: "s6",
      request: { idea: "Small batches keep releases boring.", title: "Batches", platforms: ["linkedin"] },
      backend: store,
    });
    const liText = res.variants.linkedin?.text || "";
    record({
      id: "S6",
      title: "invalid rewrite rejected, original stands, no loop",
      expected: "ready with repaired original (no asterisks, no JSON), exactly 2 gemini calls",
      actual: `status=${res.content.status} calls=${callsTo("gemini")} hasJson=${liText.includes('"canonical"')} clean=${!liText.includes("*")}`,
      pass:
        res.content.status === "ready" &&
        Boolean(liText) &&
        !liText.includes('"canonical"') &&
        !liText.includes("*") &&
        callsTo("gemini") === 2 &&
        calls.length === 2,
    });
  }

  /* ---- S7: final validation blocks a rewritten draft ---- */
  {
    baseEnv({});
    const withBadUrl =
      "Read the full breakdown at https://example.com/eval-slices for **details**.\n\nSmall batches keep every release boring — in the best way — every single day — without exception.\n\nKeep batches small and ship daily.";
    const rewriteKeepsUrl =
      "Read the full breakdown at https://example.com/eval-slices for details.\n\nSmall batches keep every release boring — in the best way — every single day — without exception.\n\nKeep batches small and ship daily.";
    scripts.set("gemini", [
      { kind: "ok", text: envelope(withBadUrl) },
      { kind: "ok", text: rewriteKeepsUrl, isRewrite: true },
    ]);
    const store = await freshStore();
    const res = await generateContentFromIdea({
      workspaceId: "s7",
      request: { idea: "Small batches keep releases boring.", title: "Batches", platforms: ["linkedin"] },
      backend: store,
    });
    const meta = (res.content.metadata || {}) as Record<string, unknown>;
    const fv = meta.finalValidation as { blocked?: boolean; blockingCodes?: string[] } | undefined;
    record({
      id: "S7",
      title: "blocked rewrite -> needs-review, no publishable variant",
      expected: "needs-review, fabricated-url blocking, zero variants, bounded calls",
      actual: `status=${res.content.status} blocking=${JSON.stringify(fv?.blockingCodes)} variants=${Object.keys(res.variants).length} calls=${calls.length}`,
      pass:
        res.content.status === "needs-review" &&
        (fv?.blockingCodes || []).includes("fabricated-url") &&
        Object.keys(res.variants).length === 0 &&
        (await blockedActivity(store, "s7")) &&
        calls.length === 2,
    });
  }

  globalThis.fetch = realFetch;
  console.error = realConsoleError;
  clearInterval(keeper);
  restoreEnv(savedEnv);

  const failed = results.filter((r) => !r.pass);
  console.log("─".repeat(74));
  console.log(`  ${results.length - failed.length}/${results.length} fallback scenarios passed`);
  if (failed.length > 0) {
    console.log(`  FAILED: ${failed.map((f) => f.id).join(", ")}`);
    process.exit(1);
  }
}

void main().catch((err) => {
  console.error("fallback scenario suite crashed:", (err as Error)?.message);
  process.exit(1);
});
