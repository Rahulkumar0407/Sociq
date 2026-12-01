/**
 * SOCIQ LLM FAILOVER MATRIX (§19–§20).
 *
 * Offline harness: every provider is a scripted mock behind global fetch,
 * so the full fallback state machine (429/quota/5xx/timeout/auth/malformed
 * JSON/circuit/disabled/order) is exercised without consuming API quota.
 *
 *   npx tsx scripts/test-llm-failover.ts          # full matrix
 *   ONLY=B,C npx tsx scripts/test-llm-failover.ts  # subset
 *
 * Env is fully controlled per case (fake keys, zero retry nap, reset
 * circuits), so ambient .env.local keys can neither help nor interfere.
 * Exits non-zero on any failure.
 */
import { generateStructured } from "@/lib/llm/failover";
import { __resetLLMCircuits } from "@/lib/llm/providers";
import {
  LLMConfigurationError,
  LLMInvalidRequestError,
  LLMServiceUnavailableError,
  LLMUnavailableError,
} from "@/lib/llm/errors";
import { runQualityGate } from "@/lib/content/qualityGate";

const FAKE_KEYS = {
  GEMINI_API_KEY: "test-gemini-key-FAKEAAA",
  GROQ_API_KEY: "test-groq-key-FAKEBBB",
  MISTRAL_API_KEY: "test-mistral-key-FAKECCC",
};

const MANAGED_ENV = [
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "MISTRAL_API_KEY",
  "LLM_ALLOW_PAID_PRIMARY",
  "LLM_ALLOW_PAID_FALLBACK",
  "GEMINI_MODEL",
  "GROQ_MODEL",
  "MISTRAL_MODEL",
  "LLM_PROVIDER_ORDER",
  "LLM_DISABLED_PROVIDERS",
  "LLM_RETRY_BACKOFF_MS",
  "LLM_PROVIDER_TIMEOUT_MS",
];

type ProviderScript =
  | { kind: "ok"; text: string }
  | { kind: "status"; status: number; message?: string; code?: string | number; headers?: Record<string, string> }
  | { kind: "timeout" }
  | { kind: "network" };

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

function installMockFetch(): void {
  (globalThis as { fetch: typeof fetch }).fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = String(input);
    const provider = providerOf(url);
    if (!provider) throw new Error(`mock: unexpected URL ${url}`);
    calls.push({ provider, url, body: String(init?.body || "") });
    const queue = scripts.get(provider) || [];
    const behavior: ProviderScript = queue.length > 0 ? queue.shift()! : { kind: "ok", text: '{"ok":true}' };

    if (behavior.kind === "timeout") {
      // Simulate the abort firing. The mock holds no I/O handle, and
      // AbortSignal.timeout() alone does not keep the Node event loop alive
      // (verified: a bare timeout lets the process exit silently), so the
      // mock arms its own short timer AND honors the real signal — whichever
      // fires first rejects with AbortError, exactly what the adapters map
      // to TIMEOUT.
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
    if (behavior.kind === "network") {
      throw new TypeError("fetch failed");
    }
    if (behavior.kind === "ok") {
      if (provider === "gemini") {
        return Response.json({ candidates: [{ content: { parts: [{ text: behavior.text }] } }] });
      }
      return Response.json({
        choices: [{ message: { content: behavior.text }, finish_reason: "stop" }],
      });
    }
    // Error status.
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

function setScript(provider: CallRecord["provider"], script: ProviderScript[]): void {
  scripts.set(provider, [...script]);
}

function withEnv(vars: Record<string, string | undefined>, fn: () => void): void {
  for (const key of Object.keys(vars)) {
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key] as string;
  }
  fn();
}

function baseEnv(overrides: Record<string, string | undefined> = {}): void {
  const slot = globalThis as { __llmEnvSaved?: Record<string, string | undefined> };
  // Save once per case: G/K/P re-enter baseEnv mid-case and must not clobber
  // the ambient snapshot (or fake test keys would leak outward on restore).
  if (slot.__llmEnvSaved === undefined) {
    const saved: Record<string, string | undefined> = {};
    for (const key of MANAGED_ENV) saved[key] = process.env[key];
    slot.__llmEnvSaved = saved;
  }
  for (const key of MANAGED_ENV) delete process.env[key];
  process.env.GEMINI_API_KEY = FAKE_KEYS.GEMINI_API_KEY;
  process.env.GROQ_API_KEY = FAKE_KEYS.GROQ_API_KEY;
  process.env.MISTRAL_API_KEY = FAKE_KEYS.MISTRAL_API_KEY;
  process.env.LLM_RETRY_BACKOFF_MS = "0";
  // This matrix exercises paid-provider mechanics (Gemini/Groq/Mistral), so the
  // fixture explicitly authorizes the paid primary and paid failover paths it
  // asserts on. The production DEFAULT remains denied; a case may still opt out
  // by passing these as overrides.
  process.env.LLM_ALLOW_PAID_PRIMARY = "true";
  process.env.LLM_ALLOW_PAID_FALLBACK = "true";
  withEnv(overrides, () => {});
  scripts.clear();
  calls.length = 0;
  __resetLLMCircuits();
}

function restoreEnv(): void {
  const slot = globalThis as { __llmEnvSaved?: Record<string, string | undefined> };
  const saved = slot.__llmEnvSaved || {};
  for (const key of MANAGED_ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key] as string;
  }
  slot.__llmEnvSaved = undefined;
}

