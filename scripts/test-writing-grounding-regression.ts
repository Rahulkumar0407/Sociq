import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { analyzeProvenance } from "../lib/content/provenance";
import { assessPublishEligibility } from "../lib/publication/eligibility";
import { reconcileAmbiguousPublication } from "../lib/publication/idempotency";

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function run() {
  // 1. ed-1: "Clean automation turns a multi-hour investigation into a five-minute verification."
  const edFindings = analyzeProvenance({
    text: "Git bisect needs roughly 7 runs for 100 commits. Clean automation turns a multi-hour investigation into a five-minute verification.",
    idea: "Explain git bisect and when to use it.",
    evidenceFacts: ["Bisect needs ~log2(n) runs; 100 commits ~7 checks; needs a reliable repro script; flaky tests mislead."],
  });
  const edUnsupported = edFindings.filter((f) => f.provenance === "UNSUPPORTED");
  assert.equal(edUnsupported.length, 1, "five-minute / multi-hour claim must be flagged UNSUPPORTED");

  // 2. ps-1: "The extra round-trip adds a few milliseconds of latency." vs "It eliminated every duplicate post we saw after the change."
  const psFindings = analyzeProvenance({
    text: "The extra round-trip adds a few milliseconds of latency. It eliminated every duplicate post we saw after the change.",
    idea: "Why I stopped chasing silent auto-retries on ambiguous webhook timeouts.",
    evidenceFacts: ["Reconciling state before retrying eliminated duplicate side effects in our queue."],
    stories: [
      {
        _id: "s1",
        workspaceId: "ws1",
        category: "SCAR",
        title: "Webhook timeout duplicate post incident",
        detail: "When a third-party POST timed out after 10s, our old retry worker resent it and created a duplicate external post. Moving timeouts to a reconciling state and querying the provider ID first stopped all duplicates.",
        tags: ["reliability"],
      },
    ],
  });
  const psUnsupported = psFindings.filter((f) => f.provenance === "UNSUPPORTED");
  assert.equal(psUnsupported.length, 1, "few milliseconds claim must be flagged UNSUPPORTED");
  assert.ok(psUnsupported[0].sentence.includes("few milliseconds"));

  // 3. Automatic publishing cannot accept unsupported duration/latency claims even if earlier gate marked validated=true
  const draftText = "The extra round-trip adds a few milliseconds of latency, while reconciling stopped duplicates.";
  const elig = assessPublishEligibility({
    publication: {
      platform: "linkedin",
      deliveryMode: "api",
      contentId: "c1",
      contentVariantId: "v1",
    },
    content: {
      _id: "c1",
      workspaceId: "ws1",
      ideaId: "i1",
      title: "Webhook retries",
      status: "ready",
      metadata: {
        generation: {
          version: 1,
          origin: "model",
          recordedAt: new Date().toISOString(),
          validated: true,
          textSha256: sha256(draftText),
          researchSources: ["https://example.com/webhooks"],
        },
      },
    },
    variant: {
      _id: "v1",
      workspaceId: "ws1",
      contentId: "c1",
      platform: "linkedin",
      format: "linkedin_post",
      text: draftText,
      characterCount: draftText.length,
    },
    idea: {
      _id: "i1",
      workspaceId: "ws1",
      title: "Why I stopped chasing silent auto-retries on ambiguous webhook timeouts.",
      description: "Reconciling state before retrying eliminated duplicate side effects in our queue.",
      sourceType: "user",
    },
    text: draftText,
    platformMethodSupported: true,
  });
  assert.equal(elig.eligible, false, "Autopublish must reject ungrounded duration/latency claims even if validated=true");
  assert.equal(elig.code, "UNSUPPORTED_DURATION_CLAIM");

  // 4. Reconciliation must NOT treat missing provider resource ID as definitive proof of failed publication
  const rec = reconcileAmbiguousPublication(
    {
      _id: "pub-1",
      workspaceId: "ws1",
      contentVariantId: "v-1",
      platform: "linkedin",
      deliveryMode: "api",
      status: "reconciling",
      scheduledAt: new Date(Date.now() - 60_000),
      contentId: "c-1",
      externalPostId: undefined,
      metadata: { reconcileStartedAt: new Date(Date.now() - 60_000).toISOString() },
    },
    new Date(),
  );
  assert.equal(rec.maySend, false, "Missing externalPostId during reconciliation must never authorize automatic resend");
  assert.equal(rec.verdict, "needs_human");

  console.log("WRITING GROUNDING & RECONCILIATION REGRESSION: 4/4 passed");
}

run();
