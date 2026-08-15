import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ContentFormat,
  ContentSourceType,
  ContentStatus,
  IActivity,
  IAgentState,
  IContent,
  IContentIdea,
  IContentVariant,
  IMediaAsset,
  IMembership,
  IPost,
  IPublication,
  ITopic,
  IUser,
  IWorkspace,
  MediaProvider,
  MediaType,
  MembershipRole,
  PublicationStatus,
  ScoreBreakdown,
  SocialPlatform,
  TopicSource,
  TopicStatus,
} from "@/lib/types";
import type { CreateUserInput, StorageBackend } from "@/lib/db/backend";

function requireWorkspaceId(workspaceId: string): string {
  if (!workspaceId?.trim()) {
    throw new Error("A workspaceId is required for tenant-owned storage access.");
  }
  return workspaceId;
}

function assertWorkspaceMatch(workspaceId: string, entityWorkspaceId: string): void {
  if (entityWorkspaceId !== workspaceId) {
    throw new Error("Entity workspaceId does not match the storage workspace context.");
  }
}

function toDate(value: string | null | undefined): Date | undefined {
  return value ? new Date(value) : undefined;
}

/* ------------------------------- row shapes ------------------------------- */
interface ProfileRow {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}
interface WorkspaceRow {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
}
interface MemberRow {
  id: string;
  workspace_id: string;
  user_id: string;
  role: MembershipRole;
  created_at: string;
  updated_at: string;
}
interface TopicRow {
  id: string;
  workspace_id: string;
  title: string;
  url: string;
  url_hash: string;
  title_hash: string;
  source: string;
  snippet: string | null;
  discovered_at: string;
  status: string;
  editorial_score: number | null;
  score_breakdown: ScoreBreakdown | null;
  rejection_reason: string | null;
  acceptance_reason: string | null;
  published_at: string | null;
}
interface PostRow {
  id: string;
  workspace_id: string;
  topic_id: string | null;
  title: string;
  content: string;
  summary: string;
  why_selected: string;
  why_now: string;
  sources: string[];
  editorial_score: number;
  score_breakdown: ScoreBreakdown;
  persona: string;
  key_takeaways: string[];
  published_at: string;
}
interface ActivityRow {
  id: string;
  workspace_id: string;
  event_at: string;
  event: string;
  topic_title: string | null;
  topic_url: string | null;
  score: number | null;
  reason: string | null;
  post_id: string | null;
  metadata: Record<string, unknown> | null;
}
interface AgentStateRow {
  id: string;
  workspace_id: string;
  agent_name: string;
  is_processing: boolean;
  last_run_at: string | null;
  last_discovery_at: string | null;
  last_publication_at: string | null;
  topics_discovered: number;
  topics_rejected: number;
  topics_queued: number;
  posts_published: number;
  duplicates_avoided: number;
  updated_at: string;
}

