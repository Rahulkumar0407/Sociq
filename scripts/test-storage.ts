import { MemoryBackend } from "@/lib/db/memoryStore";
import type {
  IActivity,
  IPost,
  ITopic,
} from "@/lib/types";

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

async function main(): Promise<void> {
  const store = new MemoryBackend();
  await store.init();

  const user = await store.createUser({ email: "owner@example.com", name: "Owner" });
  const ws = await store.createWorkspace({
    name: "Storage WS",
    slug: "storage-ws",
    ownerId: user._id!,
  });
  await store.createMembership({ userId: user._id!, workspaceId: ws._id!, role: "owner" });

  console.log("Topic persistence");
  const topic: ITopic = {
    workspaceId: ws._id!,
    title: "Storage Topic",
    url: "https://example.com/storage",
    urlHash: "sh",
    titleHash: "st",
    source: "Manual",
    discoveredAt: new Date(),
    status: "DISCOVERED",
  };
  const savedTopic = await store.saveTopic(ws._id!, topic);
  assert(!!savedTopic._id, "topic is persisted with an id");
  await store.updateTopic(ws._id!, savedTopic._id!, {
    status: "EVALUATED",
    editorialScore: 72,
    scoreBreakdown: {
      technicalSignificance: 14,
      novelty: 14,
      practicalImpact: 15,
      personaAlignment: 14,
      sourceQuality: 15,
    },
  });
  const reloaded = (await store.getTopics(ws._id!)).find((t) => t._id === savedTopic._id);
  assert(reloaded?.status === "EVALUATED", "topic update persists status");
  assert(reloaded?.editorialScore === 72, "topic update persists score");
  const byHash = await store.getTopicByHash(ws._id!, "sh", "st");
  assert(byHash?._id === savedTopic._id, "topic is retrievable by url/title hash");

  console.log("Post persistence (Legacy compatibility model)");
  const post: IPost = {
    workspaceId: ws._id!,
    topicId: savedTopic._id!,
    title: "Storage Post",
    content: "content",
    summary: "summary",
    whySelected: "why",
    whyNow: "now",
    sources: ["https://example.com/storage"],
    editorialScore: 72,
    scoreBreakdown: {
      technicalSignificance: 14,
      novelty: 14,
      practicalImpact: 15,
      personaAlignment: 14,
      sourceQuality: 15,
    },
    persona: "Byte",
    keyTakeaways: ["a", "b"],
    publishedAt: new Date(),
  };
  const savedPost = await store.savePost(ws._id!, post);
  assert(!!savedPost._id, "post is persisted with an id");
  const posts = await store.getPosts(ws._id!, 10);
  assert(posts.some((p) => p._id === savedPost._id), "post is retrievable");
  assert(posts[0].keyTakeaways.length === 2, "post preserves key takeaways array");

  console.log("Activity persistence");
  const activity: IActivity = {
    workspaceId: ws._id!,
    timestamp: new Date(),
    event: "post_published",
    topicTitle: "Storage Topic",
    postId: savedPost._id,
    score: 72,
  };
  await store.saveActivity(ws._id!, activity);
  const activities = await store.getActivities(ws._id!, 10);
  assert(activities.some((a) => a.event === "post_published"), "activity is persisted and retrievable");

  console.log("AgentState persistence (workspace-owned)");
  const initial = await store.getAgentState(ws._id!);
  assert(initial.workspaceId === ws._id!, "agent state is scoped to the workspace");
  assert(initial.isProcessing === false, "agent state defaults to not processing");
  const updated = await store.updateAgentState(ws._id!, {
    isProcessing: true,
    postsPublished: 3,
  });
  assert(updated.isProcessing === true, "agent state update persists processing lock");
  assert(updated.postsPublished === 3, "agent state update persists counters");

  // Second workspace has an independent agent state.
  const ws2 = await store.createWorkspace({
    name: "Second WS",
    slug: "second-ws",
    ownerId: user._id!,
  });
  const state2 = await store.getAgentState(ws2._id!);
  assert(
    state2.postsPublished === 0 && state2.isProcessing === false,
    "each workspace has its own isolated agent state",
  );

  console.log("\nUnified Content Architecture persistence (P1-1)");

  // 1. ContentIdea
  const idea = await store.createContentIdea(ws._id!, {
    workspaceId: ws._id!,
    title: "AI Inference Optimization at Scale",
    description: "Deep dive into model quantization and kernel fusion.",
    sourceType: "user",
    createdBy: user._id!,
  });
  assert(!!idea._id, "content idea is persisted with an id");
  const fetchedIdea = await store.getContentIdeaById(ws._id!, idea._id!);
  assert(fetchedIdea?.title === idea.title, "getContentIdeaById returns the created idea");
  assert(fetchedIdea?.sourceType === "user", "content idea persists sourceType");

  // 2. Content (Canonical)
  const content = await store.createContent(ws._id!, {
    workspaceId: ws._id!,
    ideaId: idea._id!,
    title: "Understanding vLLM and TensorRT-LLM",
    canonicalText: "High-throughput inference requires continuous batching...",
    status: "draft",
    createdBy: user._id!,
  });
  assert(!!content._id, "content is persisted with an id");
  assert(content.ideaId === idea._id!, "content links to ideaId");
  const updatedContent = await store.updateContent(ws._id!, content._id!, {
    status: "ready",
    canonicalText: "High-throughput inference requires continuous batching and PagedAttention...",
  });
  assert(updatedContent.status === "ready", "updateContent updates status");
  assert(
    updatedContent.canonicalText?.includes("PagedAttention") ?? false,
    "updateContent updates canonical text",
  );

  // 3. ContentVariant (Platform specific: LinkedIn + X)
  const linkedinVariant = await store.createContentVariant(ws._id!, {
    workspaceId: ws._id!,
    contentId: content._id!,
    platform: "linkedin",
    format: "linkedin_post",
    title: "Why Continuous Batching is the New Standard",
    text: "Here is why inference batching matters for production LLMs:\n\n1. PagedAttention eliminates memory fragmentation...",
    characterCount: 150,
  });
  assert(!!linkedinVariant._id, "linkedin variant created with id");
  assert(linkedinVariant.platform === "linkedin", "variant stores platform");

  const xVariant = await store.createContentVariant(ws._id!, {
    workspaceId: ws._id!,
    contentId: content._id!,
    platform: "x",
    format: "x_post",
    text: "vLLM + PagedAttention improves inference throughput by 24x. Here is the architecture breakdown 🧵👇",
    characterCount: 98,
  });
  assert(!!xVariant._id, "x variant created with id");

  const variants = await store.listContentVariantsByContent(ws._id!, content._id!);
  assert(variants.length === 2, "listContentVariantsByContent returns all variants for content");

  // 4. MediaAsset
  const media = await store.createMediaAsset(ws._id!, {
    workspaceId: ws._id!,
    contentId: content._id!,
    type: "image",
    provider: "generated",
    storagePath: "workspaces/storage-ws/media/paged_attention_diagram.png",
    publicUrl: "https://example.com/media/paged_attention.png",
    mimeType: "image/png",
    width: 1200,
    height: 630,
  });
  assert(!!media._id, "media asset created with id");
  const mediaList = await store.listMediaAssetsByContent(ws._id!, content._id!);
  assert(mediaList.length === 1 && mediaList[0]._id === media._id, "listMediaAssetsByContent returns media");

  // 5. Publication
  const pub = await store.createPublication(ws._id!, {
    workspaceId: ws._id!,
    contentVariantId: linkedinVariant._id!,
    status: "scheduled",
    scheduledAt: new Date(Date.now() + 3600000),
  });
  assert(!!pub._id, "publication created with id");
  assert(pub.status === "scheduled", "publication defaults to scheduled status");

  const updatedPub = await store.updatePublication(ws._id!, pub._id!, {
    status: "published",
    publishedAt: new Date(),
    externalPostId: "urn:li:share:1234567890",
  });
  assert(updatedPub.status === "published", "updatePublication updates status");
  assert(updatedPub.externalPostId === "urn:li:share:1234567890", "updatePublication stores externalPostId");

  const pubList = await store.listPublicationsByVariant(ws._id!, linkedinVariant._id!);
  assert(pubList.length === 1 && pubList[0].status === "published", "listPublicationsByVariant returns publications");

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
