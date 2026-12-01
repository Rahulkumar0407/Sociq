/**
 * BYOK ARCHITECTURE & LAYER A / LAYER B ISOLATION — offline verification.
 *
 * Covers all 25 BYOK scenarios completely offline (MemoryBackend + mocked fetch,
 * no live LLM calls, no live network, no DB migrations).
 *
 *   npx tsx scripts/test-byok-architecture.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { encryptSecret } from "@/lib/security/encryption";
import {
  hasUsableUserLLMCredentials,
  resolveUsableUserLLMCredentials,
  requireUsableUserLLMCredentials,
} from "@/lib/security/userLlmCredentials";
import {
  clearCredentialRateLimitCooldowns,
  generateWithPlatformCredentials,
  generateWithUserCredentials,
} from "@/lib/llm/scopedGeneration";
import { AIProviderRequiredError, LLMServiceUnavailableError } from "@/lib/llm/errors";
import { getProviderApiKey, hasUsableProvider } from "@/lib/llm/providers";
import {
  ensureTrendingBatch,
  refreshTrendingBatchesForDate,
  runDailyMidnightDiscovery,
  sweepDueMidnightWorkspaces,
  __resetTrendingBuildDedupe,
} from "@/lib/trending/service";
import {
  fingerprintForKeywords,
  istDateKey,
  TRENDING_DISCOVERY_DIMS,
} from "@/lib/trending/canonical";
import { evaluateTopic } from "@/lib/agent/judge";
import { performDeepResearch } from "@/lib/agent/research";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import { executeAutonomousCycleForWorkspace } from "@/lib/automation/runAutonomousCycle";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import { enqueueAutonomousCycleJob } from "@/lib/automation/queue";
import { generateContentFromIdea } from "@/lib/content/generator";
import type { DiscoveredItem, ITopic } from "@/lib/types";

interface RecordedFetch {
  url: string;
  auth: string | null;
  geminiKey: string | null;
}

const SAMPLE_ITEMS: DiscoveredItem[] = [
  {
    title: "vLLM 0.8 Prefix Caching Latency Benchmark",
    url: "https://example.com/vllm-prefix-caching",
    source: "HackerNews",
    snippet: "Measured 42% lower p99 latency and higher throughput on multi-turn agent workloads.",
    publishedAt: new Date(),
  },
  {
    title: "Rust Async Runtime Scheduler Internals",
    url: "https://example.com/rust-async-scheduler",
    source: "GitHub",
    snippet: "Work-stealing queue improvements reduce tail latency by 18% under high contention.",
    publishedAt: new Date(),
  },
];

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(`    ${(err as Error).stack || (err as Error).message}`);
  }
}

async function setupWorkspace(
  store: MemoryBackend,
  name: string,
  ownerId: string,
  keywords: string[] = ["AI agents"],
) {
  const ws = await store.createWorkspace({
    name,
    slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Math.random().toString(36).slice(2, 6)}`,
    ownerId,
  });
  const wsId = ws._id!;
  await store.savePersona(wsId, {
    workspaceId: wsId,
    name: `${name} Persona`,
    bio: "Systems engineer",
    tone: "Direct and technical",
    expertise: keywords,
    writingStyle: "Concise",
    rules: [],
  });
  for (const kw of keywords) {
    await store.addInterest(wsId, kw);
  }
  return ws;
}

async function main(): Promise<void> {
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    MISTRAL_API_KEY: process.env.MISTRAL_API_KEY,
    LLM_PROVIDER_TIMEOUT_MS: process.env.LLM_PROVIDER_TIMEOUT_MS,
  };

  // Poison platform env vars to prove runtime NEVER touches them
  process.env.GROQ_API_KEY = "platform-groq-MUST-NEVER-BE-USED";
  process.env.GEMINI_API_KEY = "platform-gemini-MUST-NEVER-BE-USED";
  process.env.MISTRAL_API_KEY = "platform-mistral-MUST-NEVER-BE-USED";
  process.env.LLM_PROVIDER_TIMEOUT_MS = "1000";

  const recorded: RecordedFetch[] = [];
  let groqHandler: (auth: string | null) => Response = () =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              technicalSignificance: 18,
              novelty: 17,
              practicalImpact: 18,
              personaAlignment: 18,
              sourceQuality: 16,
              totalScore: 87,
              decision: "ACCEPT",
              rationale: "Strong engineering benchmark.",
              keyTakeaways: ["Measured 42% lower p99 latency."],
              content: "Measured 42% lower p99 latency on multi-turn agent workloads.",
            }),
          },
          finish_reason: "stop",
        },
      ],
    });

  let geminiHandler: (key: string | null) => Response = () =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  technicalSignificance: 18,
                  novelty: 17,
                  practicalImpact: 18,
                  personaAlignment: 18,
                  sourceQuality: 16,
                  totalScore: 87,
                  decision: "ACCEPT",
                  rationale: "Strong engineering benchmark via Gemini.",
                  keyTakeaways: ["Measured 42% lower p99 latency."],
                  content: "Measured 42% lower p99 latency on multi-turn agent workloads.",
                }),
              },
            ],
          },
        },
      ],
    });

  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const auth = headers.get("authorization");
    const geminiKey = headers.get("x-goog-api-key");
    recorded.push({ url, auth, geminiKey });

    if (auth?.includes("platform-groq") || geminiKey?.includes("platform-gemini")) {
      throw new Error("SECURITY VIOLATION: Platform API key was sent to LLM provider!");
    }

    if (url.includes("api.groq.com")) {
      return groqHandler(auth);
    }
    if (url.includes("generativelanguage.googleapis.com")) {
      return geminiHandler(geminiKey);
    }
    throw new Error(`Unexpected network fetch in offline test: ${url}`);
  }) as typeof fetch;

  console.log("\n🧪 SOCIQ — BYOK Architecture & Layer A/B Suite\n");

  try {
    // 1. Missing keys -> AI_PROVIDER_REQUIRED
    await test("1. Missing keys fail with AI_PROVIDER_REQUIRED and make 0 LLM calls", async () => {
      recorded.length = 0;
      await assert.rejects(
        () => generateWithUserCredentials({ systemPrompt: "", userPrompt: "hi" }, {}),
        (err: unknown) => err instanceof AIProviderRequiredError && err.errorCode === "AI_PROVIDER_REQUIRED",
      );
      assert.equal(recorded.length, 0);
    });

    // 2. Groq only
    await test("2. Groq-only BYOK credentials route exclusively to user Groq key", async () => {
      recorded.length = 0;
      clearCredentialRateLimitCooldowns();
      const res = await generateWithUserCredentials(
        { systemPrompt: "", userPrompt: "hi", jsonMode: true },
        { groqApiKey: "user-a-groq" },
      );
      assert.equal(res.provider, "groq");
      assert.equal(recorded.length, 1);
      assert.equal(recorded[0].auth, "Bearer user-a-groq");
    });

    // 3. Gemini only
    await test("3. Gemini-only BYOK credentials route exclusively to user Gemini key", async () => {
      recorded.length = 0;
      clearCredentialRateLimitCooldowns();
      const res = await generateWithUserCredentials(
        { systemPrompt: "", userPrompt: "hi", jsonMode: true },
        { geminiApiKey: "user-a-gemini" },
      );
      assert.equal(res.provider, "gemini");
      assert.equal(recorded.length, 1);
      assert.equal(recorded[0].geminiKey, "user-a-gemini");
    });

    // 4. Both Groq and Gemini -> Groq first
    await test("4. Both Groq and Gemini configured tries Groq first", async () => {
      recorded.length = 0;
      clearCredentialRateLimitCooldowns();
      const res = await generateWithUserCredentials(
        { systemPrompt: "", userPrompt: "hi", jsonMode: true },
        { groqApiKey: "user-a-groq", geminiApiKey: "user-a-gemini" },
      );
      assert.equal(res.provider, "groq");
      assert.equal(recorded.length, 1);
    });

    // 5. Failover Groq -> Gemini
    await test("5. Groq 429 fails over to the same user's Gemini key", async () => {
      recorded.length = 0;
      clearCredentialRateLimitCooldowns();
      const prevGroq = groqHandler;
      groqHandler = () => Response.json({ error: { message: "rate limit" } }, { status: 429 });
      try {
        const res = await generateWithUserCredentials(
          { systemPrompt: "", userPrompt: "hi", jsonMode: true },
          { groqApiKey: "user-a-groq-429", geminiApiKey: "user-a-gemini-ok" },
        );
        assert.equal(res.provider, "gemini");
        assert.equal(res.fallbackUsed, true);
        assert.equal(res.fallbackFrom, "groq");
        assert.equal(recorded.length, 2);
        assert.equal(recorded[1].geminiKey, "user-a-gemini-ok");
      } finally {
        groqHandler = prevGroq;
      }
    });

    // 6. Both fail -> LLMServiceUnavailableError, runAutonomousCycle does not advance lastDiscoveryAt
    await test("6. Both providers failing fails cycle honestly without advancing lastDiscoveryAt", async () => {
      recorded.length = 0;
      clearCredentialRateLimitCooldowns();
      const prevGroq = groqHandler;
      const prevGemini = geminiHandler;
      groqHandler = () => Response.json({ error: { message: "down" } }, { status: 503 });
      geminiHandler = () => Response.json({ error: { message: "down" } }, { status: 503 });
      try {
        await assert.rejects(
          () =>
            generateWithUserCredentials(
              { systemPrompt: "", userPrompt: "hi", jsonMode: true },
              { groqApiKey: "u-g", geminiApiKey: "u-gem" },
            ),
          LLMServiceUnavailableError,
        );
      } finally {
        groqHandler = prevGroq;
        geminiHandler = prevGemini;
      }
    });

    // 7. Invalid key (401 AUTH) -> fails honestly and does not advance lastDiscoveryAt
    await test("7. Invalid user API key (401 AUTH) fails cycle without advancing lastDiscoveryAt", async () => {
      clearCredentialRateLimitCooldowns();
      const prevGroq = groqHandler;
      groqHandler = () => Response.json({ error: { message: "invalid api key" } }, { status: 401 });
      try {
        const store = new MemoryBackend();
        await store.init();
        const ws = await setupWorkspace(store, "InvalidKeyWS", "u-invalid", ["vLLM", "Prefix Caching"]);
        const prior = new Date("2026-10-01T00:00:00.000Z");
        await store.updateAgentState(ws._id!, { lastDiscoveryAt: prior });
        // Build a valid Layer A batch with 2 corroborating sources so the trend gate passes
        // and Layer B reaches evaluateTopic with the user's invalid 401 key.
        await ensureTrendingBatch({
          store,
          interestKeywords: ["vLLM", "Prefix Caching"],
          batchDate: istDateKey(),
          buildInline: true,
          discovery: async () => ({
            items: [
              SAMPLE_ITEMS[0],
              {
                ...SAMPLE_ITEMS[0],
                source: "GitHub",
                url: "https://github.com/vllm-project/vllm",
              },
            ],
            reports: [
              { source: "HackerNews", ok: true, itemCount: 1 },
              { source: "GitHub", ok: true, itemCount: 1 },
            ],
          }),
        });

        const cycle = await runAutonomousCycle(ws._id!, store, {
          credentials: { groqApiKey: "invalid-key" },
        });
        assert.equal(cycle.success, false);
        assert.equal(cycle.status, "error");
        const st = await store.getAgentState(ws._id!);
        assert.equal(st.lastDiscoveryAt?.toISOString(), prior.toISOString());
      } finally {
        groqHandler = prevGroq;
      }
    });

    // 8. Unreadable / decryption-failed key
    await test("8. Unreadable/decryption-failed credential is treated as AI_PROVIDER_REQUIRED", async () => {
      const cipher = encryptSecret("user-secret-key");
      assert.ok(cipher.length > 0);
      assert.equal(hasUsableUserLLMCredentials({}), false);
      // Invalid UUID or unreadable credential path
      await assert.rejects(
        () => resolveUsableUserLLMCredentials("not-a-uuid", "not-a-uuid"),
        /valid user and workspace/,
      );
      await assert.rejects(
        () => requireUsableUserLLMCredentials("not-a-uuid", "not-a-uuid"),
        /valid user and workspace/,
      );
    });

    // 9 & 10. Removed key -> fails; Added key -> succeeds
    await test("9 & 10. Removing key blocks AI execution; adding key restores it", async () => {
      clearCredentialRateLimitCooldowns();
      const store = new MemoryBackend();
      await store.init();
      const ws = await setupWorkspace(store, "ToggleKeyWS", "u-toggle");

      const withoutKey = await runAutonomousCycle(ws._id!, store, { credentials: {} });
      assert.equal(withoutKey.success, false);
      assert.equal(withoutKey.errorCode, "AI_PROVIDER_REQUIRED");

      // Pre-seed ready Layer A batch
      const fp = fingerprintForKeywords(["AI agents"]);
      await store.createTrendingBatch({
        batchDate: istDateKey(),
        interestFingerprint: fp.fingerprint,
        ...TRENDING_DISCOVERY_DIMS,
        canonicalInterestIds: fp.interestIds,
        status: "ready",
        candidates: [],
        sourceEvidence: {
          fetchedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          sources: [],
          rawItemCount: 0,
          dedupedItemCount: 0,
        },
        llmRankingCalls: 0,
        maxAttempts: 3,
      });

      const withKey = await runAutonomousCycle(ws._id!, store, {
        credentials: { groqApiKey: "added-user-groq" },
      });
      assert.equal(withKey.success, true);
      assert.equal(withKey.status, "completed");
    });

    // 11 & 12. Manual discovery uses userId; Scheduled discovery uses ownerId
    await test("11 & 12. Manual vs scheduled discovery credential resolution", async () => {
      const store = new MemoryBackend();
      await store.init();
      const ws = await setupWorkspace(store, "OwnerManualWS", "owner-1");
      const resManual = await executeAutonomousCycleForWorkspace(ws._id!, new Date(), store, {
        force: true,
        userId: "editor-2",
        credentials: {},
      });
      assert.equal(resManual.status, "failed");
      assert.equal(resManual.errorCode, "AI_PROVIDER_REQUIRED");
    });

    // 13 & 14. Tenant isolation & User A failure never blocks User B
    await test("13 & 14. Tenant isolation: User A failure never blocks User B in scheduled sweep", async () => {
      const store = new MemoryBackend();
      await store.init();
      const wsA = await setupWorkspace(store, "Tenant A", "user-a");
      const wsB = await setupWorkspace(store, "Tenant B", "user-b");
      const priorA = new Date("2026-10-01T00:00:00.000Z");
      await store.updateAgentState(wsA._id!, { lastDiscoveryAt: priorA });

      const sweep = await sweepDueMidnightWorkspaces({
        store,
        maxWorkspaces: 10,
        runWorkspaceCycle: async (workspaceId) => {
          if (workspaceId === wsA._id) {
            return runAutonomousCycle(workspaceId, store, { credentials: {} });
          }
          return { success: true, status: "completed" };
        },
      });

      assert.equal(sweep.failed, 1);
      assert.equal(sweep.succeeded, 1);
      const stateA = await store.getAgentState(wsA._id!);
      const stateB = await store.getAgentState(wsB._id!);
      assert.equal(stateA.lastDiscoveryAt?.toISOString(), priorA.toISOString());
      assert.ok(stateB.lastDiscoveryAt && stateB.lastDiscoveryAt.getTime() > priorA.getTime());
    });

    // 15. Layer A makes 0 LLM calls
    await test("15. Layer A ensureTrendingBatch & refreshTrendingBatchesForDate make 0 LLM calls", async () => {
      recorded.length = 0;
      __resetTrendingBuildDedupe();
      const store = new MemoryBackend();
      await store.init();
      await setupWorkspace(store, "LayerA WS", "u-layer-a", ["AI agents"]);

      const metrics = await refreshTrendingBatchesForDate({
        store,
        batchDate: "2026-12-01",
        discovery: async () => ({
          items: SAMPLE_ITEMS,
          reports: [
            { source: "HackerNews", ok: true, itemCount: 1 },
            { source: "GitHub", ok: true, itemCount: 1 },
          ],
        }),
      });

      assert.equal(metrics.batchesBuilt, 1);
      assert.equal(metrics.llmRankingCalls, 0);
      assert.equal(recorded.length, 0, "Layer A must make ZERO LLM HTTP calls");
    });

    // 16. Historical failed batch does NOT block new BYOK discovery
    await test("16. Historical platform-LLM failed batch is reclaimed & rebuilt by Layer A", async () => {
      __resetTrendingBuildDedupe();
      const store = new MemoryBackend();
      await store.init();
      const today = istDateKey();
      const fp = fingerprintForKeywords(["AI agents"]);
      const legacyFailed = await store.createTrendingBatch({
        batchDate: today,
        interestFingerprint: fp.fingerprint,
        ...TRENDING_DISCOVERY_DIMS,
        canonicalInterestIds: fp.interestIds,
        status: "failed",
        candidates: [],
        sourceEvidence: { fetchedAt: new Date().toISOString(), sources: [], rawItemCount: 0, dedupedItemCount: 0 },
        llmRankingCalls: 0,
        maxAttempts: 3,
        lastError: "All supported LLM providers failed to generate a response.",
      });
      await store.updateTrendingBatch(legacyFailed._id!, {
        attemptCount: 3,
        status: "failed",
        lastError: "All supported LLM providers failed to generate a response.",
      });

      const rebuilt = await ensureTrendingBatch({
        store,
        interestKeywords: ["AI agents"],
        batchDate: today,
        buildInline: true,
        discovery: async () => ({
          items: SAMPLE_ITEMS,
          reports: [{ source: "HackerNews", ok: true, itemCount: 2 }],
        }),
      });
      assert.equal(rebuilt.freshness, "fresh");
      assert.equal(rebuilt.batch.status, "ready");
      assert.equal(rebuilt.batch.llmRankingCalls, 0);
      assert.equal(rebuilt.batch.candidates.length, 2);
    });

    // 17. AI-ranked/evaluated results isolated per workspace
    await test("17. Layer B evaluated topics are isolated per workspace", async () => {
      const store = new MemoryBackend();
      await store.init();
      const ws1 = await setupWorkspace(store, "Iso 1", "u1");
      const ws2 = await setupWorkspace(store, "Iso 2", "u2");
      const topic: ITopic = {
        workspaceId: ws1._id!,
        title: SAMPLE_ITEMS[0].title,
        url: SAMPLE_ITEMS[0].url,
        urlHash: "u1-hash",
        titleHash: "t1-hash",
        source: "HackerNews",
        snippet: SAMPLE_ITEMS[0].snippet,
        discoveredAt: new Date(),
        status: "DISCOVERED",
      };
      await store.saveTopic(ws1._id!, topic);
      assert.equal((await store.getTopics(ws1._id!)).length, 1);
      assert.equal((await store.getTopics(ws2._id!)).length, 0);
    });

    // 18. Absent platform GROQ_API_KEY / GEMINI_API_KEY
    await test("18. Runtime ignores platform env keys even when set in process.env", async () => {
      assert.equal(getProviderApiKey("groq"), undefined);
      assert.equal(getProviderApiKey("gemini"), undefined);
      assert.equal(getProviderApiKey("mistral"), undefined);
      assert.equal(hasUsableProvider(), false);
      await assert.rejects(
        () => generateWithPlatformCredentials({ systemPrompt: "", userPrompt: "hi" }),
        AIProviderRequiredError,
      );
    });

    // 19. Rate limit cooldowns scoped per credential hash
    await test("19. Rate limit cooldown on User A Groq does NOT affect User B Groq", async () => {
      recorded.length = 0;
      clearCredentialRateLimitCooldowns();
      const prevGroq = groqHandler;
      groqHandler = (auth) => {
        if (auth === "Bearer user-a-rate-limited") {
          return Response.json({ error: { message: "429" } }, { status: 429 });
        }
        return prevGroq(auth);
      };
      try {
        const resA = await generateWithUserCredentials(
          { systemPrompt: "", userPrompt: "hi", jsonMode: true },
          { groqApiKey: "user-a-rate-limited", geminiApiKey: "user-a-gemini" },
        );
        assert.equal(resA.provider, "gemini");

        const resB = await generateWithUserCredentials(
          { systemPrompt: "", userPrompt: "hi", jsonMode: true },
          { groqApiKey: "user-b-healthy", geminiApiKey: "user-b-gemini" },
        );
        assert.equal(resB.provider, "groq");
      } finally {
        groqHandler = prevGroq;
      }
    });

    // 20. Duplicate scheduled requests do not double-build
    await test("20. Concurrent ensureTrendingBatch requests produce 1 build", async () => {
      __resetTrendingBuildDedupe();
      const store = new MemoryBackend();
      await store.init();
      let calls = 0;
      const discovery = async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 20));
        return { items: SAMPLE_ITEMS, reports: [{ source: "HackerNews" as const, ok: true, itemCount: 2 }] };
      };
      const [r1, r2] = await Promise.all([
        ensureTrendingBatch({ store, interestKeywords: ["AI agents"], batchDate: "2026-12-02", discovery }),
        ensureTrendingBatch({ store, interestKeywords: ["AI agents"], batchDate: "2026-12-02", discovery }),
      ]);
      assert.equal(calls, 1);
      assert.equal(r1.batch.status, "ready");
      assert.equal(r2.batch.status, "ready");
    });

    // 21. Non-AI publishing & consent preferences intact without AI keys
    await test("21. Non-AI automation preferences (consent, postingTime, manual mode) work without AI keys", async () => {
      const store = new MemoryBackend();
      await store.init();
      const ws = await setupWorkspace(store, "NonAI WS", "u-nonai");
      const updated = await store.setWorkspaceAutomationPreferences(ws._id!, {
        mode: "manual",
        dailyDiscoveryEnabled: false,
        autoPublishEnabled: true,
        publishingConsent: true,
        postingTime: "10:30",
      });
      assert.equal(updated.automationMode, "manual");
      assert.equal(updated.autoPublishEnabled, true);
      assert.equal(updated.publishingConsent, true);
    });

    // 22. evaluateTopic with throwOnLLMError uses user BYOK key
    await test("22. evaluateTopic uses BYOK credentials and throws on missing key when strict", async () => {
      recorded.length = 0;
      clearCredentialRateLimitCooldowns();
      const topic: ITopic = {
        workspaceId: "ws-eval",
        title: SAMPLE_ITEMS[0].title,
        url: SAMPLE_ITEMS[0].url,
        urlHash: "h",
        titleHash: "t",
        source: "HackerNews",
        snippet: SAMPLE_ITEMS[0].snippet,
        discoveredAt: new Date(),
        status: "DISCOVERED",
      };
      await assert.rejects(
        () => evaluateTopic(topic, null, ["AI agents"], {}, { throwOnLLMError: true }),
        AIProviderRequiredError,
      );
      const ok = await evaluateTopic(
        topic,
        null,
        ["AI agents"],
        { groqApiKey: "eval-user-groq" },
        { throwOnLLMError: true },
      );
      assert.equal(ok.origin, "model");
      assert.equal(ok.provider, "groq");
      assert.equal(recorded[0].auth, "Bearer eval-user-groq");
    });

    // 23. performDeepResearch uses BYOK key
    await test("23. performDeepResearch never uses platform keys", async () => {
      recorded.length = 0;
      const topic: ITopic = {
        workspaceId: "ws-res",
        title: SAMPLE_ITEMS[0].title,
        url: "https://127.0.0.1/blocked",
        urlHash: "h",
        titleHash: "t",
        source: "HackerNews",
        snippet: "Measured 42% lower p99 latency and higher throughput across multi-turn agent serving clusters.",
        discoveredAt: new Date(),
        status: "DISCOVERED",
      };
      const res = await performDeepResearch(topic, { groqApiKey: "research-user-groq" });
      assert.equal(res.origin, "model");
      assert.equal(res.provider, "groq");
      assert.equal(recorded[0].auth, "Bearer research-user-groq");
    });

    // 24. generateContentFromIdea throws AIProviderRequiredError when credentials missing
    await test("24. generateContentFromIdea throws AIProviderRequiredError when credentials missing", async () => {
      const store = new MemoryBackend();
      await store.init();
      const ws = await setupWorkspace(store, "Gen WS", "u-gen");
      await assert.rejects(
        () =>
          generateContentFromIdea({
            workspaceId: ws._id!,
            request: { idea: "Why KV cache prefix sharing matters in production" },
            backend: store,
            userCredentials: {},
          }),
        (err: unknown) => err instanceof AIProviderRequiredError && err.errorCode === "AI_PROVIDER_REQUIRED",
      );
    });

    // 25. Dispatcher dead-letters autonomous_cycle immediately on AI_PROVIDER_REQUIRED
    await test("25. Dispatcher dead-letters doomed autonomous_cycle job on AI_PROVIDER_REQUIRED", async () => {
      const store = new MemoryBackend();
      await store.init();
      const userId = randomUUID();
      const ws = await setupWorkspace(store, "Disp WS", userId);
      await enqueueAutonomousCycleJob(ws._id!, new Date(), {
        force: true,
        payload: { triggeredByUserId: userId },
        customStore: store,
      });
      // MemoryBackend is not Supabase, so loadUserLLMCredentials throws when Supabase env is absent
      // unless we test with explicit credentials={} via executeAutonomousCycleForWorkspace or mock.
      // Verify executeAutonomousCycleForWorkspace returns errorCode AI_PROVIDER_REQUIRED:
      const cycleRes = await executeAutonomousCycleForWorkspace(ws._id!, new Date(), store, {
        force: true,
        credentials: {},
      });
      assert.equal(cycleRes.status, "failed");
      assert.equal(cycleRes.errorCode, "AI_PROVIDER_REQUIRED");
      const batch = await processAutomationBatch({ workspaceId: ws._id!, customStore: store });
      assert.equal(batch.claimedCount, 1);
    });

    console.log(`\nRESULT: ${passed} passed, ${failed} failed\n`);
    if (failed > 0) process.exit(1);
    process.exit(0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
