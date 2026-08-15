import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import type {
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
  PublicationStatus,
  TopicStatus,
} from "@/lib/types";
import type { CreateUserInput, StorageBackend } from "@/lib/db/backend";

interface Snapshot {
  users?: IUser[];
  workspaces?: IWorkspace[];
  memberships?: IMembership[];
  topics: ITopic[];
  posts: IPost[];
  activities: IActivity[];
  agentStates?: IAgentState[];
  contentIdeas?: IContentIdea[];
  contents?: IContent[];
  contentVariants?: IContentVariant[];
  mediaAssets?: IMediaAsset[];
  publications?: IPublication[];
}

function defaultAgentState(workspaceId: string): IAgentState {
  return {
    _id: randomUUID(),
    workspaceId,
    agentName: "Byte",
    isProcessing: false,
    topicsDiscovered: 0,
    topicsRejected: 0,
    topicsQueued: 0,
    postsPublished: 0,
    duplicatesAvoided: 0,
    updatedAt: new Date(),
  };
}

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

/**
 * In-memory storage backend for local development, tests and as a graceful
 * fallback when Supabase is not reachable. It implements the exact same
 * tenant-scoped behavior as the Supabase backend so it can never become an
 * accidental substitute for real, isolated persistence.
 */
export class MemoryBackend implements StorageBackend {
  private users: IUser[] = [];
  private workspaces: IWorkspace[] = [];
  private memberships: IMembership[] = [];
  private topics: ITopic[] = [];
  private posts: IPost[] = [];
  private activities: IActivity[] = [];
  private agentStates = new Map<string, IAgentState>();
  private contentIdeas: IContentIdea[] = [];
  private contents: IContent[] = [];
  private contentVariants: IContentVariant[] = [];
  private mediaAssets: IMediaAsset[] = [];
  private publications: IPublication[] = [];
  private filePath: string | null = null;
  private loaded = false;

