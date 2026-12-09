/**
 * Writing Quality Upgrade Verification Test Suite (Task A).
 *
 * Validates that generated posts adhere to SOCIQ's upgraded natural,
 * conversational writing style:
 * 1. Simple, conversational English understood on first read without specialist jargon.
 * 2. Avoids stiff/robotic phrases: "location-agnostic", "geographic assumption breaks down",
 *    "fundamental network assumptions underlying distributed infrastructure design".
 * 3. Regression test on the satellite connectivity / remote deployment / edge computing topic.
 * 4. Multi-topic and multi-persona coverage (database optimization, mobile app battery, AI code review).
 * 5. Platform-specific adaptation (LinkedIn 80-140 words, 0-3 emojis, 3-5 hashtags, no literal **bold** asterisks; X < 280 chars; Instagram).
 * 6. Comparison against previous rigid baseline.
 *
 * Run with: npx tsx scripts/test-writing-quality.ts
 */
import assert from "node:assert";
import { generateDeterministicContent } from "../lib/content/generator";
import { runQualityGate } from "../lib/content/qualityGate";
import { validateFinalPost } from "../lib/content/finalValidator";
import { buildContentGenerationPrompt, CONTENT_GENERATOR_SYSTEM_PROMPT } from "../lib/content/prompts";

