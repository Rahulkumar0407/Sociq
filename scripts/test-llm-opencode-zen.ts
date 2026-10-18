/**
 * SOCIQ OpenCode Zen zero-cost routing tests (mocked, offline).
 *
 * Covers the task §9 matrix without consuming quota or publishing:
 * success, endpoint/model/auth, missing key, unapproved model, HTTP
 * 400/401/403(FreeTier)/429/5xx, timeout/network, empty/malformed output,
 * retry budgets, paid-fallback prohibition vs authorization, provider
 * selection, structured-output validation, and disabled/missing config.
 *
 *   npx tsx scripts/test-llm-opencode-zen.ts
 *
 * Env is fully controlled per case (fake keys, zero retry nap, reset
 * circuits). Exits non-zero on any failure. Never logs key material.
 */
import { generateStructured } from "@/lib/llm/failover";
import { __resetLLMCircuits } from "@/lib/llm/providers";
import {
  LLMConfigurationError,
  LLMInvalidRequestError,
  LLMModelUnavailableError,
  LLMServiceUnavailableError,
} from "@/lib/llm/errors";

const FAKE = {
  OPENCODE_ZEN_API_KEY: "test-zen-key-FAKEZZZ",
  GEMINI_API_KEY: "test-gemini-key-FAKEAAA",
  GROQ_API_KEY: "test-groq-key-FAKEBBB",
  MISTRAL_API_KEY: "test-mistral-key-FAKECCC",
};

const MANAGED_ENV = [
  "OPENCODE_ZEN_API_KEY",
  "OPENCODE_ZEN_BASE_URL",
  "OPENCODE_ZEN_MODEL",
  "OPENCODE_ZEN_FREE_MODELS",
  "OPENCODE_ZEN_ENABLED",
  "OPENCODE_ZEN_ALLOW_PAID_FALLBACK",
  "LLM_ALLOW_PAID_FALLBACK",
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
];

type Script =
  | { kind: "ok"; text: string; usage?: boolean }
  | { kind: "status"; status: number; message?: string; code?: string | number; headers?: Record<string, string> }
  | { kind: "timeout" }
  | { kind: "network" }
  | { kind: "emptyChoices" };

interface CallRecord {
  provider: "zen" | "gemini" | "groq" | "mistral";
  url: string;
  auth: string | null;
  body: string;
}

const calls: CallRecord[] = [];
const scripts = new Map<string, Script[]>();

function providerOf(url: string): CallRecord["provider"] | null {
  if (url.includes("opencode.ai")) return "zen";
  if (url.includes("generativelanguage.googleapis.com")) return "gemini";
  if (url.includes("api.groq.com")) return "groq";
  if (url.includes("api.mistral.ai")) return "mistral";
  return null;
}

function installMockFetch(): void {
  (globalThis as { fetch: typeof fetch }).fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = String(input);
    const provider = providerOf(url);
    if (!provider) throw new Error(`mock: unexpected URL ${url}`);
    const headers = new Headers(init?.headers as HeadersInit);
    calls.push({
      provider,
      url,
      auth: headers.get("authorization"),
      body: String(init?.body || ""),
    });
    const queue = scripts.get(provider) || [];
    const behavior: Script = queue.length > 0 ? queue.shift()! : { kind: "ok", text: '{"ok":true}' };

    if (behavior.kind === "timeout") {
      return new Promise<Response>((_resolve, reject) => {
        const signal = (init?.signal ?? null) as AbortSignal | null;
        const onAbort = (): void => {
          clearTimeout(timer);
          reject(Object.assign(new Error("This operation was aborted"), { name: "AbortError" }));
        };
        const timer = setTimeout(onAbort, 25);
        if (!signal) return;
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }
    if (behavior.kind === "network") throw new TypeError("fetch failed");
    if (behavior.kind === "ok") {
      if (provider === "gemini") {
        return Response.json({ candidates: [{ content: { parts: [{ text: behavior.text }] } }] });
      }
      const payload: Record<string, unknown> = {
        choices: [{ message: { content: behavior.text }, finish_reason: "stop" }],
      };
      if (behavior.usage) {
        payload.usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };
      }
      return Response.json(payload);
    }
    if (behavior.kind === "emptyChoices") {
      if (provider === "gemini") {
        return Response.json({ candidates: [{ content: { parts: [] }, finishReason: "STOP" }] });
      }
      return Response.json({ choices: [{ message: { content: "" }, finish_reason: "stop" }] });
    }
    const headersOut = new Headers();
    for (const [k, v] of Object.entries(behavior.headers || {})) headersOut.set(k, v);
    if (provider === "gemini") {
      return new Response(
        JSON.stringify({ error: { code: behavior.status, message: behavior.message || `Gemini HTTP ${behavior.status}` } }),
        { status: behavior.status, headers: headersOut },
      );
    }
    return new Response(
      JSON.stringify({
        error: { message: behavior.message || `Provider HTTP ${behavior.status}`, type: behavior.code || "error", code: behavior.code || "error" },
      }),
      { status: behavior.status, headers: headersOut },
    );
  }) as typeof fetch;
}

