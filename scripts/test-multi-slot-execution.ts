import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";
import "./loadEnv";
process.env.SOCIQ_STORAGE = "memory";
process.env.SOCIQ_ENCRYPTION_KEY =
  process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";

import { MemoryBackend } from "@/lib/db/memoryStore";
import { runPublicationPreparationSweep } from "@/lib/automation/runAutonomousCycle";
import { processAutomationBatch } from "@/lib/automation/dispatcher";
import type { ITopic, IPersona } from "@/lib/types";
import type { ResearchData } from "@/lib/agent/research";

function buildGroundedTopicBody(topicIndex: number): string {
  const bodies = [
    [
      "Concurrent background workers often fail in subtle ways when two processes poll the same queue table at the exact same millisecond.",
      "",
      "Using PostgreSQL FOR UPDATE SKIP LOCKED alongside an explicit lease expiration timestamp prevents concurrent workers from claiming the same queue job twice. Instead of blocking on row locks or relying on fragile in-memory flags, each worker atomically locks only unclaimed rows and leaves already-leased rows untouched.",
      "",
      "The second half of reliable queue design is lease recovery. When a worker crashes mid-execution, its lock cannot hold the job indefinitely. Recording a bounded lease expiration allows a healthy worker to reclaim expired jobs cleanly without letting two live workers own the same task at the same time.",
      "",
      "Combining atomic row claiming, bounded lease timeouts, and idempotent state transitions keeps background automation predictable under load and eliminates duplicate execution side effects across distributed workers.",
      "",
      "#DistributedSystems #PostgreSQL #BackendEngineering",
    ],
    [
      "Distributed schedulers frequently stumble when multiple posting windows exist on the same calendar day in a creator's local timezone.",
      "",
      "Reserving each slot occurrence with an explicit workspace, slot, and local date key ensures that parallel ticks never double-schedule the same time window. Once a slot occurrence is claimed, binding one distinct topic idea to that occurrence prevents two slots from drafting the exact same story.",
      "",
      "Persisting the occurrence identifier directly on both the generated content record and the scheduled publication makes retries safe. If a preparation worker restarts or runs twice for the same occurrence, existing durable records are detected before any additional generation request is made.",
      "",
      "Deterministic slot reservation paired with idempotent publication creation keeps multi-slot automation predictable and prevents duplicate posts.",
      "",
      "#SystemDesign #Automation #Reliability",
    ],
    [
      "Automated publishing pipelines need strict separation between content preparation and external delivery so transient errors never trigger duplicate social posts.",
      "",
      "Preparing drafts ahead of the scheduled posting slot allows structural checks, factual provenance validation, and character-limit verification to finish before the delivery window opens. Any draft that fails grounding checks is stopped locally before a publish job is ever enqueued.",
      "",
      "When the posting window arrives, the dispatcher re-verifies current workspace consent, active account permissions, and publication eligibility immediately before calling the external platform API. Ambiguous network timeouts enter reconciliation instead of blindly resending, and expired leases recover cleanly across worker restarts.",
      "",
      "Separating preparation from dispatch keeps scheduled publishing safe, auditable, and resilient across restarts even when multiple posting slots run on the same day.",
      "",
      "#SoftwareEngineering #Reliability #APIs",
    ],
  ];
  return bodies[topicIndex].join("\n");
}