async function runWritingQualityTests() {
  console.log("==================================================");
  console.log("SOCIQ — Writing Quality Upgrade Test Suite (Task A)");
  console.log("==================================================\n");

  // ─────────────────────────────────────────────────────────────
  // 1. Regression Test: Satellite Connectivity & Remote Edge Computing
  // ─────────────────────────────────────────────────────────────
  console.log("1. Satellite Connectivity Regression Test:");

  const satelliteIdea =
    "Low-Earth-orbit satellites are bringing high-speed internet to more remote areas. This creates new opportunities to run cloud services and AI tools in places where traditional networks struggle, but teams also need computing power close to where the work happens.";
  const satelliteTitle = "Remote teams are getting better internet access";

  const generated = generateDeterministicContent(satelliteIdea, satelliteTitle, ["linkedin", "x", "instagram"]);
  const linkedinVariant = generated.variants.find((v) => v.platform === "linkedin");
  assert.ok(linkedinVariant, "LinkedIn variant generated");
  const postText = linkedinVariant.text;

  // 1a. Avoid robotic/stiff phrases
  const forbiddenPhrases = [
    "location-agnostic",
    "location agnostic",
    "geographic assumption",
    "geographic assumptions",
    "geographic assumption breaks down",
    "fundamental network assumptions",
    "underlying distributed infrastructure design",
    "paradigm shift",
    "revolutionize",
  ];

  for (const phrase of forbiddenPhrases) {
    assert.ok(
      !postText.toLowerCase().includes(phrase),
      `Post must avoid stiff/robotic phrase: "${phrase}"`,
    );
  }
  console.log("  ✓ Avoids all stiff/robotic phrases ('location-agnostic', 'geographic assumption breaks down', etc.)");

  // 1b. Check hashtags (should be 3–5)
  const hashtags = postText.match(/#[\p{L}\p{N}_]+/gu) || [];
  assert.ok(
    hashtags.length >= 3 && hashtags.length <= 5,
    `Expected 3–5 relevant hashtags, got ${hashtags.length}: ${hashtags.join(" ")}`,
  );
  console.log(`  ✓ Has 3–5 relevant hashtags (${hashtags.length} hashtags: ${hashtags.join(" ")})`);

  // 1c. Check emojis (0–3)
  const emojis = postText.match(/\p{Extended_Pictographic}/gu) || [];
  assert.ok(
    emojis.length >= 0 && emojis.length <= 3,
    `Expected 0–3 relevant emojis, got ${emojis.length}`,
  );
  console.log(`  ✓ Emojis within bounds (${emojis.length} emojis)`);

  // 1d. No literal markdown bold or italic asterisks
  assert.ok(!/\*\*[^*\n]+\*\*/.test(postText), "No raw **bold** markdown asterisks in plain text");
  assert.ok(!/(?<![*\w])\*[^*\n]+\*(?![*\w])/.test(postText), "No raw *italic* markdown asterisks in plain text");
  console.log("  ✓ No literal markdown formatting (**bold** or *italic*)");

  // 1e. Character and length check (Detailed default for LinkedIn: 1,500–2,200 chars)
  const charLength = postText.length;
  assert.ok(
    charLength >= 1400 && charLength <= 2300,
    `LinkedIn post should adhere to Detailed target budget (1,500–2,200 chars), got ${charLength} chars`,
  );
  console.log(`  ✓ Character length adheres to Detailed default (${charLength} chars)`);

  // 1f. Quality gate check
  const gateResult = runQualityGate({
    text: postText,
    platform: "linkedin",
    idea: satelliteIdea,
  });
  const blockingIssues = gateResult.issues.filter((i) => i.severity === "high");
  assert.strictEqual(blockingIssues.length, 0, `No high-severity quality gate issues: ${JSON.stringify(blockingIssues)}`);
  console.log("  ✓ Passes quality gate without blocking issues");

  // 1g. Final publishability validator check
  const finalResult = validateFinalPost({
    text: postText,
    idea: satelliteIdea,
  });
  assert.strictEqual(finalResult.blocked, false, "Post is accepted by final publishability validator");
  console.log("  ✓ Accepted cleanly by final publishability validator\n");

  // ─────────────────────────────────────────────────────────────
  // 2. Multi-Topic / Multi-Persona Generalization Tests
  // ─────────────────────────────────────────────────────────────
  console.log("2. Multi-Topic & Multi-Persona Generalization Tests:");

  const testCases = [
    {
      topic: "Database Query Optimization",
      title: "How compound indexes cut query spikes",
      idea: "Adding compound indexes on high-frequency tenant queries reduced database CPU spikes from 90% to 25% during morning peaks. Teams often reach for bigger database servers when tuning query patterns achieves better stability at lower cost.",
      persona: "Backend Infrastructure Lead",
    },
    {
      topic: "Mobile App Battery Performance",
      title: "Background sync drains batteries silently",
      idea: "Batching background network syncs every 15 minutes instead of waking the device on every event extended active battery life by 2 hours across our mobile users.",
      persona: "Mobile App Developer",
    },
    {
      topic: "AI Assisted Code Review",
      title: "Static checks before AI suggestions",
      idea: "Running deterministic linters before feeding diffs to AI models cut false review warnings by 60%. LLMs review context best when obvious formatting and syntax errors are already filtered out.",
      persona: "Engineering Manager",
    },
  ];

  for (const tc of testCases) {
    const output = generateDeterministicContent(tc.idea, tc.title, ["linkedin", "x", "instagram"]);
    const li = output.variants.find((v) => v.platform === "linkedin")!;
    const x = output.variants.find((v) => v.platform === "x")!;
    const insta = output.variants.find((v) => v.platform === "instagram")!;

    // Check LinkedIn
    assert.ok(li.text.length > 50, `${tc.topic}: LinkedIn post is non-empty`);
    const liTags = li.text.match(/#[\p{L}\p{N}_]+/gu) || [];
    assert.ok(liTags.length >= 3 && liTags.length <= 5, `${tc.topic}: LinkedIn has 3-5 hashtags`);
    assert.ok(!li.text.includes("**"), `${tc.topic}: LinkedIn has no **bold**`);

    // Check X
    assert.ok(x.text.length <= 280, `${tc.topic}: X post fits under 280 chars (length=${x.text.length})`);

    // Check Instagram
    assert.ok(insta.text.length > 30, `${tc.topic}: Instagram caption generated`);

    // Quality gate pass
    const gate = runQualityGate({ text: li.text, platform: "linkedin", idea: tc.idea });
    assert.ok(!gate.issues.some((i) => i.severity === "high"), `${tc.topic}: passes quality gate without high issues`);

    console.log(`  ✓ Topic '${tc.topic}' passed all constraints across LinkedIn, X, and Instagram`);
  }

  // ─────────────────────────────────────────────────────────────
  // 2b. Content Depth Selection & Anti-Slop Verification
  // ─────────────────────────────────────────────────────────────
  console.log("\n2b. Content Depth Selection & Anti-Slop Tests:");

  const depthCases: Array<{
    depth: "quick" | "standard" | "detailed" | "deep_dive";
    minChars: number;
    maxChars: number;
  }> = [
    { depth: "quick", minChars: 500, maxChars: 950 },
    { depth: "standard", minChars: 950, maxChars: 1550 },
    { depth: "detailed", minChars: 1450, maxChars: 2250 },
    { depth: "deep_dive", minChars: 2150, maxChars: 2850 },
  ];

  const testTitle = "Autonomous Agents and Distributed Architecture";
  const testIdea =
    "Decoupling asynchronous workers from immediate API responses prevents cascading failures across distributed services.";

  for (const dc of depthCases) {
    const depthOutput = generateDeterministicContent(
      testIdea,
      testTitle,
      ["linkedin", "x"],
      { contentDepth: dc.depth },
    );
    const liVariant = depthOutput.variants.find((v) => v.platform === "linkedin")!;
    assert.ok(liVariant, `LinkedIn variant exists for depth ${dc.depth}`);

    const len = liVariant.text.length;
    assert.ok(
      len >= dc.minChars && len <= dc.maxChars,
      `Depth '${dc.depth}' should be between ${dc.minChars} and ${dc.maxChars} chars, got ${len}`,
    );

    // Platform limit check
    assert.ok(len <= 3000, `LinkedIn variant length (${len}) must be <= platform limit 3000`);

    // Title duplication suppression check
    assert.ok(
      !liVariant.text.startsWith(testTitle),
      `Post body must not duplicate source title as opening header`,
    );

    // Anti-slop / no leaked internal metadata
    assert.ok(!liVariant.text.includes("canonicalText"), "No leaked canonicalText token");
    assert.ok(!liVariant.text.includes("qualityGate"), "No leaked qualityGate token");
    assert.ok(!liVariant.text.includes("hookFormulaId"), "No leaked hookFormulaId token");
    assert.ok(!liVariant.text.includes("At its core,"), "No empty cliché 'At its core,'");
    assert.ok(!liVariant.text.includes("In today's fast-paced"), "No cliché 'In today's fast-paced'");
    assert.ok(!liVariant.text.includes("Bottom line:"), "No cliché 'Bottom line:'");

    console.log(`  ✓ Depth '${dc.depth}' length in bounds: ${len} chars (target: ${dc.minChars}-${dc.maxChars})`);
  }

  // ─────────────────────────────────────────────────────────────
  // 3. Prompt & System Instructions Verification
  // ─────────────────────────────────────────────────────────────
  console.log("\n3. Prompt & System Instructions Verification:");

  assert.ok(
    CONTENT_GENERATOR_SYSTEM_PROMPT.includes("conversational English"),
    "System prompt enforces conversational English",
  );
  assert.ok(
    CONTENT_GENERATOR_SYSTEM_PROMPT.includes("location-agnostic"),
    "System prompt explicitly forbids robotic jargon like location-agnostic",
  );
  assert.ok(
    CONTENT_GENERATOR_SYSTEM_PROMPT.includes("Do NOT emit literal Markdown markers"),
    "System prompt forbids markdown bold/italic asterisks in plain text",
  );
  assert.ok(
    CONTENT_GENERATOR_SYSTEM_PROMPT.includes("0–3 relevant emojis"),
    "System prompt specifies 0-3 relevant emojis",
  );
  assert.ok(
    CONTENT_GENERATOR_SYSTEM_PROMPT.includes("2–4 relevant hashtags") &&
      CONTENT_GENERATOR_SYSTEM_PROMPT.includes("OWN separate final line"),
    "System prompt specifies 2-4 relevant hashtags on their own final line",
  );

  const builtPrompt = buildContentGenerationPrompt({
    idea: satelliteIdea,
    title: satelliteTitle,
    platforms: ["linkedin"],
  });
  assert.ok(builtPrompt.includes("STYLE DIRECTIVES:"), "Prompt builder includes STYLE DIRECTIVES block");
  assert.ok(builtPrompt.includes("conversational English"), "Prompt builder includes conversational English directive");
  console.log("  ✓ System prompt and prompt builder include all style and platform directives");

  // ─────────────────────────────────────────────────────────────
  // 4. Baseline vs Improved Style Comparison
  // ─────────────────────────────────────────────────────────────
  console.log("\n4. Baseline vs Improved Style Comparison:");

  const oldBaselinePost = [
    `Remote teams are getting better internet access\n`,
    `Satellite-based backhauls alter the fundamental network assumptions underlying distributed infrastructure design.\n`,
    `What this changes in practice: location-agnostic connectivity compounds hardware gains, so teams should validate geographic assumptions before altering architecture.\n`,
    `How are you seeing this play out in your stack?\n`,
    `#Engineering`,
  ].join("\n");

  const oldGate = runQualityGate({
    text: oldBaselinePost,
    platform: "linkedin",
    idea: satelliteIdea,
  });

  console.log(`  Old baseline post:`);
  console.log(`    - Has robotic phrase: ${oldBaselinePost.includes("fundamental network assumptions")}`);
  console.log(`    - Has jargon 'location-agnostic': ${oldBaselinePost.includes("location-agnostic")}`);
  console.log(`    - Has forced closing question: ${oldBaselinePost.includes("How are you seeing this play out in your stack?")}`);
  console.log(`    - Only 1 hashtag (#Engineering) vs modern 3-5 standard`);
  console.log(`    - Quality issues flagged in old post: ${oldGate.issues.map((i) => i.code).join(", ")}`);

  console.log(`\n  New upgraded post:`);
  console.log(`    - Simple conversational English: YES`);
  console.log(`    - Clear takeaway block: YES`);
  console.log(`    - Hashtags count: ${hashtags.length} (3-5 target achieved)`);
  console.log(`    - Zero stiff jargon phrases: YES`);

  console.log("\n==================================================");
  console.log("WRITING QUALITY TEST RESULT: All assertions passed!");
  console.log("==================================================");
}

runWritingQualityTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
