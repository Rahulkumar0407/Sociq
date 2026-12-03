import assert from "node:assert/strict";
import crypto from "node:crypto";
import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY =
  process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";

import { MemoryBackend } from "@/lib/db/memoryStore";
import { runAutonomousCycle } from "@/lib/agent/pipeline";
import {
  fingerprintForKeywords,
  istDateKey,
  TRENDING_DISCOVERY_DIMS,
} from "@/lib/trending/canonical";
import type { ITopic, IPersona } from "@/lib/types";
import type { ResearchData } from "@/lib/agent/research";

async function main() {
  // 9. Block all external network access during the test
  const originalFetch = globalThis.fetch;
  let externalNetworkRequests = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    externalNetworkRequests++;
    const target = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    throw new Error(`External network access blocked in test-llm-injectable: ${target}`);
  }) as typeof fetch;

  try {
    const store = new MemoryBackend();
    await store.init();

    // 2. Configure valid synthetic user, membership, persona, and credentials
    const user = await store.createUser({ email: "creator@example.com", name: "Creator" });
    const workspace = await store.createWorkspace({
      name: "Injectable Test Workspace",
      slug: "injectable-test-ws",
      ownerId: user._id!,
    });
    const ws = workspace._id!;
    await store.createMembership({ userId: user._id!, workspaceId: ws, role: "owner" });

    await store.savePersona(ws, {
      workspaceId: ws,
      name: "Creator",
      bio: "Backend engineer writing practical architecture notes.",
      tone: "Direct, clear, practitioner-grade",
      expertise: ["Distributed Systems", "PostgreSQL"],
      writingStyle: "Clear technical breakdown",
      rules: [],
    });

    await store.setWorkspaceAutomationPreferences(ws, {
      mode: "autonomous",
      dailyDiscoveryEnabled: true,
      autoPublishEnabled: false,
      publishingConsent: false,
      postingTime: "09:00",
      timezone: "UTC",
    });

    await store.addInterest(ws, "Distributed Systems");
    const fp = fingerprintForKeywords(["Distributed Systems"]);

    const topicUrl = "https://engineering.example.com/atomic-job-leasing";
    const urlHash = crypto.createHash("sha256").update(topicUrl).digest("hex");
    const title = "How Atomic Job Leasing Prevents Duplicate Queue Workers";
    const titleHash = crypto.createHash("sha256").update(title.toLowerCase()).digest("hex");

    // Seed fresh Layer A shared trending batch so discovery hits cache with 0 network calls
    await store.createTrendingBatch({
      batchDate: istDateKey(),
      interestFingerprint: fp.fingerprint,
      ...TRENDING_DISCOVERY_DIMS,
      canonicalInterestIds: fp.interestIds,
      status: "ready",
      candidates: [
        {
          title,
          url: topicUrl,
          urlHash,
          titleHash,
          source: "RSS",
          snippet:
            "Using PostgreSQL FOR UPDATE SKIP LOCKED with explicit lease expiration prevents concurrent workers from claiming the same queue job twice.",
          publishedAt: new Date().toISOString(),
          fetchedAt: new Date().toISOString(),
          editorialScore: 91,
          scoreBreakdown: {
            technicalSignificance: 24,
            novelty: 18,
            practicalImpact: 24,
            personaAlignment: 15,
            sourceQuality: 10,
          },
          interestMatches: fp.interestIds,
          rationale: "Directly matches Distributed Systems with concrete PostgreSQL queue mechanics.",
          evidence: [],
        },
      ],
      sourceEvidence: {
        fetchedAt: new Date().toISOString(),
        sources: [{ source: "RSS", ok: true, itemCount: 1 }],
        rawItemCount: 1,
        dedupedItemCount: 1,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      },
      llmRankingCalls: 0,
      maxAttempts: 3,
      completedAt: new Date(),
    });

    // 1. Seed a synthetic eligible QUEUED topic that satisfies discovery, scoring, freshness, and grounding
    const seededTopic = await store.saveTopic(ws, {
      workspaceId: ws,
      title,
      url: topicUrl,
      urlHash,
      titleHash,
      source: "RSS",
      snippet:
        "Using PostgreSQL FOR UPDATE SKIP LOCKED with explicit lease expiration prevents concurrent workers from claiming the same queue job twice.",
      discoveredAt: new Date(),
      status: "QUEUED",
      editorialScore: 91,
      scoreBreakdown: {
        technicalSignificance: 24,
        novelty: 18,
        practicalImpact: 24,
        personaAlignment: 15,
        sourceQuality: 10,
      },
      trendEvidence: {
        version: 1,
        assessedAt: new Date().toISOString(),
        freshness: "fresh",
        qualified: true,
        confidence: "high",
        sources: [
          {
            source: "RSS",
            url: topicUrl,
            publishedAt: new Date().toISOString(),
            fetchedAt: new Date().toISOString(),
            signal: "primary_feed",
          },
        ],
        gates: {
          freshness: true,
          relevance: true,
          corroboration: true,
          safety: true,
        },
      } as unknown as ITopic["trendEvidence"],
    });

    const eligibleTopicsCount = (await store.getTopics(ws, { status: "QUEUED" })).length;
    assert.equal(eligibleTopicsCount, 1, "Expected 1 eligible QUEUED topic seeded");

    const groundedPostBody = [
      "Concurrent background workers often fail in subtle ways when two processes poll the same queue table at the exact same millisecond.",
      "",
      "Using PostgreSQL FOR UPDATE SKIP LOCKED alongside an explicit lease expiration timestamp prevents concurrent workers from claiming the same queue job twice. Instead of blocking on row locks or relying on fragile in-memory flags, each worker atomically locks only unclaimed rows and leaves already-leased rows untouched.",
      "",
      "The second half of reliable queue design is lease recovery. When a worker crashes mid-execution, its lock cannot hold the job indefinitely. Recording a bounded lease expiration allows a healthy worker to reclaim expired jobs cleanly without letting two live workers own the same task at the same time.",
      "",
      "Combining atomic row claiming, bounded lease timeouts, and idempotent state transitions keeps background automation predictable under load and eliminates duplicate execution side effects across distributed workers.",
      "",
      "How does your team handle stale worker leases in production queues?",
      "",
      "#DistributedSystems #PostgreSQL #BackendEngineering",
    ].join("\n");

    // 3 & 4. Spy on dependencies.generate
    const generateCalls: Array<{
      topicTitle: string;
      researchText: string;
      personaName?: string;
      hasGroqKey: boolean;
    }> = [];

    const mockGenerate = async (
      topic: ITopic,
      research: ResearchData,
      persona?: IPersona | null,
      credentials?: { groqApiKey?: string; geminiApiKey?: string },
    ) => {
      generateCalls.push({
        topicTitle: topic.title,
        researchText: research.fullText,
        personaName: persona?.name,
        hasGroqKey: Boolean(credentials?.groqApiKey),
      });
      return {
        title: topic.title,
        content: groundedPostBody,
        summary: "Atomic row claiming with FOR UPDATE SKIP LOCKED and lease expiration prevents duplicate worker execution.",
        whySelected: "Directly matches Distributed Systems expertise with concrete PostgreSQL queue mechanics.",
        whyNow: "Relevant to teams scaling background job workers safely.",
        keyTakeaways: [
          "FOR UPDATE SKIP LOCKED prevents concurrent workers from claiming the same job.",
          "Explicit lease expiration allows safe recovery when a worker crashes.",
        ],
        sources: [topic.url],
        persona: persona?.name || "Creator",
        generation: {
          origin: "model" as const,
          provider: "groq" as const,
          model: "mock-injected-model",
          fallbackUsed: false,
          validated: false,
          validator: "pending",
          researchSources: [topic.url],
        },
      };
    };

    const mockResearch = async (topic: ITopic): Promise<ResearchData> => ({
      fullText:
        "Using PostgreSQL FOR UPDATE SKIP LOCKED with explicit lease expiration prevents concurrent workers from claiming the same queue job twice. When a worker crashes mid-execution, bounded lease timeouts allow healthy workers to reclaim expired jobs cleanly without letting two live workers own the same task.",
      keyTakeaways: [
        "PostgreSQL FOR UPDATE SKIP LOCKED prevents concurrent workers from claiming the same queue job twice.",
        "Explicit lease expiration allows safe recovery after worker crashes.",
      ],
      codeSnippets: [],
      origin: "model",
      provider: "groq",
      model: "mock-research-model",
      extraction: { method: "readability", charCount: 256 },
    });

    // 5. Execute the actual autonomous generation path
    const result = await runAutonomousCycle(ws, store, {
      userId: user._id!,
      credentials: { groqApiKey: "gsk_mock_injectable_test_key" },
      dependencies: {
        research: mockResearch,
        generate: mockGenerate as unknown as NonNullable<
          NonNullable<Parameters<typeof runAutonomousCycle>[2]>["dependencies"]
        >["generate"],
      },
    });

    assert.equal(result.status, "completed", `Expected completed cycle, got ${result.status}: ${result.message}`);
    assert.equal(result.success, true);

    // 6. Assert mock provider invoked at least once with expected arguments
    assert.ok(generateCalls.length >= 1, `Expected dependencies.generate to be invoked >= 1 time, got ${generateCalls.length}`);
    assert.equal(generateCalls[0].topicTitle, seededTopic.title);
    assert.equal(generateCalls[0].personaName, "Creator");
    assert.equal(generateCalls[0].hasGroqKey, true);

    // 7 & 8. Assert generated content corresponds to seeded topic, passed validation, and is persisted
    const persistedPosts = await store.getPosts(ws);
    assert.ok(persistedPosts.length >= 1, `Expected >= 1 persisted post, got ${persistedPosts.length}`);
    assert.equal(persistedPosts[0].topicId, seededTopic._id);
    assert.equal(persistedPosts[0].title, seededTopic.title);
    assert.equal(persistedPosts[0].generation?.validated, true, "Persisted post must pass final validation");
    assert.ok(persistedPosts[0].content.includes("FOR UPDATE SKIP LOCKED"));

    // 10. Assert zero external network requests occurred
    assert.equal(externalNetworkRequests, 0, `Expected 0 external network requests, got ${externalNetworkRequests}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          eligibleTopicsCount,
          mockProviderInvocationCount: generateCalls.length,
          generatedContentCount: persistedPosts.length,
          persistedContentCount: persistedPosts.length,
          externalNetworkRequestCount: externalNetworkRequests,
          cycleStatus: result.status,
          publishedPostId: result.publishedPostId ?? null,
        },
        null,
        2,
      ),
    );
    console.log("PASS: test-llm-injectable exercised injected generation provider cleanly");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
