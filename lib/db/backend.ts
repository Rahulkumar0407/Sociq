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
  ISocialAccount,
  ITopic,
  ITrendingBatch,
  IUser,
  IWorkspace,
  IWorkspaceInterest,
  JobStatus,
  JobType,
  PublicationStatus,
  SocialPlatform,
  TopicStatus,
  TrendingBatchKey,
} from "@/lib/types";
import type {
  EmailDeliveryClaim,
  EmailDeliveryClaimResult,
  EmailDeliveryRecord,
  EmailDeliveryUpdate,
} from "@/lib/email/types";

/** Input for creating a profile/user. `_id` may be provided to bind the record
 * to an existing Supabase auth.users id (profiles.id === auth.users.id). */
export type CreateUserInput = Omit<IUser, "createdAt" | "updatedAt">;

export class VoiceProfileSchemaUnavailableError extends Error {
  constructor() {
    super("Voice profile migration 0020 has not been applied to the configured database.");
    this.name = "VoiceProfileSchemaUnavailableError";
  }
}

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

/**
 * Lease for a claimed shared trending batch.
 *
 * The SQL claim RPC, the Supabase fallback and the in-memory store must agree
 * on this value. Claims persist an explicit expiry; a fencing check also
 * prevents a worker whose lease elapsed from publishing a late result.
 */
export const STALE_TRENDING_BATCH_LOCK_MS = 10 * 60 * 1000;

/**
 * Attempts allowed before a failed batch stops being retried.
 *
 * Lives in the contract module so the claim RPC, the Supabase fallback and
 * the in-memory store cannot drift. A batch that exhausts its attempts stays
 * `failed` and is surfaced in the run metrics rather than retried forever.
 */
export const TRENDING_MAX_ATTEMPTS = 3;