function callsTo(provider: CallRecord["provider"]): number {
  return calls.filter((c) => c.provider === provider).length;
}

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
const consoleErrors: string[] = [];
// Captured before main() swaps console.error for the assertion recorder, so a
// crash still prints its reason instead of exiting silently.
const MODULE_CONSOLE_ERROR = console.error;

async function main(): Promise<void> {
  console.log("═".repeat(74));
  console.log("  SOCIQ LLM FAILOVER MATRIX (§19-§20)");
  console.log("═".repeat(74));
  const realFetch = globalThis.fetch;
  const realConsoleError = console.error;
  installMockFetch();
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args.map(String).join(" "));
  };

  /* ── A. Gemini success: one call, no fallback ─────────────────── */
  if (enabled("A")) {
    baseEnv();
    setScript("gemini", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "A", title: "Gemini success: single call, no fallback",
      expected: "provider=gemini attempts=1 fallback=false",
      actual: `provider=${r.provider} attempts=${r.attempts} fallback=${r.fallbackUsed} calls g/q/m=${callsTo("gemini")}/${callsTo("groq")}/${callsTo("mistral")}`,
      pass: r.provider === "gemini" && r.attempts === 1 && !r.fallbackUsed && callsTo("groq") === 0 && callsTo("mistral") === 0,
    });
    restoreEnv();
  }

  /* ── B. Gemini 429 → Groq, no 3× retry ────────────────────────── */
  if (enabled("B")) {
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 429, message: "Rate limit exceeded, slow down" }]);
    setScript("groq", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "B", title: "Gemini 429 → Groq success, exactly one Gemini call",
      expected: "provider=groq from=gemini reason=RATE_LIMIT geminiCalls=1",
      actual: `provider=${r.provider} from=${r.fallbackFrom} reason=${r.fallbackReason} geminiCalls=${callsTo("gemini")}`,
      pass: r.provider === "groq" && r.fallbackUsed && r.fallbackFrom === "gemini" && r.fallbackReason === "RATE_LIMIT" && callsTo("gemini") === 1,
    });
    restoreEnv();
  }

  /* ── C. Gemini quota → Groq ───────────────────────────────────── */
  if (enabled("C")) {
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 429, message: "Quota exceeded for quota metric" }]);
    setScript("groq", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    const code = r.providerTrace.find((t) => t.provider === "gemini")?.errorCode;
    record({
      id: "C", title: "Gemini quota exhaustion → Groq with QUOTA_EXHAUSTED",
      expected: "reason=QUOTA_EXHAUSTED code=LLM_GEMINI_QUOTA_EXHAUSTED",
      actual: `reason=${r.fallbackReason} code=${code} provider=${r.provider}`,
      pass: r.provider === "groq" && r.fallbackReason === "QUOTA_EXHAUSTED" && code === "LLM_GEMINI_QUOTA_EXHAUSTED",
    });
    restoreEnv();
  }

  /* ── D. Gemini 500: one retry, then fallback ──────────────────── */
  if (enabled("D")) {
    baseEnv();
    setScript("gemini", [
      { kind: "status", status: 500, message: "Backend error" },
      { kind: "status", status: 500, message: "Backend error" },
    ]);
    setScript("groq", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "D", title: "Gemini 500: exactly one retry, then Groq",
      expected: "geminiCalls=2 provider=groq attempts=3",
      actual: `geminiCalls=${callsTo("gemini")} provider=${r.provider} attempts=${r.attempts}`,
      pass: callsTo("gemini") === 2 && r.provider === "groq" && r.attempts === 3,
    });
    restoreEnv();
  }

  /* ── E. Gemini timeout → fallback ─────────────────────────────── */
  if (enabled("E")) {
    baseEnv();
    setScript("gemini", [{ kind: "timeout" }, { kind: "timeout" }]);
    setScript("groq", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN, timeoutMs: 80 });
    record({
      id: "E", title: "Gemini timeout: one retry then Groq",
      expected: "provider=groq reason=TIMEOUT geminiCalls=2",
      actual: `provider=${r.provider} reason=${r.fallbackReason} geminiCalls=${callsTo("gemini")}`,
      pass: r.provider === "groq" && r.fallbackReason === "TIMEOUT" && callsTo("gemini") === 2,
    });
    restoreEnv();
  }

  /* ── F. Gemini 400: NO blind fallback ─────────────────────────── */
  if (enabled("F")) {
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 400, message: "Invalid argument" }]);
    let err: unknown;
    try {
      await generateStructured({ ...GEN });
    } catch (e) {
      err = e;
    }
    record({
      id: "F", title: "Gemini 400 surfaces immediately, Groq never called",
      expected: "LLMInvalidRequestError, groqCalls=0 geminiCalls=1",
      actual: `${(err as Error)?.constructor?.name} groqCalls=${callsTo("groq")} geminiCalls=${callsTo("gemini")}`,
      pass: err instanceof LLMInvalidRequestError && callsTo("groq") === 0 && callsTo("mistral") === 0 && callsTo("gemini") === 1,
    });
    restoreEnv();
  }

  /* ── G. Auth: fail over when possible, config error when not ──── */
  if (enabled("G")) {
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 401, message: "API key not valid" }]);
    setScript("groq", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    const geminiTrace = r.providerTrace.find((t) => t.provider === "gemini");
    const passOne =
      r.provider === "groq" && r.fallbackUsed && geminiTrace?.failureClass === "AUTH";

    baseEnv();
    setScript("gemini", [{ kind: "status", status: 401, message: "API key not valid" }]);
    setScript("groq", [{ kind: "status", status: 401, message: "invalid_api_key", code: "invalid_api_key" }]);
    setScript("mistral", [{ kind: "status", status: 401, message: "Unauthorized" }]);
    let err: unknown;
    try {
      await generateStructured({ ...GEN });
    } catch (e) {
      err = e;
    }
    record({
      id: "G", title: "auth: fail over when possible; config error when all broken",
      expected: "groq success w/ AUTH trace; then LLMConfigurationError",
      actual: `part1=${passOne} part2=${(err as Error)?.constructor?.name}:${(err as Error)?.message?.slice(0, 80)}`,
      pass: passOne && err instanceof LLMConfigurationError,
    });
    restoreEnv();
  }

  /* ── H. Groq 429 → Mistral (Gemini disabled) ──────────────────── */
  if (enabled("H")) {
    baseEnv({ LLM_DISABLED_PROVIDERS: "gemini" });
    setScript("groq", [{ kind: "status", status: 429, message: "Rate limit reached" }]);
    setScript("mistral", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "H", title: "Groq 429 → Mistral, Gemini untouched",
      expected: "provider=mistral geminiCalls=0 groqCalls=1",
      actual: `provider=${r.provider} geminiCalls=${callsTo("gemini")} groqCalls=${callsTo("groq")} reason=${r.fallbackReason}`,
      pass: r.provider === "mistral" && callsTo("gemini") === 0 && callsTo("groq") === 1 && r.fallbackReason === "RATE_LIMIT",
    });
    restoreEnv();
  }

  /* ── I. Groq timeout → Mistral ────────────────────────────────── */
  if (enabled("I")) {
    baseEnv({ LLM_DISABLED_PROVIDERS: "gemini" });
    setScript("groq", [{ kind: "timeout" }, { kind: "timeout" }]);
    setScript("mistral", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN, timeoutMs: 80 });
    record({
      id: "I", title: "Groq timeout (one retry) → Mistral",
      expected: "provider=mistral groqCalls=2",
      actual: `provider=${r.provider} groqCalls=${callsTo("groq")}`,
      pass: r.provider === "mistral" && callsTo("groq") === 2,
    });
    restoreEnv();
  }

  /* ── J. Mistral 429 → clean terminal failure ──────────────────── */
  if (enabled("J")) {
    baseEnv();
    const q = { kind: "status", status: 429, message: "Rate limit reached" } as const;
    setScript("gemini", [{ ...q }]);
    setScript("groq", [{ ...q }]);
    setScript("mistral", [{ ...q }]);
    let err: unknown;
    try {
      await generateStructured({ ...GEN });
    } catch (e) {
      err = e;
    }
    const codes = (err as { providerTrace?: { errorCode?: string }[] })?.providerTrace
      ?.map((t) => t.errorCode)
      .filter(Boolean);
    record({
      id: "J", title: "all 429 → normalized SERVICE_UNAVAILABLE, no unhandled throw",
      expected: "LLMServiceUnavailableError + 3 provider codes",
      actual: `${(err as Error)?.constructor?.name} codes=${codes?.join(",")}`,
      pass: err instanceof LLMServiceUnavailableError && (codes?.length || 0) === 3,
    });
    restoreEnv();
  }

  /* ── K. Nothing configured / all disabled ─────────────────────── */
  if (enabled("K")) {
    baseEnv({ GEMINI_API_KEY: undefined, GROQ_API_KEY: undefined, MISTRAL_API_KEY: undefined });
    let err: unknown;
    try {
      await generateStructured({ ...GEN });
    } catch (e) {
      err = e;
    }
    const passOne = err instanceof LLMConfigurationError && calls.length === 0;

    baseEnv({ LLM_DISABLED_PROVIDERS: "gemini,groq,mistral" });
    let err2: unknown;
    try {
      await generateStructured({ ...GEN });
    } catch (e) {
      err2 = e;
    }
    record({
      id: "K", title: "no keys / all disabled → config error, zero HTTP calls",
      expected: "LLMConfigurationError × 2, calls=0",
      actual: `noKeys=${(err as Error)?.constructor?.name} allDisabled=${(err2 as Error)?.constructor?.name} calls=${calls.length}`,
      pass: passOne && err2 instanceof LLMConfigurationError && calls.length === 0,
    });
    restoreEnv();
  }

  /* ── L. Malformed Groq JSON → Mistral (no same-provider retry) ── */
  if (enabled("L")) {
    baseEnv({ LLM_DISABLED_PROVIDERS: "gemini" });
    setScript("groq", [{ kind: "ok", text: "Sure! Here is not json at all" }]);
    setScript("mistral", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    const groqTrace = r.providerTrace.find((t) => t.provider === "groq");
    record({
      id: "L", title: "malformed Groq JSON fails over once to Mistral",
      expected: "provider=mistral groqCalls=1 class=INVALID_OUTPUT",
      actual: `provider=${r.provider} groqCalls=${callsTo("groq")} class=${groqTrace?.failureClass}`,
      pass: r.provider === "mistral" && callsTo("groq") === 1 && groqTrace?.failureClass === "INVALID_OUTPUT",
    });
    restoreEnv();
  }

  /* ── M. Malformed Mistral JSON at the end → terminal ──────────── */
  if (enabled("M")) {
    baseEnv();
    const q = { kind: "status", status: 429, message: "slow down" } as const;
    setScript("gemini", [{ ...q }]);
    setScript("groq", [{ ...q }]);
    setScript("mistral", [{ kind: "ok", text: "[[broken" }]);
    let err: unknown;
    try {
      await generateStructured({ ...GEN });
    } catch (e) {
      err = e;
    }
    const mistralTrace = (
      err as { providerTrace?: Array<{ provider?: string; failureClass?: string }> }
    )?.providerTrace?.find((t) => t.provider === "mistral");
    record({
      id: "M", title: "malformed Mistral JSON last → terminal, classified INVALID_OUTPUT",
      expected: "SERVICE_UNAVAILABLE + mistral INVALID_OUTPUT trace",
      actual: `${(err as Error)?.constructor?.name} mistralClass=${mistralTrace?.failureClass}`,
      pass: err instanceof LLMServiceUnavailableError && mistralTrace?.failureClass === "INVALID_OUTPUT",
    });
    restoreEnv();
  }

  /* ── N. Fenced JSON normalizes across providers ───────────────── */
  if (enabled("N")) {
    baseEnv({ LLM_DISABLED_PROVIDERS: "gemini" });
    setScript("groq", [{ kind: "ok", text: '```json\n{"decision":"accept"}\n```' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "N", title: "fenced Groq JSON accepted (normalization, not provider logic)",
      expected: "provider=groq success",
      actual: `provider=${r.provider} textLen=${r.text.length}`,
      pass: r.provider === "groq" && r.text.includes('"decision"'),
    });
    restoreEnv();
  }

  /* ── O. Quality gate still applies to fallback output ─────────── */
  if (enabled("O")) {
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 429, message: "slow down" }]);
    setScript("groq", [{ kind: "ok", text: "This post is great #a #b #c #d #e #f #g #h 🚀🚀🚀" }]);
    const r = await generateStructured({ ...GEN, jsonMode: false });
    // Compatibility = the IDENTICAL gate function runs on fallback output
    // and still detects abuse (no bypass, no provider-specific gate).
    const gate = runQualityGate({
      text: r.text,
      platform: "linkedin",
      idea: "test idea",
      stories: [],
    });
    const codes = gate.issues.map((i) => i.code);
    record({
      id: "O", title: "same quality gate runs on fallback text and catches abuse",
      expected: "provider=groq, gate detects excessive-hashtags",
      actual: `provider=${r.provider} issues=${codes.join(",")}`,
      pass: r.provider === "groq" && codes.includes("excessive-hashtags"),
    });
    restoreEnv();
  }

  /* ── P. Rewrite prefers the successful provider, then stops ───── */
  if (enabled("P")) {
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 429, message: "slow down" }]);
    setScript("groq", [
      { kind: "ok", text: '{"draft":"v1"}' },
      { kind: "ok", text: "rewritten draft" },
    ]);
    const primary = await generateStructured({ ...GEN });
    const rewrite = await generateStructured({
      systemPrompt: "Rewrite.",
      userPrompt: "Fix it.",
      jsonMode: false,
      operation: "quality-rewrite",
      preferredProvider: primary.provider,
    });
    const passOne =
      primary.provider === "groq" &&
      rewrite.provider === "groq" &&
      callsTo("gemini") === 1 &&
      callsTo("mistral") === 0;

    // Phase 2: the preferred provider dies for the rewrite → next ONCE,
    // then stop (no loop back to Gemini).
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 429, message: "slow down" }]);
    setScript("groq", [
      { kind: "ok", text: '{"draft":"v1"}' },
      { kind: "status", status: 500, message: "boom" },
      { kind: "status", status: 500, message: "boom" },
    ]);
    setScript("mistral", [{ kind: "ok", text: "rewritten draft" }]);
    const primary2 = await generateStructured({ ...GEN });
    const rewrite2 = await generateStructured({
      systemPrompt: "Rewrite.",
      userPrompt: "Fix it.",
      jsonMode: false,
      operation: "quality-rewrite",
      preferredProvider: primary2.provider,
    });
    record({
      id: "P", title: "rewrite affinity: groq→groq; then groq→mistral once, stop",
      expected: "phase1 groq/groq; phase2 mistral; gemini stays 1 call each",
      actual: `phase1=${primary.provider}/${rewrite.provider} phase2=${primary2.provider}/${rewrite2.provider} geminiCalls=${callsTo("gemini")}`,
      pass: passOne && rewrite2.provider === "mistral" && callsTo("gemini") === 1,
    });
    restoreEnv();
  }

  /* ── Q. Bounded attempts under total failure ──────────────────── */
  if (enabled("Q")) {
    baseEnv();
    const boom = { kind: "status", status: 500, message: "boom" } as const;
    setScript("gemini", [{ ...boom }, { ...boom }]);
    setScript("groq", [{ ...boom }, { ...boom }]);
    setScript("mistral", [{ ...boom }, { ...boom }]);
    let err: unknown;
    try {
      await generateStructured({ ...GEN });
    } catch (e) {
      err = e;
    }
    record({
      id: "Q", title: "total failure: ≤2 calls per provider, then stop",
      expected: "calls g/q/m ≤ 2 each, SERVICE_UNAVAILABLE",
      actual: `calls=${callsTo("gemini")}/${callsTo("groq")}/${callsTo("mistral")} ${(err as Error)?.constructor?.name}`,
      pass:
        err instanceof LLMServiceUnavailableError &&
        callsTo("gemini") <= 2 &&
        callsTo("groq") <= 2 &&
        callsTo("mistral") <= 2,
    });
    restoreEnv();
  }

  /* ── R. Telemetry contract ────────────────────────────────────── */
  if (enabled("R")) {
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 429, message: "slow down" }]);
    setScript("groq", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN, operation: "telemetry-probe" });
    const codeRe = /^LLM_[A-Z]+_[A-Z_]+$/;
    const codes = r.providerTrace.map((t) => t.errorCode).filter(Boolean) as string[];
    // The contract concerns attempted providers, so leading skips are ignored.
    const attempted = r.providerTrace.filter((t) => t.outcome !== "skipped");
    const pass =
      r.provider === "groq" &&
      typeof r.model === "string" &&
      r.model.length > 0 &&
      Number.isFinite(r.latencyMs) &&
      r.latencyMs >= 0 &&
      typeof r.attempts === "number" &&
      r.fallbackUsed === true &&
      Array.isArray(r.providerTrace) &&
      attempted.length >= 2 &&
      attempted[0].attempt >= 1 &&
      codes.length > 0 &&
      codes.every((c) => codeRe.test(c));
    record({
      id: "R", title: "result carries provider/model/latency/attempts/trace/codes",
      expected: "all telemetry fields present, codes normalized",
      actual: `provider=${r.provider} model=${r.model} latency=${r.latencyMs} attempts=${r.attempts} codes=${codes.join(",")}`,
      pass,
    });
    restoreEnv();
  }

  /* ── S. No secret leakage ─────────────────────────────────────── */
  if (enabled("S")) {
    const leaked: string[] = [];
    const scan = (label: string, value: unknown): void => {
      const text = JSON.stringify(value);
      for (const marker of SECRET_MARKERS) {
        if (text.includes(marker)) leaked.push(`${label}:${marker}`);
      }
    };
    baseEnv();
    setScript("gemini", [{ kind: "status", status: 429, message: "slow down" }]);
    setScript("groq", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    scan("result", r);
    try {
      baseEnv();
      setScript("gemini", [{ kind: "status", status: 500, message: "boom" }, { kind: "status", status: 500, message: "boom" }]);
      setScript("groq", [{ kind: "status", status: 500, message: "boom" }, { kind: "status", status: 500, message: "boom" }]);
      setScript("mistral", [{ kind: "status", status: 500, message: "boom" }, { kind: "status", status: 500, message: "boom" }]);
      await generateStructured({ ...GEN });
    } catch (e) {
      scan("terminalError", { message: (e as Error).message, trace: (e as { providerTrace?: unknown }).providerTrace });
    }
    scan("consoleErrors", consoleErrors);
    // Bodies must carry prompts, never credentials (Bearer header is separate).
    scan("requestBodies", calls.map((c) => c.body));
    record({
      id: "S", title: "no key material in results, errors, logs, or bodies",
      expected: "zero leaks",
      actual: leaked.length === 0 ? "clean" : `LEAKED: ${leaked.join("; ")}`,
      pass: leaked.length === 0,
    });
    restoreEnv();
  }

  /* ── F1/F2. Force-failover without touching quota ─────────────── */
  if (enabled("F1")) {
    baseEnv({ LLM_DISABLED_PROVIDERS: "gemini" });
    setScript("groq", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "F1", title: "force Gemini down → Groq, zero Gemini calls",
      expected: "provider=groq geminiCalls=0",
      actual: `provider=${r.provider} geminiCalls=${callsTo("gemini")}`,
      pass: r.provider === "groq" && callsTo("gemini") === 0,
    });
    restoreEnv();
  }
  if (enabled("F2")) {
    baseEnv({ LLM_DISABLED_PROVIDERS: "gemini,groq" });
    setScript("mistral", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "F2", title: "force Gemini+Groq down → Mistral",
      expected: "provider=mistral g/q calls=0",
      actual: `provider=${r.provider} g=${callsTo("gemini")} q=${callsTo("groq")}`,
      pass: r.provider === "mistral" && callsTo("gemini") === 0 && callsTo("groq") === 0,
    });
    restoreEnv();
  }
  if (enabled("F3")) {
    baseEnv({ LLM_PROVIDER_ORDER: "mistral,groq,gemini" });
    setScript("mistral", [{ kind: "ok", text: '{"decision":"accept"}' }]);
    const r = await generateStructured({ ...GEN });
    record({
      id: "F3", title: "order override respected (mistral first)",
      expected: "provider=mistral, no fallback",
      actual: `provider=${r.provider} fallback=${r.fallbackUsed}`,
      pass: r.provider === "mistral" && !r.fallbackUsed,
    });
    restoreEnv();
  }

  (globalThis as { fetch: typeof fetch }).fetch = realFetch;
  console.error = realConsoleError;

  const EXPECTED = ["A","B","C","D","E","F","G","H","I","J","K","L","M","N","O","P","Q","R","S","F1","F2","F3"];
  const wanted = ONLY.length === 0 ? EXPECTED : EXPECTED.filter((id) => ONLY.includes(id));
  const missing = wanted.filter((id) => !results.some((r) => r.id === id));
  const failed = results.filter((r) => !r.pass);
  console.log("═".repeat(74));
  console.log(`  ${results.filter((r) => r.pass).length}/${results.length} cases passed`);
  if (missing.length > 0) console.log(`  MISSING: ${missing.join(", ")}`);
  if (failed.length > 0) console.log(`  FAILED: ${failed.map((f) => f.id).join(", ")}`);
  console.log("═".repeat(74));
  if (failed.length > 0 || missing.length > 0) process.exit(1);
}

void main().catch((err) => {
  MODULE_CONSOLE_ERROR("Failover matrix crashed:", err);
  process.exit(1);
});
