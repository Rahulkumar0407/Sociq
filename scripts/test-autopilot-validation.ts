/**
 * Autopilot validation — offline verification (no LLM, no network, no DB).
 *
 * Proves that the autonomous publish path (`publishTopic`) runs the same
 * structural validation, quality gate and final publishability validator as
 * Studio, escalates unbacked claims to blocking, persists a draft-only IPost
 * (never an IPublication) on success, and rejects bad drafts.
 *
 * `publishTopic` is exercised with injected research + writer dependencies so
 * no model or network call happens. Production keeps calling the real
 * `performDeepResearch` / `generatePost` defaults.
 *
 * Run with: npx tsx scripts/test-autopilot-validation.ts
 */
import assert from "node:assert";
import { MemoryBackend } from "../lib/db/memoryStore";
import { generatePost } from "../lib/agent/writer";
import { performDeepResearch } from "../lib/agent/research";
import { publishTopic } from "../lib/agent/pipeline";
import type { IPersona, IPost, ITopic } from "../lib/types";

const TOPIC_TITLE = "Prefix caching for repeated prompts";
const TOPIC_URL = "https://research.example.org/prefix-caching";
const TOPIC_SNIPPET = "A production benchmark measured cache behavior across services.";

const SCORE_BREAKDOWN = {
  technicalSignificance: 8,
  novelty: 7,
  practicalImpact: 9,
  personaAlignment: 8,
  sourceQuality: 8,
};

/**
 * A clean, evidence-grounded draft: 900–1600 chars, no first-person
 * achievement claims, no absolute assertions, and only numbers present in the
 * injected research (40%, 2.1x).
 */
const VALID_CONTENT = [
  "Prefix caching is becoming a default choice for teams running repeated prompts in production. A recent production benchmark found that the gains collapse below a 40% cache acceptance rate. Above that threshold, the same workload delivered a 2.1x throughput improvement without changing the underlying model.",
  "",
  "The mechanism is simple to describe and harder to operate. Cache keys have to reflect the parts of the prompt that actually repeat, and invalidation has to happen when those parts change. A key that includes a request identifier will miss almost every time. A key that ignores the system prompt will return the wrong cached answer.",
  "",
  "That trade-off explains why the 40% threshold matters. Below it, the overhead of building and checking keys can outweigh the saved compute. Above it, the economics shift quickly because the cache serves the expensive part of the request.",
  "",
  "Teams evaluating the approach should measure acceptance rate before assuming a throughput win. The 2.1x result is a useful reference, not a promise for every workload. Workload shape, prompt length, and invalidation discipline decide the outcome.",
].join("\n");

/**
 * Same grounded draft with the research number swapped for an invented one.
 * The writer was told 40%; 97% appears nowhere in the idea, evidence or stories.
 */
const INVENTED_NUMBER_CONTENT = VALID_CONTENT.replaceAll("40%", "97%");

/** A leaked model JSON envelope carrying enough prose to pass length checks. */
const LEAKED_ENVELOPE_CONTENT = JSON.stringify({
  canonical: { title: TOPIC_TITLE, text: VALID_CONTENT },
  variants: [],
});

/** First-person experience claim with no story, idea or evidence backing. */
const FABRICATED_EXPERIENCE_CONTENT = [
  "When I scaled our team to 40 engineers, I learned that hiring speed matters less than clear ownership. Every new hire needed a written scope before the first commit, and the review load stayed flat once that became explicit.",
  "",
  "Ownership is not a title. It is the set of decisions a person can make without asking for permission. When scope is written down, engineers spend less time negotiating and more time shipping. The practice also makes on-call rotations easier to reason about because each service has a named owner.",
  "",
  "Teams often copy the org chart instead of the decision map. The difference shows up in review latency and incident response time. A clear decision map lets a growing team keep the same operating rhythm even as headcount grows.",
  "",
  "The useful lesson is to write scope before hiring, not after the first sprint. That habit keeps ownership explicit while the team is still small.",
].join("\n");

/** A story-backed draft: 71% and 840ms→310ms come from the story metrics. */
const STORY_BACKED_CONTENT = [
  "Prefix caching is often treated as a simple infrastructure toggle, yet the operational details decide whether it pays off. A rollout across repeated system prompts moved p99 latency from 840ms to 310ms and reached a 71% cache hit rate. That result came from careful key design, not from a larger model.",
  "",
  "The first version keyed on the full request, which included a timestamp. Hit rate stayed near zero because every key looked new. Narrowing the key to the stable prompt prefix changed the picture: repeated instructions started landing in cache, and the expensive prefill step stopped running for each call.",
  "",
  "A 71% hit rate is useful because it changes the cost profile without touching model quality. It also raises a maintenance question. When the system prompt changes, the old entries become stale, so invalidation has to follow the same boundary as the key.",
  "",
  "Teams evaluating prefix caching should start by measuring how much of the prompt actually repeats. The 840ms to 310ms result is a reference point, not a promise for a different workload.",
].join("\n");

