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
  PublicationStatus,
  SocialPlatform,
  TopicStatus,
} from "@/lib/types";

/** Input for creating a profile/user. `_id` may be provided to bind the record
 * to an existing Supabase auth.users id (profiles.id === auth.users.id). */
export type CreateUserInput = Omit<IUser, "createdAt" | "updatedAt">;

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
  ): Promise<IAutomationJob[]>;
  completeAutomationJob(jobId: string): Promise<IAutomationJob>;
  failAutomationJob(
    jobId: string,
    error: string,
    nextRunAt?: Date,
    isDeadLetter?: boolean,
  ): Promise<IAutomationJob>;
  getAutomationJob(workspaceId: string, jobId: string): Promise<IAutomationJob | null>;
  getActiveAutonomousJob(workspaceId: string): Promise<IAutomationJob | null>;
  cancelAutomationJobsForPublication(workspaceId: string, publicationId: string): Promise<void>;
  updateAutomationJobTiming(workspaceId: string, publicationId: string, newRunAt: Date): Promise<void>;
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
}


