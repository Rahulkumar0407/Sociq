/**
 * Offline structural-schema tests for SOCIQ boundaries (Workstream D).
 *
 * No network, database or LLM calls — only lib/content/schemas.ts.
 * Run with: npx tsx scripts/test-content-schemas.ts
 */

import {
  LinkedInPostPayloadSchema,
  PublicationPayloadSchema,
  safeParseGeneratedOutput,
  safeParseLinkedInPostPayload,
  safeParsePublicationPayload,
} from "@/lib/content/schemas";
import { validateFinalPost } from "@/lib/content/finalValidator";
import type { SocialPlatform } from "@/lib/types";

let passed = 0;
let failed = 0;

function assert(cond: boolean, label: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

/** Realistic shape the generator prompt asks the model to emit. */
const realisticGeneratedOutput = {
  canonical: {
    title: "Speculative Decoding Makes Inference Cheaper",
    text:
      "Speculative decoding pairs a small draft model with a larger verifier so one forward pass can accept multiple tokens. The result is lower latency at the same output distribution.",
    summary: "A draft model accelerates a verifier without changing its distribution.",
  },
  variants: [
    {
      platform: "linkedin",
      format: "linkedin_post",
      title: null,
      text:
        "Speculative decoding is not a quality shortcut — it is a latency shortcut. A small draft model proposes tokens, the large model verifies them in one pass, and accepted tokens cost a fraction of a full decode step.",
      metadata: {
        targetAudience: "ML engineers",
        characterCount: 224,
      },
    },
  ],
};

const validLinkedInPayload = {
  author: "urn:li:person:abc123_XYZ-9",
  commentary: "Shipping a small, well-verified change today.",
  visibility: "PUBLIC",
  distribution: {
    feedDistribution: "MAIN_FEED",
    targetEntities: [],
    thirdPartyDistributionChannels: [],
  },
  lifecycleState: "PUBLISHED",
  isReshareDisabledByAuthor: false,
};

function main(): void {
  console.log("==================================================");
  console.log("SOCIQ — Structural Schema Test Suite (Workstream D)");
  console.log("==================================================");

  // --------------------------------------------------------------------------
  // 1. Generated output contract (regression: real model output must pass)
  // --------------------------------------------------------------------------
  console.log("\n1. Generated Output Schema:");

  const realistic = safeParseGeneratedOutput(realisticGeneratedOutput);
  assert(realistic.success, "Realistic generated output (object canonical + variant text) passes");
  assert(
    realistic.success && realistic.data.canonical.text === realisticGeneratedOutput.canonical.text,
    "Canonical text is preserved as an object field",
  );
  assert(
    realistic.success && realistic.data.variants[0]?.text === realisticGeneratedOutput.variants[0].text,
    "Variant post body is read from 'text' (not 'content')",
  );
  assert(
    realistic.success && realistic.data.variants[0]?.title === null,
    "Nullable variant title (title: null) is accepted",
  );

  const missingVariants = safeParseGeneratedOutput({
    canonical: { text: "A canonical piece with no variants." },
  });
  assert(!missingVariants.success, "Missing 'variants' array fails");

  const canonicalAsString = safeParseGeneratedOutput({
    canonical: "This used to be the broken contract.",
    variants: [{ platform: "linkedin", text: "Variant body." }],
  });
  assert(!canonicalAsString.success, "Canonical as a string fails");

  const variantMissingText = safeParseGeneratedOutput({
    canonical: { text: "Valid canonical text." },
    variants: [{ platform: "linkedin", content: "Wrong field name." }],
  });
  assert(!variantMissingText.success, "Variant missing required 'text' fails");

  const emptyVariantText = safeParseGeneratedOutput({
    canonical: { text: "Valid canonical text." },
    variants: [{ platform: "linkedin", text: "" }],
  });
  assert(!emptyVariantText.success, "Variant with empty text fails");

  // --------------------------------------------------------------------------
  // 2. LinkedIn POST /rest/posts payload contract
  // --------------------------------------------------------------------------
  console.log("\n2. LinkedIn Post Payload Schema:");

  const validPayload = safeParseLinkedInPostPayload(validLinkedInPayload);
  assert(validPayload.success, "Valid LinkedIn REST payload passes");
  assert(
    validPayload.success && validPayload.data.visibility === "PUBLIC",
    "Visibility literal 'PUBLIC' is preserved",
  );

  const longCommentary = safeParseLinkedInPostPayload({
    ...validLinkedInPayload,
    commentary: "a".repeat(3001),
  });
  assert(!longCommentary.success, "3001-character commentary fails (> 3000 limit)");

  const emptyCommentary = safeParseLinkedInPostPayload({
    ...validLinkedInPayload,
    commentary: "",
  });
  assert(!emptyCommentary.success, "Empty commentary fails");

  const invalidAuthorUrn = safeParseLinkedInPostPayload({
    ...validLinkedInPayload,
    author: "https://www.linkedin.com/in/someone",
  });
  assert(!invalidAuthorUrn.success, "Invalid author URN fails");

  assert(
    LinkedInPostPayloadSchema.safeParse(validLinkedInPayload).success,
    "LinkedInPostPayloadSchema is exported and parses directly",
  );

  // --------------------------------------------------------------------------
  // 3. Publication API request body contract (must keep working)
  // --------------------------------------------------------------------------
  console.log("\n3. Publication Payload Schema:");

  const validPublicationBody = {
    contentVariantId: "variant_123",
    contentId: "content_123",
    platform: "linkedin",
    scheduledAt: "2026-11-08T09:00:00.000Z",
    timezone: "Asia/Kolkata",
    publishNow: false,
    socialAccountId: "account_123",
    reminderOffsetMinutes: 30,
    deliveryMode: "api",
    text: "Scheduled post body.",
    metadata: { source: "studio" },
  };
  const publication = safeParsePublicationPayload(validPublicationBody);
  assert(publication.success, "Valid publication API body parses");
  assert(
    publication.success && publication.data.deliveryMode === "api",
    "Publication deliveryMode is preserved",
  );

  assert(!safeParsePublicationPayload("not-an-object").success, "Non-object publication body fails");
  assert(!safeParsePublicationPayload(null).success, "Null publication body fails");
  assert(
    PublicationPayloadSchema.safeParse(validPublicationBody).success,
    "PublicationPayloadSchema is exported and parses directly",
  );

  // --------------------------------------------------------------------------
  // 4. Per-platform final validation contract (Phase 0 hardening)
  // --------------------------------------------------------------------------
  console.log("\n4. Per-Platform Final Validation Contract:");

  const linkedinValid = validateFinalPost({
    platform: "linkedin",
    idea: "Explain why caching reduces database read latency.",
    text: "Caching hot reads in memory cuts database load by avoiding repeated disk lookups on identical queries.",
    evidenceFacts: ["Caching hot reads reduces database load."],
  });
  assert(linkedinValid.accepted && !linkedinValid.blocked, "Active LinkedIn platform passes valid post");

  const unknownPlatform = validateFinalPost({
    platform: "tiktok" as unknown as SocialPlatform,
    idea: "Explain why caching reduces database read latency.",
    text: "Caching hot reads in memory cuts database load.",
    evidenceFacts: ["Caching hot reads reduces database load."],
  });
  assert(
    unknownPlatform.blocked &&
      unknownPlatform.issues.some((i) => i.code === "unsupported-platform" && i.blocking),
    "Unknown platform fails closed with blocking unsupported-platform issue",
  );

  const disabledPlatformSharedChecks = validateFinalPost({
    platform: "instagram",
    idea: "Explain why caching reduces database read latency.",
    text: "Caching hot reads cuts DB load. See https://unverified-example.invalid/report for details.",
    evidenceFacts: ["Caching hot reads reduces database load."],
  });
  assert(
    disabledPlatformSharedChecks.blocked &&
      disabledPlatformSharedChecks.issues.some((i) => i.code === "fabricated-url" && i.blocking),
    "Known-but-disabled platform still runs shared provenance/URL checks",
  );

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log("\n==================================================");
  console.log(`Result: ${passed} passed, ${failed} failed`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

main();
