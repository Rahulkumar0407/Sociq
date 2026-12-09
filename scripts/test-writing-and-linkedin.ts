import assert from "node:assert/strict";
import {
  DEFAULT_WRITING_PREFERENCES,
  buildWritingPreferencesPromptSection,
  resolveWritingPreferences,
  toAgentStateWritingPreferences,
} from "../lib/writing-preferences";
import {
  buildPersonaSystemPrompt,
  buildWriterPrompt,
} from "../lib/llm/prompts";
import { generatePostDeterministic } from "../lib/agent/writer";
import { validatePost } from "../lib/agent/validator";
import { detectAiSlop, emojiCount, hashtagCount } from "../lib/agent/text";
import {
  LINKEDIN_CHAR_LIMIT,
  LinkedInPublisher,
  applyAccessibleUnicodeEmphasis,
  buildLinkedInPreview,
  formatLinkedInLittleText,
} from "../lib/publishing/linkedin";
import { runQualityGate } from "../lib/content/qualityGate";
import { sha256Text } from "../lib/generation/provenance";
import { encryptSecret } from "../lib/security/encryption";
import type { IPersona, ISocialAccount, ITopic } from "../lib/types";
import type { ResearchData } from "../lib/agent/research";

async function runTests() {
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed++;
    console.log(`✓ ${name}`);
  };

  // 1. Defaults & precedence: per-post override > workspace > persona > defaults
  await test("Writing preferences defaults", () => {
    const resolved = resolveWritingPreferences({});
    assert.deepEqual(resolved, DEFAULT_WRITING_PREFERENCES);
    assert.equal(resolved.writingMode, "simple");
    assert.equal(resolved.useEmojis, false);
    assert.equal(resolved.highlightImportantText, false);
    assert.equal(resolved.includeHashtags, true);
  });

  await test("Writing preferences precedence: per-post > workspace > persona > defaults", () => {
    const resolved = resolveWritingPreferences({
      personaPreferences: {
        writingMode: "advanced",
        useEmojis: true,
        highlightImportantText: true,
        includeHashtags: false,
      },
      workspacePreferences: {
        englishComplexity: "simple",
        useEmojis: false,
        highlightImportant: true,
      },
      perPostOverride: {
        writingMode: "advanced",
        includeHashtags: true,
      },
    });

    assert.equal(resolved.writingMode, "advanced"); // per-post wins over workspace('simple')
    assert.equal(resolved.useEmojis, false); // workspace wins over persona(true)
    assert.equal(resolved.highlightImportantText, true); // workspace alias highlightImportant wins
    assert.equal(resolved.includeHashtags, true); // per-post wins over persona(false)
  });

  await test("toAgentStateWritingPreferences maps canonical fields to DB shape", () => {
    const mapped = toAgentStateWritingPreferences({
      writingMode: "advanced",
      useEmojis: true,
      highlightImportantText: true,
      includeHashtags: false,
    });
    assert.deepEqual(mapped, {
      englishComplexity: "advanced",
      useEmojis: true,
      highlightImportant: true,
      includeHashtags: false,
    });
  });

  // 2. Prompt injection for both modes & toggles
  const samplePersona: IPersona = {
    workspaceId: "ws-1",
    name: "Aria",
    expertise: ["Distributed Systems", "TypeScript"],
    tone: "direct, practical",
    writingStyle: "editorial",
    rules: ["Ground every claim in source material."],
  };

  const sampleTopic: ITopic = {
    workspaceId: "ws-1",
    title: "SQLite WAL checkpoints under concurrent writes",
    url: "https://example.com/sqlite-wal",
    urlHash: "hash-url-1",
    titleHash: "hash-title-1",
    discoveredAt: new Date(),
    source: "HackerNews",
    snippet: "Bounded WAL checkpoints reduce tail latency.",
    status: "ACCEPTED",
  };

  const sampleResearch: ResearchData = {
    fullText: "SQLite WAL checkpoints can block writers when frames accumulate past 1000 pages.",
    keyTakeaways: [
      "Passive checkpoints avoid blocking active readers when scheduled off the hot path.",
      "Bounding WAL frame count keeps tail write latency predictable under bursty traffic.",
      "Measuring p99 write duration before and after tuning confirms whether checkpointing is the bottleneck.",
    ],
    codeSnippets: [],
    origin: "deterministic",
  };

  await test("Prompts inject Simple & Conversational vs Advanced & Professional + toggles", () => {
    const simplePrompt = buildWriterPrompt(
      { title: sampleTopic.title, source: sampleTopic.source },
      "WAL details",
      samplePersona,
      {
        writingPreferences: {
          writingMode: "simple",
          useEmojis: false,
          highlightImportantText: false,
          includeHashtags: false,
        },
      },
    );
    assert.ok(simplePrompt.includes("SIMPLE & CONVERSATIONAL"));
    assert.ok(simplePrompt.includes("Emojis: DISABLED"));
    assert.ok(simplePrompt.includes("Hashtags: DISABLED"));
    assert.ok(simplePrompt.includes("ANTI-AI-SLOP RULES"));
    assert.ok(simplePrompt.includes("NEVER fabricate first-person experiences"));

    const advSys = buildPersonaSystemPrompt(samplePersona, {
      writingMode: "advanced",
      useEmojis: true,
      highlightImportantText: true,
      includeHashtags: true,
    });
    assert.ok(advSys.includes("ADVANCED & PROFESSIONAL"));
    assert.ok(advSys.includes("Emojis: ENABLED"));
    assert.ok(advSys.includes("Highlight Important Text: ENABLED"));
    assert.ok(advSys.includes("Hashtags: ENABLED"));
  });

  await test("Deterministic writer respects emoji, highlight, hashtag, and mode toggles", () => {
    const simpleNoExtras = generatePostDeterministic(sampleTopic, sampleResearch, samplePersona, {
      writingPreferences: {
        writingMode: "simple",
        useEmojis: false,
        highlightImportantText: false,
        includeHashtags: false,
      },
    });
    assert.equal(emojiCount(simpleNoExtras.content ?? ""), 0);
    assert.equal(hashtagCount(simpleNoExtras.content ?? ""), 0);
    assert.ok(!(simpleNoExtras.content ?? "").includes("**"));

    const advWithExtras = generatePostDeterministic(sampleTopic, sampleResearch, samplePersona, {
      writingPreferences: {
        writingMode: "advanced",
        useEmojis: true,
        highlightImportantText: true,
        includeHashtags: true,
      },
    });
    assert.equal(emojiCount(advWithExtras.content ?? ""), 1);
    assert.equal(hashtagCount(advWithExtras.content ?? ""), 2);
    assert.ok((advWithExtras.content ?? "").includes("**How it works**"));
  });

  // 3. Anti-AI-slop & validation checks
  await test("Anti-AI-slop detector catches robotic intros, broetry, em-dash spam, and fabricated stories", () => {
    const slopText = [
      "In today's fast-paced world, SQLite matters.",
      "",
      "Here's the thing.",
      "",
      "Last week I spent three nights debugging a client's WAL file — and it broke — again — and again.",
      "",
      "Why?",
      "",
      "Who knows?",
      "",
      "Is it worth it?",
      "",
      "Let that sink in.",
    ].join("\n");

    const issues = detectAiSlop(slopText, {
      useEmojis: false,
      includeHashtags: false,
      hasVerifiedStories: false,
    });
    assert.ok(issues.some((i) => i.includes("robotic intro")));
    assert.ok(issues.some((i) => i.includes("motivational") || i.includes("engagement-bait")));
    assert.ok(issues.some((i) => i.includes("rhetorical questions")));
    assert.ok(issues.some((i) => i.includes("em dashes")));
    assert.ok(issues.some((i) => i.includes("broetry")));
    assert.ok(issues.some((i) => i.includes("fabricated first-person")));

    const val = validatePost(
      {
        content: slopText + " ".repeat(20) + Array(90).fill("word").join(" "),
        whySelected: "Relevant systems topic.",
        whyNow: "Fresh benchmark data.",
        sources: [sampleTopic.url],
      },
      { hasVerifiedStories: false },
    );
    assert.equal(val.isValid, false);
  });

  await test("emojiCount counts multiple emojis accurately", () => {
    assert.equal(emojiCount("🚀🔥⚡"), 3);
    assert.equal(emojiCount("No emojis here"), 0);
  });

  // 4. LinkedIn Little Text formatting, URL preservation, escaping, preview, and hash integrity
  await test("LinkedIn Little Text formats hashtags, escapes reserved chars, and avoids double-escaping", () => {
    const input =
      "Shipping C# & Node.js fixes (v2) | Check {status} #TypeScript #Backend.";
    const formatted = formatLinkedInLittleText(input);

    assert.equal(formatted.canonicalText, input);
    assert.ok(formatted.commentary.includes("{hashtag|\\#|TypeScript}"));
    assert.ok(formatted.commentary.includes("{hashtag|\\#|Backend}."));
    assert.ok(formatted.commentary.includes("C\\#"));
    assert.ok(formatted.commentary.includes("\\(v2\\)"));
    assert.ok(formatted.commentary.includes("\\|"));
    assert.ok(formatted.commentary.includes("\\{status\\}"));
    assert.deepEqual(formatted.hashtags, ["TypeScript", "Backend"]);

    // Re-running on already-formatted Little Text must NOT double-escape
    const twice = formatLinkedInLittleText(formatted.commentary);
    assert.equal(twice.commentary, formatted.commentary);

    // Preview restores human-readable text
    assert.equal(formatted.previewText, input);
  });

  // AmphionLive regression fixture (production share 7536444683158294528 defect
  // class): stored content is clean; the OUTGOING commentary must carry the
  // correct two-pipe hashtag template and single-escaped reserved chars.
  await test("AmphionLive fixture: correct hashtag template, single-escaped parens/brackets, preview round-trip", () => {
    const input =
      "AmphionLive routes live audio (WebRTC) through a [beta] pipeline | {status} written in C#.\n\nFan-out stays bounded even when rooms grow.\n\n#AmphionLive #LiveAudio #WebRTC";
    const formatted = formatLinkedInLittleText(input);
    assert.equal(formatted.canonicalText, input, "stored canonical text must stay human-readable/unchanged");
    assert.ok(formatted.commentary.includes("{hashtag|\\#|AmphionLive}"), `correct template missing: ${formatted.commentary}`);
    assert.ok(formatted.commentary.includes("{hashtag|\\#|LiveAudio}"));
    assert.ok(formatted.commentary.includes("{hashtag|\\#|WebRTC}"));
    assert.ok(!formatted.commentary.includes("{hashtag|\\#AmphionLive}"), "legacy malformed one-pipe template must not be emitted");
    assert.ok(formatted.commentary.includes("\\(WebRTC\\)"), "parentheses escaped exactly once");
    assert.ok(!formatted.commentary.includes("\\\\("), "no double-escaped parens");
    assert.ok(formatted.commentary.includes("\\[beta\\]"));
    assert.ok(formatted.commentary.includes("\\|"));
    assert.ok(formatted.commentary.includes("\\{status\\}"));
    assert.ok(formatted.commentary.includes("C\\#"));
    assert.equal(formatted.previewText, input, "preview must equal stored human-readable content");
    assert.equal(formatLinkedInLittleText(formatted.commentary).commentary, formatted.commentary, "re-format must be idempotent");
    // Legacy malformed template in stored input normalizes to the correct form.
    const legacy = formatLinkedInLittleText("Old {hashtag|\\#Legacy} and (beta)");
    assert.ok(legacy.commentary.includes("{hashtag|\\#|Legacy}"), `legacy template not normalized: ${legacy.commentary}`);
    assert.equal(legacy.previewText, "Old #Legacy and (beta)");
  });

  await test("Editorial validation rejects cliché hook, dense paragraph, and inline hashtags; accepts grounded post", () => {
    const filler = "This paragraph keeps stacking dense technical detail about queues, leases, retries and backpressure without a breath or a concrete takeaway for the reader. ".repeat(5);
    const bad =
      `AmphionLive flips the script on live audio and changes everything forever. ${filler}\n\nThe best, only, ultimate platform for everyone, guaranteed. #AmphionLive #LiveAudio`;
    const badIssues = detectAiSlop(bad, {});
    assert.ok(badIssues.some((i) => /generic hook|robotic/i.test(i)), `expected cliché-hook issue: ${badIssues}`);
    assert.ok(badIssues.some((i) => /own final line/i.test(i)), `expected hashtag placement issue: ${badIssues}`);
    const badVal = validatePost(
      { content: bad, whySelected: "x".repeat(20), whyNow: "y".repeat(20), sources: ["https://example.org/amphionlive"] },
      {},
    );
    assert.equal(badVal.isValid, false, `bad draft must fail validation (${badVal.error})`);

    const good =
      "AmphionLive reached 496 points on Hacker News for its WebRTC fan-out design.\n\n" +
      "The useful idea is boring on purpose: bounded fan-out trees keep one slow subscriber from stalling the room. That matters when a live session grows past a handful of listeners, because one stalled consumer should never hold up audio for everyone else. Operators can test the boundary with a single slow client before inviting a real audience.\n\n" +
      "In practice, cap the tree fan-out first and watch per-subscriber queues before reach matters. The 496 points are a signal of interest, not proof of production load, so treat the design as a hypothesis to measure rather than a result to copy blindly.\n\n" +
      "Source: https://example.org/amphionlive\n\n" +
      "#AmphionLive #LiveAudio #WebRTC";
    const goodVal = validatePost(
      { content: good, whySelected: "x".repeat(20), whyNow: "y".repeat(20), sources: ["https://example.org/amphionlive"] },
      {},
    );
    assert.equal(goodVal.isValid, true, `good draft must pass (${goodVal.error})`);

    const gateBad = runQualityGate({
      text: bad, platform: "linkedin" as const, idea: "AmphionLive live audio",
      evidenceFacts: ["496 HN points"], sourceUrl: "https://example.org/amphionlive",
    });
    const badCodes = gateBad.issues.map((i) => i.code);
    assert.ok(badCodes.includes("generic-opener"), `expected generic-opener: ${badCodes}`);
    assert.ok(badCodes.includes("dense-paragraph"), `expected dense-paragraph: ${badCodes}`);
    assert.ok(badCodes.includes("hashtag-placement"), `expected hashtag-placement: ${badCodes}`);
    const gateGood = runQualityGate({
      text: good, platform: "linkedin" as const, idea: "AmphionLive live audio",
      evidenceFacts: ["496 HN points"], sourceUrl: "https://example.org/amphionlive",
    });
    const goodCodes = gateGood.issues.map((i) => i.code);
    assert.ok(!goodCodes.includes("generic-opener") && !goodCodes.includes("dense-paragraph") && !goodCodes.includes("hashtag-placement") && !goodCodes.includes("missing-source-attribution"), `good draft flagged: ${goodCodes} ${JSON.stringify(gateGood.issues.filter(i=>["generic-opener","dense-paragraph","hashtag-placement","missing-source-attribution"].includes(i.code)))}`);
  });

  await test("LinkedIn Little Text preserves URLs, mentions, and trailing punctuation", () => {
    const input =
      "Read https://example.com/docs/v2_(beta)?a=1&b=2#anchor. Ping @[Alice](urn:li:person:abc_123) #Engineering";
    const formatted = formatLinkedInLittleText(input);

    assert.ok(
      formatted.commentary.includes("https://example.com/docs/v2_(beta)?a=1&b=2#anchor."),
      `URL was corrupted: ${formatted.commentary}`,
    );
    assert.ok(
      formatted.commentary.includes("@[Alice](urn:li:person:abc_123)"),
      `Mention was corrupted: ${formatted.commentary}`,
    );
    assert.ok(formatted.commentary.includes("{hashtag|\\#|Engineering}"));
    assert.equal(
      formatted.previewText,
      "Read https://example.com/docs/v2_(beta)?a=1&b=2#anchor. Ping @Alice #Engineering",
    );
  });

  await test("Approval sha256 hash integrity is preserved across LinkedIn preview & formatting", () => {
    const canonical =
      "Bounding WAL checkpoints keeps tail latency predictable (p99 < 15ms). #SQLite #Systems";
    const approvedHash = sha256Text(canonical);
    const preview = buildLinkedInPreview(canonical);

    assert.equal(preview.canonicalText, canonical);
    assert.equal(sha256Text(preview.canonicalText), approvedHash);
    assert.notEqual(preview.commentary, canonical);
  });

  await test("Optional Unicode emphasis is opt-in and never alters URLs or technical identifiers", () => {
    const input =
      "Use **bounded checkpoints** with `wal_autocheckpoint` and **api_v2** at https://example.com/wal_guide.";
    const disabled = formatLinkedInLittleText(input, { highlightImportantText: false });
    assert.ok(!disabled.commentary.includes("**"));
    assert.ok(disabled.commentary.includes("bounded checkpoints"));

    const enabled = applyAccessibleUnicodeEmphasis(input);
    assert.ok(!enabled.includes("bounded checkpoints")); // converted to Unicode bold
    assert.ok(enabled.includes("api_v2")); // technical identifier preserved
    assert.ok(enabled.includes("https://example.com/wal_guide")); // URL preserved
  });

  await test("LinkedInPublisher enforces 3000-char limit after Little Text expansion (offline)", async () => {
    let capturedBody: { commentary?: string } | null = null;
    const publisher = new LinkedInPublisher({
      apiBaseUrl: "https://mock.linkedin.local",
      fetchFn: (async (_url: unknown, init?: RequestInit) => {
        if (init?.method === "POST") {
          capturedBody = JSON.parse(String(init.body ?? "{}")) as { commentary?: string };
        }
        return new Response("", {
          status: 201,
          headers: { "x-restli-id": "urn:li:share:999" },
        });
      }) as typeof fetch,
    });

    process.env.SOCIQ_ENCRYPTION_KEY ||= "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const account: ISocialAccount = {
      _id: "acc-1",
      workspaceId: "ws-1",
      platform: "linkedin",
      accountId: "li_member_987654",
      accountHandle: "aria",
      displayName: "Aria",
      accountName: "Aria",
      isActive: true,
      publishingSupported: true,
      encryptedAccessToken: encryptSecret("fake-token"),
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      status: "connected",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const okResult = await publisher.publish({
      publicationId: "pub-1",
      workspaceId: "ws-1",
      platform: "linkedin",
      content: "Deterministic release notes (v1) #Engineering",
      account,
    });
    assert.equal(okResult.success, true);
    assert.equal(
      (capturedBody as { commentary?: string } | null)?.commentary,
      "Deterministic release notes \\(v1\\) {hashtag|\\#|Engineering}",
    );

    // 2995 chars with #Tag expands past 3000 chars in Little Text
    const nearLimit = "a".repeat(2990) + " #Tag";
    assert.ok(nearLimit.length <= LINKEDIN_CHAR_LIMIT);
    const tooLongResult = await publisher.publish({
      publicationId: "pub-2",
      workspaceId: "ws-1",
      platform: "linkedin",
      content: nearLimit,
      account,
    });
    assert.equal(tooLongResult.success, false);
    assert.equal(tooLongResult.errorCode, "CONTENT_TOO_LONG");
  });

  console.log(`\nAll ${passed} offline writing & LinkedIn tests passed.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