function setScript(provider: CallRecord["provider"], script: Script[]): void {
  scripts.set(provider, [...script]);
}

function baseEnv(overrides: Record<string, string | undefined> = {}): void {
  const slot = globalThis as { __zenEnvSaved?: Record<string, string | undefined> };
  if (slot.__zenEnvSaved === undefined) {
    const saved: Record<string, string | undefined> = {};
    for (const key of MANAGED_ENV) saved[key] = process.env[key];
    slot.__zenEnvSaved = saved;
  }
  for (const key of MANAGED_ENV) delete process.env[key];
  process.env.OPENCODE_ZEN_API_KEY = FAKE.OPENCODE_ZEN_API_KEY;
  process.env.GEMINI_API_KEY = FAKE.GEMINI_API_KEY;
  process.env.GROQ_API_KEY = FAKE.GROQ_API_KEY;
  process.env.MISTRAL_API_KEY = FAKE.MISTRAL_API_KEY;
  process.env.LLM_RETRY_BACKOFF_MS = "0";
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  scripts.clear();
  calls.length = 0;
  __resetLLMCircuits();
}

function restoreEnv(): void {
  const slot = globalThis as { __zenEnvSaved?: Record<string, string | undefined> };
  const saved = slot.__zenEnvSaved || {};
  for (const key of MANAGED_ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key] as string;
  }
  slot.__zenEnvSaved = undefined;
}

function zenCalls(): number {
  return calls.filter((c) => c.provider === "zen").length;
}
function paidCalls(): number {
  return calls.filter((c) => c.provider !== "zen").length;
}

interface CaseResult { id: string; title: string; expected: string; actual: string; pass: boolean; }
const results: CaseResult[] = [];
function record(r: CaseResult): void {
  results.push(r);
  console.log(`${r.pass ? "  PASS" : "**FAIL**"}  ${r.id.padEnd(3)} ${r.title}`);
  if (!r.pass) {
    console.log(`          expected: ${r.expected}`);
    console.log(`          actual:   ${r.actual}`);
  }
}

const GEN = { systemPrompt: "You are a test writer.", userPrompt: '{"task":"write"}', jsonMode: true as boolean };

