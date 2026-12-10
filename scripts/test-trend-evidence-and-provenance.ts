/**
 * Test Suite: Evidence-Backed Trending Detection & Publish-Quality Gates
 *
 * Hermetic tests covering all Phase 5 regression requirements:
 * 1. Popularity/activity metadata survives source discovery and persistence.
 * 2. Missing popularity data is not silently treated as zero or high popularity.
 * 3. Fresh but unrelated topic is rejected.
 * 4. Relevant but stale topic is rejected or marked stale.
 * 5. Independent-source corroboration requires genuinely different sources.
 * 6. Single-source acceptance requires a qualifying documented popularity signal.
 * 7. Deduplication preserves valid source evidence.
 * 8. Empty workspace interests do not silently claim personalized relevance.
 * 9. Unavailable LLM providers mark deterministic content correctly.
 * 10. Template output cannot bypass the real publishing-quality gate.
 * 11. Model-generated content is not marked validated before final validation.
 * 12. Legacy content with unknown generation origin remains correctly classified.
 * 13. Existing publication idempotency and retry behavior remain intact.
 */

import { strict as assert } from "node:assert";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { mapHackerNewsItem } from "@/lib/sources/hackernews";
import { mapGitHubRepo } from "@/lib/sources/github";
import { parseArxivEntries } from "@/lib/sources/arxiv";
import { mapRssItem } from "@/lib/sources/rss";
import {
  assessTrendCandidate,
  buildSourceEvidence,
  groupCandidateItems,
  matchInterests,
  sourceKeyOf,
  HN_SINGLE_SOURCE_MIN_POINTS,
  isTrendAssessment,
  isTrendEvidenceExpired,
} from "@/lib/trending/evidence";
import {
  buildGenerationProvenance,
  isPermittedPublishingOrigin,
  isValidationStale,
  readGenerationProvenance,
  sha256Text,
} from "@/lib/generation/provenance";
import { assessPublishEligibility } from "@/lib/publication/eligibility";
import { generatePostDeterministic } from "@/lib/agent/writer";
import { evaluateTopic } from "@/lib/agent/judge";
import type { DiscoveredItem, IContent, IContentVariant, IPublication, ITopic } from "@/lib/types";

