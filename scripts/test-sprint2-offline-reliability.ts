/**
 * Sprint 2 Offline Integration & Reliability Test Suite.
 *
 * Exercises actual generation, grounding, provenance, eligibility, and budget
 * accounting using MemoryBackend and deterministic mocked provider responses
 * (zero outbound network calls).
 *
 * Run: npx tsx scripts/test-sprint2-offline-reliability.ts
 */
import assert from "node:assert/strict";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { generateContentFromIdea } from "@/lib/content/generator";
import { buildContentGenerationPrompt } from "@/lib/content/prompts";
import { buildWriterPrompt } from "@/lib/llm/prompts";
import { analyzeProvenance } from "@/lib/content/provenance";
import { assessPublishEligibility } from "@/lib/publication/eligibility";
import { getOutboundLLMUsage, setOutboundLLMBudget } from "@/lib/llm/scopedGeneration";
import { SHARED_WRITING_POLICY_RULES } from "@/lib/content/writingPolicy";

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✗ ${name}:`, err instanceof Error ? err.message : err);
  }
}

function makeMockFetch(responder: (callIndex: number, body: Record<string, unknown>) => Response): typeof fetch {
  let count = 0;
  return (async (_input: RequestInfo | URL, init?: RequestInit) => {
    count++;
    const parsed = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    return responder(count, parsed);
  }) as typeof fetch;
}

function groqJsonResponse(content: string): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 200, total_tokens: 300 },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

async function setupWorkspace() {
  const store = new MemoryBackend();
  await store.init();
  const user = await store.createUser({ email: "offline@sociq.local", name: "Offline Tester" });
  const ws = await store.createWorkspace({ name: "Offline WS", slug: "offline-ws", ownerId: user._id! });
  await store.createMembership({ userId: user._id!, workspaceId: ws._id!, role: "owner" });
  return { store, userId: user._id!, workspaceId: ws._id! };
}

async function main(): Promise<void> {
  console.log("==================================================");
  console.log("SOCIQ — Sprint 2 Offline Writing Reliability Suite");
  console.log("==================================================");

  // 1. Standard draft below preferred minimum -> accepted_with_length_advisory
  await check("1. Standard draft below preferred min returns editable draft + lengthAdvisory", async () => {
    const { store, userId, workspaceId } = await setupWorkspace();
    const shortDraft =
      "Git bisect isolates regressions in logarithmic steps using a deterministic reproduction script.\n\nKeep the test script fast and repeatable before starting.\n\n#Git #Debugging";
    const originalFetch = globalThis.fetch;
    globalThis.fetch = makeMockFetch((callIdx) => {
      if (callIdx === 1) {
        return groqJsonResponse(
          JSON.stringify({
            canonical: { title: "Git Bisect", text: "Git bisect uses binary search over commit history.", summary: "Binary search for commits." },
            variants: [{ platform: "linkedin", format: "linkedin_post", title: null, text: shortDraft }],
          }),
        );
      }
      // Expansion also returns concise text (<1000)
      return groqJsonResponse(shortDraft + "\n\nRun git bisect reset when finished.");
    });
    try {
      const res = await generateContentFromIdea({
        workspaceId,
        userId,
        backend: store,
        request: { idea: "Explain git bisect.", platforms: ["linkedin"], generationConfig: { contentDepth: "standard" } },
        userCredentials: { groqApiKey: "gsk_test_key" },
      });
      assert.equal(res.outcomeStatus, "accepted_with_length_advisory");
      assert.equal(res.lengthAdvisory?.status, "below_preferred");
      assert.ok((res.variants.linkedin?.text.length ?? 0) > 100);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // 2. Detailed 1,350-char grounded draft returned with lengthAdvisory, NOT discarded
  await check("2. Detailed 1,350-char grounded draft returned with advisory instead of HTTP 500", async () => {
    const { store, userId, workspaceId } = await setupWorkspace();
    const para =
      "Teams frequently swap models before stabilizing schema boundaries, validation checks, and recovery paths. " +
      "When output contracts are vague, even stronger models fail intermittently under production formatting constraints.\n\n";
    const body1350 =
      ("Prompt contracts matter more than chasing marginal model upgrades.\n\n" +
        para.repeat(6)).slice(0, 1300) +
      "\n\n#Engineering #LLMOps #SoftwareArchitecture";
    const trimmed1350 = body1350.slice(0, 1350);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = makeMockFetch((callIdx) => {
      if (callIdx === 1) {
        return groqJsonResponse(
          JSON.stringify({
            canonical: { title: "Prompt Contracts", text: trimmed1350, summary: "Stabilize prompt contracts first." },
            variants: [{ platform: "linkedin", format: "linkedin_post", title: null, text: trimmed1350 }],
          }),
        );
      }
      return groqJsonResponse(trimmed1350);
    });
    try {
      const res = await generateContentFromIdea({
        workspaceId,
        userId,
        backend: store,
        request: {
          idea: "Teams over-invest in model selection and under-invest in prompt contracts.",
          platforms: ["linkedin"],
          generationConfig: { contentDepth: "detailed" },
        },
        userCredentials: { groqApiKey: "gsk_test_key" },
      });
      assert.equal(res.outcomeStatus, "accepted_with_length_advisory");
      assert.equal(res.lengthAdvisory?.status, "below_preferred");
      assert.ok((res.variants.linkedin?.text.length ?? 0) >= 1300);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // 3. Deep Dive 2,850-char draft does NOT fail solely because preferred max is 2,800
  await check("3. Deep Dive 2,850-char draft succeeds with above_preferred advisory (<3,000 limit)", async () => {
    const { store, userId, workspaceId } = await setupWorkspace();
    const para1 = ("Speculative decoding pairs a smaller draft model with a larger verifier to accelerate token generation without changing output distributions. ".repeat(14)).slice(0, 1980);
    const para2 = ("In practice, acceptance rate governs net speedup alongside KV-cache memory bandwidth and batching pressure. ".repeat(8)).slice(0, 845);
    const text2850 = `${para1}\n\n${para2}\n\n#LLM #Inference`;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = makeMockFetch(() =>
      groqJsonResponse(
        JSON.stringify({
          canonical: { title: "Speculative Decoding", text: text2850, summary: "Draft-and-verify inference." },
          variants: [{ platform: "linkedin", format: "linkedin_post", title: null, text: text2850 }],
        }),
      ),
    );
    try {
      const res = await generateContentFromIdea({
        workspaceId,
        userId,
        backend: store,
        request: {
          idea: "Speculative decoding with a 1B draft model hit 2.1x throughput at 74% acceptance.",
          platforms: ["linkedin"],
          generationConfig: { contentDepth: "deep_dive" },
        },
        userCredentials: { groqApiKey: "gsk_test_key" },
      });
      assert.equal(res.outcomeStatus, "accepted_with_length_advisory");
      assert.equal(res.lengthAdvisory?.status, "above_preferred");
      assert.equal(res.variants.linkedin?.text.length, text2850.length);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // 4. Draft > 3,000 chars (single-block 3,100) cannot be published unchanged
  await check("4. 3,100-char single-block post is blocked in needs-review and denied by eligibility", async () => {
    const { store, userId, workspaceId } = await setupWorkspace();
    const block3100 = "Latency budgets require end-to-end measurement across queuing, serialization, and storage paths. ".repeat(33);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = makeMockFetch(() =>
      groqJsonResponse(
        JSON.stringify({
          canonical: { title: "Latency Budgets", text: block3100.slice(0, 1000), summary: "Measure end to end." },
          variants: [{ platform: "linkedin", format: "linkedin_post", title: null, text: block3100 }],
        }),
      ),
    );
    try {
      let threwOrBlocked = false;
      try {
        const res = await generateContentFromIdea({
          workspaceId,
          userId,
          backend: store,
          request: { idea: "Explain end-to-end latency budgets.", platforms: ["linkedin"], generationConfig: { contentDepth: "deep_dive" } },
          userCredentials: { groqApiKey: "gsk_test_key" },
        });
        if (res.isBlocked) threwOrBlocked = true;
      } catch (err) {
        threwOrBlocked = String(err).includes("3000-character limit");
      }
      assert.ok(threwOrBlocked, "3,100-char un-trimmable post must not become publishable");

      const elig = assessPublishEligibility({
        publication: { platform: "linkedin", deliveryMode: "api", contentId: "c1", contentVariantId: "v1" },
        content: { _id: "c1", workspaceId, title: "t", canonicalText: "t", status: "ready", metadata: {} },
        variant: { _id: "v1", workspaceId, contentId: "c1", platform: "linkedin", format: "linkedin_post", text: block3100, characterCount: block3100.length, metadata: {} },
        text: block3100,
        platformMethodSupported: true,
      });
      assert.equal(elig.eligible, false);
      assert.equal(elig.code, "PLATFORM_CHAR_LIMIT");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // 5. Empty, Malformed JSON, and Truncated responses fail cleanly without crash
  await check("5. Empty, malformed JSON, and truncated responses produce controlled errors", async () => {
    const { store, userId, workspaceId } = await setupWorkspace();
    const originalFetch = globalThis.fetch;
    for (const payload of ["", "not json at all", '{"canonical":{"title":"x","text":"incomplete']) {
      globalThis.fetch = makeMockFetch(() => groqJsonResponse(payload));
      let threw = false;
      try {
        await generateContentFromIdea({
          workspaceId,
          userId,
          backend: store,
          request: { idea: "Explain connection pooling.", platforms: ["linkedin"] },
          userCredentials: { groqApiKey: "gsk_test_key" },
        });
      } catch {
        threw = true;
      }
      assert.ok(threw, "Malformed/empty output must fail cleanly");
    }
    globalThis.fetch = originalFetch;
  });

  // 6. Grounding & numeric false-positive suite (all 8 required cases)
  await check("6. Grounding checks handle all 8 technical/numeric/experience cases accurately", () => {
    const bisectIdea = "Explain git bisect and when to use it.";
    const bisectFacts = ["Bisect needs ~log2(n) runs; 100 commits ~7 checks; needs a reliable repro script; flaky tests mislead."];

    // 6.1 Valid exit code 0
    const exit0 = analyzeProvenance({
      text: "Your repro script must exit 0 for a passing build and non-zero for a failure.",
      idea: bisectIdea,
      evidenceFacts: bisectFacts,
    });
    assert.ok(exit0.every((f) => f.provenance !== "UNSUPPORTED"), "exit 0 must not be flagged UNSUPPORTED");

    // 6.2 Valid supplied 100-commit example
    const supplied100 = analyzeProvenance({
      text: "Across 100 commits, binary search narrows the failure down in roughly 7 checks.",
      idea: bisectIdea,
      evidenceFacts: bisectFacts,
    });
    assert.ok(supplied100.every((f) => f.provenance !== "UNSUPPORTED"), "Supplied 100 commits / 7 checks must be backed");

    // 6.3 Invented first-person bug-hunt anecdote (baseline ed-1 regression!)
    const fabricated = analyzeProvenance({
      text: "During a recent bug hunt I stared at 100 recent commits and wondered which one broke the build.",
      idea: bisectIdea,
      evidenceFacts: bisectFacts,
    });
    assert.ok(
      fabricated.some((f) => f.provenance === "UNSUPPORTED" && f.kind === "experience"),
      "Invented 'During a recent bug hunt I stared at...' must be flagged UNSUPPORTED experience",
    );

    // 6.4 Invented business metric
    const fakeMetric = analyzeProvenance({
      text: "Teams using this workflow reduce deployment incidents by 47% every quarter.",
      idea: bisectIdea,
      evidenceFacts: bisectFacts,
    });
    assert.ok(
      fakeMetric.some((f) => f.provenance === "UNSUPPORTED" && f.kind === "number"),
      "Invented 47% metric must be flagged UNSUPPORTED number",
    );

    // 6.5 Verified creator-supplied experience
    const verifiedExp = analyzeProvenance({
      text: "We rolled back the Friday deploy after 20 minutes of downtime.",
      idea: "Tell the story of a Friday deploy that caused 20 minutes of downtime.",
      stories: [{ workspaceId: "w", category: "RECEIPT", title: "Friday deploy", detail: "Friday deploy caused 20 minutes of downtime before rollback.", metrics: "20 minutes", tags: [] }],
    });
    assert.ok(verifiedExp.every((f) => f.provenance !== "UNSUPPORTED"), "Story-backed experience must pass");

    // 6.6 Clearly labeled hypothetical example
    const hypothetical = analyzeProvenance({
      text: "For example, if a repository has 64 commits, six bisect checks locate the culprit.",
      idea: bisectIdea,
      evidenceFacts: bisectFacts,
    });
    assert.ok(hypothetical.every((f) => f.provenance !== "UNSUPPORTED"), "Hypothetical example must not trigger number hard fail");

    // 6.7 Legitimate technical notation
    const techNotation = analyzeProvenance({
      text: "Git bisect runs in log2(n) steps and Node v20.11 supports HTTP 200 verification.",
      idea: bisectIdea,
      evidenceFacts: bisectFacts,
    });
    assert.ok(techNotation.every((f) => f.provenance !== "UNSUPPORTED"), "Technical notation (log2, v20.11, HTTP 200) must pass");

    // 6.8 Sparse opinion without invented events
    const sparseOpinion = analyzeProvenance({
      text: "In my view, shipping a small vertical slice early exposes integration assumptions faster.",
      idea: "My view: ship the smallest thing that proves the loop.",
    });
    assert.ok(sparseOpinion.every((f) => f.provenance !== "UNSUPPORTED"), "Framed sparse opinion must pass");
  });

  // 7. Blocked draft preservation & publication denial
  await check("7. Hard-fail fabricated experience preserves blockedDraftText in needs-review and locks publish", async () => {
    const { store, userId, workspaceId } = await setupWorkspace();
    const fabText =
      "During a recent bug hunt I stared at 100 recent commits and spent four hours debugging our production outage.\n\nWe cut incidents by 68% after writing a repro script.\n\n#Git #Debugging";
    const originalFetch = globalThis.fetch;
    globalThis.fetch = makeMockFetch(() =>
      groqJsonResponse(
        JSON.stringify({
          canonical: { title: "Git Bisect", text: fabText, summary: "Git bisect." },
          variants: [{ platform: "linkedin", format: "linkedin_post", title: null, text: fabText }],
        }),
      ),
    );
    try {
      const res = await generateContentFromIdea({
        workspaceId,
        userId,
        backend: store,
        request: { idea: "Explain git bisect and when to use it.", platforms: ["linkedin"], generationConfig: { contentDepth: "quick" } },
        userCredentials: { groqApiKey: "gsk_test_key" },
      });
      assert.equal(res.isBlocked, true);
      assert.equal(res.outcomeStatus, "needs_review");
      assert.ok((res.blockedDraftText?.length ?? 0) > 50, "blockedDraftText must be preserved for human review");
      const elig = assessPublishEligibility({
        publication: { platform: "linkedin", deliveryMode: "api", contentId: res.content._id!, contentVariantId: "v1" },
        content: res.content,
        variant: { _id: "v1", workspaceId, contentId: res.content._id!, platform: "linkedin", format: "linkedin_post", text: fabText, characterCount: fabText.length, metadata: {} },
        text: fabText,
        platformMethodSupported: true,
      });
      assert.equal(elig.eligible, false);
      assert.equal(elig.code, "CONTENT_BLOCKED");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  // 8. Studio & Autopilot shared writing policy
  await check("8. Studio and Autopilot prompts both embed SHARED_WRITING_POLICY_RULES", () => {
    const studioPrompt = buildContentGenerationPrompt({ idea: "Explain caching.", platforms: ["linkedin"] });
    const autopilotPrompt = buildWriterPrompt({ title: "Caching", source: "engineering" }, "Cache hit ratios.");
    for (const rule of SHARED_WRITING_POLICY_RULES) {
      assert.ok(studioPrompt.includes(rule), `Studio prompt missing shared rule: ${rule}`);
      assert.ok(autopilotPrompt.includes(rule), `Autopilot prompt missing shared rule: ${rule}`);
    }
  });

  // 9. Provider budget accounting & cleanup
  await check("9. Outbound budget guard caps requests and clears cleanly for normal production users", async () => {
    const { store, userId, workspaceId } = await setupWorkspace();
    setOutboundLLMBudget(1);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = makeMockFetch(() => new Response("Server busy", { status: 503 }));
    try {
      let threwBudget = false;
      try {
        await generateContentFromIdea({
          workspaceId,
          userId,
          backend: store,
          request: { idea: "Explain backpressure in queues.", platforms: ["linkedin"] },
          userCredentials: { groqApiKey: "gsk_test_key" },
        });
      } catch {
        threwBudget = true;
      }
      assert.ok(threwBudget);
      assert.equal(getOutboundLLMUsage()?.usedRequests, 1);
    } finally {
      globalThis.fetch = originalFetch;
      setOutboundLLMBudget(null);
      assert.equal(getOutboundLLMUsage(), null);
    }
  });

  console.log("==================================================");
  console.log(`SPRINT 2 OFFLINE SUITE: ${passed} passed, ${failed} failed`);
  console.log("==================================================");
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