  constructor(persistPath?: string) {
    if (persistPath) {
      try {
        const dir = path.dirname(persistPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        this.filePath = persistPath;
      } catch {
        this.filePath = null;
      }
    }
  }

  async init(): Promise<void> {
    if (this.loaded) return;
    if (this.filePath) {
      try {
        const raw = fs.readFileSync(this.filePath, "utf-8");
        const snap = JSON.parse(raw) as Snapshot;
        this.users = snap.users ?? [];
        this.workspaces = snap.workspaces ?? [];
        this.memberships = snap.memberships ?? [];
        this.topics = snap.topics ?? [];
        this.posts = snap.posts ?? [];
        this.activities = snap.activities ?? [];
        this.contentIdeas = snap.contentIdeas ?? [];
        this.contents = snap.contents ?? [];
        this.contentVariants = snap.contentVariants ?? [];
        this.mediaAssets = snap.mediaAssets ?? [];
        this.publications = snap.publications ?? [];
        for (const state of snap.agentStates ?? []) {
          this.reviveDates(state as unknown as Record<string, unknown>);
          this.agentStates.set(state.workspaceId, state);
        }
        this.users.forEach((u) => this.reviveDates(u as unknown as Record<string, unknown>));
        this.workspaces.forEach((w) => this.reviveDates(w as unknown as Record<string, unknown>));
        this.memberships.forEach((m) => this.reviveDates(m as unknown as Record<string, unknown>));
        this.topics.forEach((t) => this.reviveDates(t as unknown as Record<string, unknown>));
        this.posts.forEach((p) => this.reviveDates(p as unknown as Record<string, unknown>));
        this.activities.forEach((a) => this.reviveDates(a as unknown as Record<string, unknown>));
        this.contentIdeas.forEach((i) => this.reviveDates(i as unknown as Record<string, unknown>));
        this.contents.forEach((c) => this.reviveDates(c as unknown as Record<string, unknown>));
        this.contentVariants.forEach((v) => this.reviveDates(v as unknown as Record<string, unknown>));
        this.mediaAssets.forEach((m) => this.reviveDates(m as unknown as Record<string, unknown>));
        this.publications.forEach((pub) => this.reviveDates(pub as unknown as Record<string, unknown>));
      } catch {
        // No file yet — start fresh.
      }
    }
    this.loaded = true;
  }

  kind(): "supabase" | "memory" {
    return "memory";
  }

  private reviveDates(obj: Record<string, unknown>): void {
    for (const key of [
      "createdAt",
      "discoveredAt",
      "publishedAt",
      "scheduledAt",
      "timestamp",
      "updatedAt",
      "lastRunAt",
      "lastDiscoveryAt",
      "lastPublicationAt",
    ]) {
      const v = obj[key];
      if (typeof v === "string") obj[key] = new Date(v);
    }
  }

  private persist(): void {
    if (!this.filePath) return;
    try {
      const snap: Snapshot = {
        users: this.users,
        workspaces: this.workspaces,
        memberships: this.memberships,
        topics: this.topics,
        posts: this.posts,
        activities: this.activities,
        agentStates: [...this.agentStates.values()],
        contentIdeas: this.contentIdeas,
        contents: this.contents,
        contentVariants: this.contentVariants,
        mediaAssets: this.mediaAssets,
        publications: this.publications,
      };
      fs.writeFileSync(this.filePath, JSON.stringify(snap, null, 2), "utf-8");
    } catch {
      // Best-effort persistence; ignore write failures.
    }
  }

  async createUser(user: CreateUserInput): Promise<IUser> {
    const email = user.email.toLowerCase();
    if (this.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error(`User already exists for email: ${email}`);
    }
    const now = new Date();
    const created: IUser = {
      _id: user._id ?? randomUUID(),
      email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      createdAt: now,
      updatedAt: now,
    };
    this.users.push(created);
    this.persist();
    return created;
  }

  async getUserById(id: string): Promise<IUser | null> {
    return this.users.find((u) => u._id === id) ?? null;
  }

  async getUserByEmail(email: string): Promise<IUser | null> {
    const normalized = email.toLowerCase();
    return this.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
  }

  async createWorkspace(
    workspace: Omit<IWorkspace, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IWorkspace> {
    const slug = workspace.slug.toLowerCase();
    if (this.workspaces.some((w) => w.slug.toLowerCase() === slug)) {
      throw new Error(`Workspace already exists for slug: ${slug}`);
    }
    const now = new Date();
    const created: IWorkspace = {
      _id: randomUUID(),
      ...workspace,
      slug,
      createdAt: now,
      updatedAt: now,
    };
    this.workspaces.push(created);
    this.persist();
    return created;
  }

  async getWorkspaceById(id: string): Promise<IWorkspace | null> {
    return this.workspaces.find((w) => w._id === id) ?? null;
  }

  async getWorkspaceBySlug(slug: string): Promise<IWorkspace | null> {
    const normalized = slug.toLowerCase();
    return (
      this.workspaces.find((w) => w.slug.toLowerCase() === normalized) ?? null
    );
  }

  async listWorkspaces(): Promise<IWorkspace[]> {
    return [...this.workspaces];
  }

  async createMembership(
    membership: Omit<IMembership, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IMembership> {
    if (
      this.memberships.some(
        (m) =>
          m.userId === membership.userId &&
          m.workspaceId === membership.workspaceId,
      )
    ) {
      throw new Error(
        `Membership already exists for user/workspace: ${membership.userId}/${membership.workspaceId}`,
      );
    }
    const now = new Date();
    const created: IMembership = {
      _id: randomUUID(),
      ...membership,
      createdAt: now,
      updatedAt: now,
    };
    this.memberships.push(created);
    this.persist();
    return created;
  }

  async getMembership(
    userId: string,
    workspaceId: string,
  ): Promise<IMembership | null> {
    return (
      this.memberships.find(
        (m) => m.userId === userId && m.workspaceId === workspaceId,
      ) ?? null
    );
  }

  async listMembershipsForUser(userId: string): Promise<IMembership[]> {
    return this.memberships.filter((m) => m.userId === userId);
  }

  async getTopics(workspaceId: string, opts?: {
    limit?: number;
    status?: TopicStatus;
    since?: Date;
  }): Promise<ITopic[]> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    let out = this.topics.filter((t) => t.workspaceId === scopedWorkspaceId);
    if (opts?.status) out = out.filter((t) => t.status === opts.status);
    if (opts?.since) out = out.filter((t) => new Date(t.discoveredAt) >= opts.since!);
    out.sort((a, b) => +new Date(b.discoveredAt) - +new Date(a.discoveredAt));
    if (opts?.limit) out = out.slice(0, opts.limit);
    return out;
  }

  async getTopicByHash(
    workspaceId: string,
    urlHash: string,
    titleHash: string,
  ): Promise<ITopic | null> {
    return (
      this.topics.find(
        (t) =>
          t.workspaceId === requireWorkspaceId(workspaceId) &&
          (t.urlHash === urlHash || t.titleHash === titleHash),
      ) ?? null
    );
  }

  async getTopicsSince(workspaceId: string, since: Date): Promise<ITopic[]> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    return this.topics.filter(
      (t) =>
        t.workspaceId === scopedWorkspaceId && new Date(t.discoveredAt) >= since,
    );
  }

  async saveTopic(workspaceId: string, topic: ITopic): Promise<ITopic> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scopedWorkspaceId, topic.workspaceId);
    const existing = this.topics.find(
      (t) => t._id === topic._id && t.workspaceId === scopedWorkspaceId,
    );
    if (existing) {
      Object.assign(existing, {
        ...topic,
        workspaceId: scopedWorkspaceId,
      });
      this.persist();
      return existing;
    }
    const created: ITopic = {
      _id: topic._id ?? randomUUID(),
      ...topic,
      workspaceId: scopedWorkspaceId,
    };
    this.topics.push(created);
    this.persist();
    return created;
  }

  async updateTopic(
    workspaceId: string,
    id: string,
    update: Omit<Partial<ITopic>, "workspaceId">,
  ): Promise<void> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    if ("workspaceId" in update && update.workspaceId !== undefined) {
      throw new Error("A topic workspaceId cannot be changed through an update.");
    }
    const t = this.topics.find(
      (x) => x._id === id && x.workspaceId === scopedWorkspaceId,
    );
    if (t) {
      Object.assign(t, update);
      this.persist();
    }
  }

  async getPosts(workspaceId: string, limit?: number): Promise<IPost[]> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    const out = this.posts.filter((p) => p.workspaceId === scopedWorkspaceId).sort(
      (a, b) => +new Date(b.publishedAt) - +new Date(a.publishedAt),
    );
    return limit ? out.slice(0, limit) : out;
  }

  async savePost(workspaceId: string, post: IPost): Promise<IPost> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scopedWorkspaceId, post.workspaceId);
    const created: IPost = {
      _id: post._id ?? randomUUID(),
      ...post,
      workspaceId: scopedWorkspaceId,
    };
    this.posts.push(created);
    this.persist();
    return created;
  }

  async getActivities(workspaceId: string, limit?: number): Promise<IActivity[]> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    const out = this.activities
      .filter((activity) => activity.workspaceId === scopedWorkspaceId)
      .sort(
      (a, b) => +new Date(b.timestamp) - +new Date(a.timestamp),
    );
    return limit ? out.slice(0, limit) : out;
  }

  async saveActivity(workspaceId: string, activity: IActivity): Promise<void> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scopedWorkspaceId, activity.workspaceId);
    const created: IActivity = {
      _id: randomUUID(),
      ...activity,
      workspaceId: scopedWorkspaceId,
    };
    this.activities.unshift(created);
    if (this.activities.length > 500) this.activities.length = 500;
    this.persist();
  }

  async getAgentState(workspaceId: string): Promise<IAgentState> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    let state = this.agentStates.get(scopedWorkspaceId);
    if (!state) {
      state = defaultAgentState(scopedWorkspaceId);
      this.agentStates.set(scopedWorkspaceId, state);
      this.persist();
    }
    return { ...state };
  }

  async updateAgentState(
    workspaceId: string,
    update: Partial<IAgentState>,
  ): Promise<IAgentState> {
    const scopedWorkspaceId = requireWorkspaceId(workspaceId);
    const current = await this.getAgentState(scopedWorkspaceId);
    const next: IAgentState = {
      ...current,
      ...update,
      workspaceId: scopedWorkspaceId,
      updatedAt: new Date(),
    };
    this.agentStates.set(scopedWorkspaceId, next);
    this.persist();
    return { ...next };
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
    const now = new Date();
    const created: IContentIdea = {
      _id: randomUUID(),
      ...idea,
      workspaceId: scoped,
      createdAt: now,
      updatedAt: now,
    };
    this.contentIdeas.push(created);
    this.persist();
    return created;
  }

  async getContentIdeaById(
    workspaceId: string,
    id: string,
  ): Promise<IContentIdea | null> {
    const scoped = requireWorkspaceId(workspaceId);
    return (
      this.contentIdeas.find(
        (item) => item._id === id && item.workspaceId === scoped,
      ) ?? null
    );
  }

  async listContentIdeas(
    workspaceId: string,
    opts?: { limit?: number; sourceTopicId?: string },
  ): Promise<IContentIdea[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let out = this.contentIdeas.filter((item) => item.workspaceId === scoped);
    if (opts?.sourceTopicId) {
      out = out.filter((item) => item.sourceTopicId === opts.sourceTopicId);
    }
    out.sort((a, b) => +new Date(b.createdAt!) - +new Date(a.createdAt!));
    return opts?.limit ? out.slice(0, opts.limit) : out;
  }

  // Content (Canonical)
  async createContent(
    workspaceId: string,
    content: Omit<IContent, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContent> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, content.workspaceId);
    const now = new Date();
    const created: IContent = {
      _id: randomUUID(),
      ...content,
      workspaceId: scoped,
      status: content.status ?? "draft",
      createdAt: now,
      updatedAt: now,
    };
    this.contents.push(created);
    this.persist();
    return created;
  }

  async getContentById(
    workspaceId: string,
    id: string,
  ): Promise<IContent | null> {
    const scoped = requireWorkspaceId(workspaceId);
    return (
      this.contents.find(
        (item) => item._id === id && item.workspaceId === scoped,
      ) ?? null
    );
  }

  async updateContent(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IContent>, "workspaceId">,
  ): Promise<IContent> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = this.contents.find(
      (item) => item._id === id && item.workspaceId === scoped,
    );
    if (!existing) {
      throw new Error(`Content not found for id: ${id}`);
    }
    Object.assign(existing, {
      ...update,
      updatedAt: new Date(),
    });
    this.persist();
    return { ...existing };
  }

  async listContents(
    workspaceId: string,
    opts?: { status?: ContentStatus; limit?: number },
  ): Promise<IContent[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let out = this.contents.filter((item) => item.workspaceId === scoped);
    if (opts?.status) {
      out = out.filter((item) => item.status === opts.status);
    }
    out.sort((a, b) => +new Date(b.createdAt!) - +new Date(a.createdAt!));
    return opts?.limit ? out.slice(0, opts.limit) : out;
  }

  // Content Variants (Platform-Specific)
  async createContentVariant(
    workspaceId: string,
    variant: Omit<IContentVariant, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContentVariant> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, variant.workspaceId);
    const now = new Date();
    const created: IContentVariant = {
      _id: randomUUID(),
      ...variant,
      workspaceId: scoped,
      format: variant.format ?? "generic",
      characterCount: variant.characterCount ?? variant.text.length,
      createdAt: now,
      updatedAt: now,
    };
    this.contentVariants.push(created);
    this.persist();
    return created;
  }

  async getContentVariantById(
    workspaceId: string,
    id: string,
  ): Promise<IContentVariant | null> {
    const scoped = requireWorkspaceId(workspaceId);
    return (
      this.contentVariants.find(
        (item) => item._id === id && item.workspaceId === scoped,
      ) ?? null
    );
  }

  async updateContentVariant(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IContentVariant>, "workspaceId" | "contentId">,
  ): Promise<IContentVariant> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = this.contentVariants.find(
      (item) => item._id === id && item.workspaceId === scoped,
    );
    if (!existing) {
      throw new Error(`ContentVariant not found for id: ${id}`);
    }
    Object.assign(existing, {
      ...update,
      characterCount: update.text ? update.text.length : (update.characterCount ?? existing.characterCount),
      updatedAt: new Date(),
    });
    this.persist();
    return { ...existing };
  }

  async listContentVariantsByContent(
    workspaceId: string,
    contentId: string,
  ): Promise<IContentVariant[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const out = this.contentVariants.filter(
      (item) => item.workspaceId === scoped && item.contentId === contentId,
    );
    out.sort((a, b) => +new Date(a.createdAt!) - +new Date(b.createdAt!));
    return out;
  }

  // Media Assets
  async createMediaAsset(
    workspaceId: string,
    asset: Omit<IMediaAsset, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IMediaAsset> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, asset.workspaceId);
    const now = new Date();
    const created: IMediaAsset = {
      _id: randomUUID(),
      ...asset,
      workspaceId: scoped,
      provider: asset.provider ?? "generated",
      mimeType: asset.mimeType ?? "image/png",
      createdAt: now,
      updatedAt: now,
    };
    this.mediaAssets.push(created);
    this.persist();
    return created;
  }

  async getMediaAssetById(
    workspaceId: string,
    id: string,
  ): Promise<IMediaAsset | null> {
    const scoped = requireWorkspaceId(workspaceId);
    return (
      this.mediaAssets.find(
        (item) => item._id === id && item.workspaceId === scoped,
      ) ?? null
    );
  }

  async listMediaAssetsByContent(
    workspaceId: string,
    contentId: string,
  ): Promise<IMediaAsset[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const out = this.mediaAssets.filter(
      (item) => item.workspaceId === scoped && item.contentId === contentId,
    );
    out.sort((a, b) => +new Date(a.createdAt!) - +new Date(b.createdAt!));
    return out;
  }

  // Publications
  async createPublication(
    workspaceId: string,
    pub: Omit<IPublication, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPublication> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, pub.workspaceId);
    const now = new Date();
    const created: IPublication = {
      _id: randomUUID(),
      ...pub,
      workspaceId: scoped,
      status: pub.status ?? "queued",
      attemptCount: pub.attemptCount ?? 0,
      createdAt: now,
      updatedAt: now,
    };
    this.publications.push(created);
    this.persist();
    return created;
  }

  async getPublicationById(
    workspaceId: string,
    id: string,
  ): Promise<IPublication | null> {
    const scoped = requireWorkspaceId(workspaceId);
    return (
      this.publications.find(
        (item) => item._id === id && item.workspaceId === scoped,
      ) ?? null
    );
  }

  async updatePublication(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IPublication>, "workspaceId" | "contentVariantId">,
  ): Promise<IPublication> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = this.publications.find(
      (item) => item._id === id && item.workspaceId === scoped,
    );
    if (!existing) {
      throw new Error(`Publication not found for id: ${id}`);
    }
    Object.assign(existing, {
      ...update,
      updatedAt: new Date(),
    });
    this.persist();
    return { ...existing };
  }

  async listPublicationsByVariant(
    workspaceId: string,
    contentVariantId: string,
  ): Promise<IPublication[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const out = this.publications.filter(
      (item) =>
        item.workspaceId === scoped &&
        item.contentVariantId === contentVariantId,
    );
    out.sort((a, b) => +new Date(b.createdAt!) - +new Date(a.createdAt!));
    return out;
  }

  async listPublications(
    workspaceId: string,
    opts?: { status?: PublicationStatus; limit?: number },
  ): Promise<IPublication[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let out = this.publications.filter((item) => item.workspaceId === scoped);
    if (opts?.status) {
      out = out.filter((item) => item.status === opts.status);
    }
    out.sort((a, b) => +new Date(b.createdAt!) - +new Date(a.createdAt!));
    return opts?.limit ? out.slice(0, opts.limit) : out;
  }
}