// Unified Content Row Shapes
interface ContentIdeaRow {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  source_type: string;
  source_topic_id: string | null;
  created_by: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface ContentRow {
  id: string;
  workspace_id: string;
  idea_id: string | null;
  title: string | null;
  canonical_text: string | null;
  status: string;
  created_by: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface ContentVariantRow {
  id: string;
  workspace_id: string;
  content_id: string;
  platform: string;
  format: string;
  title: string | null;
  text: string;
  character_count: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface MediaAssetRow {
  id: string;
  workspace_id: string;
  content_id: string | null;
  type: string;
  provider: string;
  storage_path: string;
  public_url: string | null;
  mime_type: string;
  width: number | null;
  height: number | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface PublicationRow {
  id: string;
  workspace_id: string;
  content_variant_id: string;
  social_account_id: string | null;
  status: string;
  scheduled_at: string | null;
  published_at: string | null;
  external_post_id: string | null;
  error_message: string | null;
  attempt_count: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

/* ------------------------------- mappers ---------------------------------- */
function mapProfile(r: ProfileRow): IUser {
  return {
    _id: r.id,
    email: r.email,
    name: r.name ?? undefined,
    avatarUrl: r.avatar_url ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}
function mapWorkspace(r: WorkspaceRow): IWorkspace {
  return {
    _id: r.id,
    name: r.name,
    slug: r.slug,
    ownerId: r.owner_id,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}
function mapMember(r: MemberRow): IMembership {
  return {
    _id: r.id,
    userId: r.user_id,
    workspaceId: r.workspace_id,
    role: r.role,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}
function mapTopic(r: TopicRow): ITopic {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    title: r.title,
    url: r.url,
    urlHash: r.url_hash,
    titleHash: r.title_hash,
    source: r.source as TopicSource,
    snippet: r.snippet ?? undefined,
    discoveredAt: new Date(r.discovered_at),
    status: r.status as TopicStatus,
    editorialScore: r.editorial_score ?? undefined,
    scoreBreakdown: r.score_breakdown ?? undefined,
    rejectionReason: r.rejection_reason ?? undefined,
    acceptanceReason: r.acceptance_reason ?? undefined,
    publishedAt: toDate(r.published_at),
  };
}
function mapPost(r: PostRow): IPost {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    topicId: r.topic_id ?? "",
    title: r.title,
    content: r.content,
    summary: r.summary,
    whySelected: r.why_selected,
    whyNow: r.why_now,
    sources: r.sources ?? [],
    editorialScore: r.editorial_score,
    scoreBreakdown: r.score_breakdown,
    persona: r.persona,
    keyTakeaways: r.key_takeaways ?? [],
    publishedAt: new Date(r.published_at),
  };
}
function mapActivity(r: ActivityRow): IActivity {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    timestamp: new Date(r.event_at),
    event: r.event as IActivity["event"],
    topicTitle: r.topic_title ?? undefined,
    topicUrl: r.topic_url ?? undefined,
    score: r.score ?? undefined,
    reason: r.reason ?? undefined,
    postId: r.post_id ?? undefined,
    metadata: r.metadata ?? undefined,
  };
}
function mapAgentState(r: AgentStateRow): IAgentState {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    agentName: r.agent_name,
    isProcessing: r.is_processing,
    lastRunAt: toDate(r.last_run_at),
    lastDiscoveryAt: toDate(r.last_discovery_at),
    lastPublicationAt: toDate(r.last_publication_at),
    topicsDiscovered: r.topics_discovered,
    topicsRejected: r.topics_rejected,
    topicsQueued: r.topics_queued,
    postsPublished: r.posts_published,
    duplicatesAvoided: r.duplicates_avoided,
    updatedAt: new Date(r.updated_at),
  };
}

function mapContentIdea(r: ContentIdeaRow): IContentIdea {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    title: r.title,
    description: r.description ?? undefined,
    sourceType: r.source_type as ContentSourceType,
    sourceTopicId: r.source_topic_id ?? undefined,
    createdBy: r.created_by ?? undefined,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapContent(r: ContentRow): IContent {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    ideaId: r.idea_id ?? undefined,
    title: r.title ?? undefined,
    canonicalText: r.canonical_text ?? undefined,
    status: r.status as ContentStatus,
    createdBy: r.created_by ?? undefined,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapContentVariant(r: ContentVariantRow): IContentVariant {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    contentId: r.content_id,
    platform: r.platform as SocialPlatform,
    format: r.format as ContentFormat,
    title: r.title ?? undefined,
    text: r.text,
    characterCount: r.character_count,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapMediaAsset(r: MediaAssetRow): IMediaAsset {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    contentId: r.content_id ?? undefined,
    type: r.type as MediaType,
    provider: r.provider as MediaProvider,
    storagePath: r.storage_path,
    publicUrl: r.public_url ?? undefined,
    mimeType: r.mime_type,
    width: r.width ?? undefined,
    height: r.height ?? undefined,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapPublication(r: PublicationRow): IPublication {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    contentVariantId: r.content_variant_id,
    socialAccountId: r.social_account_id ?? undefined,
    status: r.status as PublicationStatus,
    scheduledAt: toDate(r.scheduled_at),
    publishedAt: toDate(r.published_at),
    externalPostId: r.external_post_id ?? undefined,
    errorMessage: r.error_message ?? undefined,
    attemptCount: r.attempt_count,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function fail(context: string, error: { message: string } | null): never {
  throw new Error(`[supabase] ${context}: ${error?.message ?? "unknown error"}`);
}

/**
 * Supabase (PostgreSQL) storage backend — the authoritative application data
 * layer. It preserves the existing StorageBackend business interface while
 * translating the camelCase domain model to snake_case columns. Every method
 * is explicitly workspace-scoped in application code, in addition to the RLS
 * enforced by Postgres.
 *
 * The client injected here is normally the privileged (service-role) client,
 * used for server-side business logic and background jobs that always pass an
 * explicit workspace_id.
 */
export class SupabaseBackend implements StorageBackend {
  constructor(private readonly client: SupabaseClient) {}

  async init(): Promise<void> {
    // Connection is stateless (HTTP/PostgREST). Nothing to initialize.
  }

  kind(): "supabase" | "memory" {
    return "supabase";
  }

  /* ------------------------------- users -------------------------------- */
  async createUser(user: CreateUserInput): Promise<IUser> {
    const payload: Record<string, unknown> = {
      email: user.email.toLowerCase(),
      name: user.name ?? null,
      avatar_url: user.avatarUrl ?? null,
    };
    if (user._id) payload.id = user._id;
    const { data, error } = await this.client
      .from("profiles")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createUser", error);
    return mapProfile(data as ProfileRow);
  }

  async getUserById(id: string): Promise<IUser | null> {
    const { data, error } = await this.client
      .from("profiles")
      .select()
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getUserById", error);
    return data ? mapProfile(data as ProfileRow) : null;
  }

  async getUserByEmail(email: string): Promise<IUser | null> {
    const { data, error } = await this.client
      .from("profiles")
      .select()
      .ilike("email", email.toLowerCase())
      .maybeSingle();
    if (error) fail("getUserByEmail", error);
    return data ? mapProfile(data as ProfileRow) : null;
  }

  /* ----------------------------- workspaces ----------------------------- */
  async createWorkspace(
    workspace: Omit<IWorkspace, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IWorkspace> {
    const { data, error } = await this.client
      .from("workspaces")
      .insert({
        name: workspace.name,
        slug: workspace.slug.toLowerCase(),
        owner_id: workspace.ownerId,
      })
      .select()
      .single();
    if (error || !data) fail("createWorkspace", error);
    return mapWorkspace(data as WorkspaceRow);
  }

  async getWorkspaceById(id: string): Promise<IWorkspace | null> {
    const { data, error } = await this.client
      .from("workspaces")
      .select()
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getWorkspaceById", error);
    return data ? mapWorkspace(data as WorkspaceRow) : null;
  }

  async getWorkspaceBySlug(slug: string): Promise<IWorkspace | null> {
    const { data, error } = await this.client
      .from("workspaces")
      .select()
      .eq("slug", slug.toLowerCase())
      .maybeSingle();
    if (error) fail("getWorkspaceBySlug", error);
    return data ? mapWorkspace(data as WorkspaceRow) : null;
  }

  async listWorkspaces(): Promise<IWorkspace[]> {
    const { data, error } = await this.client
      .from("workspaces")
      .select()
      .order("created_at", { ascending: true });
    if (error) fail("listWorkspaces", error);
    return (data as WorkspaceRow[]).map(mapWorkspace);
  }

  /* ----------------------------- memberships ---------------------------- */
  async createMembership(
    membership: Omit<IMembership, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IMembership> {
    const { data, error } = await this.client
      .from("workspace_members")
      .insert({
        workspace_id: membership.workspaceId,
        user_id: membership.userId,
        role: membership.role,
      })
      .select()
      .single();
    if (error || !data) fail("createMembership", error);
    return mapMember(data as MemberRow);
  }

  async getMembership(
    userId: string,
    workspaceId: string,
  ): Promise<IMembership | null> {
    const { data, error } = await this.client
      .from("workspace_members")
      .select()
      .eq("user_id", userId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (error) fail("getMembership", error);
    return data ? mapMember(data as MemberRow) : null;
  }

  async listMembershipsForUser(userId: string): Promise<IMembership[]> {
    const { data, error } = await this.client
      .from("workspace_members")
      .select()
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) fail("listMembershipsForUser", error);
    return (data as MemberRow[]).map(mapMember);
  }

  /* ------------------------------- topics ------------------------------- */
  async getTopics(workspaceId: string, opts?: {
    limit?: number;
    status?: TopicStatus;
    since?: Date;
  }): Promise<ITopic[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("topics")
      .select()
      .eq("workspace_id", scoped)
      .order("discovered_at", { ascending: false });
    if (opts?.status) query = query.eq("status", opts.status);
    if (opts?.since) query = query.gte("discovered_at", opts.since.toISOString());
    if (opts?.limit) query = query.limit(opts.limit);
    const { data, error } = await query;
    if (error) fail("getTopics", error);
    return (data as TopicRow[]).map(mapTopic);
  }

  async getTopicByHash(
    workspaceId: string,
    urlHash: string,
    titleHash: string,
  ): Promise<ITopic | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("topics")
      .select()
      .eq("workspace_id", scoped)
      .or(`url_hash.eq.${urlHash},title_hash.eq.${titleHash}`)
      .limit(1)
      .maybeSingle();
    if (error) fail("getTopicByHash", error);
    return data ? mapTopic(data as TopicRow) : null;
  }

  async getTopicsSince(workspaceId: string, since: Date): Promise<ITopic[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("topics")
      .select()
      .eq("workspace_id", scoped)
      .gte("discovered_at", since.toISOString());
    if (error) fail("getTopicsSince", error);
    return (data as TopicRow[]).map(mapTopic);
  }

  private topicToRow(topic: ITopic, workspaceId: string): Record<string, unknown> {
    return {
      workspace_id: workspaceId,
      title: topic.title,
      url: topic.url,
      url_hash: topic.urlHash,
      title_hash: topic.titleHash,
      source: topic.source,
      snippet: topic.snippet ?? null,
      discovered_at: new Date(topic.discoveredAt).toISOString(),
      status: topic.status,
      editorial_score: topic.editorialScore ?? null,
      score_breakdown: topic.scoreBreakdown ?? null,
      rejection_reason: topic.rejectionReason ?? null,
      acceptance_reason: topic.acceptanceReason ?? null,
      published_at: topic.publishedAt
        ? new Date(topic.publishedAt).toISOString()
        : null,
    };
  }

  async saveTopic(workspaceId: string, topic: ITopic): Promise<ITopic> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, topic.workspaceId);
    const row = this.topicToRow(topic, scoped);

    if (topic._id) {
      const { data, error } = await this.client
        .from("topics")
        .update(row)
        .eq("id", topic._id)
        .eq("workspace_id", scoped)
        .select()
        .maybeSingle();
      if (error) fail("saveTopic(update)", error);
      if (data) return mapTopic(data as TopicRow);
    }

    const insertRow = topic._id ? { id: topic._id, ...row } : row;
    const { data, error } = await this.client
      .from("topics")
      .insert(insertRow)
      .select()
      .single();
    if (error || !data) fail("saveTopic(insert)", error);
    return mapTopic(data as TopicRow);
  }

  async updateTopic(
    workspaceId: string,
    id: string,
    update: Omit<Partial<ITopic>, "workspaceId">,
  ): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    if ("workspaceId" in update && update.workspaceId !== undefined) {
      throw new Error("A topic workspaceId cannot be changed through an update.");
    }
    const row: Record<string, unknown> = {};
    if (update.title !== undefined) row.title = update.title;
    if (update.url !== undefined) row.url = update.url;
    if (update.urlHash !== undefined) row.url_hash = update.urlHash;
    if (update.titleHash !== undefined) row.title_hash = update.titleHash;
    if (update.source !== undefined) row.source = update.source;
    if (update.snippet !== undefined) row.snippet = update.snippet;
    if (update.discoveredAt !== undefined)
      row.discovered_at = new Date(update.discoveredAt).toISOString();
    if (update.status !== undefined) row.status = update.status;
    if (update.editorialScore !== undefined)
      row.editorial_score = update.editorialScore;
    if (update.scoreBreakdown !== undefined)
      row.score_breakdown = update.scoreBreakdown;
    if (update.rejectionReason !== undefined)
      row.rejection_reason = update.rejectionReason;
    if (update.acceptanceReason !== undefined)
      row.acceptance_reason = update.acceptanceReason;
    if (update.publishedAt !== undefined)
      row.published_at = update.publishedAt
        ? new Date(update.publishedAt).toISOString()
        : null;
    if (Object.keys(row).length === 0) return;

    const { error } = await this.client
      .from("topics")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped);
    if (error) fail("updateTopic", error);
  }

  /* ------------------------------- posts -------------------------------- */
  async getPosts(workspaceId: string, limit?: number): Promise<IPost[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("posts")
      .select()
      .eq("workspace_id", scoped)
      .order("published_at", { ascending: false });
    if (limit) query = query.limit(limit);
    const { data, error } = await query;
    if (error) fail("getPosts", error);
    return (data as PostRow[]).map(mapPost);
  }

  async savePost(workspaceId: string, post: IPost): Promise<IPost> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, post.workspaceId);
    const row: Record<string, unknown> = {
      workspace_id: scoped,
      topic_id: post.topicId || null,
      title: post.title,
      content: post.content,
      summary: post.summary,
      why_selected: post.whySelected ?? (post as unknown as Record<string, unknown>).why_selected ?? "",
      why_now: post.whyNow ?? (post as unknown as Record<string, unknown>).why_now ?? "",
      sources: post.sources ?? [],
      editorial_score: post.editorialScore ?? (post as unknown as Record<string, unknown>).editorial_score ?? 0,
      score_breakdown: post.scoreBreakdown ?? (post as unknown as Record<string, unknown>).score_breakdown ?? null,
      persona: post.persona ?? "Byte",
      key_takeaways: post.keyTakeaways ?? (post as unknown as Record<string, unknown>).key_takeaways ?? [],
      published_at: new Date(post.publishedAt ?? Date.now()).toISOString(),
    };
    if (post._id) row.id = post._id;
    const { data, error } = await this.client
      .from("posts")
      .insert(row)
      .select()
      .single();
    if (error || !data) fail("savePost", error);
    return mapPost(data as PostRow);
  }

  /* ----------------------------- activities ----------------------------- */
  async getActivities(workspaceId: string, limit?: number): Promise<IActivity[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("activities")
      .select()
      .eq("workspace_id", scoped)
      .order("event_at", { ascending: false });
    if (limit) query = query.limit(limit);
    const { data, error } = await query;
    if (error) fail("getActivities", error);
    return (data as ActivityRow[]).map(mapActivity);
  }

  async saveActivity(workspaceId: string, activity: IActivity): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, activity.workspaceId);
    const { error } = await this.client.from("activities").insert({
      workspace_id: scoped,
      event_at: new Date(activity.timestamp).toISOString(),
      event: activity.event,
      topic_title: activity.topicTitle ?? null,
      topic_url: activity.topicUrl ?? null,
      score: activity.score ?? null,
      reason: activity.reason ?? null,
      post_id: activity.postId ?? null,
      metadata: activity.metadata ?? null,
    });
    if (error) fail("saveActivity", error);
  }

  /* ---------------------------- agent state ----------------------------- */
  async getAgentState(workspaceId: string): Promise<IAgentState> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("agent_state")
      .select()
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getAgentState", error);
    if (data) return mapAgentState(data as AgentStateRow);

    const { data: created, error: insErr } = await this.client
      .from("agent_state")
      .insert({ workspace_id: scoped, agent_name: "Byte" })
      .select()
      .single();
    if (insErr || !created) {
      // Another concurrent caller may have created it; re-read.
      const { data: reread } = await this.client
        .from("agent_state")
        .select()
        .eq("workspace_id", scoped)
        .maybeSingle();
      if (reread) return mapAgentState(reread as AgentStateRow);
      fail("getAgentState(create)", insErr);
    }
    return mapAgentState(created as AgentStateRow);
  }

  async updateAgentState(
    workspaceId: string,
    update: Partial<IAgentState>,
  ): Promise<IAgentState> {
    const scoped = requireWorkspaceId(workspaceId);
    await this.getAgentState(scoped); // ensure the row exists

    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (update.agentName !== undefined) row.agent_name = update.agentName;
    if (update.isProcessing !== undefined) row.is_processing = update.isProcessing;
    if (update.lastRunAt !== undefined)
      row.last_run_at = update.lastRunAt ? new Date(update.lastRunAt).toISOString() : null;
    if (update.lastDiscoveryAt !== undefined)
      row.last_discovery_at = update.lastDiscoveryAt
        ? new Date(update.lastDiscoveryAt).toISOString()
        : null;
    if (update.lastPublicationAt !== undefined)
      row.last_publication_at = update.lastPublicationAt
        ? new Date(update.lastPublicationAt).toISOString()
        : null;
    if (update.topicsDiscovered !== undefined)
      row.topics_discovered = update.topicsDiscovered;
    if (update.topicsRejected !== undefined)
      row.topics_rejected = update.topicsRejected;
    if (update.topicsQueued !== undefined) row.topics_queued = update.topicsQueued;
    if (update.postsPublished !== undefined)
      row.posts_published = update.postsPublished;
    if (update.duplicatesAvoided !== undefined)
      row.duplicates_avoided = update.duplicatesAvoided;

    const { data, error } = await this.client
      .from("agent_state")
      .update(row)
      .eq("workspace_id", scoped)
      .select()
      .single();
    if (error || !data) fail("updateAgentState", error);
    return mapAgentState(data as AgentStateRow);
  }

  /* --------------------------------------------------------------------------
     UNIFIED CONTENT ARCHITECTURE (P1-1)
     -------------------------------------------------------------------------- */

  // Content Ideas
  async createContentIdea(
    workspaceId: string,
    idea: Omit<IContentIdea, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContentIdea> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, idea.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      title: idea.title,
      description: idea.description ?? null,
      source_type: idea.sourceType,
      source_topic_id: idea.sourceTopicId ?? null,
      created_by: idea.createdBy ?? null,
      metadata: idea.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("content_ideas")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createContentIdea", error);
    return mapContentIdea(data as ContentIdeaRow);
  }

  async getContentIdeaById(
    workspaceId: string,
    id: string,
  ): Promise<IContentIdea | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("content_ideas")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getContentIdeaById", error);
    return data ? mapContentIdea(data as ContentIdeaRow) : null;
  }

