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
    opts?: { status?: PublicationStatus; limit?: number },
  ): Promise<IPublication[]>;
}