export interface TrendingClaimFence {
  workerId: string;
  /** Monotonically increasing claim generation, persisted as attempt_count. */
  attemptCount: number;
}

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
  claimTopicForAutonomousGeneration(workspaceId: string, topicId: string, claimToken: string, leaseSeconds?: number): Promise<boolean>;
  releaseTopicGenerationClaim(workspaceId: string, topicId: string, claimToken: string): Promise<boolean>;
  verifyTopicGenerationClaim(workspaceId: string, topicId: string, claimToken: string, leaseSeconds?: number): Promise<boolean>;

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

  updateAgentStateScheduling(
    workspaceId: string,
    update: Partial<IAgentState>,
  ): Promise<void>;

  getQueueDiagnostics(): Promise<Record<string, unknown>>;

  persistPreparationCAS(
    workspaceId: string,
    value: Date | null,
    expectedRevision: number,
  ): Promise<boolean>;

  invalidatePreparation(workspaceId: string): Promise<number>;

  listDuePreparationWorkspaces(
    now: Date,
    limit: number,
  ): Promise<string[]>;

  listScheduleSlots(workspaceId: string): Promise<import("@/lib/types").IScheduleSlot[]>;
  ensureScheduleSlots(workspaceId: string, times: string[]): Promise<import("@/lib/types").IScheduleSlot[]>;
  syncScheduleSlots(
    workspaceId: string,
    opts: {
      times: string[];
      frequency: import("@/lib/types").PostingFrequency;
      enabled: boolean;
      preparationLeadMinutes?: number;
    },
  ): Promise<import("@/lib/types").IScheduleSlot[]>;

  getTopicById(workspaceId: string, topicId: string): Promise<ITopic | null>;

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
    options?: {
      expectedStatus?: PublicationStatus | PublicationStatus[];
      expectedPublishingClaimToken?: string;
    },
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
   * Cross-workspace duplicate check: finds an active or published post for
   * the exact same external account identity and content text/sha256.
   */
  findActiveDuplicateForAccount?(params: {
    platform: SocialPlatform;
    accountId?: string;
    accountHandle?: string;
    textSha256?: string;
    exactText?: string;
    excludePublicationId?: string;
  }): Promise<IPublication | null>;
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
     PERSONA VOICE PROFILES & EXPLICITLY APPROVED EXEMPLARS
     -------------------------------------------------------------------------- */

  getVoiceProfile(workspaceId: string): Promise<IPersonaVoiceProfile | null>;
  saveVoiceProfile(
    workspaceId: string,
    profile: IPersonaVoiceProfile,
  ): Promise<IPersonaVoiceProfile>;
  deleteVoiceProfile(workspaceId: string): Promise<void>;
  listVoiceExamples(workspaceId: string): Promise<IPersonaVoiceExample[]>;
  createVoiceExample(
    workspaceId: string,
    example: Omit<
      IPersonaVoiceExample,
      "_id" | "createdAt" | "updatedAt" | "approvedAt" | "approvedBy"
    >,
  ): Promise<IPersonaVoiceExample>;
  updateVoiceExample(
    workspaceId: string,
    id: string,
    update: Omit<
      Partial<IPersonaVoiceExample>,
      "_id" | "workspaceId" | "createdAt" | "updatedAt"
    >,
  ): Promise<IPersonaVoiceExample>;
  deleteVoiceExample(workspaceId: string, id: string): Promise<void>;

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
    now?: Date,
  ): Promise<IAutomationJob[]>;
  heartbeatAutomationJob(
    jobId: string,
    workerId: string,
    claimToken: string,
    now?: Date,
  ): Promise<boolean>;
  /**
   * `workerId` and `claimToken` fence job completion/failure to the active
   * lease owner; stale or replaced workers cannot commit results.
   */
  completeAutomationJob(
    jobId: string,
    workerId: string,
    claimToken: string,
    now?: Date,
  ): Promise<IAutomationJob>;
  failAutomationJob(
    jobId: string,
    error: string,
    nextRunAt: Date | undefined,
    isDeadLetter: boolean,
    workerId: string,
    claimToken: string,
    now?: Date,
  ): Promise<IAutomationJob>;
  getAutomationJob(workspaceId: string, jobId: string): Promise<IAutomationJob | null>;
  listAutomationJobs(
    workspaceId: string,
    opts?: { status?: JobStatus | JobStatus[]; limit?: number },
  ): Promise<IAutomationJob[]>;
  requeueAutomationJob(
    workspaceId: string,
    jobId: string,
    runAt?: Date,
  ): Promise<IAutomationJob | null>;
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
  setWorkspaceAutomationPreferences(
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

  /* --------------------------------------------------------------------------
     SYSTEM-WIDE DAILY TRENDING TOPIC CACHE
     --------------------------------------------------------------------------
     These rows are deliberately NOT workspace-scoped. A batch is the shared
     result for one canonical interest combination on one IST date, so it holds
     no workspace/user/persona reference at all. Consequence: every method here
     is a cross-tenant read/write and must only be reached from server-side
     service-role code paths (scheduled refresh, or a per-workspace read that
     has already passed the authenticated context check).

     Per-workspace personalisation is unaffected: candidates are materialised
     into the workspace-owned `topics` rows by the normal pipeline.
     -------------------------------------------------------------------------- */

  /** Cross-tenant read of every saved interest. Service-role callers only. */
  listAllWorkspaceInterests(): Promise<IWorkspaceInterest[]>;

  getTrendingBatch(key: TrendingBatchKey): Promise<ITrendingBatch | null>;
  /** Insert-if-absent. Concurrent callers converge on one row.
   *  `maxAttempts` defaults when omitted, so callers seeding a fresh batch do
   *  not have to restate the retry ceiling. */
  createTrendingBatch(
    batch: Omit<
      ITrendingBatch,
      "_id" | "createdAt" | "updatedAt" | "attemptCount" | "maxAttempts"
    > & { maxAttempts?: number },
  ): Promise<ITrendingBatch>;
  /** Atomic, concurrency-safe claim. Returns only batches this caller won. */
  claimTrendingBatches(
    workerId: string,
    batchSize: number,
    opts?: { batchDate?: string; key?: TrendingBatchKey },
  ): Promise<ITrendingBatch[]>;
  updateTrendingBatch(
    id: string,
    update: Partial<Omit<ITrendingBatch, "_id" | "batchDate" | "interestFingerprint">>,
    expectedClaim?: TrendingClaimFence,
    options?: { expectedStatus?: ITrendingBatch["status"] },
  ): Promise<ITrendingBatch | null>;
  /** Most recent READY batch for a fingerprint, for stale-but-usable fallback. */
  getLatestReadyTrendingBatch(
    interestFingerprint: string,
    dims: Omit<TrendingBatchKey, "batchDate" | "interestFingerprint">,
    beforeDate: string,
    notBeforeDate?: string,
  ): Promise<ITrendingBatch | null>;
  /** Ready batch count for a date — observability for the daily refresh. */
  countReadyTrendingBatches(batchDate: string): Promise<number>;
  /** Retention. Returns the number of batches removed. */
  deleteTrendingBatchesBefore(batchDate: string): Promise<number>;

  /* --------------------------------------------------------------------------
     DURABLE EMAIL DELIVERY LEDGER
     --------------------------------------------------------------------------
     The ledger is the durable idempotency boundary for outbound email. A
     claim is check-and-set: exactly one caller may win a given key, so a
     process restart or a second service instance cannot resend the same
     notification. Ledger failures are never allowed to fail the caller's
     account or publication operation.
     -------------------------------------------------------------------------- */

  claimEmailDelivery(
    claim: EmailDeliveryClaim,
    now?: Date,
  ): Promise<EmailDeliveryClaimResult>;

  reserveSlotOccurrence(input: {
    workspaceId: string;
    slotId: string;
    localDate: string;
    scheduledAt: Date;
    expectedRevision: number;
    origin?: string;
  }): Promise<{ occurrenceId: string; scheduledAt: Date; created: boolean; conflict: boolean }>;

  reserveIdeaForOccurrence(workspaceId: string, occurrenceId: string): Promise<string | null>;

  reserveTopicForSchedule(input: {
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
    writingPreferencesOverride?: Partial<import("@/lib/types").WritingPreferences> | null;
  }): Promise<{
    occurrenceId?: string;
    scheduledAt?: Date;
    status?: import("@/lib/types").OccurrenceStatus;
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
  }>;

  listSlotOccurrences(
    workspaceId: string,
    opts?: {
      from?: Date;
      to?: Date;
      status?: import("@/lib/types").OccurrenceStatus[];
      limit?: number;
    },
  ): Promise<import("@/lib/types").IScheduledSlotOccurrence[]>;

  getSlotOccurrenceById(
    workspaceId: string,
    occurrenceId: string,
  ): Promise<import("@/lib/types").IScheduledSlotOccurrence | null>;

  updateSlotOccurrence(
    workspaceId: string,
    occurrenceId: string,
    update: Partial<import("@/lib/types").IScheduledSlotOccurrence>,
  ): Promise<import("@/lib/types").IScheduledSlotOccurrence>;

  /**
   * Atomically terminalize an occurrence ONLY if it is still active: a single
   * conditional update gated (in the same operation) on workspace_id match,
   * status IN ('planned','preparing'), publication_id IS NULL, and — when
   * `expectedScheduledAt` is provided — scheduled_at equality (protecting
   * against a concurrent reschedule). Returns true iff a row was updated;
   * false (zero rows) is not an error — the occurrence has already left the
   * active states, is linked, or was rescheduled.
   */
  terminalizeSlotOccurrenceIfActive(
    workspaceId: string,
    occurrenceId: string,
    update: {
      status: "failed" | "missed";
      errorMessage: string;
      expectedScheduledAt?: Date;
    },
  ): Promise<boolean>;

  /**
   * Atomically terminalize an occurrence that is LINKED to (or linkable to)
   * a publication which has just been terminally `failed`/`missed`. ONE
   * conditional update setting {status, error_message,
   * publication_id = update.publicationId, updated_at} ONLY IF workspace
   * matches AND status IN ('planned','preparing','awaiting_approval',
   * 'scheduled','publishing','needs_reconciliation','needs_attention') AND
   * (publication_id IS NULL OR publication_id = update.publicationId) AND
   * — when `expectedScheduledAt` is provided — scheduled_at equality.
   * Returns true iff a row was updated; zero rows = false, not an error.
   */
  terminalizeLinkedSlotOccurrence(
    workspaceId: string,
    occurrenceId: string,
    update: {
      status: "failed" | "missed";
      errorMessage: string;
      publicationId: string;
      expectedScheduledAt?: Date;
    },
  ): Promise<boolean>;

  cancelAutomationJobsForOccurrence(
    workspaceId: string,
    occurrenceId: string,
    reason?: string,
  ): Promise<void>;

  updateAutomationJobTimingForOccurrence(
    workspaceId: string,
    occurrenceId: string,
    newRunAt: Date,
  ): Promise<void>;
  updateEmailDelivery(
    idempotencyKey: string,
    update: EmailDeliveryUpdate,
    now?: Date,
  ): Promise<void>;
  getEmailDelivery(idempotencyKey: string): Promise<EmailDeliveryRecord | null>;
  listRetryableEmailDeliveries(
    now: Date,
    limit?: number,
  ): Promise<EmailDeliveryRecord[]>;

  recordOAuthStateNonce?(input: {
    nonce: string;
    userId: string;
    workspaceId: string;
    platform: string;
    expiresAt: Date;
  }): Promise<void>;

  consumeOAuthStateNonce?(input: {
    nonce: string;
    userId: string;
    workspaceId: string;
    platform: string;
  }): Promise<boolean>;
}
