import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { parseFiniteIsoEvidenceExpiryMs } from "@/lib/trending/evidence";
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
  IPersonaVoiceExample,
  IPersonaVoiceProfile,
  IPost,
  IPublication,
  IScheduleSlot,
  IScheduledSlotOccurrence,
  ISocialAccount,
  ITopic,
  ITrendingBatch,
  IUser,
  IWorkspace,
  IWorkspaceInterest,
  JobStatus,
  JobType,
  OccurrenceStatus,
  PostingFrequency,
  PublicationStatus,
  SocialPlatform,
  TopicStatus,
  TrendingBatchKey,
  WritingPreferences,
} from "@/lib/types";
import { normalizeWritingPreferences } from "@/lib/db/writingPreferences";
import {
  STALE_JOB_LOCK_MS,
  STALE_TRENDING_BATCH_LOCK_MS,
  TRENDING_MAX_ATTEMPTS,
  type CreateUserInput,
  type StorageBackend,
  type TrendingClaimFence,
} from "@/lib/db/backend";
import { buildAutomationStatsSummary } from "@/lib/automation/statusCalculator";
import type {
  EmailDeliveryClaim,
  EmailDeliveryClaimResult,
  EmailDeliveryRecord,
  EmailDeliveryUpdate,
} from "@/lib/email/types";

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
  personaVoiceProfiles?: IPersonaVoiceProfile[];
  personaVoiceExamples?: IPersonaVoiceExample[];
  automationJobs?: IAutomationJob[];
  socialAccounts?: ISocialAccount[];
  inAppNotifications?: IInAppNotification[];
  trendingBatches?: ITrendingBatch[];
  emailDeliveries?: EmailDeliveryRecord[];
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
  private personaVoiceProfiles: IPersonaVoiceProfile[] = [];
  private personaVoiceExamples: IPersonaVoiceExample[] = [];
  private automationJobs: IAutomationJob[] = [];
  private socialAccounts: ISocialAccount[] = [];
  private inAppNotifications: IInAppNotification[] = [];
  private trendingBatches: ITrendingBatch[] = [];
  private emailDeliveries = new Map<string, EmailDeliveryRecord>();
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
        this.personaVoiceProfiles = snap.personaVoiceProfiles ?? [];
        this.personaVoiceExamples = snap.personaVoiceExamples ?? [];
        this.automationJobs = snap.automationJobs ?? [];
        this.socialAccounts = snap.socialAccounts ?? [];
        this.inAppNotifications = snap.inAppNotifications ?? [];
        this.trendingBatches = snap.trendingBatches ?? [];
        this.emailDeliveries = new Map(
          (snap.emailDeliveries ?? []).map((record) => {
            this.reviveDates(record as unknown as Record<string, unknown>);
            return [record.idempotencyKey, record] as const;
          }),
        );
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
        this.personaVoiceProfiles.forEach((profile) =>
          this.reviveDates(profile as unknown as Record<string, unknown>),
        );
        this.personaVoiceExamples.forEach((example) =>
          this.reviveDates(example as unknown as Record<string, unknown>),
        );
        this.automationJobs.forEach((job) => this.reviveDates(job as unknown as Record<string, unknown>));
        this.socialAccounts.forEach((sa) => this.reviveDates(sa as unknown as Record<string, unknown>));
        this.inAppNotifications.forEach((n) => this.reviveDates(n as unknown as Record<string, unknown>));
        this.trendingBatches.forEach((b) => this.reviveDates(b as unknown as Record<string, unknown>));
        this.emailDeliveries.forEach((record) =>
          this.reviveDates(record as unknown as Record<string, unknown>),
        );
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
      "approvedAt",
      "generatedAt",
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
      "nextPreparationAt",
      "nextPreparationComputedAt",
      "runAt",
      "lockedAt",
      "startedAt",
      "completedAt",
      "failedAt",
      "connectedAt",
      "lastSyncedAt",
      "leaseExpiresAt",
      "nextAttemptAt",
      "nextRetryAt",
      "generationClaimedAt",
      "generationClaimExpiresAt",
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
        personaVoiceProfiles: this.personaVoiceProfiles,
        personaVoiceExamples: this.personaVoiceExamples,
        automationJobs: this.automationJobs,
        socialAccounts: this.socialAccounts,
        inAppNotifications: this.inAppNotifications,
        trendingBatches: this.trendingBatches,
        emailDeliveries: [...this.emailDeliveries.values()],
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
    // Ordinary saves must never overwrite generation-claim ownership
    // (claim RPC equivalents are the only writers, mirroring Supabase).
    const {
      generationClaimToken: _ignoredToken,
      generationClaimedAt: _ignoredClaimedAt,
      generationClaimExpiresAt: _ignoredExpiresAt,
      ...rest
    } = topic;
    const existing = this.topics.find(
      (t) => t._id === topic._id && t.workspaceId === scopedWorkspaceId,
    );
    if (existing) {
      Object.assign(existing, {
        ...rest,
        workspaceId: scopedWorkspaceId,
      });
      this.persist();
      return existing;
    }
    const created: ITopic = {
      _id: topic._id ?? randomUUID(),
      ...rest,
      generationClaimToken: null,
      generationClaimedAt: null,
      generationClaimExpiresAt: null,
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
      // Claim fields are RPC-only state; ordinary updates must not touch them.
      const {
        generationClaimToken: _ignoredToken,
        generationClaimedAt: _ignoredClaimedAt,
        generationClaimExpiresAt: _ignoredExpiresAt,
        ...restUpdate
      } = update;
      void _ignoredToken; void _ignoredClaimedAt; void _ignoredExpiresAt;
      Object.assign(t, restUpdate);
      this.persist();
    }
  }

  private clampGenerationLeaseSeconds(leaseSeconds?: number): number {
    const raw = leaseSeconds ?? 300;
    return Number.isFinite(raw) ? Math.min(900, Math.max(30, raw)) : 300;
  }

  async claimTopicForAutonomousGeneration(workspaceId: string, topicId: string, claimToken: string, leaseSeconds?: number): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    if (!claimToken) return false;
    const topic = this.topics.find(
      (t) => t._id === topicId && t.workspaceId === scoped,
    );
    if (!topic) return false;
    if (topic.status === "DISMISSED") return false;

    const liveStatuses: PublicationStatus[] = [
      "scheduled",
      "queued",
      "ready_to_publish",
      "publishing",
      "reconciling",
      "api_published",
      "published",
      "approved",
      "user_published",
    ];
    const ideaIdsForTopic = new Set(
      this.contentIdeas
        .filter((idea) => idea.workspaceId === scoped && idea.sourceTopicId === topicId && idea._id)
        .map((idea) => idea._id!),
    );
    const contentIdsForTopic = new Set(
      this.contents
        .filter((c) => c.workspaceId === scoped && c.ideaId && c._id && ideaIdsForTopic.has(c.ideaId))
        .map((c) => c._id!),
    );
    const hasLivePublication = this.publications.some(
      (p) =>
        p.workspaceId === scoped &&
        p.contentId &&
        contentIdsForTopic.has(p.contentId) &&
        liveStatuses.includes(p.status),
    );
    if (hasLivePublication) return false;

    const now = new Date();
    if (
      topic.generationClaimToken &&
      topic.generationClaimExpiresAt &&
      new Date(topic.generationClaimExpiresAt) > now &&
      topic.generationClaimToken !== claimToken
    ) {
      return false;
    }

    topic.generationClaimToken = claimToken;
    topic.generationClaimedAt = now;
    topic.generationClaimExpiresAt = new Date(
      now.getTime() + this.clampGenerationLeaseSeconds(leaseSeconds) * 1000,
    );
    this.persist();
    return true;
  }

  async releaseTopicGenerationClaim(workspaceId: string, topicId: string, claimToken: string): Promise<boolean> {
    if (!claimToken) return false;
    const scoped = requireWorkspaceId(workspaceId);
    const topic = this.topics.find(
      (t) => t._id === topicId && t.workspaceId === scoped,
    );
    if (!topic || topic.generationClaimToken !== claimToken) return false;
    topic.generationClaimToken = null;
    topic.generationClaimedAt = null;
    topic.generationClaimExpiresAt = null;
    this.persist();
    return true;
  }

  async verifyTopicGenerationClaim(workspaceId: string, topicId: string, claimToken: string, leaseSeconds?: number): Promise<boolean> {
    if (!claimToken) return false;
    const scoped = requireWorkspaceId(workspaceId);
    const topic = this.topics.find(
      (t) => t._id === topicId && t.workspaceId === scoped,
    );
    if (!topic || topic.generationClaimToken !== claimToken) return false;
    topic.generationClaimExpiresAt = new Date(
      Date.now() + this.clampGenerationLeaseSeconds(leaseSeconds) * 1000,
    );
    this.persist();
    return true;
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

  private scheduleSlots = new Map<string, import("@/lib/types").IScheduleSlot[]>();

  async listScheduleSlots(workspaceId: string): Promise<import("@/lib/types").IScheduleSlot[]> {
    return this.scheduleSlots.get(workspaceId) ?? [];
  }

  async ensureScheduleSlots(workspaceId: string, times: string[]): Promise<IScheduleSlot[]> {
    const existing = this.scheduleSlots.get(workspaceId) ?? [];
    const result = [...existing];
    for (const t of times) {
      if (!result.find((s) => s.localTime === t)) {
        result.push({
          _id: `slot_${workspaceId}_${t}`,
          workspaceId,
          localTime: t,
          enabled: true,
          frequency: "daily",
          preparationLeadMinutes: 30,
          revision: 1,
        });
      }
    }
    this.scheduleSlots.set(workspaceId, result);
    return result;
  }

  async syncScheduleSlots(
    workspaceId: string,
    opts: {
      times: string[];
      frequency: PostingFrequency;
      enabled: boolean;
      preparationLeadMinutes?: number;
    },
  ): Promise<IScheduleSlot[]> {
    const existing = this.scheduleSlots.get(workspaceId) ?? [];
    const byTime = new Map(existing.map((s) => [s.localTime, { ...s }]));
    const timeSet = new Set(opts.times);
    const lead = opts.preparationLeadMinutes ?? 30;

    for (const t of opts.times) {
      const prev = byTime.get(t);
      if (prev) {
        prev.enabled = opts.enabled;
        prev.frequency = opts.frequency;
        prev.preparationLeadMinutes = lead;
        prev.revision += 1;
        byTime.set(t, prev);
      } else {
        byTime.set(t, {
          _id: `slot_${workspaceId}_${t}`,
          workspaceId,
          localTime: t,
          enabled: opts.enabled,
          frequency: opts.frequency,
          preparationLeadMinutes: lead,
          revision: 1,
        });
      }
    }

    for (const [t, slot] of byTime.entries()) {
      if (!timeSet.has(t)) {
        slot.enabled = false;
        slot.revision += 1;
        byTime.set(t, slot);
      }
    }

    const updatedSlots = Array.from(byTime.values()).sort((a, b) =>
      a.localTime.localeCompare(b.localTime),
    );
    this.scheduleSlots.set(workspaceId, updatedSlots);

    // Invalidate stale queued autonomous_cycle jobs for disabled/stale slots
    const now = new Date();
    for (const job of this.automationJobs) {
      if (
        job.workspaceId === workspaceId &&
        job.jobType === "autonomous_cycle" &&
        job.status === "queued" &&
        typeof job.payload?.occurrenceId === "string"
      ) {
        const occ = this.slotOccurrencesV2.find(
          (o) => o._id === job.payload?.occurrenceId && o.workspaceId === workspaceId,
        );
        if (
          occ &&
          occ.origin === "autonomous" &&
          (occ.status === "planned" || occ.status === "preparing")
        ) {
          const slot = updatedSlots.find((s) => s._id === occ.slotId);
          if (!slot || !slot.enabled || occ.scheduleRevision < slot.revision) {
            job.status = "dead_letter";
            job.lastError = "Invalidated by schedule settings update.";
            job.lockedAt = undefined;
            job.lockedBy = undefined;
            job.failedAt = now;
            job.updatedAt = now;
          }
        }
      }
    }

    return updatedSlots;
  }

  async getTopicById(workspaceId: string, topicId: string): Promise<ITopic | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const found = this.topics.find((t) => t.workspaceId === scoped && t._id === topicId);
    return found ? { ...found } : null;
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

  async persistPreparationCAS(
    workspaceId: string,
    value: Date | null,
    expectedRevision: number,
  ): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    const current = this.agentStates.get(scoped);
    if (!current || (current.preparationRevision ?? 0) !== expectedRevision) {
      return false;
    }
    const next = { ...current, nextPreparationAt: value ?? undefined, nextPreparationRevision: expectedRevision, nextPreparationComputedAt: new Date(), updatedAt: new Date() };
    this.agentStates.set(scoped, next);
    this.persist();
    return true;
  }

  async invalidatePreparation(workspaceId: string): Promise<number> {
    const scoped = requireWorkspaceId(workspaceId);
    const current = await this.getAgentState(scoped);
    const newRev = (current.preparationRevision ?? 0) + 1;
    await this.updateAgentState(scoped, {
      nextPreparationAt: null,
      preparationRevision: newRev,
      nextPreparationRevision: null,
      nextPreparationComputedAt: undefined,
    } as any);
    return newRev;
  }

  async updateAgentStateScheduling(workspaceId: string, update: Partial<IAgentState>): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const current = await this.getAgentState(scoped);
    const newRev = (current.preparationRevision ?? 0) + 1;
    await this.updateAgentState(scoped, {
      ...update,
      nextPreparationAt: null,
      preparationRevision: newRev,
      nextPreparationRevision: null,
      nextPreparationComputedAt: undefined,
    } as any);
  }

  async getQueueDiagnostics(): Promise<Record<string, unknown>> {
    const now = new Date();
    const counts: Record<string, number> = { queued: 0, processing: 0, completed: 0, failed: 0, deadLetter: 0, dueQueued: 0, expiredLeases: 0, retryBacklog: 0 };
    let oldestDueAgeMs = 0;
    for (const [wsId, state] of this.agentStates) {
      // memory store doesn't have jobs; return empty diagnostics
    }
    return { ...counts, oldestDueAgeMs };
  }

  async listDuePreparationWorkspaces(now: Date, limit: number): Promise<string[]> {
    const due: string[] = [];
    for (const [wsId, state] of this.agentStates) {
      if (state.automationMode !== "autonomous") continue;
      if (state.autoPublishEnabled !== true || state.publishingConsent !== true) continue;
      if (state.aiProviderBlocked === true && state.aiProviderBlockUntil && new Date(state.aiProviderBlockUntil).getTime() > now.getTime()) continue;
      const npp = state.nextPreparationAt;
      const hasNpp = npp !== undefined && npp !== null;
      const nppMs = hasNpp ? new Date(npp).getTime() : null;
      const computed = state.nextPreparationComputedAt;
      const revisionMismatch = (state.nextPreparationRevision ?? -1) !== (state.preparationRevision ?? 0);
      const isDirty = revisionMismatch
        || (hasNpp && (nppMs! <= now.getTime() || (nppMs! > now.getTime() + 25 * 60 * 60 * 1000 && !computed)))
        || (!hasNpp && !computed);
      if (isDirty) due.push(wsId);
    }
    return due.slice(0, Math.max(1, Math.min(limit, 500)));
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
    if (content.occurrenceId) {
      const existing = this.contents.find((c) => c.workspaceId === scoped && c.occurrenceId === content.occurrenceId);
      if (existing) return { ...existing };
    }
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
    if (pub.occurrenceId) {
      const existing = this.publications.find((p) => p.workspaceId === scoped && p.occurrenceId === pub.occurrenceId);
      if (existing) return { ...existing };
    }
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
    options?: {
      expectedStatus?: PublicationStatus | PublicationStatus[];
      expectedPublishingClaimToken?: string;
    },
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
    if (options?.expectedPublishingClaimToken !== undefined) {
      const storedToken = (existing.metadata as Record<string, unknown> | undefined)
        ?.publishingClaimToken;
      if (storedToken !== options.expectedPublishingClaimToken) {
        throw new Error(
          `Publication ${id} publishingClaimToken mismatch (lease fenced). Refusing stale write.`,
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

  async findActiveDuplicateForAccount(params: {
    platform: SocialPlatform;
    accountId?: string;
    accountHandle?: string;
    textSha256?: string;
    exactText?: string;
    excludePublicationId?: string;
  }): Promise<IPublication | null> {
    const { platform, accountId, accountHandle, textSha256, exactText, excludePublicationId } = params;
    if (!accountId && !accountHandle) return null;

    const matchedAccountIds = new Set<string>();
    for (const acc of this.socialAccounts) {
      if (acc.platform !== platform) continue;
      if (accountId && acc.accountId === accountId) {
        if (acc._id) matchedAccountIds.add(acc._id);
      } else if (accountHandle && acc.accountHandle.toLowerCase() === accountHandle.toLowerCase()) {
        if (acc._id) matchedAccountIds.add(acc._id);
      }
    }

    const activeStatuses: PublicationStatus[] = [
      "scheduled",
      "publishing",
      "reconciling",
      "ready_to_publish",
      "api_published",
      "published",
    ];

    for (const pub of this.publications) {
      if (excludePublicationId && pub._id === excludePublicationId) continue;
      if (pub.platform !== platform) continue;
      if (!activeStatuses.includes(pub.status)) continue;

      const matchesAccount = pub.socialAccountId && matchedAccountIds.has(pub.socialAccountId);
      if (!matchesAccount) continue;

      const pubMeta = (pub.metadata || {}) as Record<string, unknown>;
      const pubSha = (pubMeta.textSha256 as string) || (pubMeta.exactTextSha256 as string);
      const pubText = (pubMeta.customEditedText as string) || (pubMeta.content as string);

      if (textSha256 && pubSha && textSha256 === pubSha) {
        return pub;
      }
      if (exactText && pubText && exactText.trim() === pubText.trim()) {
        return pub;
      }
    }
    return null;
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
     SYSTEM-WIDE DAILY TRENDING TOPIC CACHE
     Cross-tenant by design. Mirrors the SQL claim semantics in
     `claim_trending_batches` so behaviour cannot depend on which backend runs.
     -------------------------------------------------------------------------- */

  async listAllWorkspaceInterests(): Promise<IWorkspaceInterest[]> {
    return this.workspaceInterests.map((i) => ({ ...i }));
  }

  async getTrendingBatch(key: TrendingBatchKey): Promise<ITrendingBatch | null> {
    const found = this.trendingBatches.find((b) => this.sameBatchKey(b, key));
    return found ? { ...found } : null;
  }

  async createTrendingBatch(
    batch: Omit<
      ITrendingBatch,
      "_id" | "createdAt" | "updatedAt" | "attemptCount" | "maxAttempts"
    > & { maxAttempts?: number },
  ): Promise<ITrendingBatch> {
    const key: TrendingBatchKey = {
      batchDate: batch.batchDate,
      interestFingerprint: batch.interestFingerprint,
      taxonomyVersion: batch.taxonomyVersion,
      discoveryLanguage: batch.discoveryLanguage,
      discoveryRegion: batch.discoveryRegion,
    };

    // Insert-if-absent: the logical key is the identity, so a racing caller
    // converges on the existing row instead of creating a duplicate batch.
    const existing = this.trendingBatches.find((b) => this.sameBatchKey(b, key));
    if (existing) return { ...existing };

    const now = new Date();
    const created: ITrendingBatch = {
      _id: randomUUID(),
      ...batch,
      attemptCount: 0,
      maxAttempts: batch.maxAttempts ?? TRENDING_MAX_ATTEMPTS,
      createdAt: now,
      updatedAt: now,
    };
    this.trendingBatches.push(created);
    this.persist();
    return { ...created };
  }

  async claimTrendingBatches(
    workerId: string,
    batchSize: number,
    opts?: { batchDate?: string; key?: TrendingBatchKey },
  ): Promise<ITrendingBatch[]> {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - STALE_TRENDING_BATCH_LOCK_MS);
    const leaseExpired = (batch: ITrendingBatch) =>
      batch.leaseExpiresAt
        ? batch.leaseExpiresAt <= now
        : !!batch.lockedAt && batch.lockedAt <= staleBefore;

    let changed = false;
    for (const batch of this.trendingBatches) {
      if (
        batch.status === "running" &&
        leaseExpired(batch) &&
        batch.attemptCount >= batch.maxAttempts
      ) {
        batch.status = "failed";
        batch.lastError = "Lease expired after the final attempt.";
        batch.nextAttemptAt = undefined;
        batch.lockedAt = undefined;
        batch.lockedBy = undefined;
        batch.leaseExpiresAt = undefined;
        batch.updatedAt = now;
        changed = true;
      }
    }

    // Same due predicate as the SQL RPC: queued work, a crashed worker's
    // abandoned lease, and retryable failures whose backoff has elapsed.
    const due = this.trendingBatches
      .filter((b) => !opts?.batchDate || b.batchDate === opts.batchDate)
      .filter((b) => !opts?.key || this.sameBatchKey(b, opts.key))
      .filter((b) => {
        if (b.status === "pending") return true;
        if (b.status === "failed") {
          return b.attemptCount < b.maxAttempts && (!b.nextAttemptAt || b.nextAttemptAt <= now);
        }
        if (b.status === "ready") {
          const expiresAt = b.sourceEvidence.expiresAt
            ? new Date(b.sourceEvidence.expiresAt)
            : null;
          return !!expiresAt && expiresAt <= now;
        }
        return b.status === "running" && leaseExpired(b);
      })
      .filter(
        (b) =>
          b.status === "ready" ||
          b.attemptCount < b.maxAttempts,
      )
      .sort(
        (a, b) =>
          a.batchDate.localeCompare(b.batchDate) ||
          (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0) ||
          (a._id ?? "").localeCompare(b._id ?? ""),
      )
      .slice(0, batchSize);

    for (const batch of due) {
      const refreshingReadyBatch = batch.status === "ready";
      batch.status = "running";
      batch.lockedAt = now;
      batch.lockedBy = workerId;
      batch.leaseExpiresAt = new Date(now.getTime() + STALE_TRENDING_BATCH_LOCK_MS);
      batch.startedAt = batch.startedAt ?? now;
      batch.attemptCount = refreshingReadyBatch ? 1 : batch.attemptCount + 1;
      batch.nextAttemptAt = undefined;
      batch.updatedAt = now;
    }

    if (due.length || changed) this.persist();
    return due.map((b) => ({ ...b }));
  }

  async updateTrendingBatch(
    id: string,
    update: Partial<Omit<ITrendingBatch, "_id" | "batchDate" | "interestFingerprint">>,
    expectedClaim?: TrendingClaimFence,
    options?: { expectedStatus?: ITrendingBatch["status"] },
  ): Promise<ITrendingBatch | null> {
    const batch = this.trendingBatches.find((b) => b._id === id);
    if (!batch) return null;
    if (options?.expectedStatus && batch.status !== options.expectedStatus) return null;
    if (expectedClaim) {
      const now = new Date();
      if (
        batch.status !== "running" ||
        batch.lockedBy !== expectedClaim.workerId ||
        batch.attemptCount !== expectedClaim.attemptCount ||
        !batch.leaseExpiresAt ||
        batch.leaseExpiresAt <= now
      ) {
        return null;
      }
    }
    Object.assign(batch, update, { updatedAt: new Date() });
    this.persist();
    return { ...batch };
  }

  async getLatestReadyTrendingBatch(
    interestFingerprint: string,
    dims: Omit<TrendingBatchKey, "batchDate" | "interestFingerprint">,
    beforeDate: string,
    notBeforeDate?: string,
  ): Promise<ITrendingBatch | null> {
    const matches = this.trendingBatches
      .filter(
        (b) =>
          b.status === "ready" &&
          b.interestFingerprint === interestFingerprint &&
          b.taxonomyVersion === dims.taxonomyVersion &&
          b.discoveryLanguage === dims.discoveryLanguage &&
          b.discoveryRegion === dims.discoveryRegion &&
          b.batchDate < beforeDate &&
          (!notBeforeDate || b.batchDate >= notBeforeDate),
      )
      .sort((a, b) => b.batchDate.localeCompare(a.batchDate));
    return matches[0] ? { ...matches[0] } : null;
  }

  async countReadyTrendingBatches(batchDate: string): Promise<number> {
    return this.trendingBatches.filter(
      (b) => b.batchDate === batchDate && b.status === "ready",
    ).length;
  }

  async deleteTrendingBatchesBefore(batchDate: string): Promise<number> {
    const before = this.trendingBatches.length;
    this.trendingBatches = this.trendingBatches.filter(
      (b) => b.batchDate >= batchDate || b.status === "running",
    );
    const removed = before - this.trendingBatches.length;
    if (removed) this.persist();
    return removed;
  }

  private sameBatchKey(batch: ITrendingBatch, key: TrendingBatchKey): boolean {
    return (
      batch.batchDate === key.batchDate &&
      batch.interestFingerprint === key.interestFingerprint &&
      batch.taxonomyVersion === key.taxonomyVersion &&
      batch.discoveryLanguage === key.discoveryLanguage &&
      batch.discoveryRegion === key.discoveryRegion
    );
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

  async getVoiceProfile(workspaceId: string): Promise<IPersonaVoiceProfile | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const profile = this.personaVoiceProfiles.find((item) => item.workspaceId === scoped);
    return profile
      ? {
          ...profile,
          profile: structuredClone(profile.profile),
          sourceExampleIds: [...profile.sourceExampleIds],
          generatedAt: new Date(profile.generatedAt),
          updatedAt: profile.updatedAt ? new Date(profile.updatedAt) : undefined,
        }
      : null;
  }

  async saveVoiceProfile(
    workspaceId: string,
    profile: IPersonaVoiceProfile,
  ): Promise<IPersonaVoiceProfile> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, profile.workspaceId);
    if (!this.personas.some((persona) => persona.workspaceId === scoped)) {
      throw new Error("A persona is required before saving its voice profile.");
    }
    const approvedIds = new Set(
      this.personaVoiceExamples
        .filter((example) => example.workspaceId === scoped && example.approvalStatus === "approved")
        .map((example) => example._id),
    );
    if (
      profile.sourceExampleIds.length < 3 ||
      profile.sourceExampleIds.length > 5 ||
      profile.sourceExampleIds.some((id) => !approvedIds.has(id))
    ) {
      throw new Error("Voice profiles may only use 3–5 currently approved examples.");
    }
    const saved: IPersonaVoiceProfile = {
      ...profile,
      workspaceId: scoped,
      profile: structuredClone(profile.profile),
      sourceExampleIds: [...profile.sourceExampleIds],
      generatedAt: new Date(profile.generatedAt),
      updatedAt: new Date(),
    };
    const index = this.personaVoiceProfiles.findIndex((item) => item.workspaceId === scoped);
    if (index >= 0) this.personaVoiceProfiles[index] = saved;
    else this.personaVoiceProfiles.push(saved);
    this.persist();
    return {
      ...saved,
      profile: structuredClone(saved.profile),
      sourceExampleIds: [...saved.sourceExampleIds],
    };
  }

  async deleteVoiceProfile(workspaceId: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    this.personaVoiceProfiles = this.personaVoiceProfiles.filter(
      (profile) => profile.workspaceId !== scoped,
    );
    this.persist();
  }

  async listVoiceExamples(workspaceId: string): Promise<IPersonaVoiceExample[]> {
    const scoped = requireWorkspaceId(workspaceId);
    return this.personaVoiceExamples
      .filter((example) => example.workspaceId === scoped)
      .sort((a, b) => +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0))
      .map((example) => ({
        ...example,
        createdAt: example.createdAt ? new Date(example.createdAt) : undefined,
        updatedAt: example.updatedAt ? new Date(example.updatedAt) : undefined,
        approvedAt: example.approvedAt ? new Date(example.approvedAt) : undefined,
      }));
  }

  async createVoiceExample(
    workspaceId: string,
    example: Omit<
      IPersonaVoiceExample,
      "_id" | "createdAt" | "updatedAt" | "approvedAt" | "approvedBy"
    >,
  ): Promise<IPersonaVoiceExample> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, example.workspaceId);
    if (!this.personas.some((persona) => persona.workspaceId === scoped)) {
      throw new Error("A persona is required before adding voice examples.");
    }
    const now = new Date();
    const created: IPersonaVoiceExample = {
      ...example,
      _id: randomUUID(),
      workspaceId: scoped,
      approvalStatus: "pending",
      source: "user_submitted",
      createdAt: now,
      updatedAt: now,
    };
    this.personaVoiceExamples.push(created);
    this.persist();
    return { ...created };
  }

  async updateVoiceExample(
    workspaceId: string,
    id: string,
    update: Omit<
      Partial<IPersonaVoiceExample>,
      "_id" | "workspaceId" | "createdAt" | "updatedAt"
    >,
  ): Promise<IPersonaVoiceExample> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = this.personaVoiceExamples.find(
      (example) => example._id === id && example.workspaceId === scoped,
    );
    if (!existing) throw new Error("Voice example not found.");
    if (update.approvalStatus === "approved" && existing.approvalStatus !== "approved") {
      const approvedCount = this.personaVoiceExamples.filter(
        (example) => example.workspaceId === scoped && example.approvalStatus === "approved",
      ).length;
      if (approvedCount >= 5) throw new Error("A persona can have at most 5 approved voice examples.");
    }
    const wasApproved = existing.approvalStatus === "approved";
    Object.assign(existing, update, {
      workspaceId: scoped,
      updatedAt: new Date(),
      ...(update.approvalStatus === "approved" && !wasApproved
        ? { approvedAt: new Date() }
        : update.approvalStatus === "pending"
          ? { approvedAt: undefined, approvedBy: undefined }
          : {}),
    });
    if (wasApproved || existing.approvalStatus === "approved") {
      this.personaVoiceProfiles = this.personaVoiceProfiles.filter(
        (profile) => profile.workspaceId !== scoped,
      );
    }
    this.persist();
    return { ...existing };
  }

  async deleteVoiceExample(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    this.personaVoiceExamples = this.personaVoiceExamples.filter(
      (example) => !(example._id === id && example.workspaceId === scoped),
    );
    this.personaVoiceProfiles = this.personaVoiceProfiles.filter(
      (profile) =>
        profile.workspaceId !== scoped || !profile.sourceExampleIds.includes(id),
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
    // Emulate Postgres unique constraint (automation_jobs_active_reminder_idx & automation_jobs_active_cycle_idx)
    if (job.publicationId) {
      const existingActive = this.automationJobs.find(
        (j) =>
          j.workspaceId === scoped &&
          j.publicationId === job.publicationId &&
          j.jobType === job.jobType &&
          (j.status === "queued" || j.status === "processing"),
      );
      if (existingActive) {
        return { ...existingActive };
      }
    } else if (job.jobType === "autonomous_cycle") {
      const occId = (job.payload as any)?.occurrenceId;
      const existingActive = this.automationJobs.find(
        (j) =>
          j.workspaceId === scoped &&
          j.jobType === "autonomous_cycle" &&
          (j.status === "queued" || j.status === "processing") &&
          (occId ? (j.payload as any)?.occurrenceId === occId : true),
      );
      if (existingActive) {
        return { ...existingActive };
      }
    }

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
    now = new Date(),
    publicationId?: string,
    immediate?: boolean,
  ): Promise<IAutomationJob[]> {
    const staleBefore = new Date(now.getTime() - STALE_JOB_LOCK_MS);
    let recoveredExhausted = false;
    for (const j of this.automationJobs) {
      const lockedAtTime =
        j.lockedAt instanceof Date ? j.lockedAt.getTime() : j.lockedAt ? new Date(j.lockedAt).getTime() : 0;
      const isStale = j.status === "processing" && lockedAtTime > 0 && lockedAtTime < staleBefore.getTime();
      if (!isStale) continue;
      if ((j.attempts || 0) < (j.maxAttempts || 5)) continue;
      if (workspaceId && j.workspaceId !== workspaceId) continue;
      if (jobTypes && jobTypes.length > 0 && !jobTypes.includes(j.jobType)) continue;
      if (publicationId && j.publicationId !== publicationId) continue;
      j.status = "dead_letter";
      j.failedAt = now;
      j.lockedAt = undefined;
      j.lockedBy = undefined;
      j.claimToken = undefined;
      j.lastError = j.lastError || "Exhausted max_attempts after lease expiry";
      j.updatedAt = now;
      recoveredExhausted = true;
    }

    const eligible = this.automationJobs
      .filter((j) => {
        // Due: run_at has arrived. Uses an absolute comparison against `now`
        const runAtTime = j.runAt instanceof Date ? j.runAt.getTime() : new Date(j.runAt).getTime();
        const due = (publicationId && immediate) ? true : runAtTime <= now.getTime();
        const isQueued = j.status === "queued";
        const lockedAtTime = j.lockedAt instanceof Date ? j.lockedAt.getTime() : j.lockedAt ? new Date(j.lockedAt).getTime() : 0;
        const isStaleLock = j.status === "processing" && lockedAtTime > 0 && lockedAtTime < staleBefore.getTime();
        if (!isQueued && !isStaleLock) return false;
        if (!due && !isStaleLock) return false;
        if ((j.attempts || 0) >= (j.maxAttempts || 5)) return false;
        if (workspaceId && j.workspaceId !== workspaceId) return false;
        if (jobTypes && jobTypes.length > 0 && !jobTypes.includes(j.jobType)) return false;
        if (publicationId && j.publicationId !== publicationId) return false;
        return true;
      })
      .sort((a, b) => {
        const aTime = a.runAt instanceof Date ? a.runAt.getTime() : new Date(a.runAt).getTime();
        const bTime = b.runAt instanceof Date ? b.runAt.getTime() : new Date(b.runAt).getTime();
        return aTime - bTime;
      })
      .slice(0, batchSize);

    const claimed: IAutomationJob[] = [];
    for (const job of eligible) {
      job.status = "processing";
      job.lockedAt = now;
      job.lockedBy = workerId;
      job.claimToken = randomUUID();
      job.leaseVersion = (job.leaseVersion || 0) + 1;
      job.startedAt = now;
      job.attempts = (job.attempts || 0) + 1;
      job.updatedAt = now;
      claimed.push({ ...job });
    }

    if (claimed.length > 0 || recoveredExhausted) this.persist();
    return claimed;
  }

  async heartbeatAutomationJob(
    jobId: string,
    workerId: string,
    claimToken: string,
    now = new Date(),
  ): Promise<boolean> {
    const job = this.automationJobs.find((j) => j._id === jobId);
    if (!job) return false;
    if (job.status !== "processing") return false;
    if (job.lockedBy !== workerId) return false;
    if (!claimToken || job.claimToken !== claimToken) return false;
    job.lockedAt = now;
    job.updatedAt = now;
    this.persist();
    return true;
  }

  async completeAutomationJob(
    jobId: string,
    workerId: string,
    claimToken: string,
    now = new Date(),
  ): Promise<IAutomationJob> {
    if (!workerId || !claimToken) {
      throw new Error("completeAutomationJob: workerId and claimToken are required for lease fencing.");
    }
    const job = this.automationJobs.find((j) => j._id === jobId);
    if (!job) throw new Error(`Automation job ${jobId} not found.`);
    if (job.status !== "processing") {
      throw new Error(
        `Automation job ${jobId} is ${job.status}, not processing. Refusing to complete.`,
      );
    }
    // Lock & lease fencing guard: a worker may only finish a job it still holds.
    if (job.lockedBy !== workerId) {
      throw new Error(
        `Automation job ${jobId} is locked by ${job.lockedBy}, not ${workerId}. Refusing to complete.`,
      );
    }
    if (job.claimToken !== claimToken) {
      throw new Error(
        `Automation job ${jobId} claim token mismatch (lease fenced). Refusing to complete.`,
      );
    }

    job.status = "completed";
    job.completedAt = now;
    job.lockedAt = undefined;
    job.lockedBy = undefined;
    job.claimToken = undefined;
    // Clear stale failure text so a completed job never resurfaces old errors.
    job.lastError = undefined;
    job.failedAt = undefined;
    job.updatedAt = now;

    this.persist();
    return { ...job };
  }

  async failAutomationJob(
    jobId: string,
    errorMsg: string,
    nextRunAt: Date | undefined,
    isDeadLetter = false,
    workerId: string,
    claimToken: string,
    now = new Date(),
  ): Promise<IAutomationJob> {
    if (!workerId || !claimToken) {
      throw new Error("failAutomationJob: workerId and claimToken are required for lease fencing.");
    }
    const job = this.automationJobs.find((j) => j._id === jobId);
    if (!job) throw new Error(`Automation job ${jobId} not found.`);
    if (job.status !== "processing") {
      throw new Error(
        `Automation job ${jobId} is ${job.status}, not processing. Refusing to fail.`,
      );
    }
    // Lock & lease fencing guard: a worker may only fail a job it still holds, so a slow
    // worker cannot dead-letter work another worker has already redelivered.
    if (job.lockedBy !== workerId) {
      throw new Error(
        `Automation job ${jobId} is locked by ${job.lockedBy}, not ${workerId}. Refusing to fail.`,
      );
    }
    if (job.claimToken !== claimToken) {
      throw new Error(
        `Automation job ${jobId} claim token mismatch (lease fenced). Refusing to fail.`,
      );
    }

    job.status = isDeadLetter ? "dead_letter" : "queued";
    job.failedAt = now;
    job.lastError = errorMsg;
    job.runAt = nextRunAt || now;
    job.lockedAt = undefined;
    job.lockedBy = undefined;
    job.claimToken = undefined;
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

  async listAutomationJobs(
    workspaceId: string,
    opts?: { status?: JobStatus | JobStatus[]; limit?: number },
  ): Promise<IAutomationJob[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const statuses = opts?.status
      ? Array.isArray(opts.status)
        ? opts.status
        : [opts.status]
      : null;
    let items = this.automationJobs.filter((j) => {
      if (j.workspaceId !== scoped) return false;
      if (statuses && !statuses.includes(j.status)) return false;
      return true;
    });
    items = [...items].sort(
      (a, b) =>
        new Date(b.createdAt ?? 0).getTime() -
        new Date(a.createdAt ?? 0).getTime(),
    );
    if (opts?.limit && opts.limit > 0) {
      items = items.slice(0, opts.limit);
    }
    return items.map((j) => ({ ...j }));
  }

  async requeueAutomationJob(
    workspaceId: string,
    jobId: string,
    runAt = new Date(),
  ): Promise<IAutomationJob | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const job = this.automationJobs.find(
      (j) =>
        j.workspaceId === scoped &&
        j._id === jobId &&
        (j.status === "failed" || j.status === "dead_letter"),
    );
    if (!job) return null;

    // Concurrency-safe: if an active job of the same kind already exists,
    // skip requeuing this historical job instead of creating a duplicate.
    const isActiveCycle =
      job.jobType === "autonomous_cycle" &&
      this.automationJobs.some(
        (j) =>
          j.workspaceId === scoped &&
          j._id !== jobId &&
          j.jobType === "autonomous_cycle" &&
          (j.status === "queued" || j.status === "processing") &&
          (job.payload?.occurrenceId
            ? j.payload?.occurrenceId === job.payload.occurrenceId
            : !j.payload?.occurrenceId),
      );
    if (isActiveCycle) return null;

    const now = new Date();
    job.status = "queued";
    job.runAt = runAt;
    job.attempts = 0;
    job.lockedAt = undefined;
    job.lockedBy = undefined;
    job.failedAt = undefined;
    job.updatedAt = now;
    this.persist();
    return { ...job };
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
    const [agentState, jobs, publications, socialAccounts, activities, scheduleSlots] =
      await Promise.all([
        this.getAgentState(scoped),
        this.listAutomationJobs(scoped),
        this.listPublications(scoped),
        this.listSocialAccounts(scoped),
        this.getActivities(scoped, 200),
        this.listScheduleSlots(scoped),
      ]);

    return buildAutomationStatsSummary({
      agentState,
      jobs,
      publications,
      socialAccounts,
      activities,
      scheduleSlots,
    });
  }

  async setWorkspaceAutomationMode(
    workspaceId: string,
    mode: AutomationMode,
    intervalMinutes?: number,
  ): Promise<IAgentState> {
    return this.setWorkspaceAutomationPreferences(workspaceId, { mode, intervalMinutes });
  }

  async setWorkspaceAutomationPreferences(
    workspaceId: string,
    patch: {
      mode?: AutomationMode;
      intervalMinutes?: number;
      dailyDiscoveryEnabled?: boolean;
      dailyDiscoveryTime?: string;
      autoPublishEnabled?: boolean;
      publishingConsent?: boolean;
      allowRejectedIdeas?: boolean;
      postingTime?: string;
      postingTimes?: string[];
      writingPreferences?: import("@/lib/types").IAgentState["writingPreferences"];
      aiProviderBlocked?: boolean;
      aiProviderBlockReason?: string;
      aiProviderBlockUntil?: Date | null;
      timezone?: string;
      postingFrequency?: import("@/lib/types").PostingFrequency;
    },
  ): Promise<IAgentState> {
    const scoped = requireWorkspaceId(workspaceId);
    const state = await this.getAgentState(scoped);

    if (patch.mode !== undefined) state.automationMode = patch.mode;
    if (patch.intervalMinutes !== undefined) state.automationIntervalMinutes = patch.intervalMinutes;
    if (patch.dailyDiscoveryEnabled !== undefined) state.dailyDiscoveryEnabled = patch.dailyDiscoveryEnabled;
    if (patch.dailyDiscoveryTime !== undefined) state.dailyDiscoveryTime = patch.dailyDiscoveryTime;
    if (patch.autoPublishEnabled !== undefined) state.autoPublishEnabled = patch.autoPublishEnabled;
    if (patch.publishingConsent !== undefined) state.publishingConsent = patch.publishingConsent;
    if (patch.allowRejectedIdeas !== undefined) state.allowRejectedIdeas = patch.allowRejectedIdeas;
    if (patch.postingTime !== undefined) state.postingTime = patch.postingTime;
    if (patch.postingTimes !== undefined) {
      state.postingTimes = patch.postingTimes;
      if (patch.postingTime === undefined && patch.postingTimes.length > 0) {
        state.postingTime = patch.postingTimes[0];
      }
    } else if (patch.postingTime !== undefined && !state.postingTimes?.length) {
      state.postingTimes = [patch.postingTime];
    }
    if (patch.writingPreferences !== undefined) {
      state.writingPreferences = normalizeWritingPreferences(
        patch.writingPreferences,
        state.writingPreferences,
      );
    }
    if (patch.aiProviderBlocked !== undefined) state.aiProviderBlocked = patch.aiProviderBlocked;
    if (patch.aiProviderBlockReason !== undefined) state.aiProviderBlockReason = patch.aiProviderBlockReason;
    if (patch.aiProviderBlockUntil !== undefined) state.aiProviderBlockUntil = patch.aiProviderBlockUntil ?? undefined;
    if (patch.timezone !== undefined) state.timezone = patch.timezone;
    if (patch.postingFrequency !== undefined) state.postingFrequency = patch.postingFrequency;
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

  /* --------------------------------------------------------------------------
     DURABLE EMAIL DELIVERY LEDGER
     The Map is keyed by idempotency key. Claim is a synchronous
     check-and-set, so two callers in one process cannot both win the same
     notification (no await between the check and the insert).
     -------------------------------------------------------------------------- */

  private slotOccurrences = new Map<string, { id: string; scheduledAt: Date }>();
  private slotOccurrencesV2: IScheduledSlotOccurrence[] = [];
  private occurrenceIdeas = new Map<string, string>(); // occurrenceId -> ideaId
  private reservedIdeas = new Set<string>();

  async reserveSlotOccurrence(input: {
    workspaceId: string;
    slotId: string;
    localDate: string;
    scheduledAt: Date;
    expectedRevision: number;
    origin?: string;
  }): Promise<{ occurrenceId: string; scheduledAt: Date; created: boolean; conflict: boolean }> {
    const key = `${input.workspaceId}:${input.slotId}:${input.localDate}`;
    const existing = this.slotOccurrencesV2.find(
      (o) =>
        o.workspaceId === input.workspaceId &&
        o.slotId === input.slotId &&
        o.localDate === input.localDate &&
        o.status !== "cancelled" &&
        o.status !== "skipped",
    );
    if (existing) {
      return { occurrenceId: existing._id, scheduledAt: existing.scheduledAt, created: false, conflict: true };
    }
    const id = `occ_${randomUUID()}`;
    const occ: IScheduledSlotOccurrence = {
      _id: id,
      workspaceId: input.workspaceId,
      slotId: input.slotId,
      localDate: input.localDate,
      scheduledAt: input.scheduledAt,
      platform: "linkedin",
      origin: (input.origin as IScheduledSlotOccurrence["origin"]) ?? "autonomous",
      status: "planned",
      idempotencyKey: randomUUID(),
      scheduleRevision: input.expectedRevision,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.slotOccurrencesV2.push(occ);
    this.slotOccurrences.set(key, { id, scheduledAt: input.scheduledAt });
    return { occurrenceId: id, scheduledAt: input.scheduledAt, created: true, conflict: false };
  }

  async reserveIdeaForOccurrence(workspaceId: string, occurrenceId: string): Promise<string | null> {
    const occ = this.slotOccurrencesV2.find(
      (o) => o._id === occurrenceId && o.workspaceId === workspaceId,
    );
    if (occ?.ideaId) return occ.ideaId;
    const existing = this.occurrenceIdeas.get(occurrenceId);
    if (existing) return existing;

    const activeReservedIds = new Set(
      this.slotOccurrencesV2
        .filter(
          (o) =>
            o.workspaceId === workspaceId &&
            o.ideaId &&
            o.status !== "cancelled" &&
            o.status !== "skipped",
        )
        .map((o) => o.ideaId!),
    );

    // Autonomous exclusivity (parity with migration 0038): a topic that
    // already has a LIVE publication — via publications.content_id ->
    // contents.idea_id -> content_ideas.source_topic_id, all
    // workspace-scoped — must never be reserved again for an autonomous
    // slot. The discovery (non-occurrence) cycle publishes without an
    // occurrence link, so the occurrence-reserved check alone misses it.
    // user_selected/manual origins are exempt; draft/failed/cancelled/
    // missed publications do not block a legitimate retry.
    const livePublicationStatuses = [
      "scheduled",
      "queued",
      "ready_to_publish",
      "publishing",
      "reconciling",
      "api_published",
      "published",
      "approved",
      "user_published",
    ];
    const topicIdsWithLivePublication = new Set<string>();
    if (occ?.origin === "autonomous") {
      const ideaIdToTopicId = new Map<string, string>();
      for (const idea of this.contentIdeas) {
        if (idea.workspaceId === workspaceId && idea._id && idea.sourceTopicId) {
          ideaIdToTopicId.set(idea._id, idea.sourceTopicId);
        }
      }
      const contentIdToTopicId = new Map<string, string>();
      for (const content of this.contents) {
        if (content.workspaceId !== workspaceId || !content._id || !content.ideaId) continue;
        const topicId = ideaIdToTopicId.get(content.ideaId);
        if (topicId) contentIdToTopicId.set(content._id, topicId);
      }
      for (const pub of this.publications) {
        if (pub.workspaceId !== workspaceId || !pub.contentId) continue;
        if (!livePublicationStatuses.includes(pub.status)) continue;
        const topicId = contentIdToTopicId.get(pub.contentId);
        if (topicId) topicIdsWithLivePublication.add(topicId);
      }
    }

    const eligible = this.topics.filter((t) => {
      if (t.workspaceId !== workspaceId || !["EVALUATED", "QUEUED", "ACCEPTED"].includes(t.status)) {
        return false;
      }
      if (occ?.origin === "autonomous") {
        if (t._id && topicIdsWithLivePublication.has(t._id)) return false;
      }
      return !this.reservedIdeas.has(t._id ?? "") && !activeReservedIds.has(t._id ?? "");
    });
    if (eligible.length === 0) return null;
    const scheduledAtMs = occ?.scheduledAt ? new Date(occ.scheduledAt).getTime() : null;
    const qualifiedFreshTier = (t: (typeof eligible)[number]): number => {
      if (t.trendEvidence?.qualified !== true) return 1;
      const expiryMs = parseFiniteIsoEvidenceExpiryMs(t.trendEvidence?.evidenceExpiresAt);
      return expiryMs !== null && (scheduledAtMs === null || expiryMs > scheduledAtMs) ? 0 : 1;
    };
    const idea = eligible.sort((a, b) => {
      const tierDiff = qualifiedFreshTier(a) - qualifiedFreshTier(b);
      if (tierDiff !== 0) return tierDiff;
      const aScore = a.editorialScore;
      const bScore = b.editorialScore;
      if (aScore == null && bScore == null) {
        // Both null/undefined: fall through to discoveredAt.
      } else if (aScore == null) {
        return 1;
      } else if (bScore == null) {
        return -1;
      } else if (aScore !== bScore) {
        return bScore - aScore;
      }
      const aTime = a.discoveredAt ? +new Date(a.discoveredAt) : Number.POSITIVE_INFINITY;
      const bTime = b.discoveredAt ? +new Date(b.discoveredAt) : Number.POSITIVE_INFINITY;
      if (aTime === bTime) return 0;
      return aTime - bTime;
    })[0];
    this.occurrenceIdeas.set(occurrenceId, idea._id ?? "");
    this.reservedIdeas.add(idea._id ?? "");
    if (occ) {
      occ.ideaId = idea._id ?? null;
      occ.updatedAt = new Date();
    }
    return idea._id ?? null;
  }

  async reserveTopicForSchedule(input: {
    workspaceId: string;
    topicId: string;
    slotId?: string | null;
    localDate: string;
    scheduledAt: Date;
    timezone: string;
    authorizeGeneration: boolean;
    authorizeAutoPublish: boolean;
    replaceExisting: boolean;
    platform?: SocialPlatform;
    writingPreferencesOverride?: Partial<WritingPreferences> | null;
  }): Promise<{
    occurrenceId?: string;
    scheduledAt?: Date;
    status?: OccurrenceStatus;
    conflict: boolean;
    conflictCode?: string;
    existing?: {
      occurrenceId: string;
      status?: string;
      origin?: string;
      ideaId?: string;
      publicationId?: string;
      scheduledAt?: Date;
    };
    replacedOccurrenceId?: string;
    replacedPublicationId?: string;
  }> {
    const topic = this.topics.find(
      (t) => t.workspaceId === input.workspaceId && t._id === input.topicId,
    );
    if (!topic) throw new Error("TOPIC_NOT_FOUND");
    if (["REJECTED", "DISMISSED", "PUBLISHED"].includes(topic.status)) {
      throw new Error(`TOPIC_NOT_SCHEDULABLE:${topic.status}`);
    }

    const existingIdeaOcc = this.slotOccurrencesV2.find(
      (o) =>
        o.workspaceId === input.workspaceId &&
        o.ideaId === input.topicId &&
        o.status !== "cancelled" &&
        o.status !== "skipped",
    );
    if (existingIdeaOcc) {
      return {
        conflict: true,
        conflictCode: "IDEA_ALREADY_RESERVED",
        existing: { occurrenceId: existingIdeaOcc._id, ideaId: input.topicId },
      };
    }

    let slotRevision = 1;
    let leadMinutes = 30;
    let occupying: IScheduledSlotOccurrence | undefined;

    if (input.slotId) {
      const slot = (this.scheduleSlots.get(input.workspaceId) ?? []).find(
        (s) => s._id === input.slotId,
      );
      if (!slot) throw new Error("SLOT_NOT_FOUND");
      if (!slot.enabled) throw new Error("SLOT_DISABLED");
      slotRevision = slot.revision;
      leadMinutes = slot.preparationLeadMinutes;
      occupying = this.slotOccurrencesV2.find(
        (o) =>
          o.workspaceId === input.workspaceId &&
          o.slotId === input.slotId &&
          o.localDate === input.localDate &&
          o.status !== "cancelled" &&
          o.status !== "skipped",
      );
    } else {
      occupying = this.slotOccurrencesV2.find(
        (o) =>
          o.workspaceId === input.workspaceId &&
          o.scheduledAt.getTime() === input.scheduledAt.getTime() &&
          o.status !== "cancelled" &&
          o.status !== "skipped",
      );
    }

    let replacedOccurrenceId: string | undefined;
    let replacedPublicationId: string | undefined;

    if (occupying) {
      const pub = occupying.publicationId
        ? this.publications.find(
            (p) => p._id === occupying!.publicationId && p.workspaceId === input.workspaceId,
          )
        : undefined;
      if (
        ["publishing", "needs_reconciliation", "published"].includes(occupying.status) ||
        (pub && ["publishing", "reconciling", "published", "api_published", "user_published"].includes(pub.status))
      ) {
        return {
          conflict: true,
          conflictCode: "PUBLISH_IN_PROGRESS",
          existing: {
            occurrenceId: occupying._id,
            status: occupying.status,
            origin: occupying.origin,
            ideaId: occupying.ideaId ?? undefined,
            publicationId: occupying.publicationId ?? undefined,
            scheduledAt: occupying.scheduledAt,
          },
        };
      }
      if (!input.replaceExisting) {
        return {
          conflict: true,
          conflictCode: "SLOT_OCCUPIED",
          existing: {
            occurrenceId: occupying._id,
            status: occupying.status,
            origin: occupying.origin,
            ideaId: occupying.ideaId ?? undefined,
            publicationId: occupying.publicationId ?? undefined,
            scheduledAt: occupying.scheduledAt,
          },
        };
      }
      const now = new Date();
      occupying.status = "cancelled";
      occupying.cancelledAt = now;
      occupying.updatedAt = now;
      replacedOccurrenceId = occupying._id;
      replacedPublicationId = occupying.publicationId ?? undefined;
      await this.cancelAutomationJobsForOccurrence(input.workspaceId, occupying._id, "Replaced by user manual schedule.");
      if (pub && !["publishing", "reconciling", "published", "api_published", "user_published", "cancelled"].includes(pub.status)) {
        pub.status = "cancelled";
        pub.cancelledAt = now;
        pub.updatedAt = now;
        await this.cancelAutomationJobsForPublication(input.workspaceId, pub._id!);
      }
    }

    const newStatus: OccurrenceStatus = input.authorizeGeneration ? "preparing" : "planned";
    const id = `occ_${randomUUID()}`;
    const occ: IScheduledSlotOccurrence = {
      _id: id,
      workspaceId: input.workspaceId,
      slotId: input.slotId ?? null,
      localDate: input.localDate,
      scheduledAt: input.scheduledAt,
      preparationAt: new Date(input.scheduledAt.getTime() - leadMinutes * 60_000),
      timezone: input.timezone,
      platform: input.platform ?? "linkedin",
      title: topic.title,
      ideaId: input.topicId,
      origin: "user_selected",
      status: newStatus,
      authorizeGeneration: input.authorizeGeneration,
      authorizeAutoPublish: input.authorizeAutoPublish,
      writingPreferencesOverride: input.writingPreferencesOverride ?? null,
      idempotencyKey: randomUUID(),
      scheduleRevision: slotRevision,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.slotOccurrencesV2.push(occ);
    this.occurrenceIdeas.set(id, input.topicId);
    this.reservedIdeas.add(input.topicId);
    if (["DISCOVERED", "EVALUATED", "ACCEPTED"].includes(topic.status)) {
      topic.status = "QUEUED";
    }
    return {
      conflict: false,
      occurrenceId: id,
      scheduledAt: input.scheduledAt,
      status: newStatus,
      replacedOccurrenceId,
      replacedPublicationId,
    };
  }

  async listSlotOccurrences(
    workspaceId: string,
    opts?: { from?: Date; to?: Date; status?: OccurrenceStatus[]; limit?: number },
  ): Promise<IScheduledSlotOccurrence[]> {
    let items = this.slotOccurrencesV2.filter((o) => o.workspaceId === workspaceId);
    if (opts?.from) items = items.filter((o) => o.scheduledAt.getTime() >= opts.from!.getTime());
    if (opts?.to) items = items.filter((o) => o.scheduledAt.getTime() <= opts.to!.getTime());
    if (opts?.status?.length) items = items.filter((o) => opts.status!.includes(o.status));
    items = items.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
    if (opts?.limit) items = items.slice(0, opts.limit);
    return items.map((o) => ({ ...o }));
  }

  async getSlotOccurrenceById(
    workspaceId: string,
    occurrenceId: string,
  ): Promise<IScheduledSlotOccurrence | null> {
    const found = this.slotOccurrencesV2.find(
      (o) => o.workspaceId === workspaceId && o._id === occurrenceId,
    );
    return found ? { ...found } : null;
  }

  async updateSlotOccurrence(
    workspaceId: string,
    occurrenceId: string,
    update: Partial<IScheduledSlotOccurrence>,
  ): Promise<IScheduledSlotOccurrence> {
    const found = this.slotOccurrencesV2.find(
      (o) => o.workspaceId === workspaceId && o._id === occurrenceId,
    );
    if (!found) throw new Error(`Occurrence ${occurrenceId} not found`);
    Object.assign(found, update, { updatedAt: new Date() });
    return { ...found };
  }

  async terminalizeSlotOccurrenceIfActive(
    workspaceId: string,
    occurrenceId: string,
    update: {
      status: "failed" | "missed";
      errorMessage: string;
      expectedScheduledAt?: Date;
    },
  ): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    // Synchronous check-and-set: no await between the guard checks and the
    // assignment below, so there is no read-guard-then-write window (the
    // single-threaded event loop cannot interleave another mutation here).
    const found = this.slotOccurrencesV2.find(
      (o) => o.workspaceId === scoped && o._id === occurrenceId,
    );
    if (!found) return false;
    if (found.status !== "planned" && found.status !== "preparing") return false;
    if (found.publicationId) return false;
    if (update.expectedScheduledAt) {
      const expectedMs = new Date(update.expectedScheduledAt).getTime();
      const actualMs = found.scheduledAt ? new Date(found.scheduledAt).getTime() : Number.NaN;
      if (!Number.isFinite(actualMs) || actualMs !== expectedMs) return false;
    }
    found.status = update.status;
    found.errorMessage = update.errorMessage;
    found.updatedAt = new Date();
    return true;
  }

  async terminalizeLinkedSlotOccurrence(
    workspaceId: string,
    occurrenceId: string,
    update: {
      status: "failed" | "missed";
      errorMessage: string;
      publicationId: string;
      expectedScheduledAt?: Date;
    },
  ): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    // Synchronous check-and-set: no await between the guard checks and the
    // assignment below, so there is no read-guard-then-write window (the
    // single-threaded event loop cannot interleave another mutation here).
    const found = this.slotOccurrencesV2.find(
      (o) => o.workspaceId === scoped && o._id === occurrenceId,
    );
    if (!found) return false;
    if (
      found.status !== "planned" &&
      found.status !== "preparing" &&
      found.status !== "awaiting_approval" &&
      found.status !== "scheduled" &&
      found.status !== "publishing" &&
      found.status !== "needs_reconciliation" &&
      found.status !== "needs_attention"
    ) {
      return false;
    }
    if (found.publicationId && found.publicationId !== update.publicationId) return false;
    if (update.expectedScheduledAt) {
      const expectedMs = new Date(update.expectedScheduledAt).getTime();
      const actualMs = found.scheduledAt ? new Date(found.scheduledAt).getTime() : Number.NaN;
      if (!Number.isFinite(actualMs) || actualMs !== expectedMs) return false;
    }
    found.status = update.status;
    found.errorMessage = update.errorMessage;
    found.publicationId = update.publicationId;
    found.updatedAt = new Date();
    return true;
  }

  async cancelAutomationJobsForOccurrence(
    workspaceId: string,
    occurrenceId: string,
    reason = "Occurrence cancelled by user.",
  ): Promise<void> {
    const now = new Date();
    for (const j of this.automationJobs) {
      if (
        j.workspaceId === workspaceId &&
        (j.status === "queued" || j.status === "processing") &&
        j.payload?.occurrenceId === occurrenceId
      ) {
        j.status = "dead_letter";
        j.lastError = reason;
        j.lockedAt = undefined;
        j.lockedBy = undefined;
        j.failedAt = now;
        j.updatedAt = now;
      }
    }
  }

  async updateAutomationJobTimingForOccurrence(
    workspaceId: string,
    occurrenceId: string,
    newRunAt: Date,
  ): Promise<void> {
    const now = new Date();
    for (const j of this.automationJobs) {
      if (
        j.workspaceId === workspaceId &&
        j.status === "queued" &&
        j.payload?.occurrenceId === occurrenceId
      ) {
        j.runAt = newRunAt;
        j.updatedAt = now;
      }
    }
  }

  async claimEmailDelivery(
    claim: EmailDeliveryClaim,
    now: Date = new Date(),
  ): Promise<EmailDeliveryClaimResult> {
    const existing = this.emailDeliveries.get(claim.idempotencyKey);
    if (existing) {
      return { claimed: false, durable: true, record: cloneEmailDelivery(existing) };
    }

    const record: EmailDeliveryRecord = {
      ...claim,
      payload: claim.payload ? { ...claim.payload } : undefined,
      status: "pending",
      attempts: 0,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    };
    this.emailDeliveries.set(claim.idempotencyKey, record);
    this.persist();
    return { claimed: true, durable: true, record: cloneEmailDelivery(record) };
  }

  async updateEmailDelivery(
    idempotencyKey: string,
    update: EmailDeliveryUpdate,
    now: Date = new Date(),
  ): Promise<void> {
    const record = this.emailDeliveries.get(idempotencyKey);
    if (!record) return;

    if (update.status !== undefined) record.status = update.status;
    if (update.attempts !== undefined) record.attempts = update.attempts;
    if (update.lastError !== undefined) record.lastError = update.lastError;
    if (update.providerMessageId !== undefined) {
      record.providerMessageId = update.providerMessageId;
    }
    if (update.nextRetryAt !== undefined) {
      record.nextRetryAt = update.nextRetryAt ? new Date(update.nextRetryAt) : undefined;
    }
    record.updatedAt = new Date(now);
    this.persist();
  }

  async getEmailDelivery(
    idempotencyKey: string,
  ): Promise<EmailDeliveryRecord | null> {
    const record = this.emailDeliveries.get(idempotencyKey);
    return record ? cloneEmailDelivery(record) : null;
  }

  async listRetryableEmailDeliveries(
    now: Date,
    limit: number = 25,
  ): Promise<EmailDeliveryRecord[]> {
    const nowMs = now.getTime();
    const stalePendingBefore = nowMs - 10 * 60 * 1000;

    const due = [...this.emailDeliveries.values()].filter((record) => {
      if (record.status === "failed") {
        return !!record.nextRetryAt && record.nextRetryAt.getTime() <= nowMs;
      }
      if (record.status === "pending") {
        // A `pending` row older than the lease means the process died after
        // claiming but before recording an outcome; it is safe to retry.
        return record.createdAt.getTime() <= stalePendingBefore;
      }
      return false;
    });

    due.sort((a, b) => {
      const aDue = a.nextRetryAt?.getTime() ?? a.createdAt.getTime();
      const bDue = b.nextRetryAt?.getTime() ?? b.createdAt.getTime();
      return aDue - bDue || a.createdAt.getTime() - b.createdAt.getTime();
    });

    const cap = Math.min(Math.max(Math.floor(limit) || 25, 1), 100);
    return due.slice(0, cap).map(cloneEmailDelivery);
  }

  private oauthStateNonces = new Map<
    string,
    { userId: string; workspaceId: string; platform: string; expiresAt: Date; consumedAt?: Date }
  >();

  async recordOAuthStateNonce(input: {
    nonce: string;
    userId: string;
    workspaceId: string;
    platform: string;
    expiresAt: Date;
  }): Promise<void> {
    this.oauthStateNonces.set(input.nonce, {
      userId: input.userId,
      workspaceId: input.workspaceId,
      platform: input.platform,
      expiresAt: input.expiresAt,
    });
  }

  async consumeOAuthStateNonce(input: {
    nonce: string;
    userId: string;
    workspaceId: string;
    platform: string;
  }): Promise<boolean> {
    const rec = this.oauthStateNonces.get(input.nonce);
    if (!rec) return false;
    if (rec.consumedAt) return false;
    if (rec.expiresAt.getTime() <= Date.now()) return false;
    if (
      rec.userId !== input.userId ||
      rec.workspaceId !== input.workspaceId ||
      rec.platform !== input.platform
    ) {
      return false;
    }
    rec.consumedAt = new Date();
    return true;
  }
}

function cloneEmailDelivery(record: EmailDeliveryRecord): EmailDeliveryRecord {
  return {
    ...record,
    payload: record.payload ? { ...record.payload } : undefined,
    nextRetryAt: record.nextRetryAt ? new Date(record.nextRetryAt) : undefined,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}
