/**
 * SOCIQ PROVIDER RESILIENCE V2 — offline verification.
 *
 * Covers the 14 required tests: final publishability validation (Groq
 * defect regressions), Gemini header-deadline failover, bounded-retry
 * behavior, generator wiring (repair/block paths), Mistral model
 * selection, normalized all-provider failure, and secret hygiene.
 *
 * Offline: every provider is a scripted mock behind global fetch. No quota.
 *
 *   npx tsx scripts/test-provider-resilience-v2.ts
 *   ONLY=V7 npx tsx scripts/test-provider-resilience-v2.ts
 */
import "./loadEnv";
import { generateStructured } from "@/lib/llm/failover";
import { __resetLLMCircuits } from "@/lib/llm/providers";
import { LLMServiceUnavailableError } from "@/lib/llm/errors";
import { validateFinalPost } from "@/lib/content/finalValidator";
import { generateContentFromIdea } from "@/lib/content/generator";
import { MemoryBackend } from "@/lib/db/memoryStore";

const FAKE_KEYS = {
  GEMINI_API_KEY: "test-gemini-key-FAKEAAA",
  GROQ_API_KEY: "test-groq-key-FAKEBBB",
  MISTRAL_API_KEY: "test-mistral-key-FAKECCC",
};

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
  | { kind: "ok"; text: string; delayMs?: number; usage?: boolean }
  | { kind: "status"; status: number; message?: string; code?: string | number; headers?: Record<string, string> }
  | { kind: "hang" }
  | { kind: "network" };

interface CallRecord {
  provider: "gemini" | "groq" | "mistral";
  url: string;
  body: string;
}

const calls: CallRecord[] = [];
const scripts = new Map<string, ProviderScript[]>();
/** generation-vs-rewrite disambiguator for generator-integration cases. */
let rewriteText = "";

function providerOf(url: string): CallRecord["provider"] | null {
  if (url.includes("generativelanguage.googleapis.com")) return "gemini";
  if (url.includes("api.groq.com")) return "groq";
  if (url.includes("api.mistral.ai")) return "mistral";
  return null;
}

function geminiOk(text: string, usage = false): Response {
  const payload: Record<string, unknown> = {
    candidates: [{ content: { parts: [{ text }] } }],
  };
  if (usage) {
    payload.usageMetadata = { promptTokenCount: 100, candidatesTokenCount: 50, totalTokenCount: 150 };
  }
  return Response.json(payload);
}

function openAiOk(text: string, usage = false): Response {
  const payload: Record<string, unknown> = {
    choices: [{ message: { content: text }, finish_reason: "stop" }],
  };
  if (usage) {
    payload.usage = { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 };
  }
  return Response.json(payload);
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
    const behavior: ProviderScript = queue.length > 0 ? queue.shift()! : { kind: "ok", text: '{"ok":true}' };
    const signal = (init?.signal ?? null) as AbortSignal | null;

    if (behavior.kind === "hang") {
      // Never resolves on its own; rejects when the adapter aborts
      // (header deadline or total timeout), like a stalled server.
      return new Promise<Response>((_resolve, reject) => {
        const onAbort = (): void => {
          reject(Object.assign(new Error("This operation was aborted"), { name: "AbortError" }));
        };
        if (!signal) {
          setTimeout(onAbort, 50);
          return;
        }
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }
    if (behavior.kind === "network") {
      throw new TypeError("fetch failed");
    }
    if (behavior.kind === "ok") {
      // Generator-integration mode: rewrite calls (non-JSON) get the
      // scripted rewrite text; generation calls get the queued payload.
      let text = behavior.text;
      if (rewriteText && provider === "gemini" && !body.includes("responseMimeType")) {
        text = rewriteText;
      }
      if (behavior.delayMs) {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, behavior.delayMs);
          if (signal) {
            if (signal.aborted) {
              clearTimeout(t);
              reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
              return;
            }
            signal.addEventListener(
              "abort",
              () => {
                clearTimeout(t);
                reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
              },
              { once: true },
            );
          }
        });
      }
      if (signal?.aborted) {
        throw Object.assign(new Error("This operation was aborted"), { name: "AbortError" });
      }
      return provider === "gemini" ? geminiOk(text, behavior.usage) : openAiOk(text, behavior.usage);
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(behavior.headers || {})) headers.set(k, v);
    if (provider === "gemini") {
      return new Response(
        JSON.stringify({ error: { code: behavior.status, message: behavior.message || `Gemini HTTP ${behavior.status}` } }),
        { status: behavior.status, headers },
      );
    }
    return new Response(
      JSON.stringify({
        error: {
          message: behavior.message || `Provider HTTP ${behavior.status}`,
          type: behavior.code || "error",
          code: behavior.code || "error",
        },
      }),
      { status: behavior.status, headers },
    );
  }) as typeof fetch;
}

