import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import type {
  AutomationMode,
  ContentStatus,
  IActivity,
  IAgentState,
  IAutomationJob,
  IAutomationStats,
  IContent,
  IContentIdea,
  IContentVariant,
  IInAppNotification,
  IMediaAsset,
  IMembership,
  IPersona,
  IPersonaStory,
  IPost,
  IPublication,
  ISocialAccount,
  ITopic,
  IUser,
  IWorkspace,
  IWorkspaceInterest,
  JobStatus,
  JobType,
  PublicationStatus,
  SocialPlatform,
  TopicStatus,
} from "@/lib/types";
import {
  STALE_JOB_LOCK_MS,
  type CreateUserInput,
  type StorageBackend,
} from "@/lib/db/backend";

export { STALE_JOB_LOCK_MS };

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
  personas?: IPersona[];
  workspaceInterests?: IWorkspaceInterest[];
  personaStories?: IPersonaStory[];
  automationJobs?: IAutomationJob[];
  socialAccounts?: ISocialAccount[];
  inAppNotifications?: IInAppNotification[];
}


function defaultAgentState(workspaceId: string): IAgentState {
  return {
    _id: randomUUID(),
    workspaceId,
    agentName: "Byte",
    isProcessing: false,
    automationMode: "autonomous",
    automationIntervalMinutes: 30,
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
  private personas: IPersona[] = [];
  private workspaceInterests: IWorkspaceInterest[] = [];
  private personaStories: IPersonaStory[] = [];
  private automationJobs: IAutomationJob[] = [];
  private socialAccounts: ISocialAccount[] = [];
  private inAppNotifications: IInAppNotification[] = [];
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
        this.personas = snap.personas ?? [];
        this.workspaceInterests = snap.workspaceInterests ?? [];
        this.personaStories = snap.personaStories ?? [];
        this.automationJobs = snap.automationJobs ?? [];
        this.socialAccounts = snap.socialAccounts ?? [];
        this.inAppNotifications = snap.inAppNotifications ?? [];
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
        this.personas.forEach((per) => this.reviveDates(per as unknown as Record<string, unknown>));
        this.workspaceInterests.forEach((wi) => this.reviveDates(wi as unknown as Record<string, unknown>));
        this.personaStories.forEach((s) => this.reviveDates(s as unknown as Record<string, unknown>));
        this.automationJobs.forEach((job) => this.reviveDates(job as unknown as Record<string, unknown>));
        this.socialAccounts.forEach((sa) => this.reviveDates(sa as unknown as Record<string, unknown>));
        this.inAppNotifications.forEach((n) => this.reviveDates(n as unknown as Record<string, unknown>));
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
      "reminderAt",
      "readyAt",
      "userPublishedAt",
      "cancelledAt",
      "timestamp",
      "updatedAt",
      "lastRunAt",
      "lastDiscoveryAt",
      "lastPublicationAt",
      "nextAutomationRunAt",
      "runAt",
      "lockedAt",
      "startedAt",
      "completedAt",
      "failedAt",
      "connectedAt",
      "lastSyncedAt",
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
        personas: this.personas,
        workspaceInterests: this.workspaceInterests,
        personaStories: this.personaStories,
        automationJobs: this.automationJobs,
        socialAccounts: this.socialAccounts,
        inAppNotifications: this.inAppNotifications,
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
      deliveryMode: pub.deliveryMode ?? "assisted",
      status: pub.status ?? "draft",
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
    options?: { expectedStatus?: PublicationStatus | PublicationStatus[] },
  ): Promise<IPublication> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = this.publications.find(
      (item) => item._id === id && item.workspaceId === scoped,
    );
    if (!existing) {
      throw new Error(`Publication not found for id: ${id}`);
    }
    // Compare-and-set: refuse the write if the stored status moved since the
    // caller read it. Mirrors the Supabase `.in("status", ...)` guard.
    if (options?.expectedStatus) {
      const allowed = Array.isArray(options.expectedStatus)
        ? options.expectedStatus
        : [options.expectedStatus];
      if (!allowed.includes(existing.status)) {
        throw new Error(
          `Publication ${id} is '${existing.status}', expected one of [${allowed.join(", ")}]. Refusing stale write.`,
        );
      }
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
    opts?: {
      status?: PublicationStatus | PublicationStatus[];
      platform?: SocialPlatform;
      limit?: number;
    },
  ): Promise<IPublication[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let out = this.publications.filter((item) => item.workspaceId === scoped);
    if (opts?.status) {
      if (Array.isArray(opts.status)) {
        out = out.filter((item) => (opts.status as PublicationStatus[]).includes(item.status));
      } else {
        out = out.filter((item) => item.status === opts.status);
      }
    }
    if (opts?.platform) {
      out = out.filter((item) => item.platform === opts.platform);
    }
    out.sort((a, b) => +new Date(b.createdAt!) - +new Date(a.createdAt!));
    return opts?.limit ? out.slice(0, opts.limit) : out;
  }

  /**
   * Publications whose reminder instant has arrived. Includes `missed`, the
   * non-terminal state a publication is parked in when its enqueue failed, so
   * the reminder sweep can adopt it instead of leaving it stranded.
   */
  async getPublicationsReadyForReminder(
    now: Date,
    workspaceId?: string,
  ): Promise<IPublication[]> {
    const nowTime = now.getTime();
    const dueReminders = this.publications.filter((item) => {
      if (item.status !== "scheduled" && item.status !== "missed") return false;
      if (workspaceId && item.workspaceId !== workspaceId) return false;
      if (!item.reminderAt) return false;
      return new Date(item.reminderAt).getTime() <= nowTime;
    });
    dueReminders.sort((a, b) => +new Date(a.reminderAt!) - +new Date(b.reminderAt!));
    return dueReminders.map((item) => ({ ...item }));
  }

  /**
   * Publications that are due (or overdue) and have no active execution
   * record. This is the recovery path for an enqueue that failed at creation,
   * a schedule whose worker was down when it came due, and a row missing the
   * timestamp its own enqueue branch keys on.
   *
   * ALL delivery modes are included. This used to filter
   * `deliveryMode !== "api"`, which combined with an assisted publication
   * whose reminderAt was never persisted to make assisted posts invisible to
   * every worker path — they stayed `scheduled` indefinitely. The
   * active-job check uses the job type the delivery mode is driven by.
   */
  async listPublicationsDueForPublish(
    now: Date,
    workspaceId?: string,
  ): Promise<IPublication[]> {
    const nowTime = now.getTime();
    const dueList = this.publications.filter((item) => {
      // `missed` is included deliberately: it is the state a publication is
      // parked in when its enqueue failed or a schedule came due with no
      // worker. It is non-terminal precisely so this sweep can adopt it.
      if (item.status !== "scheduled" && item.status !== "missed") return false;
      if (workspaceId && item.workspaceId !== workspaceId) return false;
      if (!item.scheduledAt) return false;
      if (new Date(item.scheduledAt).getTime() > nowTime) return false;
      // Exactly-one-execution-record: a queued/processing job already owns it.
      const ownedJobType = item.deliveryMode === "assisted" ? "reminder" : "publish";
      const hasActiveJob = this.automationJobs.some(
        (j) =>
          j.publicationId === item._id &&
          j.jobType === ownedJobType &&
          (j.status === "queued" || j.status === "processing"),
      );
      return !hasActiveJob;
    });
    dueList.sort((a, b) => +new Date(a.scheduledAt!) - +new Date(b.scheduledAt!));
    return dueList.map((item) => ({ ...item }));
  }

  async getActiveJobsForPublication(
    workspaceId: string,
    publicationId: string,
  ): Promise<IAutomationJob[]> {
    const scoped = requireWorkspaceId(workspaceId);
    return this.automationJobs
      .filter(
        (j) =>
          j.workspaceId === scoped &&
          j.publicationId === publicationId &&
          (j.status === "queued" || j.status === "processing"),
      )
      .map((j) => ({ ...j }));
  }

  async hasActiveJobForPublication(
    workspaceId: string,
    publicationId: string,
    jobType: JobType,
  ): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    return this.automationJobs.some(
      (j) =>
        j.workspaceId === scoped &&
        j.publicationId === publicationId &&
        j.jobType === jobType &&
        (j.status === "queued" || j.status === "processing"),
    );
  }

  /* --------------------------------------------------------------------------
     PERSONA & WORKSPACE INTERESTS (Phase 1)
     -------------------------------------------------------------------------- */

  async getPersona(workspaceId: string): Promise<IPersona | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const found = this.personas.find((p) => p.workspaceId === scoped);
    return found ? { ...found } : null;
  }

  async savePersona(
    workspaceId: string,
    persona: Omit<IPersona, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPersona> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, persona.workspaceId);
    const existingIndex = this.personas.findIndex((p) => p.workspaceId === scoped);
    const now = new Date();
    const created: IPersona = {
      _id: randomUUID(),
      ...persona,
      createdAt: now,
      updatedAt: now,
    };
    if (existingIndex >= 0) {
      this.personas[existingIndex] = created;
    } else {
      this.personas.push(created);
    }
    this.persist();
    return { ...created };
  }

  async updatePersona(
    workspaceId: string,
    update: Partial<IPersona>,
  ): Promise<IPersona> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = this.personas.find((p) => p.workspaceId === scoped);
    if (!existing) {
      throw new Error(`Persona not found for workspace: ${scoped}`);
    }
    Object.assign(existing, {
      ...update,
      updatedAt: new Date(),
    });
    this.persist();
    return { ...existing };
  }

  async listInterests(workspaceId: string): Promise<IWorkspaceInterest[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const out = this.workspaceInterests.filter((wi) => wi.workspaceId === scoped);
    out.sort((a, b) => +new Date(b.createdAt!) - +new Date(a.createdAt!));
    return out.map((item) => ({ ...item }));
  }

  async addInterest(
    workspaceId: string,
    keyword: string,
    sourceType = "all",
  ): Promise<IWorkspaceInterest> {
    const scoped = requireWorkspaceId(workspaceId);
    const trimmed = keyword.trim();
    if (!trimmed) throw new Error("Interest keyword cannot be empty.");

    const existing = this.workspaceInterests.find(
      (wi) => wi.workspaceId === scoped && wi.keyword.toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      throw new Error(`Interest '${trimmed}' already exists in workspace.`);
    }

    const interest: IWorkspaceInterest = {
      _id: randomUUID(),
      workspaceId: scoped,
      keyword: trimmed,
      sourceType,
      createdAt: new Date(),
    };
    this.workspaceInterests.push(interest);
    this.persist();
    return { ...interest };
  }

  async removeInterest(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    this.workspaceInterests = this.workspaceInterests.filter(
      (wi) => !(wi._id === id && wi.workspaceId === scoped),
    );
    this.persist();
  }

  /* --------------------------------------------------------------------------
     PERSONA STORY BANK (LinkedIn Intelligence Phase 1)
     -------------------------------------------------------------------------- */

  async listStories(workspaceId: string): Promise<IPersonaStory[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const out = this.personaStories.filter((s) => s.workspaceId === scoped);
    out.sort((a, b) => +new Date(b.createdAt!) - +new Date(a.createdAt!));
    return out.map((item) => ({ ...item, tags: [...item.tags] }));
  }

  async createStory(
    workspaceId: string,
    story: Omit<IPersonaStory, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPersonaStory> {
    const scoped = requireWorkspaceId(workspaceId);
    const now = new Date();
    const created: IPersonaStory = {
      _id: randomUUID(),
      ...story,
      workspaceId: scoped,
      tags: [...(story.tags || [])],
      createdAt: now,
      updatedAt: now,
    };
    this.personaStories.push(created);
    this.persist();
    return { ...created, tags: [...created.tags] };
  }

  async updateStory(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IPersonaStory>, "_id" | "workspaceId" | "createdAt" | "updatedAt">,
  ): Promise<IPersonaStory> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = this.personaStories.find(
      (s) => s._id === id && s.workspaceId === scoped,
    );
    if (!existing) throw new Error("Story not found.");
    Object.assign(existing, update, { workspaceId: scoped, updatedAt: new Date() });
    if (update.tags !== undefined) existing.tags = [...update.tags];
    this.persist();
    return { ...existing, tags: [...existing.tags] };
  }

  async deleteStory(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    this.personaStories = this.personaStories.filter(
      (s) => !(s._id === id && s.workspaceId === scoped),
    );
    this.persist();
  }

  /* --------------------------------------------------------------------------
     AUTOMATION ENGINE & JOBS (Phase 3)
     -------------------------------------------------------------------------- */

  async createAutomationJob(
    job: Omit<IAutomationJob, "_id" | "createdAt" | "updatedAt" | "attempts">,
  ): Promise<IAutomationJob> {
    const scoped = requireWorkspaceId(job.workspaceId);
    const now = new Date();
    const created: IAutomationJob = {
      _id: randomUUID(),
      workspaceId: scoped,
      jobType: job.jobType,
      status: job.status || "queued",
      publicationId: job.publicationId,
      runAt: job.runAt || now,
      attempts: 0,
      maxAttempts: job.maxAttempts || 5,
      payload: job.payload,
      createdAt: now,
      updatedAt: now,
    };
    this.automationJobs.push(created);
    this.persist();
    return { ...created };
  }

  async claimAutomationJobs(
    workerId: string,
    batchSize = 10,
    workspaceId?: string,
    jobTypes?: JobType[],
  ): Promise<IAutomationJob[]> {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - STALE_JOB_LOCK_MS);
    const eligible = this.automationJobs
      .filter((j) => {
        // Due: run_at has arrived. Uses an absolute comparison against `now`
        // — no rounding, no tolerance window, so a job can never be claimed
        // early.
        const due = j.runAt.getTime() <= now.getTime();
        const isQueued = j.status === "queued";
        // Stale-lock recovery, matching the SQL RPC: a job stuck in
        // `processing` past the lease is re-claimable so a crashed worker
        // cannot strand it forever.
        const isStaleLock = j.status === "processing" && !!j.lockedAt && j.lockedAt < staleBefore;
        if (!isQueued && !isStaleLock) return false;
        if (!due && !isStaleLock) return false;
        if (workspaceId && j.workspaceId !== workspaceId) return false;
        if (jobTypes && jobTypes.length > 0 && !jobTypes.includes(j.jobType)) return false;
        return true;
      })
      .sort((a, b) => a.runAt.getTime() - b.runAt.getTime())
      .slice(0, batchSize);

    const claimed: IAutomationJob[] = [];
    for (const job of eligible) {
      job.status = "processing";
      job.lockedAt = now;
      job.lockedBy = workerId;
      job.startedAt = now;
      job.attempts = (job.attempts || 0) + 1;
      job.updatedAt = now;
      claimed.push({ ...job });
    }

    if (claimed.length > 0) this.persist();
    return claimed;
  }

  async completeAutomationJob(jobId: string, workerId?: string): Promise<IAutomationJob> {
    const now = new Date();
    const job = this.automationJobs.find((j) => j._id === jobId);
    if (!job) throw new Error(`Automation job ${jobId} not found.`);
    // Lock guard: a worker may only finish a job it still holds.
    if (workerId && job.lockedBy && job.lockedBy !== workerId) {
      throw new Error(
        `Automation job ${jobId} is locked by ${job.lockedBy}, not ${workerId}. Refusing to complete.`,
      );
    }

    job.status = "completed";
    job.completedAt = now;
    job.lockedAt = undefined;
    job.lockedBy = undefined;
    job.updatedAt = now;

    this.persist();
    return { ...job };
  }

  async failAutomationJob(
    jobId: string,
    errorMsg: string,
    nextRunAt?: Date,
    isDeadLetter = false,
    workerId?: string,
  ): Promise<IAutomationJob> {
    const now = new Date();
    const job = this.automationJobs.find((j) => j._id === jobId);
    if (!job) throw new Error(`Automation job ${jobId} not found.`);
    // Lock guard: a worker may only fail a job it still holds, so a slow
    // worker cannot dead-letter work another worker has already redelivered.
    if (workerId && job.lockedBy && job.lockedBy !== workerId) {
      throw new Error(
        `Automation job ${jobId} is locked by ${job.lockedBy}, not ${workerId}. Refusing to fail.`,
      );
    }

    job.status = isDeadLetter ? "dead_letter" : "queued";
    job.failedAt = now;
    job.lastError = errorMsg;
    job.runAt = nextRunAt || now;
    job.lockedAt = undefined;
    job.lockedBy = undefined;
    job.updatedAt = now;

    this.persist();
    return { ...job };
  }

  async getAutomationJob(workspaceId: string, jobId: string): Promise<IAutomationJob | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const job = this.automationJobs.find((j) => j._id === jobId && j.workspaceId === scoped);
    return job ? { ...job } : null;
  }

  async getActiveAutonomousJob(workspaceId: string): Promise<IAutomationJob | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const job = this.automationJobs
      .filter((j) => j.workspaceId === scoped && j.jobType === "autonomous_cycle" && (j.status === "queued" || j.status === "processing"))
      .sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0))[0];
    return job ? { ...job } : null;
  }

  async cancelAutomationJobsForPublication(workspaceId: string, publicationId: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const now = new Date();
    let modified = false;
    for (const j of this.automationJobs) {
      if (j.workspaceId === scoped && j.publicationId === publicationId && (j.status === "queued" || j.status === "processing")) {
        j.status = "dead_letter";
        j.lastError = "Publication cancelled by user.";
        // Release the claim so a stale lock can never resurrect the job:
        // the worker re-checks publication status before sending, and the
        // Supabase backend clears these too. Keep the two stores in step.
        j.lockedAt = undefined;
        j.lockedBy = undefined;
        j.updatedAt = now;
        modified = true;
      }
    }
    if (modified) this.persist();
  }

  async updateAutomationJobTiming(
    workspaceId: string,
    publicationId: string,
    newRunAt: Date,
    jobType?: JobType,
  ): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const now = new Date();
    let modified = false;
    for (const j of this.automationJobs) {
      if (j.workspaceId !== scoped || j.publicationId !== publicationId) continue;
      if (j.status !== "queued" && j.status !== "processing") continue;
      // Without a jobType filter, rescheduling a publication also drags the
      // REMINDER job along with it, which silently suppresses the reminder
      // the user asked to keep.
      if (jobType && j.jobType !== jobType) continue;
      j.runAt = newRunAt;
      j.updatedAt = now;
      modified = true;
    }
    if (modified) this.persist();
  }

  async getAutomationStats(workspaceId: string): Promise<IAutomationStats> {
    const scoped = requireWorkspaceId(workspaceId);
    const agentState = await this.getAgentState(scoped);

    const jobs = this.automationJobs.filter((j) => j.workspaceId === scoped);
    const counts = {
      queued: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      dead_letter: 0,
    };

    for (const j of jobs) {
      if (j.status in counts) {
        counts[j.status as keyof typeof counts]++;
      }
    }

    return {
      activeMode: agentState.automationMode || "autonomous",
      lastRunAt: agentState.lastRunAt,
      nextRunAt: agentState.nextAutomationRunAt,
      queuedJobs: counts.queued,
      processingJobs: counts.processing,
      completedJobs: counts.completed,
      failedJobs: counts.failed,
      deadLetterJobs: counts.dead_letter,
    };
  }

  async setWorkspaceAutomationMode(
    workspaceId: string,
    mode: AutomationMode,
    intervalMinutes?: number,
  ): Promise<IAgentState> {
    const scoped = requireWorkspaceId(workspaceId);
    const state = await this.getAgentState(scoped);

    state.automationMode = mode;
    if (intervalMinutes !== undefined) {
      state.automationIntervalMinutes = intervalMinutes;
    }
    state.updatedAt = new Date();

    this.agentStates.set(scoped, state);
    this.persist();
    return { ...state };
  }

  /* --------------------------------------------------------------------------
     SOCIAL ACCOUNTS
     -------------------------------------------------------------------------- */

  async listSocialAccounts(workspaceId: string): Promise<ISocialAccount[]> {
    const scoped = requireWorkspaceId(workspaceId);
    return this.socialAccounts
      .filter((sa) => sa.workspaceId === scoped)
      .map((sa) => ({ ...sa }));
  }

  async getSocialAccount(workspaceId: string, id: string): Promise<ISocialAccount | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const found = this.socialAccounts.find((sa) => sa.workspaceId === scoped && sa._id === id);
    return found ? { ...found } : null;
  }

  async createSocialAccount(
    workspaceId: string,
    account: Omit<ISocialAccount, "_id" | "createdAt" | "updatedAt">,
  ): Promise<ISocialAccount> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, account.workspaceId);
    const now = new Date();

    // If this is set as active, deactivate other accounts on the same platform
    if (account.isActive) {
      for (const existing of this.socialAccounts) {
        if (existing.workspaceId === scoped && existing.platform === account.platform) {
          existing.isActive = false;
          existing.updatedAt = now;
        }
      }
    }

    // If an account with the same platform and accountId (or matching handle) already exists in this workspace, update it idempotently
    const existingIndex = this.socialAccounts.findIndex(
      (existing) =>
        existing.workspaceId === scoped &&
        existing.platform === account.platform &&
        ((account.accountId && existing.accountId === account.accountId) ||
          existing.accountHandle === account.accountHandle)
    );

    if (existingIndex !== -1) {
      const existing = this.socialAccounts[existingIndex];
      const updated: ISocialAccount = {
        ...existing,
        ...account,
        _id: existing._id,
        workspaceId: scoped,
        connectedAt: account.connectedAt ?? existing.connectedAt ?? now,
        lastSyncedAt: now,
        updatedAt: now,
      };
      this.socialAccounts[existingIndex] = updated;
      this.persist();
      return { ...updated };
    }

    const created: ISocialAccount = {
      _id: randomUUID(),
      ...account,
      workspaceId: scoped,
      connectedAt: account.connectedAt ?? now,
      lastSyncedAt: account.lastSyncedAt ?? now,
      createdAt: now,
      updatedAt: now,
    };

    this.socialAccounts.push(created);
    this.persist();
    return { ...created };
  }

  async updateSocialAccount(
    workspaceId: string,
    id: string,
    update: Partial<ISocialAccount>,
  ): Promise<ISocialAccount> {
    const scoped = requireWorkspaceId(workspaceId);
    const idx = this.socialAccounts.findIndex(
      (sa) => sa.workspaceId === scoped && sa._id === id,
    );
    if (idx === -1) {
      throw new Error(`Social account not found: ${id}`);
    }

    const now = new Date();
    const existing = this.socialAccounts[idx];

    // If setting active, deactivate others on the same platform
    if (update.isActive && !existing.isActive) {
      for (const other of this.socialAccounts) {
        if (other.workspaceId === scoped && other.platform === existing.platform && other._id !== id) {
          other.isActive = false;
          other.updatedAt = now;
        }
      }
    }

    const updated: ISocialAccount = {
      ...existing,
      ...update,
      workspaceId: scoped,
      _id: existing._id,
      updatedAt: now,
    };

    this.socialAccounts[idx] = updated;
    this.persist();
    return { ...updated };
  }

  async deleteSocialAccount(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const initialLen = this.socialAccounts.length;
    this.socialAccounts = this.socialAccounts.filter(
      (sa) => !(sa.workspaceId === scoped && sa._id === id),
    );
    if (this.socialAccounts.length !== initialLen) {
      this.persist();
    }
  }

  async setActiveSocialAccount(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const target = this.socialAccounts.find(
      (sa) => sa.workspaceId === scoped && sa._id === id,
    );
    if (!target) throw new Error(`Social account ${id} not found.`);

    const now = new Date();
    for (const sa of this.socialAccounts) {
      if (sa.workspaceId === scoped && sa.platform === target.platform) {
        sa.isActive = sa._id === id;
        sa.updatedAt = now;
      }
    }
    this.persist();
  }

  /* --------------------------------------------------------------------------
     IN-APP NOTIFICATIONS
     -------------------------------------------------------------------------- */

  async createInAppNotification(
    workspaceId: string,
    notification: Omit<IInAppNotification, "_id" | "id" | "createdAt" | "updatedAt">,
  ): Promise<IInAppNotification> {
    const scoped = requireWorkspaceId(workspaceId);
    if (notification.idempotencyKey) {
      const existing = this.inAppNotifications.find(
        (n) => n.workspaceId === scoped && n.idempotencyKey === notification.idempotencyKey,
      );
      if (existing) {
        return { ...existing };
      }
    }

    const id = randomUUID();
    const now = new Date();
    const created: IInAppNotification = {
      _id: id,
      id,
      ...notification,
      workspaceId: scoped,
      isRead: notification.isRead ?? false,
      createdAt: now,
      updatedAt: now,
    };
    this.inAppNotifications.unshift(created);
    this.persist();
    return { ...created };
  }

  async listInAppNotifications(
    workspaceId: string,
    opts?: { limit?: number; unreadOnly?: boolean },
  ): Promise<IInAppNotification[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let items = this.inAppNotifications.filter((n) => n.workspaceId === scoped);
    if (opts?.unreadOnly) {
      items = items.filter((n) => !n.isRead);
    }
    items.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
    if (opts?.limit) {
      items = items.slice(0, opts.limit);
    }
    return items.map((n) => ({ ...n }));
  }

  async markInAppNotificationRead(
    workspaceId: string,
    notificationId: string,
  ): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    const item = this.inAppNotifications.find(
      (n) => n.workspaceId === scoped && (n._id === notificationId || n.id === notificationId),
    );
    if (!item) return false;
    item.isRead = true;
    item.readAt = new Date();
    item.updatedAt = new Date();
    this.persist();
    return true;
  }

  async markAllInAppNotificationsRead(workspaceId: string): Promise<number> {
    const scoped = requireWorkspaceId(workspaceId);
    let count = 0;
    const now = new Date();
    for (const item of this.inAppNotifications) {
      if (item.workspaceId === scoped && !item.isRead) {
        item.isRead = true;
        item.readAt = now;
        item.updatedAt = now;
        count++;
      }
    }
    if (count > 0) {
      this.persist();
    }
    return count;
  }

  async getUnreadNotificationCount(workspaceId: string): Promise<number> {
    const scoped = requireWorkspaceId(workspaceId);
    return this.inAppNotifications.filter((n) => n.workspaceId === scoped && !n.isRead).length;
  }
}