async function runTests(): Promise<void> {
  console.log("==================================================================");
  console.log("🧪 SOCIQ — Trend Evidence & Generation Provenance Regressions");
  console.log("==================================================================");

  let passed = 0;

  function test(name: string, fn: () => void | Promise<void>): void | Promise<void> {
    try {
      const res = fn();
      if (res && typeof (res as Promise<void>).then === "function") {
        return (res as Promise<void>).then(() => {
          console.log(`  ✓ ${name}`);
          passed++;
        });
      }
      console.log(`  ✓ ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ FAIL: ${name}`);
      throw err;
    }
  }

  // 1. Popularity/activity metadata survives source discovery & persistence
  await test("1. Popularity/activity metadata survives source discovery and persistence paths", async () => {
    const hnRaw = {
      id: 9901,
      type: "story",
      title: "Fast vLLM Kernel Optimization",
      url: "https://example.com/vllm",
      score: 342,
      descendants: 89,
      time: Math.floor(Date.now() / 1000) - 3600,
    };
    const hnItem = mapHackerNewsItem(hnRaw, new Date());
    assert(hnItem !== null);
    assert.equal(hnItem.activity?.kind, "points");
    assert.equal(hnItem.activity?.value, 342);
    assert.equal(hnItem.activity?.qualifiesAsTrendSignal, true);
    assert.equal(hnItem.providerId, "hn:9901");

    const ghRaw = {
      full_name: "vllm-project/vllm",
      html_url: "https://github.com/vllm-project/vllm",
      description: "High-throughput and memory-efficient LLM serving engine",
      stargazers_count: 32000,
      forks_count: 4500,
      pushed_at: new Date(Date.now() - 7200 * 1000).toISOString(),
    };
    const ghItem = mapGitHubRepo(ghRaw, new Date());
    assert.equal(ghItem.activity?.kind, "stars");
    assert.equal(ghItem.activity?.value, 32000);
    assert.equal(ghItem.activity?.qualifiesAsTrendSignal, false);
    assert.equal(ghItem.providerId, "gh:vllm-project/vllm");

    // Persistence in storage backend
    const store = new MemoryBackend();
    await store.init();
    const ws = await store.createWorkspace({ name: "WS", slug: "ws", ownerId: "u1" });
    const evidence = buildSourceEvidence(hnItem, new Date());
    const assessment = assessTrendCandidate(
      {
        primary: hnItem,
        members: [hnItem],
        canonicalUrl: hnItem.url,
        evidence: [evidence],
      },
      ["vLLM", "Kernel"],
    );
    assert.equal(sourceKeyOf(hnItem), "HackerNews");
    assert.equal(isTrendAssessment(assessment), true);
    assert.equal(isTrendEvidenceExpired(assessment, new Date()), false);

    const savedTopic = await store.saveTopic(ws._id!, {
      workspaceId: ws._id!,
      title: hnItem.title,
      url: hnItem.url,
      urlHash: "hash1",
      titleHash: "hash2",
      source: hnItem.source,
      discoveredAt: new Date(),
      status: "DISCOVERED",
      trendEvidence: assessment,
    });
    assert(savedTopic._id !== undefined);

    const retrieved = (await store.getTopics(ws._id!))[0];
    assert(retrieved.trendEvidence !== undefined);
    assert.equal(retrieved.trendEvidence?.qualified, true);
    assert.equal(retrieved.trendEvidence?.evidence[0].activity?.value, 342);
  });

  // 2. Missing popularity data is not silently treated as zero or high popularity
  await test("2. Missing popularity data is not silently treated as zero or high popularity", () => {
    const arxivXml = `
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <id>http://arxiv.org/abs/2610.12345v1</id>
          <title>Speculative Decoding in Mixture of Experts</title>
          <summary>We present a novel speculative decoding technique for MoE architectures.</summary>
          <published>${new Date().toISOString()}</published>
          <updated>${new Date().toISOString()}</updated>
        </entry>
      </feed>
    `;
    const arxivItems = parseArxivEntries(arxivXml, new Date());
    assert.equal(arxivItems.length, 1);
    assert.equal(arxivItems[0].activity, undefined);

    const rssItem = mapRssItem(
      {
        title: "PyTorch 2.6 Architecture Updates",
        link: "https://pytorch.org/blog/pytorch-2-6",
        contentSnippet: "Exciting new features in compilation and execution.",
        isoDate: new Date().toISOString(),
        guid: "guid-123",
      },
      "PyTorch Blog",
      new Date(),
    );
    assert(rssItem !== null);
    assert.equal(rssItem.activity, undefined);

    // Assess single arXiv entry without popularity signal: research sources are
    // accepted on freshness + relevance alone (no fabricated popularity).
    const groups = groupCandidateItems([arxivItems[0]]);
    const assessment = assessTrendCandidate(groups[0], ["Speculative Decoding"]);
    assert.equal(assessment.qualified, true);
    const trendSignalGate = assessment.gates.find((g) => g.gate === "trend_signal");
    assert.equal(trendSignalGate?.passed, true);
    assert.equal(trendSignalGate?.code, "RESEARCH_SOURCE_ACCEPTED");
  });

  // 3. Fresh but unrelated topic is rejected
  await test("3. A fresh but unrelated topic is rejected", () => {
    const now = new Date();
    const unrelatedItem: DiscoveredItem = {
      title: "French Pastry Masterclass: Perfecting the Croissant Lamination",
      url: "https://baking.example.com/croissant",
      source: "HackerNews",
      snippet: "Techniques for butter temperature and folding laminations.",
      publishedAt: new Date(now.getTime() - 10 * 60 * 1000), // 10 min ago (fresh)
      retrievedAt: now,
      activity: {
        kind: "points",
        value: 450,
        label: "Hacker News points",
        qualifiesAsTrendSignal: true,
      },
    };
    const groups = groupCandidateItems([unrelatedItem]);
    const assessment = assessTrendCandidate(groups[0], [
      "Machine Learning",
      "LLM Inference",
      "Distributed Systems",
    ]);
    assert.equal(assessment.qualified, false);
    const relevanceGate = assessment.gates.find((g) => g.gate === "relevance");
    assert.equal(relevanceGate?.passed, false);
    assert.equal(relevanceGate?.code, "NO_RELEVANCE");
    assert.equal(assessment.freshness.status, "fresh");
  });

  // 4. Relevant but stale topic is rejected or explicitly marked stale
  await test("4. A relevant but stale topic is rejected or explicitly marked stale", () => {
    const now = new Date();
    const staleItem: DiscoveredItem = {
      title: "Distributed LLM Inference Optimizations with PagedAttention",
      url: "https://example.com/paged-attention",
      source: "HackerNews",
      snippet: "Reducing memory fragmentation in high-throughput key-value serving.",
      publishedAt: new Date(now.getTime() - 100 * 3600 * 1000), // 100 hours ago (> 72h window)
      retrievedAt: now,
      activity: {
        kind: "points",
        value: 300,
        label: "Hacker News points",
        qualifiesAsTrendSignal: true,
      },
    };
    const groups = groupCandidateItems([staleItem]);
    const assessment = assessTrendCandidate(groups[0], ["LLM Inference", "PagedAttention"]);
    assert.equal(assessment.qualified, false);
    assert.equal(assessment.freshness.status, "stale");
    const freshnessGate = assessment.gates.find((g) => g.gate === "freshness");
    assert.equal(freshnessGate?.passed, false);
    assert.equal(freshnessGate?.code, "STALE_EVIDENCE");
  });

  // 5. Independent-source corroboration uses genuinely different sources
  await test("5. Independent-source corroboration uses genuinely different sources", () => {
    const now = new Date();
    const commonUrl = "https://deepmind.google/discover/blog/gemini-robotics-open";
    const publishedAt = new Date(now.getTime() - 2 * 3600 * 1000);

    // Case A: two genuinely different sources (HackerNews and an RSS feed)
    const hnCopy: DiscoveredItem = {
      title: "Gemini Robotics Model Open Weights Released",
      url: commonUrl,
      source: "HackerNews",
      publishedAt,
      retrievedAt: now,
    };
    const rssCopy: DiscoveredItem = {
      title: "Gemini Robotics Model Open Weights Released",
      url: commonUrl,
      source: "RSS",
      publisher: "Google DeepMind Blog",
      sourceKey: "RSS:Google DeepMind Blog",
      publishedAt,
      retrievedAt: now,
    };

    const diffGroups = groupCandidateItems([hnCopy, rssCopy]);
    assert.equal(diffGroups.length, 1);
    const diffAssessment = assessTrendCandidate(diffGroups[0], ["Robotics", "Gemini"]);
    assert.equal(diffAssessment.independentSourceCount, 2);
    assert.equal(diffAssessment.trendSignal.kind, "cross_source_corroboration");
    assert.equal(diffAssessment.qualified, true);
    assert.equal(diffAssessment.confidence, "high");

    // Case B: two items from the SAME publisher under RSS
    const rssSamePublisher1: DiscoveredItem = {
      title: "PyTorch 2.6 Preview Part 1",
      url: "https://pytorch.org/blog/p1",
      source: "RSS",
      publisher: "PyTorch Blog",
      sourceKey: "RSS:PyTorch Blog",
      publishedAt,
      retrievedAt: now,
    };
    const rssSamePublisher2: DiscoveredItem = {
      title: "PyTorch 2.6 Preview Part 1",
      url: "https://pytorch.org/blog/p1",
      source: "RSS",
      publisher: "PyTorch Blog",
      sourceKey: "RSS:PyTorch Blog",
      publishedAt,
      retrievedAt: now,
    };
    const sameGroups = groupCandidateItems([rssSamePublisher1, rssSamePublisher2]);
    const sameAssessment = assessTrendCandidate(sameGroups[0], ["PyTorch"]);
    assert.equal(sameAssessment.independentSourceCount, 1);
    assert.notEqual(sameAssessment.trendSignal.kind, "cross_source_corroboration");
  });

  // 6. Single-source acceptance requires a qualifying documented popularity signal
  await test("6. Single-source acceptance requires a qualifying documented popularity signal", () => {
    const now = new Date();
    // HN score below threshold (e.g. 80 < 100)
    const lowHn: DiscoveredItem = {
      title: "New Quantization Technique for Edge Devices",
      url: "https://example.com/edge-quant",
      source: "HackerNews",
      publishedAt: new Date(now.getTime() - 3600 * 1000),
      retrievedAt: now,
      activity: {
        kind: "points",
        value: 80,
        label: "Hacker News points",
        qualifiesAsTrendSignal: true,
      },
    };
    const lowAssessment = assessTrendCandidate(groupCandidateItems([lowHn])[0], ["Quantization"]);
    assert.equal(lowAssessment.qualified, false);
    assert.equal(lowAssessment.gates.find((g) => g.gate === "trend_signal")?.code, "HN_SPEED_THRESHOLD_NOT_MET");

    // HN score at/above threshold (e.g. 150 >= 100)
    const highHn: DiscoveredItem = {
      ...lowHn,
      activity: {
        kind: "points",
        value: HN_SINGLE_SOURCE_MIN_POINTS + 50,
        label: "Hacker News points",
        qualifiesAsTrendSignal: true,
      },
    };
    const highAssessment = assessTrendCandidate(groupCandidateItems([highHn])[0], ["Quantization"]);
    assert.equal(highAssessment.qualified, true);
    assert.equal(highAssessment.confidence, "medium");

    // GitHub repository with 40,000 cumulative stars (not proof of a surge alone)
    const ghSingle: DiscoveredItem = {
      title: "facebookresearch/llama: Open Foundation Models",
      url: "https://github.com/facebookresearch/llama",
      source: "GitHub",
      publishedAt: new Date(now.getTime() - 24 * 3600 * 1000),
      sourceUpdatedAt: new Date(now.getTime() - 24 * 3600 * 1000),
      retrievedAt: now,
      activity: {
        kind: "stars",
        value: 40000,
        label: "GitHub total stars",
        qualifiesAsTrendSignal: false,
      },
    };
    const ghAssessment = assessTrendCandidate(groupCandidateItems([ghSingle])[0], ["Llama", "Foundation Models"]);
    assert.equal(ghAssessment.qualified, false);
    assert.equal(ghAssessment.gates.find((g) => g.gate === "trend_signal")?.code, "GITHUB_STARS_NOT_TREND");
  });

  // 7. Deduplication preserves valid source evidence
  await test("7. Deduplication preserves valid source evidence", () => {
    const now = new Date();
    const item1: DiscoveredItem = {
      title: "Mistral Large 2 Released with 128k Context",
      url: "https://mistral.ai/news/mistral-large-2/?utm_source=hn",
      source: "HackerNews",
      snippet: "Mistral Large 2 is our new flagship model.",
      publishedAt: new Date(now.getTime() - 3600 * 1000),
      retrievedAt: now,
      activity: { kind: "points", value: 310, label: "points", qualifiesAsTrendSignal: true },
    };
    const item2: DiscoveredItem = {
      title: "Mistral Large 2 Released with 128k Context Window",
      url: "https://mistral.ai/news/mistral-large-2",
      source: "RSS",
      publisher: "Mistral AI Blog",
      snippet: "Mistral Large 2 delivers state of the art reasoning.",
      publishedAt: new Date(now.getTime() - 3600 * 1000),
      retrievedAt: now,
    };

    const groups = groupCandidateItems([item1, item2]);
    assert.equal(groups.length, 1);
    const group = groups[0];
    assert.equal(group.members.length, 2);
    assert.equal(group.evidence.length, 2);
    // Both HN and RSS evidence are preserved
    assert(group.evidence.some((e) => e.source === "HackerNews"));
    assert(group.evidence.some((e) => e.source === "RSS"));
  });

  // 8. Empty workspace interests do not silently claim personalized relevance
  await test("8. Empty workspace interests do not silently claim personalized relevance", () => {
    const text = "Breakthroughs in Deep Learning and Multi-Agent Reasoning";
    const resEmpty = matchInterests(text, []);
    assert.equal(resEmpty.interestsConfigured, false);
    assert.equal(resEmpty.matchedInterests.length, 0);
    assert(resEmpty.explanation.includes("No workspace interests are configured"));

    const resNull = matchInterests(text, null);
    assert.equal(resNull.interestsConfigured, false);
    assert.equal(resNull.matchedInterests.length, 0);

    const resWhitespace = matchInterests(text, ["  ", ""]);
    assert.equal(resWhitespace.interestsConfigured, false);
    assert.equal(resWhitespace.matchedInterests.length, 0);
  });

  // 9. Unavailable LLM providers mark deterministic content correctly
  await test("9. Unavailable LLM providers mark deterministic content correctly", async () => {
    const topic: ITopic = {
      workspaceId: "ws_test",
      title: "vLLM Prefix Caching Benchmark Analysis",
      url: "https://example.com/vllm-bench",
      urlHash: "h1",
      titleHash: "h2",
      source: "HackerNews",
      snippet: "Prefix caching yields 2.8x speedup on multi-turn conversations.",
      discoveredAt: new Date(),
      status: "DISCOVERED",
    };

    const research = {
      topicId: "t1",
      fullText: "Benchmark data showing prefix caching improves time to first token.",
      keyTakeaways: ["2.8x TTFT improvement", "Prefix cache shared across requests"],
      codeSnippets: [],
      origin: "deterministic" as const,
    };

    // When no LLM is configured in test runtime
    const postDraft = generatePostDeterministic(topic, research, null);
    assert(postDraft.generation !== undefined);
    assert.equal(postDraft.generation.origin, "deterministic");
    assert.equal(postDraft.generation.validated, false);
    assert.equal(postDraft.generation.validator, "none-template-text");

    const judgeResult = await evaluateTopic(topic, null, ["vLLM", "Prefix Caching"]);
    assert.equal(judgeResult.origin, "deterministic");
    assert(judgeResult.rationale.includes("Deterministic heuristic"));
    assert(judgeResult.rationale.includes("not an AI evaluation"));
  });

  // 10. Template output cannot bypass the real publishing-quality gate
  await test("10. Template output cannot bypass the real publishing-quality gate", () => {
    const deterministicProvenance = buildGenerationProvenance({
      origin: "deterministic",
      validated: false,
      validator: "none-template-text",
      researchSources: ["https://example.com/source"],
    });

    const mockContent: IContent = {
      workspaceId: "ws_test",
      title: "Deterministic Post",
      canonicalText: "Generic template post text...",
      status: "ready",
      metadata: { generation: deterministicProvenance },
    };

    const mockVariant: IContentVariant = {
      workspaceId: "ws_test",
      contentId: "c1",
      platform: "linkedin",
      format: "linkedin_post",
      text: "Generic template post text for LinkedIn...",
      characterCount: 42,
      metadata: { generation: deterministicProvenance },
    };

    const pub: Pick<IPublication, "platform" | "deliveryMode" | "contentId" | "contentVariantId"> = {
      platform: "linkedin",
      deliveryMode: "api",
      contentId: "c1",
      contentVariantId: "v1",
    };

    const result = assessPublishEligibility({
      publication: pub,
      content: mockContent,
      variant: mockVariant,
      text: mockVariant.text,
      platformMethodSupported: true,
    });

    assert.equal(result.eligible, false);
    assert.equal(result.stage, "generation");
    assert.equal(result.code, "DETERMINISTIC_CONTENT");
    assert(result.message?.includes("deterministic template fallback"));
  });

  // 11. Model-generated content is not marked validated before final validation
  await test("11. Model-generated content is not marked validated before final validation", () => {
    const text = "Detailed analysis of vLLM PagedAttention v2 memory performance.";
    const unvalidatedModel = buildGenerationProvenance({
      origin: "model",
      provider: "openrouter",
      model: "anthropic/claude-3.5-sonnet",
      validated: false,
      validator: "agent-validator-pending",
      researchSources: ["https://example.com/research"],
    });

    const mockContent: IContent = {
      workspaceId: "ws_test",
      title: "Model Draft",
      canonicalText: text,
      status: "ready",
      metadata: { generation: unvalidatedModel },
    };

    const mockVariant: IContentVariant = {
      workspaceId: "ws_test",
      contentId: "c1",
      platform: "linkedin",
      format: "linkedin_post",
      text,
      characterCount: text.length,
      metadata: { generation: unvalidatedModel },
    };

    const pub: Pick<IPublication, "platform" | "deliveryMode" | "contentId" | "contentVariantId"> = {
      platform: "linkedin",
      deliveryMode: "api",
      contentId: "c1",
      contentVariantId: "v1",
    };

    const resultUnvalidated = assessPublishEligibility({
      publication: pub,
      content: mockContent,
      variant: mockVariant,
      text,
      platformMethodSupported: true,
    });

    assert.equal(resultUnvalidated.eligible, false);
    assert.equal(resultUnvalidated.stage, "validation");
    assert.equal(resultUnvalidated.code, "FINAL_VALIDATION_MISSING");

    // After validation with matching textSha256
    const validatedModel = buildGenerationProvenance({
      ...unvalidatedModel,
      validated: true,
      validatedAt: new Date().toISOString(),
      validator: "final-validator",
      textSha256: sha256Text(text),
    });

    const mockVariantValidated: IContentVariant = {
      ...mockVariant,
      metadata: { generation: validatedModel },
    };

    const resultValidated = assessPublishEligibility({
      publication: pub,
      content: mockContent,
      variant: mockVariantValidated,
      text,
      platformMethodSupported: true,
    });
    assert.equal(resultValidated.eligible, true);

    // If text was modified after validation
    const modifiedText = text + "\n\nEdited later without re-validation.";
    assert.equal(isValidationStale(validatedModel, modifiedText), true);

    const resultStale = assessPublishEligibility({
      publication: pub,
      content: mockContent,
      variant: mockVariantValidated,
      text: modifiedText,
      platformMethodSupported: true,
    });
    assert.equal(resultStale.eligible, false);
    assert.equal(resultStale.stage, "validation");
    assert.equal(resultStale.code, "FINAL_VALIDATION_STALE");
  });

  // 12. Legacy content with unknown generation origin remains correctly classified
  await test("12. Legacy content with unknown generation origin remains correctly classified", () => {
    // Row created before provenance existed
    const legacyContent: IContent = {
      workspaceId: "ws_test",
      title: "Legacy Content",
      canonicalText: "Historical post text.",
      status: "ready",
      metadata: {},
    };
    const legacyVariant: IContentVariant = {
      workspaceId: "ws_test",
      contentId: "c_legacy",
      platform: "linkedin",
      format: "linkedin_post",
      text: "Historical post text.",
      characterCount: 21,
    };

    const prov = readGenerationProvenance(legacyContent, legacyVariant);
    assert.equal(prov, null);

    const pub: Pick<IPublication, "platform" | "deliveryMode" | "contentId" | "contentVariantId"> = {
      platform: "linkedin",
      deliveryMode: "api",
      contentId: "c_legacy",
      contentVariantId: "v_legacy",
    };

    const result = assessPublishEligibility({
      publication: pub,
      content: legacyContent,
      variant: legacyVariant,
      text: legacyVariant.text,
      platformMethodSupported: true,
    });

    assert.equal(result.eligible, false);
    assert.equal(result.stage, "generation");
    assert.equal(result.code, "GENERATION_ORIGIN_UNKNOWN");
    assert.equal(isPermittedPublishingOrigin("unknown"), false);
  });

  // 13. Existing publication idempotency and duplicate prevention intact
  await test("13. Existing publication idempotency and duplicate prevention intact", () => {
    const text = "Autonomous systems architecture overview.";
    const validModel = buildGenerationProvenance({
      origin: "model",
      provider: "openrouter",
      model: "meta-llama/llama-3.1-70b-instruct",
      validated: true,
      validatedAt: new Date().toISOString(),
      validator: "final-validator",
      textSha256: sha256Text(text),
      researchSources: ["https://example.com/source"],
    });

    const mockContent: IContent = {
      workspaceId: "ws_test",
      title: "Architecture Post",
      canonicalText: text,
      status: "ready",
      metadata: { generation: validModel },
    };

    const mockVariant: IContentVariant = {
      workspaceId: "ws_test",
      contentId: "c_dup",
      platform: "linkedin",
      format: "linkedin_post",
      text,
      characterCount: text.length,
      metadata: { generation: validModel },
    };

    const pub: Pick<IPublication, "platform" | "deliveryMode" | "contentId" | "contentVariantId"> = {
      platform: "linkedin",
      deliveryMode: "api",
      contentId: "c_dup",
      contentVariantId: "v_dup",
    };

    // Duplicate detection in eligibility
    const duplicateResult = assessPublishEligibility({
      publication: pub,
      content: mockContent,
      variant: mockVariant,
      text,
      isDuplicate: true,
      platformMethodSupported: true,
    });

    assert.equal(duplicateResult.eligible, false);
    assert.equal(duplicateResult.stage, "duplicate");
    assert.equal(duplicateResult.code, "DUPLICATE_PUBLICATION");
  });

  // 14-20. NEW POLICY: trend evidence OPTIONAL for publishing.
  // Missing/unqualified/stale trend evidence is diagnostic only (trend.status);
  // the sole trend failure is an unsupported trending/recency claim without
  // qualified evidence (UNSUPPORTED_TREND_CLAIM). Fabricated duration claims
  // remain blocked. Model-origin empty researchSources no longer hard-fails.
  {
    const qualifiedFresh: any = {
      version: 1, qualified: true, confidence: "high",
      canonicalUrl: "https://example.org/lease-fencing", primarySource: "HackerNews",
      independentSourceCount: 1, corroboratingSources: ["HackerNews"], evidence: [],
      freshness: { status: "fresh" }, relevance: { qualified: true },
      trendSignal: { detail: "t" }, gates: [],
      evidenceExpiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      assessedAt: new Date().toISOString(),
    };
    const expiredQualified: any = {
      ...qualifiedFresh,
      freshness: { status: "stale" },
      evidenceExpiresAt: new Date(Date.now() - 3600_000).toISOString(),
    };
    const unqualified: any = {
      ...qualifiedFresh, qualified: false, confidence: "none",
      freshness: { status: "fresh" },
    };
    const topicOf = (trendEvidence?: any): ITopic => ({
      _id: "topic-lease",
      workspaceId: "ws_test",
      title: "Kubernetes lease fencing",
      url: "https://example.org/lease-fencing",
      urlHash: "h-lease",
      titleHash: "t-lease",
      source: "HackerNews",
      snippet: "Lease fencing with claim tokens prevents two workers from both owning the same job.",
      discoveredAt: new Date(),
      status: "ACCEPTED",
      editorialScore: 90,
      ...(trendEvidence ? { trendEvidence } : {}),
    } as ITopic);
    const eligibilityFor = (text: string, linkedTopic: ITopic, opts?: { researchSources?: string[] }) => {
      const generation = buildGenerationProvenance({
        origin: "model",
        provider: "groq",
        model: "mock-writer",
        validated: true,
        validatedAt: new Date().toISOString(),
        validator: "final-validator",
        textSha256: sha256Text(text),
        researchSources: opts?.researchSources ?? ["https://example.org/lease-fencing"],
      });
      const content = {
        workspaceId: "ws_test",
        title: "Lease fencing post",
        canonicalText: text,
        status: "ready",
        metadata: { generation },
      } as IContent;
      const variant = {
        workspaceId: "ws_test",
        contentId: "c1",
        platform: "linkedin",
        format: "linkedin_post",
        text,
        characterCount: text.length,
        metadata: { generation },
      } as IContentVariant;
      const idea = {
        _id: "idea-lease",
        workspaceId: "ws_test",
        title: linkedTopic.title,
        description: "",
        sourceType: "topic",
        sourceTopicId: linkedTopic._id,
      } as never;
      return assessPublishEligibility({
        publication: { platform: "linkedin", deliveryMode: "api", contentId: "c1", contentVariantId: "v1" },
        content,
        variant,
        idea,
        linkedTopic,
        text,
        platformMethodSupported: true,
      });
    };

    await test("14. Trending claim WITH qualified fresh evidence remains eligible", () => {
      const text = "This lease fencing technique is trending now in production inference serving.";
      const result = eligibilityFor(text, topicOf(qualifiedFresh));
      assert.equal(result.trend.status, "qualified");
      assert.equal(result.eligible, true, `expected eligible, got ${result.code}: ${result.message}`);
    });

    await test("15. Fabricated duration claim still blocked (UNSUPPORTED_DURATION_CLAIM)", () => {
      const text = "Lease fencing cuts failover recovery to five minutes during incidents.";
      const result = eligibilityFor(text, topicOf(qualifiedFresh));
      assert.equal(result.eligible, false);
      assert.equal(result.code, "UNSUPPORTED_DURATION_CLAIM", `expected UNSUPPORTED_DURATION_CLAIM, got ${result.code}: ${result.message}`);
    });

    await test("16. Topic-sourced missing evidence is diagnostic only (eligible, trend.status=missing)", () => {
      const text = "Lease fencing with claim tokens prevents two workers from both owning the same job.";
      const result = eligibilityFor(text, topicOf(undefined));
      assert.equal(result.trend.status, "missing");
      assert.equal(result.eligible, true, `missing trend evidence must not fail eligibility, got ${result.code}: ${result.message}`);
    });

    await test("17. Topic-sourced unqualified evidence is diagnostic only (eligible, trend.status=unqualified)", () => {
      const text = "Lease fencing with claim tokens prevents two workers from both owning the same job.";
      const result = eligibilityFor(text, topicOf(unqualified));
      assert.equal(result.trend.status, "unqualified");
      assert.equal(result.eligible, true, `unqualified trend evidence must not fail eligibility, got ${result.code}: ${result.message}`);
    });

    await test("18. Topic-sourced expired qualified evidence is diagnostic only (eligible, trend.status=stale)", () => {
      const text = "Lease fencing with claim tokens prevents two workers from both owning the same job.";
      const result = eligibilityFor(text, topicOf(expiredQualified));
      assert.equal(result.trend.status, "stale");
      assert.equal(result.eligible, true, `expired trend evidence must not fail eligibility, got ${result.code}: ${result.message}`);
    });

    await test("19. Trending/recency claim without qualified evidence fails UNSUPPORTED_TREND_CLAIM (stage trend_evidence)", () => {
      const cases: Array<{ text: string; evidence: any; label: string }> = [
        { text: "This lease fencing technique is trending now in production inference serving.", evidence: undefined, label: "trending + missing" },
        { text: "A major cloud provider just released a new lease fencing service for workers.", evidence: undefined, label: "just released + missing" },
        { text: "This lease fencing technique is trending now in production inference serving.", evidence: unqualified, label: "trending + unqualified" },
        { text: "This lease fencing technique is trending now in production inference serving.", evidence: expiredQualified, label: "trending + expired" },
      ];
      for (const c of cases) {
        const result = eligibilityFor(c.text, topicOf(c.evidence));
        assert.equal(result.eligible, false, `${c.label}: must be ineligible`);
        assert.equal(result.stage, "trend_evidence", `${c.label}: stage must be trend_evidence, got ${result.stage}`);
        assert.equal(result.code, "UNSUPPORTED_TREND_CLAIM", `${c.label}: expected UNSUPPORTED_TREND_CLAIM, got ${result.code}: ${result.message}`);
      }
    });

    await test("20. Model-origin empty researchSources no longer hard-fails (UNVERIFIED_RESEARCH removed)", () => {
      const text = "Lease fencing with claim tokens prevents two workers from both owning the same job.";
      const result = eligibilityFor(text, topicOf(qualifiedFresh), { researchSources: [] });
      assert.equal(result.eligible, true, `empty researchSources must not fail eligibility, got ${result.code}: ${result.message}`);
    });
  }

  console.log("==================================================================");
  console.log(`RESULT: ${passed} passed, 0 failed`);
  console.log("==================================================================");
}

runTests().catch((err) => {
  console.error("FATAL test error:", err);
  process.exit(1);
});