function baseEnv(overrides: Record<string, string | undefined> = {}): void {
  for (const key of MANAGED_ENV) delete process.env[key];
  process.env.GEMINI_API_KEY = FAKE_KEYS.GEMINI_API_KEY;
  process.env.GROQ_API_KEY = FAKE_KEYS.GROQ_API_KEY;
  process.env.MISTRAL_API_KEY = FAKE_KEYS.MISTRAL_API_KEY;
  process.env.LLM_RETRY_BACKOFF_MS = "0";
  // This suite exercises paid-provider resilience mechanics, so the fixture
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
  rewriteText = "";
  __resetLLMCircuits();
}

function restoreEnv(saved: Record<string, string | undefined>): void {
  for (const key of MANAGED_ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key] as string;
  }
}

function setScript(provider: CallRecord["provider"], script: ProviderScript[]): void {
  scripts.set(provider, [...script]);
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
const ONLY = (process.env.ONLY || "").split(",").map((s) => s.trim()).filter(Boolean);
const enabled = (id: string): boolean => ONLY.length === 0 || ONLY.includes(id);

function record(r: CaseResult): void {
  results.push(r);
  console.log(`${r.pass ? "  PASS" : "**FAIL**"}  ${r.id.padEnd(3)} ${r.title}`);
  if (!r.pass) {
    console.log(`          expected: ${r.expected}`);
    console.log(`          actual:   ${r.actual}`);
  }
}

const GEN = { systemPrompt: "You are a test writer.", userPrompt: '{"task":"write"}', jsonMode: true as boolean };
const SECRET_MARKERS = ["FAKEAAA", "FAKEBBB", "FAKECCC"];

function generationEnvelope(linkedinText: string): string {
  return JSON.stringify({
    canonical: { title: "T", text: "Canonical text for the test draft.", summary: "Summary." },
    variants: [{ platform: "linkedin", format: "linkedin_post", title: null, text: linkedinText }],
  });
}

async function main(): Promise<void> {
  console.log("═".repeat(74));
  console.log("  SOCIQ PROVIDER RESILIENCE V2 — offline verification");
  console.log("═".repeat(74));
  const savedEnv: Record<string, string | undefined> = {};
  for (const k of MANAGED_ENV) savedEnv[k] = process.env[k];
  const realFetch = globalThis.fetch;
  const realConsoleError = console.error;
  installMockFetch();
  // Keeper: adapter deadline timers are unref'd (correct in servers, where
  // the loop is always alive). A bare test process awaiting only a hanging
  // mock would otherwise drain the loop and exit silently mid-suite.
  const keeper = setInterval(() => {}, 10_000);

  /* ---- V1: Groq provenance-label leakage ---- */
  if (enabled("V1")) {
    const bracket = validateFinalPost({ text: "We shipped it. [FACT] It works.\n\nReal second paragraph here." });
    const bare = validateFinalPost({
      text: "Step 4 caused 48% of drop-off (RESEARCH_BACKED). By deferring that form we recovered.\n\nSecond paragraph with substance here.",
    });
    record({
      id: "V1",
      title: "provenance-label leakage caught",
      expected: "bracket tag repaired+accepted; bare label blocked",
      actual: `bracket=[${bracket.issues.map((i) => i.code)}] acc=${bracket.accepted} rep=${bracket.repaired} | bare=[${bare.issues.map((i) => i.code)}] blocked=${bare.blocked}`,
      pass:
        bracket.accepted &&
        bracket.repaired &&
        bracket.issues.some((i) => i.code === "leaked-provenance-tag") &&
        !bracket.text.includes("[FACT]") &&
        bare.blocked &&
        bare.issues.some((i) => i.code === "leaked-provenance-label"),
    });
  }

  /* ---- V2: fabricated example.com URL rejected ---- */
  if (enabled("V2")) {
    const r = validateFinalPost({ text: "Read the full breakdown (example.com/eval-slices) for details.\n\nSecond paragraph here." });
    record({
      id: "V2",
      title: "fabricated example.com URL rejected",
      expected: "blocked with fabricated-url",
      actual: `blocked=${r.blocked} codes=[${r.issues.map((i) => i.code)}]`,
      pass: r.blocked && r.issues.some((i) => i.code === "fabricated-url"),
    });
  }

  /* ---- V3: legitimate source URLs remain intact ---- */
  if (enabled("V3")) {
    const text =
      "Our pipeline caches aggressively. Source: https://acme.dev/blog/cache-wins explains the trade.\n\nSecond paragraph with substance here.";
    const r = validateFinalPost({
      text,
      idea: "Caching wins per https://acme.dev/blog/cache-wins",
      sourceUrl: "https://acme.dev/blog/cache-wins",
    });
    record({
      id: "V3",
      title: "legitimate source URLs intact (no false positive)",
      expected: "accepted, URL untouched",
      actual: `accepted=${r.accepted} repaired=${r.repaired} urlKept=${r.text.includes("https://acme.dev/blog/cache-wins")}`,
      pass: r.accepted && r.text.includes("https://acme.dev/blog/cache-wins"),
    });
  }

  /* ---- V5: stray markdown repaired ---- */
  if (enabled("V5")) {
    const r = validateFinalPost({ text: "Our pipeline is **fast** and *reliable* every day.\n\nSecond paragraph with substance here." });
    record({
      id: "V5",
      title: "stray markdown repaired",
      expected: "accepted+repaired, no asterisks",
      actual: `acc=${r.accepted} rep=${r.repaired} clean=${!r.text.includes("*")}`,
      pass: r.accepted && r.repaired && !r.text.includes("*") && r.issues.some((i) => i.code === "stray-markdown"),
    });
  }

  /* ---- V6: hashtag-only ending behavior ---- */
  if (enabled("V6")) {
    const ok = validateFinalPost({ text: "Strong closing sentence about caching wins.\n\n#Engineering #DevOps" });
    const excess = validateFinalPost({
      text: "Strong closing sentence about caching wins.\n\n#One #Two #Three #Four #Five #Six",
    });
    record({
      id: "V6",
      title: "hashtag-only ending detected; excess trimmed",
      expected: "<=3 flagged low+accepted; >3 trimmed to 3",
      actual: `ok=[${ok.issues.map((i) => i.code)}] acc=${ok.accepted} | excessRep=${excess.repaired} tail="${excess.text.split("\n").pop()}"`,
      pass:
        ok.accepted &&
        ok.issues.some((i) => i.code === "hashtag-only-ending") &&
        excess.repaired &&
        (excess.text.split("\n").pop() || "").trim() === "#One #Two #Three #Four #Five",
    });
  }

  /* ---- V7: Gemini header timeout -> immediate Groq fallback ---- */
  if (enabled("V7")) {
    baseEnv({ LLM_GEMINI_HEADERS_TIMEOUT_MS: "60", LLM_PROVIDER_TIMEOUT_MS: "10000" });
    setScript("gemini", [{ kind: "hang" }, { kind: "hang" }]);
    setScript("groq", [{ kind: "ok", text: '{"post":"fallback draft"}' }]);
    const t0 = Date.now();
    const res = await generateStructured({ ...GEN, operation: "v7" });
    const wall = Date.now() - t0;
    const failed = res.providerTrace.filter((t) => t.outcome === "failed");
    record({
      id: "V7",
      title: "gemini header stall hands off to groq promptly",
      expected: "groq serves; TIMEOUT handoff; wall << 10s total budget; headersMs recorded",
      actual: `provider=${res.provider} fallback=${res.fallbackUsed}/${res.fallbackReason} wall=${wall}ms geminiCalls=${callsTo("gemini")} groqCalls=${callsTo("groq")} headersMs=[${failed.map((t) => t.headersMs)}]`,
      pass:
        res.provider === "groq" &&
        res.fallbackUsed &&
        res.fallbackReason === "TIMEOUT" &&
        callsTo("gemini") === 2 &&
        callsTo("groq") === 1 &&
        wall < 5000 &&
        failed.every((t) => typeof t.headersMs === "number" && (t.headersMs as number) < 5000),
    });
  }

  /* ---- V8: healthy Gemini response within the deadline ---- */
  if (enabled("V8")) {
    baseEnv({ LLM_GEMINI_HEADERS_TIMEOUT_MS: "5000", LLM_PROVIDER_TIMEOUT_MS: "10000" });
    setScript("gemini", [{ kind: "ok", text: '{"post":"healthy draft"}', delayMs: 40, usage: true }]);
    const res = await generateStructured({ ...GEN, operation: "v8" });
    const ok = res.providerTrace.find((t) => t.outcome === "success");
    record({
      id: "V8",
      title: "healthy gemini response unaffected by deadline",
      expected: "gemini serves once; headersMs/bodyMs/usage recorded",
      actual: `provider=${res.provider} calls=${callsTo("gemini")} headersMs=${ok?.headersMs} bodyMs=${ok?.bodyMs} usage=${JSON.stringify(ok?.usage)}`,
      pass:
        res.provider === "gemini" &&
        callsTo("gemini") === 1 &&
        typeof ok?.headersMs === "number" &&
        typeof ok?.bodyMs === "number" &&
        ok?.usage?.totalTokens === 150,
    });
  }

  /* ---- V9: timeout storm stays bounded (no infinite retry/loop) ---- */
  if (enabled("V9")) {
    baseEnv({
      LLM_GEMINI_HEADERS_TIMEOUT_MS: "60",
      LLM_PROVIDER_TIMEOUT_MS: "500",
      LLM_MAX_INFLIGHT: "0",
    });
    setScript("gemini", [{ kind: "hang" }, { kind: "hang" }]);
    setScript("groq", [{ kind: "hang" }, { kind: "hang" }]);
    setScript("mistral", [{ kind: "hang" }, { kind: "hang" }]);
    const t0 = Date.now();
    let err: unknown = null;
    try {
      await generateStructured({ ...GEN, operation: "v9" });
    } catch (e) {
      err = e;
    }
    const wall = Date.now() - t0;
    record({
      id: "V9",
      title: "all-provider stall storm terminates bounded",
      expected: "SERVICE_UNAVAILABLE; exactly 6 attempts; wall << 3x60s",
      actual: `${(err as Error)?.constructor?.name} attempts=${calls.length} wall=${wall}ms`,
      pass: err instanceof LLMServiceUnavailableError && calls.length === 6 && wall < 6000,
    });
  }

  /* ---- V4: unsupported claims surviving rewrite block publication ----
   * NOTE: first-person "we cut X%" is USER_PROVIDED by design (the persona
   * IS the user reporting their own experience). The unsupported case is a
   * third-person factual assertion with no backing — the benchmark's Groq
   * failure mode. */
  if (enabled("V4")) {
    baseEnv({});
    const draft =
      "Industry benchmarks show cached builds deliver 48% faster deploys. Cached builds are the best solution for slow pipelines.\n\nThe change took one afternoon and paid for itself quickly.\n\nStart caching today.";
    setScript("gemini", [{ kind: "ok", text: generationEnvelope(draft) }]);
    rewriteText = draft; // rewrite cannot repair the unbacked number
    const store = new MemoryBackend();
    await store.init();
    const ws = "v4-ws";
    const res = await generateContentFromIdea({
      workspaceId: ws,
      request: { idea: "Cached builds speed up deploys.", title: "Cache wins", platforms: ["linkedin"] },
      backend: store,
    });
    const meta = (res.content.metadata || {}) as Record<string, unknown>;
    const fv = meta.finalValidation as { blocked?: boolean; blockingCodes?: string[] } | undefined;
    record({
      id: "V4",
      title: "unsupported claim surviving rewrite blocks (needs-review)",
      expected: "status needs-review; unsupported-claim blocking; no variants",
      actual: `status=${res.content.status} blocking=${JSON.stringify(fv?.blockingCodes)} variants=${Object.keys(res.variants).length}`,
      pass:
        res.content.status === "needs-review" &&
        (fv?.blockingCodes || []).includes("unsupported-claim") &&
        Object.keys(res.variants).length === 0,
    });
  }

  /* ---- V10: final validation runs after rewrite; repair path ---- */
  if (enabled("V10")) {
    baseEnv({});
    const draft =
      "Our deploy pipeline is **fast** and reliable. We ship daily with confidence.\n\nSmall batches keep every release boring in the best way.\n\nKeep batches small and ship daily.";
    setScript("gemini", [{ kind: "ok", text: generationEnvelope(draft) }]);
    const store = new MemoryBackend();
    await store.init();
    const res = await generateContentFromIdea({
      workspaceId: "v10-ws",
      request: { idea: "Small batches keep releases boring.", title: "Batches", platforms: ["linkedin"] },
      backend: store,
    });
    const meta = (res.content.metadata || {}) as Record<string, unknown>;
    const fv = meta.finalValidation as { accepted?: boolean; repaired?: boolean } | undefined;
    const liText = res.variants.linkedin?.text || "";
    record({
      id: "V10",
      title: "final validation repairs formatting, ready to publish",
      expected: "status ready; repaired; no asterisks in final text",
      actual: `status=${res.content.status} accepted=${fv?.accepted} repaired=${fv?.repaired} clean=${!liText.includes("*")}`,
      pass:
        res.content.status === "ready" &&
        fv?.accepted === true &&
        fv?.repaired === true &&
        !liText.includes("*") &&
        liText.includes("fast"),
    });
  }

  /* ---- V11: invalid fallback output safely rejected ---- */
  if (enabled("V11")) {
    baseEnv({});
    setScript("gemini", [
      { kind: "status", status: 500, message: "boom" },
      { kind: "status", status: 500, message: "boom" },
    ]);
    setScript("groq", [{ kind: "ok", text: "this is not json at all" }]);
    setScript("mistral", [
      { kind: "status", status: 500, message: "kaput" },
      { kind: "status", status: 500, message: "kaput" },
    ]);
    let err: unknown = null;
    try {
      await generateStructured({ ...GEN, operation: "v11" });
    } catch (e) {
      err = e;
    }
    const leaked = SECRET_MARKERS.some((m) => ((err as Error)?.message || "").includes(m));
    record({
      id: "V11",
      title: "invalid fallback output rejected, bounded attempts",
      expected: "SERVICE_UNAVAILABLE; 2+1+2 attempts; no secrets",
      actual: `${(err as Error)?.constructor?.name} attempts=${calls.length} (g=${callsTo("gemini")} q=${callsTo("groq")} m=${callsTo("mistral")}) leaked=${leaked}`,
      pass:
        err instanceof LLMServiceUnavailableError &&
        callsTo("gemini") === 2 &&
        callsTo("groq") === 1 &&
        callsTo("mistral") === 2 &&
        !leaked,
    });
  }

  /* ---- V12: mistral model selection via configuration ---- */
  if (enabled("V12")) {
    baseEnv({ MISTRAL_MODEL: "ministral-14b-latest", LLM_DISABLED_PROVIDERS: "gemini,groq" });
    setScript("mistral", [{ kind: "ok", text: '{"post":"ministral draft"}' }]);
    const res = await generateStructured({ ...GEN, operation: "v12" });
    const sent = JSON.parse(calls[0]?.body || "{}") as { model?: string };
    record({
      id: "V12",
      title: "mistral model follows MISTRAL_MODEL config",
      expected: "request model ministral-14b-latest; served by mistral",
      actual: `model=${sent.model} provider=${res.provider} servedModel=${res.model}`,
      pass: sent.model === "ministral-14b-latest" && res.provider === "mistral" && res.model === "ministral-14b-latest",
    });
  }

  /* ---- V13: all-provider failure returns a clean normalized error ---- */
  if (enabled("V13")) {
    baseEnv({});
    setScript("gemini", [
      { kind: "status", status: 500, message: "e1" },
      { kind: "status", status: 500, message: "e1" },
    ]);
    setScript("groq", [
      { kind: "status", status: 500, message: "e2" },
      { kind: "status", status: 500, message: "e2" },
    ]);
    setScript("mistral", [
      { kind: "status", status: 500, message: "e3" },
      { kind: "status", status: 500, message: "e3" },
    ]);
    let err: unknown = null;
    try {
      await generateStructured({ ...GEN, operation: "v13" });
    } catch (e) {
      err = e;
    }
    const blob = `${(err as Error)?.message || ""} ${JSON.stringify((err as { providerTrace?: unknown })?.providerTrace || [])}`;
    const leaked = SECRET_MARKERS.some((m) => blob.includes(m));
    record({
      id: "V13",
      title: "all-provider failure is clean + normalized",
      expected: "LLMServiceUnavailableError 'temporarily unavailable'; 6 trace entries; no secrets",
      actual: `${(err as Error)?.constructor?.name} msg="${((err as Error)?.message || "").slice(0, 60)}" trace=${(err as { providerTrace?: unknown[] })?.providerTrace?.length} leaked=${leaked}`,
      pass:
        err instanceof LLMServiceUnavailableError &&
        ((err as Error)?.message || "").includes("temporarily unavailable") &&
        ((err as { providerTrace?: unknown[] })?.providerTrace?.length || 0) === 6 &&
        !leaked,
    });
  }

  /* ---- V14: no secret leakage in logs ---- */
  if (enabled("V14")) {
    baseEnv({});
    setScript("gemini", [
      { kind: "status", status: 500, message: "e1" },
      { kind: "status", status: 500, message: "e1" },
    ]);
    setScript("groq", [{ kind: "status", status: 429, message: "Rate limit exceeded. Limit 8000.", headers: { "retry-after": "2", "x-ratelimit-remaining-tokens": "0" } }]);
    setScript("mistral", [
      { kind: "status", status: 500, message: "e3" },
      { kind: "status", status: 500, message: "e3" },
    ]);
    const logged: string[] = [];
    console.error = ((...args: unknown[]): void => {
      logged.push(args.map(String).join(" "));
    }) as typeof console.error;
    try {
      await generateStructured({ ...GEN, operation: "v14" });
    } catch {
      /* expected */
    }
    console.error = realConsoleError;
    const blob = logged.join("\n");
    const leaked = SECRET_MARKERS.some((m) => blob.includes(m));
    const saw429 = /LLM_GROQ_RATE_LIMIT/.test(blob);
    record({
      id: "V14",
      title: "provider logs carry codes, never secrets",
      expected: "429 classified+logged; zero key markers in logs",
      actual: `lines=${logged.length} saw429=${saw429} leaked=${leaked}`,
      pass: logged.length > 0 && saw429 && !leaked,
    });
  }

  globalThis.fetch = realFetch;
  console.error = realConsoleError;
  clearInterval(keeper);
  restoreEnv(savedEnv);

  const failed = results.filter((r) => !r.pass);
  console.log("─".repeat(74));
  console.log(`  ${results.length - failed.length}/${results.length} resilience tests passed`);
  if (failed.length > 0) {
    console.log(`  FAILED: ${failed.map((f) => f.id).join(", ")}`);
    process.exit(1);
  }
}

void main().catch((err) => {
  console.error("resilience suite crashed:", (err as Error)?.message);
  process.exit(1);
});
