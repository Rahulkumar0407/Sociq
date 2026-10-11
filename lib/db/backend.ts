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
  JobType,
  PublicationStatus,
  SocialPlatform,
  TopicStatus,
} from "@/lib/types";

/** Input for creating a profile/user. `_id` may be provided to bind the record
 * to an existing Supabase auth.users id (profiles.id === auth.users.id). */
export type CreateUserInput = Omit<IUser, "createdAt" | "updatedAt">;

/**
 * Lease length for a claimed automation job. A job left in `processing` for
 * longer than this is considered abandoned (the worker crashed or was killed)
 * and may be re-claimed.
 *
 * Lives here, in the contract module, because THREE implementations must agree
 * on the value: the SQL `claim_automation_jobs` RPC, the Supabase JS fallback,
 * and the in-memory store. When they drift, behaviour depends on which code
 * path happens to run — which is exactly the class of bug this pass is fixing.
 * Migration 0012 redefines the RPC with `interval '15 minutes'`; the constant
 * and the SQL must be changed together or behaviour depends on which code path
 * runs. 15 minutes (not 10) because the LinkedIn publish call is now hard
 * bounded at 30s, so a lease can only be reached by a genuinely dead worker —
 * and a FALSE reclaim is what duplicates a post.
 */
export const STALE_JOB_LOCK_MS = 15 * 60 * 1000;

export interface StorageBackend {
  init(): Promise<void>;
  /** Human-readable backend identity (e.g. "supabase" | "memory"). */
  kind(): "supabase" | "memory";

  createUser(user: CreateUserInput): Promise<IUser>;
  getUserById(id: string): Promise<IUser | null>;
  getUserByEmail(email: string): Promise<IUser | null>;

