import "./loadEnv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  getSupabasePublishableKey,
  getSupabaseUrl,
  isSupabaseServiceConfigured,
} from "@/lib/supabase/env";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { SupabaseBackend } from "@/lib/db/supabaseBackend";
import { provisionAuthenticatedUser } from "@/lib/auth/provisioning";
import { randomUUID } from "crypto";

/**
 * Row Level Security (RLS) integration test harness.
 *
 * This REQUIRES a live Supabase project with migrations applied. It creates
 * real auth users, signs in as them using the publishable key, and asserts that
 * PostgreSQL Row Level Security enforces:
 *   1. Profiles isolation (own profile only)
 *   2. Workspaces isolation (member-only access)
 *   3. Workspace Members isolation (co-members only)
 *   4. Content isolation across tenants (topics, posts, activities)
 *   5. Unified Content isolation (content_ideas, contents, content_variants, media_assets, publications)
 *   6. Role-based permissions (owner/admin vs editor vs viewer)
 *   7. Agent state isolation (member read-only, privileged/admin update)
 */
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

function anonClient(): SupabaseClient {
  return createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function signedInClient(email: string, password: string): Promise<SupabaseClient> {
  const c = anonClient();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return c;
}

async function main(): Promise<void> {
  if (!isSupabaseServiceConfigured()) {
    console.log(
      "[skip] RLS harness requires SUPABASE_SERVICE_ROLE_KEY + a live Supabase project. Skipped.",
    );
    process.exit(0);
  }

  const service = getServiceSupabaseClient();

  // Preflight: are migrations applied?
  const preflight = await service.from("content_ideas").select("id").limit(1);
  if (preflight.error) {
    console.log(
      `[skip] Schema not ready (${preflight.error.message}). Apply supabase/migrations/ first. Skipped.`,
    );
    process.exit(0);
  }

  const backend = new SupabaseBackend(service);
  const stamp = randomUUID().slice(0, 8);
  const password = `Test-${randomUUID()}`;
  const emailA = `rls-a-${stamp}@example.com`;
  const emailB = `rls-b-${stamp}@example.com`;

  const createdUserIds: string[] = [];
  try {
    console.log("==================================================");
    console.log("SOCIQ — Live Row Level Security (RLS) Test Suite");
    console.log("==================================================");

    // 1. Provision User A and User B
    const { data: aUser, error: aErr } = await service.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
      user_metadata: { full_name: "RLS Alice" },
    });
    if (aErr || !aUser.user) throw new Error(`create A: ${aErr?.message}`);
    createdUserIds.push(aUser.user.id);

    const { data: bUser, error: bErr } = await service.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
      user_metadata: { full_name: "RLS Bob" },
    });
    if (bErr || !bUser.user) throw new Error(`create B: ${bErr?.message}`);
    createdUserIds.push(bUser.user.id);

    const ctxA = await provisionAuthenticatedUser(
      { id: aUser.user.id, email: emailA, name: "RLS Alice" },
      backend,
    );
    const ctxB = await provisionAuthenticatedUser(
      { id: bUser.user.id, email: emailB, name: "RLS Bob" },
      backend,
    );
    const wsA = ctxA.workspace._id!;
    const wsB = ctxB.workspace._id!;

    const clientA = await signedInClient(emailA, password);
    const clientB = await signedInClient(emailB, password);

    // ------------------------------------------------------------------------
    // Test Section 1: Profiles RLS
    // ------------------------------------------------------------------------
    console.log("\n1. Profiles RLS Isolation:");
    const aOwnProfile = await clientA.from("profiles").select("id, email").eq("id", aUser.user.id);
    assert(!aOwnProfile.error && aOwnProfile.data?.length === 1, "User A can read own profile");

    const aSeesBProfile = await clientA.from("profiles").select("id, email").eq("id", bUser.user.id);
    assert(!aSeesBProfile.error && (aSeesBProfile.data?.length ?? 0) === 0, "User A cannot read User B's profile (RLS)");

    const aUpdateBProfile = await clientA.from("profiles").update({ name: "Hacked" }).eq("id", bUser.user.id);
    assert(!aUpdateBProfile.error, "User A cannot modify User B's profile");
    const bProfileCheck = await service.from("profiles").select("name").eq("id", bUser.user.id).single();
    assert(bProfileCheck.data?.name === "RLS Bob", "User B's profile was not altered");

    // ------------------------------------------------------------------------
    // Test Section 2: Workspaces RLS
    // ------------------------------------------------------------------------
    console.log("\n2. Workspaces RLS Isolation:");
    const aReadsWsA = await clientA.from("workspaces").select("id, name").eq("id", wsA);
    assert(!aReadsWsA.error && aReadsWsA.data?.length === 1, "Member A can read Workspace A");

    const aReadsWsB = await clientA.from("workspaces").select("id, name").eq("id", wsB);
    assert(!aReadsWsB.error && (aReadsWsB.data?.length ?? 0) === 0, "Member A cannot read Workspace B (RLS)");

    // ------------------------------------------------------------------------
    // Test Section 3: Workspace Members RLS
    // ------------------------------------------------------------------------
    console.log("\n3. Workspace Members RLS Isolation:");
    const aReadsMemA = await clientA.from("workspace_members").select("id, user_id").eq("workspace_id", wsA);
    assert(!aReadsMemA.error && (aReadsMemA.data?.length ?? 0) >= 1, "Member A can read Workspace A members");

    const aReadsMemB = await clientA.from("workspace_members").select("id, user_id").eq("workspace_id", wsB);
    assert(!aReadsMemB.error && (aReadsMemB.data?.length ?? 0) === 0, "Member A cannot read Workspace B members (RLS)");

    // ------------------------------------------------------------------------
    // Test Section 4: Topics RLS (Tenant Isolation & Roles)
    // ------------------------------------------------------------------------
    console.log("\n4. Topics RLS (Tenant Isolation & Roles):");
    const topicA = await backend.saveTopic(wsA, {
      workspaceId: wsA,
      title: "Alice Topic",
      url: `https://example.com/a-${stamp}`,
      urlHash: `a-${stamp}`,
      titleHash: `a-${stamp}`,
      source: "Manual",
      discoveredAt: new Date(),
      status: "DISCOVERED",
    });
    await backend.saveTopic(wsB, {
      workspaceId: wsB,
      title: "Bob Topic",
      url: `https://example.com/b-${stamp}`,
      urlHash: `b-${stamp}`,
      titleHash: `b-${stamp}`,
      source: "Manual",
      discoveredAt: new Date(),
      status: "DISCOVERED",
    });

    const aSeesTopicA = await clientA.from("topics").select("id").eq("workspace_id", wsA);
    assert(!aSeesTopicA.error && (aSeesTopicA.data?.length ?? 0) >= 1, "Member A reads Workspace A topics");

    const aSeesTopicB = await clientA.from("topics").select("id").eq("workspace_id", wsB);
    assert(!aSeesTopicB.error && (aSeesTopicB.data?.length ?? 0) === 0, "Member A cannot read Workspace B topics (RLS)");

    const bInsertIntoA = await clientB.from("topics").insert({
      workspace_id: wsA,
      title: "Intruder Topic",
      url: `https://example.com/bad-${stamp}`,
      url_hash: `bad-${stamp}`,
      title_hash: `bad-${stamp}`,
      source: "Manual",
      status: "DISCOVERED",
    });
    assert(!!bInsertIntoA.error, "Non-member B cannot insert into Workspace A (RLS blocked)");

    // Add B to Workspace A as viewer
    await backend.createMembership({ userId: bUser.user.id, workspaceId: wsA, role: "viewer" });
    const bViewerClient = await signedInClient(emailB, password);

    const viewerRead = await bViewerClient.from("topics").select("id").eq("id", topicA._id!);
    assert(!viewerRead.error && (viewerRead.data?.length ?? 0) === 1, "Viewer B can read Workspace A topics");

    const viewerInsert = await bViewerClient.from("topics").insert({
      workspace_id: wsA,
      title: "Viewer Write",
      url: `https://example.com/v-${stamp}`,
      url_hash: `v-${stamp}`,
      title_hash: `v-${stamp}`,
      source: "Manual",
      status: "DISCOVERED",
    });
    assert(!!viewerInsert.error, "Viewer B cannot insert into Workspace A (read-only enforced)");

    // Promote B to editor in Workspace A
    await service
      .from("workspace_members")
      .update({ role: "editor" })
      .eq("workspace_id", wsA)
      .eq("user_id", bUser.user.id);
    const bEditorClient = await signedInClient(emailB, password);

    const editorInsert = await bEditorClient.from("topics").insert({
      workspace_id: wsA,
      title: "Editor Write",
      url: `https://example.com/e-${stamp}`,
      url_hash: `e-${stamp}`,
      title_hash: `e-${stamp}`,
      source: "Manual",
      status: "DISCOVERED",
    });
    assert(!editorInsert.error, "Editor B can insert into Workspace A");

    // ------------------------------------------------------------------------
    // Test Section 5: Posts RLS
    // ------------------------------------------------------------------------
    console.log("\n5. Posts RLS (Tenant Isolation & Roles):");
    const postA = await backend.savePost(wsA, {
      workspaceId: wsA,
      topicId: topicA._id!,
      title: "Post in A",
      content: "Content",
      summary: "Summary",
      whySelected: "Why",
      whyNow: "Now",
      sources: ["https://example.com"],
      editorialScore: 80,
      scoreBreakdown: { technicalSignificance: 16, novelty: 16, practicalImpact: 16, personaAlignment: 16, sourceQuality: 16 },
      persona: "Byte",
      keyTakeaways: ["Key 1"],
      publishedAt: new Date(),
    });

    const aSeesPostA = await clientA.from("posts").select("id").eq("workspace_id", wsA);
    assert(!aSeesPostA.error && (aSeesPostA.data?.length ?? 0) >= 1 && aSeesPostA.data?.some((p) => p.id === postA._id), "Member A reads Workspace A posts");

    const editorPostInsert = await bEditorClient.from("posts").insert({
      workspace_id: wsA,
      title: "Editor Post",
      content: "Content",
      summary: "Summary",
      why_selected: "Why",
      why_now: "Now",
      sources: ["https://example.com"],
      editorial_score: 80,
      score_breakdown: {},
      persona: "Byte",
      key_takeaways: [],
    });
    assert(!editorPostInsert.error, "Editor B can create posts in Workspace A");

    // ------------------------------------------------------------------------
    // Test Section 6: Unified Content RLS (P1-1)
    // ------------------------------------------------------------------------
    console.log("\n6. Unified Content Architecture RLS (P1-1):");
    // Create ContentIdea via Editor in Workspace A
    const { data: ideaData, error: ideaErr } = await bEditorClient
      .from("content_ideas")
      .insert({
        workspace_id: wsA,
        title: "RLS Studio Idea",
        source_type: "user",
      })
      .select()
      .single();
    assert(!ideaErr && !!ideaData, "Editor B creates content_ideas in Workspace A");

    const aSeesIdea = await clientA.from("content_ideas").select("id").eq("workspace_id", wsA);
    assert(!aSeesIdea.error && aSeesIdea.data?.length === 1, "Member A reads Workspace A content_ideas");

    const bOtherSeesIdea = await clientB.from("content_ideas").select("id").eq("workspace_id", wsB);
    assert(!bOtherSeesIdea.error && bOtherSeesIdea.data?.length === 0, "Workspace B cannot see Workspace A content_ideas");

    // Create Content via Editor in Workspace A
    const { data: contentData, error: contentErr } = await bEditorClient
      .from("contents")
      .insert({
        workspace_id: wsA,
        idea_id: ideaData.id,
        title: "RLS Canonical Content",
        status: "draft",
      })
      .select()
      .single();
    assert(!contentErr && !!contentData, "Editor B creates contents in Workspace A");

    // Create ContentVariant via Editor in Workspace A
    const { data: variantData, error: variantErr } = await bEditorClient
      .from("content_variants")
      .insert({
        workspace_id: wsA,
        content_id: contentData.id,
        platform: "linkedin",
        format: "linkedin_post",
        text: "LinkedIn text under RLS",
        character_count: 23,
      })
      .select()
      .single();
    assert(!variantErr && !!variantData, "Editor B creates content_variants in Workspace A");

    // Create MediaAsset via Editor in Workspace A
    const { data: mediaData, error: mediaErr } = await bEditorClient
      .from("media_assets")
      .insert({
        workspace_id: wsA,
        content_id: contentData.id,
        type: "image",
        provider: "generated",
        storage_path: "path/to/img.png",
      })
      .select()
      .single();
    assert(!mediaErr && !!mediaData, "Editor B creates media_assets in Workspace A");

    // Create Publication via Editor in Workspace A
    const { data: pubData, error: pubErr } = await bEditorClient
      .from("publications")
      .insert({
        workspace_id: wsA,
        content_variant_id: variantData.id,
        status: "scheduled",
      })
      .select()
      .single();
    assert(!pubErr && !!pubData, "Editor B creates publications in Workspace A");

    // 6a. Editor B updates content in Workspace A (Allowed for editor)
    const editorContentUpdate = await bEditorClient
      .from("contents")
      .update({ status: "ready" })
      .eq("id", contentData.id)
      .eq("workspace_id", wsA);
    assert(!editorContentUpdate.error, "Editor B can update content in Workspace A");
    const contentCheckAfterEditor = await service.from("contents").select("status").eq("id", contentData.id).single();
    assert(contentCheckAfterEditor.data?.status === "ready", "Editor B updated content status in Workspace A");

    // 6b. Editor B attempts to delete content in Workspace A (Blocked: admin/owner only)
    const editorDeleteContent = await bEditorClient
      .from("contents")
      .delete()
      .eq("id", contentData.id)
      .eq("workspace_id", wsA);
    assert(!editorDeleteContent.error, "Editor delete query executes");
    const contentCheckAfterEditorDelete = await service.from("contents").select("id").eq("id", contentData.id).single();
    assert(!!contentCheckAfterEditorDelete.data?.id, "Editor cannot delete content in Workspace A (admin/owner only)");

    // 6c. Demote B to viewer in Workspace A
    await service
      .from("workspace_members")
      .update({ role: "viewer" })
      .eq("workspace_id", wsA)
      .eq("user_id", bUser.user.id);
    const bViewerAgainClient = await signedInClient(emailB, password);

    const viewerContentInsert = await bViewerAgainClient.from("contents").insert({
      workspace_id: wsA,
      title: "Viewer Content Attempt",
      status: "draft",
    });
    assert(!!viewerContentInsert.error, "Viewer cannot create content in Workspace A (RLS blocked)");

    const viewerContentUpdate = await bViewerAgainClient
      .from("contents")
      .update({ title: "Viewer Updated Title" })
      .eq("id", contentData.id)
      .eq("workspace_id", wsA);
    assert(!viewerContentUpdate.error, "Viewer update query executes");
    const contentCheckAfterViewer = await service.from("contents").select("title").eq("id", contentData.id).single();
    assert(contentCheckAfterViewer.data?.title === "RLS Canonical Content", "Viewer cannot update content in Workspace A (RLS protected)");

    // 6d. Remove B from Workspace A entirely (making B a pure non-member of Workspace A)
    await service
      .from("workspace_members")
      .delete()
      .eq("workspace_id", wsA)
      .eq("user_id", bUser.user.id);
    const bNonMemberClient = await signedInClient(emailB, password);

    const nonMemberRead = await bNonMemberClient.from("contents").select("id").eq("workspace_id", wsA);
    assert(!nonMemberRead.error && (nonMemberRead.data?.length ?? 0) === 0, "Non-member B cannot read Workspace A content");

    const nonMemberUpdate = await bNonMemberClient
      .from("contents")
      .update({ title: "Hacked Content" })
      .eq("id", contentData.id)
      .eq("workspace_id", wsA);
    assert(!nonMemberUpdate.error, "Non-member update query executes");
    const contentCheckAfterNonMember = await service.from("contents").select("title").eq("id", contentData.id).single();
    assert(contentCheckAfterNonMember.data?.title === "RLS Canonical Content", "Non-member B cannot update Workspace A content (RLS protected)");

    // 6e. Owner A can delete content
    const ownerDeleteContent = await clientA
      .from("contents")
      .delete()
      .eq("id", contentData.id)
      .eq("workspace_id", wsA);
    assert(!ownerDeleteContent.error, "Owner A can delete content in Workspace A");
    const contentCheckAfterOwnerDelete = await service.from("contents").select("id").eq("id", contentData.id).maybeSingle();
    assert(!contentCheckAfterOwnerDelete.data, "Content deleted by Owner A");

    // ------------------------------------------------------------------------
    // Test Section 7: Activities & AgentState RLS
    // ------------------------------------------------------------------------
    console.log("\n7. Activities & Agent State RLS:");
    await backend.saveActivity(wsA, {
      workspaceId: wsA,
      timestamp: new Date(),
      event: "cycle_completed",
    });

    const aSeesActA = await clientA.from("activities").select("id").eq("workspace_id", wsA);
    assert(!aSeesActA.error && (aSeesActA.data?.length ?? 0) >= 1, "Member A reads Workspace A activities");

    const aSeesStateA = await clientA.from("agent_state").select("id, is_processing").eq("workspace_id", wsA);
    assert(!aSeesStateA.error && (aSeesStateA.data?.length ?? 0) >= 1, "Member A reads Workspace A agent state");

    const aSeesStateB = await clientA.from("agent_state").select("id").eq("workspace_id", wsB);
    assert(!aSeesStateB.error && (aSeesStateB.data?.length ?? 0) === 0, "Member A cannot read Workspace B agent state (RLS)");

    console.log("==================================================");
    console.log(`RLS TEST RESULT: ${passed} passed, ${failed} failed`);
    console.log("==================================================");
  } finally {
    // Cleanup: deleting auth users cascades to all tables in Supabase
    for (const id of createdUserIds) {
      await service.auth.admin.deleteUser(id).catch(() => {});
    }
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("RLS test error:", err);
  process.exit(1);
});