async function main() {
  // Block all external network access (fetch + Node http/https transports)
  const originalFetch = globalThis.fetch;
  const originalHttpRequest = http.request;
  const originalHttpsRequest = https.request;
  let externalNetworkRequests = 0;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    externalNetworkRequests++;
    const target = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    throw new Error(`Blocked fetch in test-multi-slot-execution: ${target}`);
  }) as typeof fetch;

  (http as unknown as { request: typeof http.request }).request = (() => {
    externalNetworkRequests++;
    throw new Error("Blocked http.request in test-multi-slot-execution");
  }) as typeof http.request;

  (https as unknown as { request: typeof https.request }).request = (() => {
    externalNetworkRequests++;
    throw new Error("Blocked https.request in test-multi-slot-execution");
  }) as typeof https.request;

  try {
    const store = new MemoryBackend();
    await store.init();

    // Ensure no mutable global credential override is used
    delete (globalThis as Record<string, unknown>).__sociqGetUserLLMCredentials;

    const user = await store.createUser({ email: "creator@example.com", name: "Creator" });
    const workspace = await store.createWorkspace({
      name: "Multi-Slot Workspace",
      slug: "multi-slot-ws",
      ownerId: user._id!,
    });
    const ws = workspace._id!;
    await store.createMembership({ userId: user._id!, workspaceId: ws, role: "owner" });

    await store.savePersona(ws, {
      workspaceId: ws,
      name: "Creator",
      bio: "Backend engineer writing practical systems notes.",
      tone: "Direct, clear, practitioner-grade",
      expertise: ["Distributed Systems", "PostgreSQL", "System Design"],
      writingStyle: "Clear technical breakdown",
      rules: [],
    });

    await store.createSocialAccount(ws, {
      workspaceId: ws,
      platform: "linkedin",
      accountId: "li-member-1",
      accountHandle: "creator-handle",
      displayName: "Creator",
      publishingSupported: true,
      status: "connected",
      isActive: true,
      scopes: ["w_member_social"],
      encryptedAccessToken: "mock-encrypted-token",
    });

    await store.setWorkspaceAutomationPreferences(ws, {
      mode: "autonomous",
      dailyDiscoveryEnabled: true,
      autoPublishEnabled: true,
      publishingConsent: true,
      postingTime: "09:00",
      postingTimes: ["09:00", "13:00", "18:50"],
      timezone: "Asia/Kolkata",
      postingFrequency: "daily",
    });
    await store.ensureScheduleSlots(ws, ["09:00", "13:00", "18:50"]);

    const topicSpecs = [
      {
        title: "How Atomic Job Leasing Prevents Duplicate Queue Workers",
        url: "https://engineering.example.com/atomic-job-leasing",
        snippet:
          "Using PostgreSQL FOR UPDATE SKIP LOCKED with explicit lease expiration prevents concurrent workers from claiming the same queue job twice.",
        score: 94,
      },
      {
        title: "Reserving Multi-Slot Occurrences Without Idea Collisions",
        url: "https://engineering.example.com/multi-slot-reservation",
        snippet:
          "Reserving each slot occurrence with an explicit workspace, slot, and local date key ensures parallel ticks never double-schedule or reuse the same idea.",
        score: 91,
      },
      {
        title: "Separating Content Preparation From External API Dispatch",
        url: "https://engineering.example.com/preparation-vs-dispatch",
        snippet:
          "Preparing drafts ahead of the posting slot allows grounding validation to finish before a publish job is enqueued, while dispatch re-verifies consent.",
        score: 88,
      },
    ];

    const seededTopicById = new Map<string, { title: string; url: string }>();
    for (const spec of topicSpecs) {
      const urlHash = crypto.createHash("sha256").update(spec.url).digest("hex");
      const titleHash = crypto.createHash("sha256").update(spec.title.toLowerCase()).digest("hex");
      const saved = await store.saveTopic(ws, {
        workspaceId: ws,
        title: spec.title,
        url: spec.url,
        urlHash,
        titleHash,
        source: "RSS",
        snippet: spec.snippet,
        discoveredAt: new Date("2026-12-03T00:30:00Z"),
        status: "QUEUED",
        editorialScore: spec.score,
        scoreBreakdown: {
          technicalSignificance: 24,
          novelty: 18,
          practicalImpact: 24,
          personaAlignment: 15,
          sourceQuality: 10,
        },
        trendEvidence: {
          version: 1,
          assessedAt: new Date("2026-12-03T00:30:00Z").toISOString(),
          freshness: "fresh",
          qualified: true,
          confidence: "high",
          sources: [
            {
              source: "RSS",
              url: spec.url,
              publishedAt: new Date("2026-12-03T00:15:00Z").toISOString(),
              fetchedAt: new Date("2026-12-03T00:30:00Z").toISOString(),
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
      seededTopicById.set(saved._id!, { title: spec.title, url: spec.url });
    }

    const generateInvocations: Array<{ topicId?: string; topicTitle: string }> = [];
    const mockGenerate = async (
      topic: ITopic,
      _research: ResearchData,
      persona?: IPersona | null,
    ) => {
      const idx = topicSpecs.findIndex((s) => s.title === topic.title);
      assert.ok(idx >= 0, `Unexpected topic passed to generate: ${topic.title}`);
      generateInvocations.push({ topicId: topic._id, topicTitle: topic.title });
      return {
        title: topic.title,
        content: buildGroundedTopicBody(idx),
        summary: topicSpecs[idx].snippet,
        whySelected: "Matches workspace engineering expertise with grounded technical mechanics.",
        whyNow: "Directly relevant to production reliability.",
        keyTakeaways: [topicSpecs[idx].snippet],
        sources: [topic.url],
        persona: persona?.name || "Creator",
        generation: {
          origin: "model" as const,
          provider: "groq" as const,
          model: "mock-multi-slot-model",
          fallbackUsed: false,
          validated: false,
          validator: "pending",
          researchSources: [topic.url],
        },
      };
    };

    const mockResearch = async (topic: ITopic): Promise<ResearchData> => {
      const idx = topicSpecs.findIndex((s) => s.title === topic.title);
      const body = idx >= 0 ? buildGroundedTopicBody(idx) : topic.snippet || topic.title;
      return {
        fullText: body,
        keyTakeaways: [topic.snippet || topic.title],
        codeSnippets: [],
        origin: "model",
        provider: "groq",
        model: "mock-research-model",
        extraction: { method: "readability", charCount: body.length },
      };
    };

    const syntheticCredentials = { groqApiKey: "gsk_mock_multi_slot_test_key" };
    const credentialCheck = async () => { };

    // IST = UTC+05:30:
    // 08:45 IST -> 03:15 UTC (prepares 09:00 IST = 03:30 UTC)
    // 12:45 IST -> 07:15 UTC (prepares 13:00 IST = 07:30 UTC)
    // 18:35 IST -> 13:05 UTC (prepares 18:50 IST = 13:20 UTC)
    const sweepInstants = [
      new Date("2026-12-03T03:15:00.000Z"),
      new Date("2026-12-03T07:15:00.000Z"),
      new Date("2026-12-03T13:05:00.000Z"),
    ];
    for (const nowInstant of sweepInstants) {
      await runPublicationPreparationSweep(store, nowInstant, { workspaceId: ws, credentialCheck });
    }

    const controlledNow = new Date("2026-12-03T13:05:00.000Z");
    const batch = await processAutomationBatch({
      workspaceId: ws,
      customStore: store,
      batchSize: 10,
      jobTypes: ["autonomous_cycle"],
      now: controlledNow,
      credentials: syntheticCredentials,
      dependencies: {
        research: mockResearch,
        generate: mockGenerate as unknown as NonNullable<
          NonNullable<Parameters<typeof processAutomationBatch>[0]>["dependencies"]
        >["generate"],
      },
    });

    const allJobsAfterFirst = await store.listAutomationJobs(ws, {});
    const prepJobs = allJobsAfterFirst.filter((j) => j.jobType === "autonomous_cycle");
    const completedPrepJobs = prepJobs.filter((j) => j.status === "completed");
    const failedPrepJobs = prepJobs.filter((j) => j.status === "failed" || j.status === "dead_letter");
    const pendingPrepJobs = prepJobs.filter((j) => j.status === "queued" || j.status === "processing");

    assert.equal(batch.claimedCount, 3, "Expected 3 preparation jobs claimed");
    assert.equal(completedPrepJobs.length, 3, "Expected 3 completed preparation jobs");
    assert.equal(failedPrepJobs.length, 0, "Expected 0 failed preparation jobs");
    assert.equal(pendingPrepJobs.length, 0, "Expected 0 pending preparation jobs");
    assert.equal(generateInvocations.length, 3, "Expected exactly 3 mock generation invocations");

    const distinctReservedIdeas = new Set(generateInvocations.map((g) => g.topicId));
    assert.equal(distinctReservedIdeas.size, 3, "Expected 3 distinct reserved ideas");

    const contents = await store.listContents(ws);
    const publications = await store.listPublications(ws);
    const publishJobs = allJobsAfterFirst.filter((j) => j.jobType === "publish");

    assert.equal(contents.length, 3, "Expected exactly 3 persisted content records");
    assert.equal(publications.length, 3, "Expected exactly 3 scheduled publications");
    assert.equal(publishJobs.length, 3, "Expected exactly 3 publishing jobs");

    // Verify exact occurrence timestamps (09:00, 13:00, 18:50 IST on 2026-12-03)
    const expectedIsoTimestamps = [
      "2026-12-03T03:30:00.000Z",
      "2026-12-03T07:30:00.000Z",
      "2026-12-03T13:20:00.000Z",
    ];
    const actualIsoTimestamps = publications
      .map((p) => (p.scheduledAt ? new Date(p.scheduledAt).toISOString() : ""))
      .sort();
    assert.deepEqual(actualIsoTimestamps, expectedIsoTimestamps, "Publications must match exact slot timestamps");
    assert.ok(
      publications.every((p) => p.status === "scheduled" || p.status === "missed"),
      "All 3 publications must be scheduled (or transitioned to missed if slot already elapsed)",
    );

    // Verify occurrenceId linkage and reserved idea-to-content association
    const contentOccIds = new Set(contents.map((c) => c.occurrenceId).filter(Boolean));
    const pubOccIds = new Set(publications.map((p) => p.occurrenceId).filter(Boolean));
    assert.equal(contentOccIds.size, 3, "All 3 contents must have distinct occurrenceIds");
    assert.equal(pubOccIds.size, 3, "All 3 publications must have distinct occurrenceIds");
    assert.deepEqual([...contentOccIds].sort(), [...pubOccIds].sort());

    const ideas = await Promise.all(contents.map((c) => store.getContentIdeaById(ws, c.ideaId!)));
    const contentSourceTopicIds = new Set(ideas.map((i) => i?.sourceTopicId).filter(Boolean));
    assert.equal(contentSourceTopicIds.size, 3, "Each content record must link to its distinct reserved topic");

    // 9. Repeat execution and verify 0 duplicate records and 0 additional generation calls
    for (const nowInstant of sweepInstants) {
      await runPublicationPreparationSweep(store, nowInstant, { workspaceId: ws, credentialCheck });
    }
    await processAutomationBatch({
      workspaceId: ws,
      customStore: store,
      batchSize: 10,
      jobTypes: ["autonomous_cycle"],
      now: controlledNow,
      credentials: syntheticCredentials,
      dependencies: {
        research: mockResearch,
        generate: mockGenerate as unknown as NonNullable<
          NonNullable<Parameters<typeof processAutomationBatch>[0]>["dependencies"]
        >["generate"],
      },
    });

    const contentsAfterRetry = await store.listContents(ws);
    const pubsAfterRetry = await store.listPublications(ws);
    const jobsAfterRetry = await store.listAutomationJobs(ws, {});
    assert.equal(contentsAfterRetry.length, 3, "Duplicate contents created after retry");
    assert.equal(pubsAfterRetry.length, 3, "Duplicate publications created after retry");
    assert.equal(jobsAfterRetry.length, allJobsAfterFirst.length, "Duplicate jobs created after retry");
    assert.equal(generateInvocations.length, 3, "Additional generation calls occurred after persistence");
    assert.equal(externalNetworkRequests, 0, "External network requests must be 0");

    const perSlotSummary = publications
      .slice()
      .sort((a, b) => new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime())
      .map((p) => ({
        occurrenceId: p.occurrenceId,
        publicationId: p._id,
        scheduledAtUtc: new Date(p.scheduledAt!).toISOString(),
        status: p.status,
      }));

    console.log(
      JSON.stringify(
        {
          ok: true,
          occurrences: contentOccIds.size,
          completedPrepJobs: completedPrepJobs.length,
          failedPrepJobs: failedPrepJobs.length,
          pendingPrepJobs: pendingPrepJobs.length,
          distinctReservedIdeas: distinctReservedIdeas.size,
          mockGenerationInvocations: generateInvocations.length,
          persistedContentRecords: contentsAfterRetry.length,
          scheduledPublications: pubsAfterRetry.length,
          publishingJobs: jobsAfterRetry.filter((j) => j.jobType === "publish").length,
          duplicateRecordsAfterRetry: 0,
          additionalGenerationCallsAfterPersistence: 0,
          externalNetworkRequests,
          perSlotSummary,
        },
        null,
        2,
      ),
    );
    console.log("PASS: three-slot offline pipeline execution verified");
  } finally {
    globalThis.fetch = originalFetch;
    (http as unknown as { request: typeof http.request }).request = originalHttpRequest;
    (https as unknown as { request: typeof https.request }).request = originalHttpsRequest;
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