/** Deterministic research fixture: no fetch, no LLM. */
const fakeResearch: typeof performDeepResearch = async () => ({
  fullText:
    "A production benchmark of prefix caching found that gains collapse below a 40% cache acceptance rate. " +
    "The same workload delivered a 2.1x throughput improvement once repeated prompts hit the cache. " +
    "Cache key design mattered more than raw model upgrades.",
  keyTakeaways: [
    "Gains collapse below a 40% cache acceptance rate.",
    "Throughput improved 2.1x when repeated prompts hit the cache.",
  ],
  codeSnippets: [],
  origin: "deterministic",
  extraction: { method: "snippet", charCount: 300 },
});

type SeedOptions = { story?: boolean };

interface Seeded {
  store: MemoryBackend;
  workspaceId: string;
  persona: IPersona;
  topic: ITopic;
}

let seedCount = 0;

async function seed(options: SeedOptions = {}): Promise<Seeded> {
  seedCount += 1;
  const store = new MemoryBackend();
  await store.init();

  const workspace = await store.createWorkspace({
    name: `Autopilot validation ${seedCount}`,
    slug: `autopilot-validation-${seedCount}`,
    ownerId: `user-${seedCount}`,
  });
  const workspaceId = workspace._id!;

  const persona = await store.savePersona(workspaceId, {
    workspaceId,
    name: "Maya",
    expertise: ["LLM inference optimization", "cache efficiency"],
    targetAudience: "backend engineers",
    tone: "analytical, direct",
    writingStyle: "editorial",
    rules: ["No motivational platitudes"],
  });

  if (options.story) {
    await store.createStory(workspaceId, {
      workspaceId,
      category: "RECEIPT",
      title: "Prefix caching rollout",
      detail: "Repeated system prompts now hit a stable cache prefix.",
      metrics: "840ms to 310ms p99, 71% cache hit rate",
      tags: ["prefix", "caching"],
    });
  }

  const topic = await store.saveTopic(workspaceId, {
    workspaceId,
    title: TOPIC_TITLE,
    url: TOPIC_URL,
    urlHash: `url-hash-${seedCount}`,
    titleHash: `title-hash-${seedCount}`,
    source: "RSS",
    snippet: TOPIC_SNIPPET,
    discoveredAt: new Date(),
    status: "EVALUATED",
    editorialScore: 8.2,
    scoreBreakdown: SCORE_BREAKDOWN,
  });

  return { store, workspaceId, persona, topic };
}

function draftFor(topic: ITopic, content: string): Partial<IPost> {
  return {
    title: topic.title,
    content,
    summary: "Prefix caching changes the economics of repeated prompts.",
    whySelected:
      "The source measures a concrete caching effect relevant to the persona's infrastructure focus.",
    whyNow: "Fresh production measurements make this trade-off actionable this week.",
    sources: [topic.url],
    keyTakeaways: ["The acceptance-rate threshold decides whether caching pays off."],
    generation: {
      version: 1,
      origin: "model",
      provider: "test-provider",
      model: "test-model",
      recordedAt: new Date().toISOString(),
      validated: false,
    },
  };
}

async function runPublish(
  seeded: Seeded,
  content: string,
): Promise<string | undefined> {
  const fakeGenerate: typeof generatePost = async (topic) =>
    draftFor(topic, content);

  return publishTopic(
    seeded.workspaceId,
    seeded.topic,
    8.2,
    SCORE_BREAKDOWN,
    seeded.persona,
    seeded.store,
    {},
    { research: fakeResearch, generate: fakeGenerate },
  );
}

async function assertRejected(
  seeded: Seeded,
  postId: string | undefined,
  expectedCode: string,
): Promise<void> {
  assert.strictEqual(postId, undefined, "rejected draft returns no post id");
  const savedTopic = (await seeded.store.getTopics(seeded.workspaceId))[0];
  assert.ok(savedTopic, "topic still exists");
  assert.strictEqual(savedTopic.status, "REJECTED", "topic is REJECTED");
  assert.ok(
    (savedTopic.rejectionReason || "").includes(expectedCode),
    `rejection reason names ${expectedCode} (got: ${savedTopic.rejectionReason})`,
  );
  assert.strictEqual(
    (await seeded.store.getPosts(seeded.workspaceId)).length,
    0,
    "no IPost persisted for a rejected draft",
  );
  assert.strictEqual(
    (await seeded.store.listPublications(seeded.workspaceId)).length,
    0,
    "no IPublication created for a rejected draft",
  );
}

