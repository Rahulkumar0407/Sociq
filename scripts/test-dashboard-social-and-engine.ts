import { randomUUID } from "crypto";
import "./loadEnv";
import { MemoryBackend } from "../lib/db/memoryStore";

async function main() {
  console.log("=== Testing Social Accounts & Persona Command Center Integration ===");

  const store = new MemoryBackend();
  await store.init();
  const testWorkspaceId = "test-ws-" + Date.now();

  console.log("1. Creating test workspace...");
  const userId = randomUUID();
  const user = await store.createUser({ _id: userId, email: `tester-${Date.now()}@sociq.ai`, name: "Lead Architect" });
  const ws = await store.createWorkspace({ name: "Autonomous Systems Lab", slug: "asl-" + Date.now(), ownerId: user._id! });
  const workspaceId = ws._id!;

  console.log("2. Creating persona...");
  const persona = await store.savePersona(workspaceId, {
    workspaceId,
    name: "Alex Vance",
    bio: "Lead Systems Architect researching distributed AI runtime performance.",
    expertise: ["AI Infrastructure", "Autonomous Agents", "Distributed Systems"],
    targetAudience: "Engineers and founders",
    tone: "Analytical",
    writingStyle: "Editorial",
    rules: ["Focus on concrete measurements", "Avoid hype buzzwords"],
  });
  console.log("Persona created:", persona.name);

  console.log("3. Testing social accounts CRUD...");
  const xAcc = await store.createSocialAccount(workspaceId, {
    workspaceId,
    platform: "x",
    accountHandle: "@alex_systems",
    displayName: "Alex Vance",
    isActive: true,
    status: "connected",
    publishingSupported: true,
  });
  console.log("Created X account:", xAcc.accountHandle, "active:", xAcc.isActive);

  const liAcc = await store.createSocialAccount(workspaceId, {
    workspaceId,
    platform: "linkedin",
    accountHandle: "@alex-vance-systems",
    displayName: "Alex Vance",
    isActive: false,
    status: "connected",
    publishingSupported: true,
  });
  console.log("Created LinkedIn account:", liAcc.accountHandle, "active:", liAcc.isActive);

  let accounts = await store.listSocialAccounts(workspaceId);
  console.log(`Listed ${accounts.length} social accounts.`);
  if (accounts.length !== 2) throw new Error("Expected 2 social accounts");

  console.log("4. Setting LinkedIn as active target...");
  await store.setActiveSocialAccount(workspaceId, liAcc._id!);
  const updatedLi = await store.getSocialAccount(workspaceId, liAcc._id!);
  console.log("LinkedIn is now active:", updatedLi?.isActive);
  if (!updatedLi?.isActive) throw new Error("LinkedIn was not marked active");

  console.log("5. Testing post synthesis and activity logging...");
  const post = await store.savePost(workspaceId, {
    workspaceId,
    topicId: "topic-1",
    title: "Why Distributed AI Runtimes Are Shifting to WASM and Edge Compute",
    content: "Detailed breakdown of the architectural shift towards edge compilation...",
    summary: "WASM at the edge enables sub-millisecond cold starts for autonomous persona agents.",
    whySelected: "Directly addresses core runtime efficiency bottlenecks.",
    whyNow: "Emerging edge standards deployed this week.",
    sources: ["https://arxiv.org/abs/2402.00000"],
    editorialScore: 9.2,
    scoreBreakdown: {
      technicalSignificance: 9.5,
      novelty: 9.0,
      practicalImpact: 9.2,
      personaAlignment: 9.4,
      sourceQuality: 9.0,
    },
    persona: persona.name,
    keyTakeaways: ["Sub-ms cold starts", "Memory isolation", "Universal portable weights"],
    publishedAt: new Date(),
  });
  console.log("Post saved:", post.title);

  await store.saveActivity(workspaceId, {
    workspaceId,
    timestamp: new Date(),
    event: "post_published",
    topicTitle: post.title,
    postId: post._id,
    score: post.editorialScore,
  });

  const posts = await store.getPosts(workspaceId);
  console.log(`Posts generated/stored in workspace: ${posts.length}`);
  if (posts.length !== 1) throw new Error("Expected 1 post");

  const activities = await store.getActivities(workspaceId);
  console.log(`Activities logged in ledger: ${activities.length}`);
  if (activities.length !== 1) throw new Error("Expected 1 activity");

  console.log("\n✅ ALL TESTS PASSED SUCCESSFULLY!");
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
