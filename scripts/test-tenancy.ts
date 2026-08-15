import { MemoryBackend } from "@/lib/db/memoryStore";
import { LEGACY_WORKSPACE_ID, type IMembership, type IPost, type ITopic } from "@/lib/types";
import type { StorageBackend } from "@/lib/db/backend";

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
  const store: StorageBackend = new MemoryBackend();

  console.log("User model");
  const user = await store.createUser({ email: "Ada@Example.com", name: "Ada" });
  assert(!!user._id, "user is persisted with _id");
  assert(user.email === "ada@example.com", "email is normalized to lowercase");
  const byId = await store.getUserById(user._id!);
  assert(byId?.email === user.email, "getUserById returns the user");
  const byEmail = await store.getUserByEmail("ADA@EXAMPLE.COM");
  assert(byEmail?._id === user._id, "getUserByEmail is case-insensitive");
  let duplicateThrew = false;
  try {
    await store.createUser({ email: "ada@example.com" });
  } catch {
    duplicateThrew = true;
  }
  assert(duplicateThrew, "duplicate email is rejected");

  console.log("Workspace model");
  const ws = await store.createWorkspace({
    name: "Ada's Workspace",
    slug: "adas-workspace",
    ownerId: user._id!,
  });
  assert(!!ws._id, "workspace is persisted with _id");
  assert(ws.ownerId === user._id, "workspace stores ownerId reference");
  const wsById = await store.getWorkspaceById(ws._id!);
  assert(wsById?.slug === "adas-workspace", "getWorkspaceById returns the workspace");
  const wsB = await store.createWorkspace({
    name: "Grace's Workspace",
    slug: "graces-workspace",
    ownerId: user._id!,
  });
  let dupWsThrew = false;
  try {
    await store.createWorkspace({ name: "Other", slug: "ADAS-WORKSPACE", ownerId: user._id! });
  } catch {
    dupWsThrew = true;
  }
  assert(dupWsThrew, "duplicate workspace slug is rejected");

  console.log("Membership model");
  const membership: IMembership = await store.createMembership({
    userId: user._id!,
    workspaceId: ws._id!,
    role: "owner",
  });
  assert(!!membership._id, "membership is persisted with _id");
  assert(membership.role === "owner", "membership stores role");
  const fetched = await store.getMembership(user._id!, ws._id!);
  assert(fetched?._id === membership._id, "getMembership returns the record");
  const listed = await store.listMembershipsForUser(user._id!);
  assert(listed.length === 1 && listed[0]._id === membership._id, "listMembershipsForUser returns records");
  let dupMembershipThrew = false;
  try {
    await store.createMembership({ userId: user._id!, workspaceId: ws._id!, role: "editor" });
  } catch {
    dupMembershipThrew = true;
  }
  assert(dupMembershipThrew, "duplicate userId+workspaceId membership is rejected");

  console.log("Topic workspaceId");
  const topic: ITopic = {
    workspaceId: ws._id!,
    title: "Test Topic",
    url: "https://example.com/test",
    urlHash: "uhash",
    titleHash: "thash",
    source: "Manual",
    discoveredAt: new Date(),
    status: "DISCOVERED",
  };
  const savedTopic = await store.saveTopic(ws._id!, topic);
  assert(savedTopic.workspaceId === ws._id!, "topic persists workspaceId");
  const topicByHash = await store.getTopicByHash(ws._id!, "uhash", "thash");
  assert(topicByHash?.workspaceId === ws._id!, "getTopicByHash returns topic with workspaceId");
  const topicB = await store.saveTopic(wsB._id!, {
    ...topic,
    workspaceId: wsB._id!,
    title: "Workspace B Topic",
    url: "https://example.com/workspace-b",
    urlHash: "workspace-b-url-hash",
    titleHash: "workspace-b-title-hash",
  });
  const topicsA = await store.getTopics(ws._id!);
  const topicsB = await store.getTopics(wsB._id!);
  assert(
    topicsA.some((item) => item._id === savedTopic._id) &&
      !topicsA.some((item) => item._id === topicB._id),
    "workspace A cannot read workspace B topics",
  );
  assert(
    topicsB.some((item) => item._id === topicB._id) &&
      !topicsB.some((item) => item._id === savedTopic._id),
    "workspace B cannot read workspace A topics",
  );

  console.log("Post workspaceId");
  const post: IPost = {
    workspaceId: ws._id!,
    topicId: savedTopic._id!,
    title: "Test Post",
    content: "body",
    summary: "summary",
    whySelected: "why",
    whyNow: "now",
    sources: [],
    editorialScore: 1,
    scoreBreakdown: { technicalSignificance: 0, novelty: 0, practicalImpact: 0, personaAlignment: 0, sourceQuality: 0 },
    persona: "Byte",
    keyTakeaways: [],
    publishedAt: new Date(),
  };
  const savedPost = await store.savePost(ws._id!, post);
  assert(savedPost.workspaceId === ws._id!, "post persists workspaceId");
  const posts = await store.getPosts(ws._id!, 10);
  assert(posts.some((p) => p._id === savedPost._id && p.workspaceId === ws._id!), "getPosts returns post with workspaceId");
  const savedPostB = await store.savePost(wsB._id!, {
    ...post,
    workspaceId: wsB._id!,
    topicId: topicB._id!,
    title: "Workspace B Post",
  });
  assert(
    (await store.getPosts(ws._id!)).every((item) => item.workspaceId === ws._id!),
    "workspace A cannot read workspace B posts",
  );
  assert(
    (await store.getPosts(wsB._id!)).every((item) => item.workspaceId === wsB._id!) &&
      (await store.getPosts(wsB._id!)).some((item) => item._id === savedPostB._id),
    "workspace B cannot read workspace A posts",
  );

  console.log("Activity workspaceId");
  await store.saveActivity(ws._id!, {
    workspaceId: ws._id!,
    timestamp: new Date(),
    event: "topic_discovered",
    topicTitle: "Test Topic",
  });
  await store.saveActivity(wsB._id!, {
    workspaceId: wsB._id!,
    timestamp: new Date(),
    event: "topic_discovered",
    topicTitle: "Workspace B Topic",
  });
  const activities = await store.getActivities(ws._id!, 10);
  assert(activities.some((a) => a.workspaceId === ws._id!), "activity persists workspaceId");
  assert(
    activities.every((item) => item.workspaceId === ws._id!),
    "workspace A cannot read workspace B activities",
  );
  assert(
    (await store.getActivities(wsB._id!)).every(
      (item) => item.workspaceId === wsB._id!,
    ),
    "workspace B cannot read workspace A activities",
  );

  console.log("Write isolation");
  let mismatchedWriteThrew = false;
  try {
    await store.saveTopic(ws._id!, { ...topicB, workspaceId: wsB._id! });
  } catch {
    mismatchedWriteThrew = true;
  }
  assert(mismatchedWriteThrew, "mismatched workspace write is rejected");
  await store.updateTopic(ws._id!, topicB._id!, { status: "PUBLISHED" });
  assert(
    (await store.getTopics(wsB._id!)).find((item) => item._id === topicB._id)
      ?.status === "DISCOVERED",
    "workspace A cannot update workspace B topics",
  );
  let missingContextThrew = false;
  try {
    await store.getTopics("");
  } catch {
    missingContextThrew = true;
  }
  assert(missingContextThrew, "missing workspace context is rejected");

  console.log("AgentState workspace isolation");
  const stateA = await store.updateAgentState(ws._id!, {
    isProcessing: true,
    postsPublished: 10,
    topicsDiscovered: 50,
  });
  const stateB = await store.getAgentState(wsB._id!);
  assert(stateA.isProcessing === true, "workspace A agent state has active lock");
  assert(stateB.isProcessing === false, "workspace B agent state lock remains unaffected by workspace A");
  assert(stateB.postsPublished === 0, "workspace B counters remain isolated from workspace A");
  assert(stateA.postsPublished === 10, "workspace A counters persist independently");

  console.log("Unified Content Architecture workspace isolation (P1-1)");
  // 1. ContentIdea isolation
  const ideaA = await store.createContentIdea(ws._id!, {
    workspaceId: ws._id!,
    title: "Idea A",
    sourceType: "user",
  });
  const ideaB = await store.createContentIdea(wsB._id!, {
    workspaceId: wsB._id!,
    title: "Idea B",
    sourceType: "user",
  });
  assert((await store.listContentIdeas(ws._id!)).some((i) => i._id === ideaA._id), "Workspace A sees Idea A");
  assert(!(await store.listContentIdeas(ws._id!)).some((i) => i._id === ideaB._id), "Workspace A cannot see Idea B");
  assert(!(await store.getContentIdeaById(ws._id!, ideaB._id!)), "Workspace A cannot fetch Idea B by id");

  // 2. Content isolation
  const contentA = await store.createContent(ws._id!, {
    workspaceId: ws._id!,
    ideaId: ideaA._id!,
    title: "Content A",
    status: "draft",
  });
  const contentB = await store.createContent(wsB._id!, {
    workspaceId: wsB._id!,
    ideaId: ideaB._id!,
    title: "Content B",
    status: "draft",
  });
  assert((await store.listContents(ws._id!)).some((c) => c._id === contentA._id), "Workspace A sees Content A");
  assert(!(await store.listContents(ws._id!)).some((c) => c._id === contentB._id), "Workspace A cannot see Content B");
  assert(!(await store.getContentById(ws._id!, contentB._id!)), "Workspace A cannot fetch Content B by id");

  // 3. ContentVariant isolation
  const varA = await store.createContentVariant(ws._id!, {
    workspaceId: ws._id!,
    contentId: contentA._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text: "LinkedIn text A",
    characterCount: 15,
  });
  const varB = await store.createContentVariant(wsB._id!, {
    workspaceId: wsB._id!,
    contentId: contentB._id!,
    platform: "linkedin",
    format: "linkedin_post",
    text: "LinkedIn text B",
    characterCount: 15,
  });
  assert((await store.listContentVariantsByContent(ws._id!, contentA._id!)).length === 1, "Workspace A lists variants for Content A");
  assert((await store.listContentVariantsByContent(ws._id!, contentB._id!)).length === 0, "Workspace A cannot list variants for Content B");
  assert(!(await store.getContentVariantById(ws._id!, varB._id!)), "Workspace A cannot fetch Variant B by id");

  // 4. MediaAsset isolation
  const mediaA = await store.createMediaAsset(ws._id!, {
    workspaceId: ws._id!,
    contentId: contentA._id!,
    type: "image",
    provider: "generated",
    storagePath: "wsA/img.png",
    mimeType: "image/png",
  });
  assert(!!mediaA._id, "Workspace A creates MediaAsset");
  assert((await store.listMediaAssetsByContent(ws._id!, contentA._id!)).length === 1, "Workspace A lists media for Content A");
  assert((await store.listMediaAssetsByContent(ws._id!, contentB._id!)).length === 0, "Workspace A cannot list media for Content B");
  assert(!(await store.getMediaAssetById(ws._id!, "non-existent")), "Non-existent media asset returns null");

  // 5. Publication isolation
  const pubA = await store.createPublication(ws._id!, {
    workspaceId: ws._id!,
    contentVariantId: varA._id!,
    status: "scheduled",
  });
  const pubB = await store.createPublication(wsB._id!, {
    workspaceId: wsB._id!,
    contentVariantId: varB._id!,
    status: "scheduled",
  });
  assert((await store.listPublications(ws._id!)).some((p) => p._id === pubA._id), "Workspace A lists Publication A");
  assert(!(await store.listPublications(ws._id!)).some((p) => p._id === pubB._id), "Workspace A cannot list Publication B");
  assert(!(await store.getPublicationById(ws._id!, pubB._id!)), "Workspace A cannot fetch Publication B by id");

  console.log("Legacy backward compatibility");
  const legacyTopic = await store.saveTopic(LEGACY_WORKSPACE_ID, {
    workspaceId: LEGACY_WORKSPACE_ID,
    title: "Legacy Topic",
    url: "https://example.com/legacy",
    urlHash: "lhash",
    titleHash: "lthash",
    source: "Manual",
    discoveredAt: new Date(),
    status: "DISCOVERED",
  });
  assert(legacyTopic.workspaceId === LEGACY_WORKSPACE_ID, "legacy workspace topic persists");
  assert(
    (await store.getTopics(LEGACY_WORKSPACE_ID)).some(
      (item) => item._id === legacyTopic._id,
    ),
    "legacy workspace remains readable",
  );
  assert((await store.getAgentState(ws._id!)).agentName === "Byte", "existing agent state behavior preserved (workspace-scoped)");

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