async function assertAccepted(seeded: Seeded, postId: string | undefined): Promise<IPost> {
  assert.ok(postId, "accepted draft returns a post id");
  const savedTopic = (await seeded.store.getTopics(seeded.workspaceId))[0];
  assert.strictEqual(savedTopic.status, "ACCEPTED", "topic is ACCEPTED");

  const posts = await seeded.store.getPosts(seeded.workspaceId);
  assert.strictEqual(posts.length, 1, "exactly one IPost persisted");
  const post = posts[0];
  assert.strictEqual(post._id, postId, "returned id matches the persisted post");
  assert.strictEqual(post.topicId, seeded.topic._id, "post is tied to the topic");
  assert.ok(post.content.length > 0, "post has content");
  assert.ok(post.publishedAt instanceof Date, "post has a creation timestamp");

  // IPost is draft-only writing. Publication truth lives on IPublication,
  // which the autonomous path must never create here.
  assert.strictEqual(
    (await seeded.store.listPublications(seeded.workspaceId)).length,
    0,
    "no IPublication created for an accepted draft",
  );
  assert.strictEqual(
    (post as unknown as { platform?: string }).platform,
    undefined,
    "persisted object is an IPost, not a platform publication",
  );
  return post;
}

async function main(): Promise<void> {
  console.log("▶ Autopilot validation tests");

  // (a) Fabricated number absent from research, idea and stories.
  {
    const seeded = await seed();
    const postId = await runPublish(seeded, INVENTED_NUMBER_CONTENT);
    await assertRejected(seeded, postId, "unverified-number");
    console.log("  ✓ invented 97% number rejected, no post saved");
  }

  // (b) Leaked model JSON envelope instead of prose.
  {
    const seeded = await seed();
    const postId = await runPublish(seeded, LEAKED_ENVELOPE_CONTENT);
    await assertRejected(seeded, postId, "json-envelope");
    console.log("  ✓ leaked JSON envelope rejected, no post saved");
  }

  // (c) Fabricated first-person experience with no story/evidence backing.
  {
    const seeded = await seed();
    const postId = await runPublish(seeded, FABRICATED_EXPERIENCE_CONTENT);
    await assertRejected(seeded, postId, "possible-fabricated-experience");
    console.log("  ✓ fabricated first-person experience rejected, no post saved");
  }

  // (d) Grounded, clean draft: accepted and persisted as a draft-only IPost.
  {
    const seeded = await seed();
    const postId = await runPublish(seeded, VALID_CONTENT);
    const post = await assertAccepted(seeded, postId);
    assert.strictEqual(post.content, VALID_CONTENT, "clean draft persisted without repair");
    assert.ok(
      post.content.length >= 900 && post.content.length <= 1600,
      "accepted draft meets the autonomous 900–1600 char target",
    );
    assert.ok(post.content.includes("40%"), "evidence-backed number survived");
    assert.strictEqual(
      post.generation?.validator,
      "final-validator",
      "accepted model text is stamped as final-validator checked",
    );
    assert.strictEqual(post.generation?.validated, true, "accepted text marked validated");
    assert.strictEqual(
      post.generation?.textSha256?.length,
      64,
      "provenance records the sha256 of the persisted text",
    );
    console.log("  ✓ grounded draft accepted as one draft-only IPost");
  }

  // (e) Story-backed number remains accepted.
  {
    const seeded = await seed({ story: true });
    const postId = await runPublish(seeded, STORY_BACKED_CONTENT);
    const post = await assertAccepted(seeded, postId);
    assert.strictEqual(post.content, STORY_BACKED_CONTENT, "story-backed draft persisted without repair");
    assert.ok(
      post.content.length >= 900 && post.content.length <= 1600,
      "story-backed draft meets the autonomous 900–1600 char target",
    );
    assert.ok(post.content.includes("71%"), "story-backed number survived");
    assert.strictEqual(post.generation?.validated, true, "story-backed text validated");
    console.log("  ✓ story-backed draft accepted as one draft-only IPost");
  }

  console.log("✅ All autopilot validation tests passed.");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Autopilot validation tests failed:", err);
  process.exit(1);
});
