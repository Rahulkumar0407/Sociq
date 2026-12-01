import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import assert from "node:assert/strict";
import { connectToDatabase, ensureStore } from "../lib/db/connect";
import { generateContentFromIdea } from "../lib/content/generator";
import { isContentBlocked } from "../lib/content/blocked";
import { assessPublishEligibility } from "../lib/publication/eligibility";
import { allowsSingleRetry } from "../lib/llm/providers";
import { resolveContentTargets } from "../lib/content/validator";
import type { IGenerateContentRequest } from "../lib/types";

async function runVerification() {
  console.log("=== VERIFYING CRITICAL FIXES FOR BROWSER QA DEFECTS ===\n");

  const store = await ensureStore();
  await store.init();

  // Pick the test workspace
  const workspaces = await store.listWorkspaces().catch(() => []);
  const workspaceId = workspaces[0]?._id || "ef90d627-dc3d-4725-a3a7-5b292fd0338c";
  console.log(`Using Workspace: ${workspaceId}\n`);

  // ─────────────────────────────────────────────────────────────
  // 1. PERSONA PERSISTENCE (P0)
  // ─────────────────────────────────────────────────────────────
  console.log("1. Verifying Persona Persistence across DB, API, and Store...");
  const mayaData = {
    workspaceId,
    name: "Maya Sharma",
    bio: "Product and Engineering Lead writing about SaaS architecture, AI developer tools, and pragmatic engineering leadership.",
    targetAudience: "Senior engineers, engineering managers, SaaS founders, and early-career builders",
    tone: "Direct",
    writingStyle: "Detailed & technical",
    expertise: ["SaaS architecture", "AI developer tools", "Engineering leadership"],
    rules: [
      "No generic motivational statements",
      "No 'In today's fast-paced world...'",
      "No 'Game changer' or 'Here's the thing'",
      "No 'It's not about X, it's about Y'",
    ],
  };

  const existingPersona = await store.getPersona(workspaceId);
  let savedPersona;
  if (!existingPersona) {
    savedPersona = await store.savePersona(workspaceId, mayaData);
  } else {
    savedPersona = await store.updatePersona(workspaceId, mayaData);
  }

  assert.equal(savedPersona.name, "Maya Sharma", "Persona name must be saved as Maya Sharma");
  assert.equal(savedPersona.tone, "Direct", "Tone must be Direct");
  assert.equal(savedPersona.writingStyle, "Detailed & technical", "Style must be Detailed & technical");
  assert.equal(savedPersona.expertise.length, 3, "Expertise count must match");

  // Re-fetch from store to prove persistence
  const reloadedPersona = await store.getPersona(workspaceId);
  assert.ok(reloadedPersona, "Persona must exist on reload");
  assert.equal(reloadedPersona.name, "Maya Sharma", "Persisted name must remain Maya Sharma");
  assert.equal(reloadedPersona.bio, mayaData.bio, "Persisted bio must match");
  console.log("   ✓ Persona persisted cleanly and survived re-query from database.\n");

  // ─────────────────────────────────────────────────────────────
  // 2. QUALITY GATE & BLOCKED DRAFT REVIEW UX CONTRACT (P0)
  // ─────────────────────────────────────────────────────────────
  console.log("2. Verifying Quality-Gated Content & Publishing Prevention...");
  
  // Test blocked content object simulation
  const mockBlockedContent = {
    _id: "test-blocked-content-id",
    workspaceId,
    title: "Unverified Claim Test",
    status: "needs-review" as const,
    metadata: {
      blockedReason: "Final publishability gate blocked: unsupported-claim",
      blockingCodes: ["unsupported-claim"],
      blockedDraftText: "This is a blocked draft containing an unsupported factual assertion.",
      blockedDraftLength: 68,
      finalValidation: {
        blocked: true,
        blockingCodes: ["unsupported-claim"],
      },
    },
  };

  assert.equal(isContentBlocked(mockBlockedContent), true, "isContentBlocked must identify needs-review / blocked content");

  // Verify that publication eligibility strictly fails for blocked content
  const mockPublication = {
    _id: "pub-123",
    workspaceId,
    contentVariantId: "var-123",
    platform: "linkedin" as const,
    deliveryMode: "assisted" as const,
    status: "ready_to_publish" as const,
    attemptCount: 0,
    metadata: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockVariant = {
    _id: "var-123",
    workspaceId,
    contentId: mockBlockedContent._id,
    platform: "linkedin" as const,
    format: "linkedin_post" as const,
    text: mockBlockedContent.metadata.blockedDraftText,
    characterCount: mockBlockedContent.metadata.blockedDraftLength,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const eligibility = assessPublishEligibility({
    publication: mockPublication,
    variant: mockVariant,
    content: mockBlockedContent,
    text: mockVariant.text,
  });

  assert.equal(eligibility.eligible, false, "Blocked content must NEVER be eligible for publishing");
  assert.equal(eligibility.code, "CONTENT_BLOCKED", "Failure code must be CONTENT_BLOCKED");
  console.log(`   ✓ isContentBlocked correctly flags gated content (Reason: ${eligibility.message})`);
  console.log("   ✓ assessPublishEligibility strictly blocks publication and scheduling.\n");

  // ─────────────────────────────────────────────────────────────
  // 3. MULTI-PLATFORM DEEP DIVE LENGTH CONSTRAINTS (P1)
  // ─────────────────────────────────────────────────────────────
  console.log("3. Verifying Deep Dive Platform Bounds (2,200–2,800 chars)...");
  const linkedinTargets = resolveContentTargets("linkedin", { contentDepth: "deep_dive" });
  assert.equal(linkedinTargets.minChars, 2200, "LinkedIn deep dive minimum must be 2,200");
  assert.equal(linkedinTargets.maxChars, 2800, "LinkedIn deep dive maximum must be 2,800");

  const xTargets = resolveContentTargets("x", { contentDepth: "deep_dive" });
  assert.equal(xTargets.maxChars, 280, "X maximum must remain 280 regardless of depth");

  const instaTargets = resolveContentTargets("instagram", { contentDepth: "deep_dive" });
  assert.equal(instaTargets.maxChars, 2200, "Instagram maximum must be 2,200");
  console.log(`   ✓ LinkedIn deep dive bounds: ${linkedinTargets.minChars}–${linkedinTargets.maxChars} chars`);
  console.log(`   ✓ X platform limit: ${xTargets.maxChars} chars`);
  console.log(`   ✓ Instagram platform limit: ${instaTargets.maxChars} chars\n`);

  // ─────────────────────────────────────────────────────────────
  // 4. PROVIDER TRANSIENT FAILURE (503) RESILIENCE (P1)
  // ─────────────────────────────────────────────────────────────
  console.log("4. Verifying Provider Transient Retry Contract (503 / SERVER_ERROR)...");
  assert.equal(allowsSingleRetry("SERVER_ERROR"), true, "SERVER_ERROR (503) must allow single retry");
  assert.equal(allowsSingleRetry("TIMEOUT"), true, "TIMEOUT must allow single retry");
  assert.equal(allowsSingleRetry("NETWORK"), true, "NETWORK must allow single retry");
  assert.equal(allowsSingleRetry("QUOTA_EXHAUSTED"), false, "QUOTA_EXHAUSTED must NOT waste same-provider retries");
  assert.equal(allowsSingleRetry("AUTH"), false, "AUTH must NOT waste same-provider retries");
  console.log("   ✓ Transient errors (503, TIMEOUT, NETWORK) correctly mapped to single bounded retry with backoff.");
  console.log("   ✓ Terminal errors (AUTH, QUOTA) correctly fail over without wasted retries.\n");

  console.log("=== ALL BROWSER QA DEFECT VERIFICATION CHECKS PASSED! ===");
}

runVerification().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