  async listContentIdeas(
    workspaceId: string,
    opts?: { limit?: number; sourceTopicId?: string },
  ): Promise<IContentIdea[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("content_ideas")
      .select()
      .eq("workspace_id", scoped)
      .order("created_at", { ascending: false });

    if (opts?.sourceTopicId) query = query.eq("source_topic_id", opts.sourceTopicId);
    if (opts?.limit) query = query.limit(opts.limit);

    const { data, error } = await query;
    if (error) fail("listContentIdeas", error);
    return (data as ContentIdeaRow[]).map(mapContentIdea);
  }

  // Content (Canonical)
  async createContent(
    workspaceId: string,
    content: Omit<IContent, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContent> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, content.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      idea_id: content.ideaId ?? null,
      title: content.title ?? null,
      canonical_text: content.canonicalText ?? null,
      status: content.status ?? "draft",
      created_by: content.createdBy ?? null,
      metadata: content.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("contents")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createContent", error);
    return mapContent(data as ContentRow);
  }

  async getContentById(workspaceId: string, id: string): Promise<IContent | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("contents")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getContentById", error);
    return data ? mapContent(data as ContentRow) : null;
  }

  async updateContent(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IContent>, "workspaceId">,
  ): Promise<IContent> {
    const scoped = requireWorkspaceId(workspaceId);
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (update.ideaId !== undefined) row.idea_id = update.ideaId;
    if (update.title !== undefined) row.title = update.title;
    if (update.canonicalText !== undefined) row.canonical_text = update.canonicalText;
    if (update.status !== undefined) row.status = update.status;
    if (update.metadata !== undefined) row.metadata = update.metadata;

    const { data, error } = await this.client
      .from("contents")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped)
      .select()
      .single();
    if (error || !data) fail("updateContent", error);
    return mapContent(data as ContentRow);
  }

  async listContents(
    workspaceId: string,
    opts?: { status?: ContentStatus; limit?: number },
  ): Promise<IContent[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("contents")
      .select()
      .eq("workspace_id", scoped)
      .order("created_at", { ascending: false });

    if (opts?.status) query = query.eq("status", opts.status);
    if (opts?.limit) query = query.limit(opts.limit);

    const { data, error } = await query;
    if (error) fail("listContents", error);
    return (data as ContentRow[]).map(mapContent);
  }

  // Content Variants (Platform-Specific)
  async createContentVariant(
    workspaceId: string,
    variant: Omit<IContentVariant, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContentVariant> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, variant.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      content_id: variant.contentId,
      platform: variant.platform,
      format: variant.format ?? "generic",
      title: variant.title ?? null,
      text: variant.text,
      character_count: variant.characterCount ?? variant.text.length,
      metadata: variant.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("content_variants")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createContentVariant", error);
    return mapContentVariant(data as ContentVariantRow);
  }

  async getContentVariantById(
    workspaceId: string,
    id: string,
  ): Promise<IContentVariant | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("content_variants")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getContentVariantById", error);
    return data ? mapContentVariant(data as ContentVariantRow) : null;
  }

  async updateContentVariant(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IContentVariant>, "workspaceId" | "contentId">,
  ): Promise<IContentVariant> {
    const scoped = requireWorkspaceId(workspaceId);
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (update.platform !== undefined) row.platform = update.platform;
    if (update.format !== undefined) row.format = update.format;
    if (update.title !== undefined) row.title = update.title;
    if (update.text !== undefined) {
      row.text = update.text;
      row.character_count = update.characterCount ?? update.text.length;
    } else if (update.characterCount !== undefined) {
      row.character_count = update.characterCount;
    }
    if (update.metadata !== undefined) row.metadata = update.metadata;

    const { data, error } = await this.client
      .from("content_variants")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped)
      .select()
      .single();
    if (error || !data) fail("updateContentVariant", error);
    return mapContentVariant(data as ContentVariantRow);
  }

  async listContentVariantsByContent(
    workspaceId: string,
    contentId: string,
  ): Promise<IContentVariant[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("content_variants")
      .select()
      .eq("workspace_id", scoped)
      .eq("content_id", contentId)
      .order("created_at", { ascending: true });
    if (error) fail("listContentVariantsByContent", error);
    return (data as ContentVariantRow[]).map(mapContentVariant);
  }

  // Media Assets
  async createMediaAsset(
    workspaceId: string,
    asset: Omit<IMediaAsset, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IMediaAsset> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, asset.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      content_id: asset.contentId ?? null,
      type: asset.type,
      provider: asset.provider ?? "generated",
      storage_path: asset.storagePath,
      public_url: asset.publicUrl ?? null,
      mime_type: asset.mimeType ?? "image/png",
      width: asset.width ?? null,
      height: asset.height ?? null,
      metadata: asset.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("media_assets")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createMediaAsset", error);
    return mapMediaAsset(data as MediaAssetRow);
  }

  async getMediaAssetById(
    workspaceId: string,
    id: string,
  ): Promise<IMediaAsset | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("media_assets")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getMediaAssetById", error);
    return data ? mapMediaAsset(data as MediaAssetRow) : null;
  }

  async listMediaAssetsByContent(
    workspaceId: string,
    contentId: string,
  ): Promise<IMediaAsset[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("media_assets")
      .select()
      .eq("workspace_id", scoped)
      .eq("content_id", contentId)
      .order("created_at", { ascending: true });
    if (error) fail("listMediaAssetsByContent", error);
    return (data as MediaAssetRow[]).map(mapMediaAsset);
  }

  // Publications
  async createPublication(
    workspaceId: string,
    pub: Omit<IPublication, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPublication> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, pub.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      content_variant_id: pub.contentVariantId,
      social_account_id: pub.socialAccountId ?? null,
      status: pub.status ?? "queued",
      scheduled_at: pub.scheduledAt ? new Date(pub.scheduledAt).toISOString() : null,
      published_at: pub.publishedAt ? new Date(pub.publishedAt).toISOString() : null,
      external_post_id: pub.externalPostId ?? null,
      error_message: pub.errorMessage ?? null,
      attempt_count: pub.attemptCount ?? 0,
      metadata: pub.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("publications")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createPublication", error);
    return mapPublication(data as PublicationRow);
  }

  async getPublicationById(
    workspaceId: string,
    id: string,
  ): Promise<IPublication | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("publications")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getPublicationById", error);
    return data ? mapPublication(data as PublicationRow) : null;
  }

  async updatePublication(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IPublication>, "workspaceId" | "contentVariantId">,
  ): Promise<IPublication> {
    const scoped = requireWorkspaceId(workspaceId);
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (update.socialAccountId !== undefined) row.social_account_id = update.socialAccountId;
    if (update.status !== undefined) row.status = update.status;
    if (update.scheduledAt !== undefined)
      row.scheduled_at = update.scheduledAt ? new Date(update.scheduledAt).toISOString() : null;
    if (update.publishedAt !== undefined)
      row.published_at = update.publishedAt ? new Date(update.publishedAt).toISOString() : null;
    if (update.externalPostId !== undefined) row.external_post_id = update.externalPostId;
    if (update.errorMessage !== undefined) row.error_message = update.errorMessage;
    if (update.attemptCount !== undefined) row.attempt_count = update.attemptCount;
    if (update.metadata !== undefined) row.metadata = update.metadata;

    const { data, error } = await this.client
      .from("publications")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped)
      .select()
      .single();
    if (error || !data) fail("updatePublication", error);
    return mapPublication(data as PublicationRow);
  }

  async listPublicationsByVariant(
    workspaceId: string,
    contentVariantId: string,
  ): Promise<IPublication[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("publications")
      .select()
      .eq("workspace_id", scoped)
      .eq("content_variant_id", contentVariantId)
      .order("created_at", { ascending: false });
    if (error) fail("listPublicationsByVariant", error);
    return (data as PublicationRow[]).map(mapPublication);
  }

  async listPublications(
    workspaceId: string,
    opts?: { status?: PublicationStatus; limit?: number },
  ): Promise<IPublication[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("publications")
      .select()
      .eq("workspace_id", scoped)
      .order("created_at", { ascending: false });

    if (opts?.status) query = query.eq("status", opts.status);
    if (opts?.limit) query = query.limit(opts.limit);

    const { data, error } = await query;
    if (error) fail("listPublications", error);
    return (data as PublicationRow[]).map(mapPublication);
  }
}