  createWorkspace(
    workspace: Omit<IWorkspace, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IWorkspace>;
  getWorkspaceById(id: string): Promise<IWorkspace | null>;
  getWorkspaceBySlug(slug: string): Promise<IWorkspace | null>;
  listWorkspaces(): Promise<IWorkspace[]>;

  createMembership(
    membership: Omit<IMembership, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IMembership>;
  getMembership(
    userId: string,
    workspaceId: string,
  ): Promise<IMembership | null>;
  listMembershipsForUser(userId: string): Promise<IMembership[]>;

  getTopics(workspaceId: string, opts?: {
    limit?: number;
    status?: TopicStatus;
    since?: Date;
  }): Promise<ITopic[]>;
  getTopicByHash(
    workspaceId: string,
    urlHash: string,
    titleHash: string,
  ): Promise<ITopic | null>;
  getTopicsSince(workspaceId: string, since: Date): Promise<ITopic[]>;
  saveTopic(workspaceId: string, topic: ITopic): Promise<ITopic>;
  updateTopic(
    workspaceId: string,
    id: string,
    update: Omit<Partial<ITopic>, "workspaceId">,
  ): Promise<void>;

  getPosts(workspaceId: string, limit?: number): Promise<IPost[]>;
  savePost(workspaceId: string, post: IPost): Promise<IPost>;

  getActivities(workspaceId: string, limit?: number): Promise<IActivity[]>;
  saveActivity(workspaceId: string, activity: IActivity): Promise<void>;

  // Agent state is workspace-owned (see 0001_init_schema.sql). Every call is
  // explicitly scoped to a workspace.
  getAgentState(workspaceId: string): Promise<IAgentState>;
  updateAgentState(
    workspaceId: string,
    update: Partial<IAgentState>,
  ): Promise<IAgentState>;

  /* --------------------------------------------------------------------------
     UNIFIED CONTENT ARCHITECTURE (P1-1)
     All methods strictly require an explicit workspaceId.
     -------------------------------------------------------------------------- */

  // Content Ideas
  createContentIdea(
    workspaceId: string,
    idea: Omit<IContentIdea, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContentIdea>;
  getContentIdeaById(
    workspaceId: string,
    id: string,
  ): Promise<IContentIdea | null>;
  listContentIdeas(
    workspaceId: string,
    opts?: { limit?: number; sourceTopicId?: string },
  ): Promise<IContentIdea[]>;

  // Content (Canonical)
  createContent(
    workspaceId: string,
    content: Omit<IContent, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContent>;
  getContentById(workspaceId: string, id: string): Promise<IContent | null>;
  updateContent(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IContent>, "workspaceId">,
  ): Promise<IContent>;
  listContents(
    workspaceId: string,
    opts?: { status?: ContentStatus; limit?: number },
  ): Promise<IContent[]>;

  // Content Variants (Platform-Specific)
  createContentVariant(
    workspaceId: string,
    variant: Omit<IContentVariant, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContentVariant>;
  getContentVariantById(
    workspaceId: string,
    id: string,
  ): Promise<IContentVariant | null>;
  updateContentVariant(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IContentVariant>, "workspaceId" | "contentId">,
  ): Promise<IContentVariant>;
  listContentVariantsByContent(
    workspaceId: string,
    contentId: string,
  ): Promise<IContentVariant[]>;

  // Media Assets
  createMediaAsset(
    workspaceId: string,
    asset: Omit<IMediaAsset, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IMediaAsset>;
  getMediaAssetById(
    workspaceId: string,
    id: string,
  ): Promise<IMediaAsset | null>;
  listMediaAssetsByContent(
    workspaceId: string,
    contentId: string,
  ): Promise<IMediaAsset[]>;

  // Publications
  createPublication(
    workspaceId: string,
    pub: Omit<IPublication, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPublication>;
  getPublicationById(
    workspaceId: string,
    id: string,
  ): Promise<IPublication | null>;
  updatePublication(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IPublication>, "workspaceId" | "contentVariantId">,
    /**
     * Compare-and-set guard. When provided, the write only applies if the
     * stored status is in this list. This is what stops a worker's
     * `scheduled -> publishing` write from clobbering a cancel that landed
     * microseconds earlier (a cancelled post must never publish).
     * Implementations return the row, or throw / return null on conflict —
     * callers must treat "not applied" as a lost race, not as success.
     */
    options?: { expectedStatus?: PublicationStatus | PublicationStatus[] },
  ): Promise<IPublication>;
  listPublicationsByVariant(
    workspaceId: string,
    contentVariantId: string,
  ): Promise<IPublication[]>;
  listPublications(
    workspaceId: string,
    opts?: {
      status?: PublicationStatus | PublicationStatus[];
      platform?: SocialPlatform;
      limit?: number;
    },
  ): Promise<IPublication[]>;
  getPublicationsReadyForReminder(
    now: Date,
    workspaceId?: string,
  ): Promise<IPublication[]>;
  /**
   * API-delivery publications whose scheduled time has arrived and which have
   * no active job. This is the recovery path: it re-adopts publications whose
   * enqueue failed at creation, and publications whose worker was down when
   * the schedule came due (missed schedules). Never discards them.
   */
  listPublicationsDueForPublish(
    now: Date,
    workspaceId?: string,
  ): Promise<IPublication[]>;
  /**
   * Active (queued/processing) jobs for a publication, for the same
   * de-duplication purpose.
   */
  getActiveJobsForPublication(
    workspaceId: string,
    publicationId: string,
  ): Promise<IAutomationJob[]>;
  /**
   * True when a job of this type already exists for the publication in an
   * active state. Used to enforce "exactly one execution record".
   */
  hasActiveJobForPublication(
    workspaceId: string,
    publicationId: string,
    jobType: JobType,
  ): Promise<boolean>;

  /* --------------------------------------------------------------------------
     PERSONA & WORKSPACE INTERESTS (Phase 1)
     -------------------------------------------------------------------------- */

  getPersona(workspaceId: string): Promise<IPersona | null>;
  savePersona(
    workspaceId: string,
    persona: Omit<IPersona, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPersona>;
  updatePersona(
    workspaceId: string,
    update: Partial<IPersona>,
  ): Promise<IPersona>;

  listInterests(workspaceId: string): Promise<IWorkspaceInterest[]>;
  addInterest(
    workspaceId: string,
    keyword: string,
    sourceType?: string,
  ): Promise<IWorkspaceInterest>;
  removeInterest(workspaceId: string, id: string): Promise<void>;

  /* --------------------------------------------------------------------------
     PERSONA STORY BANK (LinkedIn Intelligence Phase 1)
     User-provided facts only. Every method is explicitly workspace-scoped.
     -------------------------------------------------------------------------- */

  listStories(workspaceId: string): Promise<IPersonaStory[]>;
  createStory(
    workspaceId: string,
    story: Omit<IPersonaStory, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPersonaStory>;
  updateStory(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IPersonaStory>, "_id" | "workspaceId" | "createdAt" | "updatedAt">,
  ): Promise<IPersonaStory>;
  deleteStory(workspaceId: string, id: string): Promise<void>;

  /* --------------------------------------------------------------------------
     AUTOMATION ENGINE & JOBS (Phase 3)
     -------------------------------------------------------------------------- */

  createAutomationJob(
    job: Omit<IAutomationJob, "_id" | "createdAt" | "updatedAt" | "attempts">,
  ): Promise<IAutomationJob>;
  claimAutomationJobs(
    workerId: string,
    batchSize?: number,
    workspaceId?: string,
    /** Restrict claiming to these job types. Used so a dispatcher that cannot
     *  handle a type never steals it. */
    jobTypes?: JobType[],
  ): Promise<IAutomationJob[]>;
  /**
   * `workerId` is REQUIRED. A worker must only be able to complete or fail a
   * job it currently holds the lock on; otherwise a slow worker's job can be
   * marked done (or dead-lettered) by a different worker mid-flight.
   */
  completeAutomationJob(jobId: string, workerId?: string): Promise<IAutomationJob>;
  failAutomationJob(
    jobId: string,
    error: string,
    nextRunAt?: Date,
    isDeadLetter?: boolean,
    workerId?: string,
  ): Promise<IAutomationJob>;
  getAutomationJob(workspaceId: string, jobId: string): Promise<IAutomationJob | null>;
  getActiveAutonomousJob(workspaceId: string): Promise<IAutomationJob | null>;
  cancelAutomationJobsForPublication(workspaceId: string, publicationId: string): Promise<void>;
  /**
   * Move the existing execution record for a publication to a new time.
   * `jobType` scopes the move: without it a reschedule also drags the
   * REMINDER job along and silently suppresses the reminder.
   */
  updateAutomationJobTiming(
    workspaceId: string,
    publicationId: string,
    newRunAt: Date,
    jobType?: JobType,
  ): Promise<void>;
  getAutomationStats(workspaceId: string): Promise<IAutomationStats>;
  setWorkspaceAutomationMode(
    workspaceId: string,
    mode: AutomationMode,
    intervalMinutes?: number,
  ): Promise<IAgentState>;

  /* --------------------------------------------------------------------------
     SOCIAL ACCOUNTS (P2 / Command Center)
     -------------------------------------------------------------------------- */

  listSocialAccounts(workspaceId: string): Promise<ISocialAccount[]>;
  getSocialAccount(workspaceId: string, id: string): Promise<ISocialAccount | null>;
  createSocialAccount(
    workspaceId: string,
    account: Omit<ISocialAccount, "_id" | "createdAt" | "updatedAt">,
  ): Promise<ISocialAccount>;
  updateSocialAccount(
    workspaceId: string,
    id: string,
    update: Partial<ISocialAccount>,
  ): Promise<ISocialAccount>;
  deleteSocialAccount(workspaceId: string, id: string): Promise<void>;
  setActiveSocialAccount(workspaceId: string, id: string): Promise<void>;

  /* --------------------------------------------------------------------------
     IN-APP NOTIFICATIONS
     -------------------------------------------------------------------------- */

  createInAppNotification(
    workspaceId: string,
    notification: Omit<IInAppNotification, "_id" | "id" | "createdAt" | "updatedAt">,
  ): Promise<IInAppNotification>;
  listInAppNotifications(
    workspaceId: string,
    opts?: { limit?: number; unreadOnly?: boolean },
  ): Promise<IInAppNotification[]>;
  markInAppNotificationRead(
    workspaceId: string,
    notificationId: string,
  ): Promise<boolean>;
  markAllInAppNotificationsRead(workspaceId: string): Promise<number>;
  getUnreadNotificationCount(workspaceId: string): Promise<number>;
}