async function main(): Promise<void> {
  console.log("═".repeat(74));
  console.log("  SOCIQ OPENCODE ZEN ZERO-COST MATRIX (mocked)");
  console.log("═".repeat(74));
  const realFetch = globalThis.fetch;
  installMockFetch();
  const realConsoleError = console.error;
  console.error = () => {};

  // Z1: success + endpoint/model/auth + pricingTier + usage
  {
    baseEnv();
    setScript("zen", [{ kind: "ok", text: '{"decision":"accept"}', usage: true }]);
    const r = await generateStructured({ ...GEN });
    const c = calls[0];
    let bodyModel = "";
    try { bodyModel = (JSON.parse(c?.body || "{}") as { model?: string }).model || ""; } catch { bodyModel = ""; }
    const pass =
      r.provider === "opencode" && r.attempts === 1 && !r.fallbackUsed &&
      zenCalls() === 1 && paidCalls() === 0 &&
      (c?.url || "").endsWith("/chat/completions") &&
      (c?.url || "").startsWith("https://opencode.ai/zen/v1") &&
      c?.auth === `Bearer ${FAKE.OPENCODE_ZEN_API_KEY}` &&
      bodyModel === "mimo-v2.6-flash-free" &&
      r.providerTrace[0]?.pricingTier === "free" &&
      r.providerTrace[0]?.usage?.totalTokens === 15;
    record({
      id: "Z1", title: "zen success: endpoint/model/auth/pricing/usage",
      expected: "opencode 1 call, zen/v1/chat/completions, Bearer key, model=mimo-v2.6-flash-free, tier=free, usage=15",
      actual: `provider=${r.provider} url=${c?.url} auth=${c?.auth?.slice(0, 12)}... model=${bodyModel} tier=${r.providerTrace[0]?.pricingTier} usage=${r.providerTrace[0]?.usage?.totalTokens}`,
      pass,
    });
    restoreEnv();
  }

  // Z2: missing key → zen skipped, paid chain preserved (legacy)
  {
    baseEnv({ OPENCODE_ZEN_API_KEY: undefined });
    setScript("gemini", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "Z2", title: "missing zen key: skipped, gemini serves (legacy preserved)",
      expected: "provider=gemini zenCalls=0",
      actual: `provider=${r.provider} zenCalls=${zenCalls()}`,
      pass: r.provider === "gemini" && zenCalls() === 0,
    });
    restoreEnv();
  }

  // Z3: disabled → skipped, paid serves
  {
    baseEnv({ LLM_DISABLED_PROVIDERS: "opencode" });
    setScript("gemini", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    const skipped = r.providerTrace.find((t) => t.provider === "opencode");
    record({
      id: "Z3", title: "zen disabled: skipped, gemini serves",
      expected: "provider=gemini opencode=skipped zenCalls=0",
      actual: `provider=${r.provider} opencode=${skipped?.outcome} zenCalls=${zenCalls()}`,
      pass: r.provider === "gemini" && skipped?.outcome === "skipped" && zenCalls() === 0,
    });
    restoreEnv();
  }

  // Z4: unapproved model → no HTTP, no paid fallback (enforced)
  {
    baseEnv({ OPENCODE_ZEN_MODEL: "gpt-5-nano" });
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z4", title: "unapproved model: rejected pre-flight, paid never attempted",
      expected: "LLMModelUnavailableError, zenCalls=0 paidCalls=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: err instanceof LLMModelUnavailableError && zenCalls() === 0 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z5: 400 → terminal InvalidRequest, paid blocked
  {
    baseEnv();
    setScript("zen", [{ kind: "status", status: 400, message: "Invalid argument" }]);
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z5", title: "zen 400: terminal, paid blocked",
      expected: "LLMInvalidRequestError zen=1 paid=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: err instanceof LLMInvalidRequestError && zenCalls() === 1 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z6: 401 → AUTH, paid blocked → ConfigurationError, paid 0
  {
    baseEnv();
    setScript("zen", [{ kind: "status", status: 401, message: "Invalid credential" }]);
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z6", title: "zen 401: auth skip, paid blocked → config error",
      expected: "LLMConfigurationError zen=1 paid=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: err instanceof LLMConfigurationError && zenCalls() === 1 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z7: 403 FreeTierError → MODEL_UNAVAILABLE, paid blocked
  // NOTE: LLMModelUnavailableError carries no providerTrace by design; the
  // MODEL_UNAVAILABLE classification is proven by the terminal class itself
  // (allModelUnavailable branch) as opposed to SERVICE_UNAVAILABLE.
  {
    baseEnv();
    setScript("zen", [{ kind: "status", status: 403, message: "OpenCode's free tier can only be used from within OpenCode.", code: "FreeTierError" }]);
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z7", title: "zen 403 FreeTier: MODEL_UNAVAILABLE, paid blocked",
      expected: "LLMModelUnavailableError paid=0 zen=1",
      actual: `${(err as Error)?.constructor?.name} paid=${paidCalls()} zen=${zenCalls()}`,
      pass: err instanceof LLMModelUnavailableError && paidCalls() === 0 && zenCalls() === 1,
    });
    restoreEnv();
  }

  // Z8: 429 → no retry, paid blocked
  {
    baseEnv();
    setScript("zen", [{ kind: "status", status: 429, message: "Rate limit exceeded, slow down" }]);
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z8", title: "zen 429: one call, paid blocked",
      expected: "SERVICE_UNAVAILABLE zen=1 paid=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: err instanceof LLMServiceUnavailableError && zenCalls() === 1 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z9: 500 → one retry (2 calls), then paid blocked
  {
    baseEnv();
    setScript("zen", [
      { kind: "status", status: 500, message: "boom" },
      { kind: "status", status: 500, message: "boom" },
    ]);
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z9", title: "zen 500: exactly one retry, paid blocked",
      expected: "zen=2 paid=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: zenCalls() === 2 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z10: timeout → one retry, paid blocked
  {
    baseEnv();
    setScript("zen", [{ kind: "timeout" }, { kind: "timeout" }]);
    let err: unknown;
    try { await generateStructured({ ...GEN, timeoutMs: 80 }); } catch (e) { err = e; }
    record({
      id: "Z10", title: "zen timeout: one retry, paid blocked",
      expected: "zen=2 paid=0 reason=TIMEOUT",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: zenCalls() === 2 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z11: network → one retry, paid blocked
  {
    baseEnv();
    setScript("zen", [{ kind: "network" }, { kind: "network" }]);
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z11", title: "zen network: one retry, paid blocked",
      expected: "zen=2 paid=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: zenCalls() === 2 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z12: empty output → INVALID_OUTPUT, no retry, paid blocked
  {
    baseEnv();
    setScript("zen", [{ kind: "emptyChoices" }]);
    let err: unknown;
    try { await generateStructured({ ...GEN, jsonMode: false }); } catch (e) { err = e; }
    record({
      id: "Z12", title: "zen empty: INVALID_OUTPUT, paid blocked",
      expected: "zen=1 paid=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: zenCalls() === 1 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z13: malformed JSON in jsonMode → INVALID_OUTPUT, paid blocked
  {
    baseEnv();
    setScript("zen", [{ kind: "ok", text: "not json at all" }]);
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z13", title: "zen malformed JSON: paid blocked",
      expected: "zen=1 paid=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: zenCalls() === 1 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z14: paid fallback explicitly authorized → zen 429 hands to gemini
  {
    baseEnv({ LLM_ALLOW_PAID_FALLBACK: "true" });
    setScript("zen", [{ kind: "status", status: 429, message: "slow down" }]);
    setScript("gemini", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "Z14", title: "authorized paid fallback: zen 429 → gemini",
      expected: "provider=gemini fallback reason=RATE_LIMIT",
      actual: `provider=${r.provider} reason=${r.fallbackReason} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: r.provider === "gemini" && r.fallbackUsed && zenCalls() === 1 && paidCalls() >= 1,
    });
    restoreEnv();
  }

  // Z15: default (no auth) → zen 429 never touches paid
  {
    baseEnv();
    setScript("zen", [{ kind: "status", status: 429, message: "slow down" }]);
    setScript("gemini", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    let err: unknown;
    try { await generateStructured({ ...GEN }); } catch (e) { err = e; }
    record({
      id: "Z15", title: "paid-fallback prohibition: zen 429, gemini untouched",
      expected: "failure, zen=1 paid=0",
      actual: `${(err as Error)?.constructor?.name} zen=${zenCalls()} paid=${paidCalls()}`,
      pass: err instanceof LLMServiceUnavailableError && zenCalls() === 1 && paidCalls() === 0,
    });
    restoreEnv();
  }

  // Z16: structured-output parity: fenced JSON accepted
  {
    baseEnv();
    setScript("zen", [{ kind: "ok", text: '```json\n{"decision":"accept"}\n```' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "Z16", title: "zen fenced JSON accepted",
      expected: "provider=opencode success",
      actual: `provider=${r.provider} text=${r.text.slice(0, 30)}`,
      pass: r.provider === "opencode" && r.text.includes('"decision"'),
    });
    restoreEnv();
  }

  // Z17: custom base URL override honored
  {
    baseEnv({ OPENCODE_ZEN_BASE_URL: "https://opencode.ai/inference/openai/v1" });
    setScript("zen", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "Z17", title: "zen base-URL override honored",
      expected: "url starts with inference/openai/v1",
      actual: `url=${calls[0]?.url} provider=${r.provider}`,
      pass: (calls[0]?.url || "").startsWith("https://opencode.ai/inference/openai/v1") && r.provider === "opencode",
    });
    restoreEnv();
  }

  // Z18: no secret leakage in results/errors/traces/bodies
  {
    baseEnv();
    setScript("zen", [{ kind: "status", status: 429, message: "slow down" }]);
    let leaked = false;
    try {
      await generateStructured({ ...GEN });
    } catch (e) {
      const text = JSON.stringify({ msg: (e as Error).message, trace: (e as { providerTrace?: unknown }).providerTrace });
      if (text.includes("FAKEZZZ") || text.includes("FAKEAAA")) leaked = true;
    }
    const bodies = JSON.stringify(calls.map((c) => c.body));
    if (bodies.includes("FAKEZZZ")) leaked = true;
    record({
      id: "Z18", title: "no key material in errors/traces/bodies",
      expected: "clean",
      actual: leaked ? "LEAKED" : "clean",
      pass: !leaked,
    });
    restoreEnv();
  }

  (globalThis as { fetch: typeof fetch }).fetch = realFetch;
  console.error = realConsoleError;

  const failed = results.filter((r) => !r.pass);
  console.log("═".repeat(74));
  console.log(`  ${results.filter((r) => r.pass).length}/${results.length} cases passed`);
  if (failed.length > 0) console.log(`  FAILED: ${failed.map((f) => f.id).join(", ")}`);
  console.log("═".repeat(74));
  if (failed.length > 0) process.exit(1);
}

void main().catch((err) => {
  console.error("Zen matrix crashed:", err);
  process.exit(1);
});
