export type TopicSource = "HackerNews" | "GitHub" | "arXiv" | "RSS" | "Manual";

export type TopicStatus =
  | "DISCOVERED"
  | "EVALUATED"
  | "ACCEPTED"
  | "REJECTED"
  | "QUEUED"
  | "PUBLISHED";

export type ActivityEvent =
  | "discovery_started"
  | "topic_discovered"
  | "duplicate_detected"
  | "topic_evaluated"
  | "topic_rejected"
  | "topic_accepted"
  | "research_completed"
  | "post_generated"
  | "validation_failed"
  | "post_published"
  | "cadence_deferred"
  | "cycle_completed"
  | "content_generation_started"
  | "content_generation_completed"
  | "content_generation_failed"
  | "error";

/**
 * @deprecated Retained only for one-time data migration/import and the legacy
 * back-compat regression test. No normal authenticated request or autonomous
 * run should use this value — every request now resolves a real workspace_id
 * from Supabase membership.
 */
export const LEGACY_WORKSPACE_ID = "legacy-byte-workspace";

export type MembershipRole = "owner" | "admin" | "editor" | "viewer";

export interface ScoreBreakdown {
  technicalSignificance: number;
  novelty: number;
  practicalImpact: number;
  personaAlignment: number;
  sourceQuality: number;
}

export interface DiscoveredItem {
  title: string;
  url: string;
  source: TopicSource;
  snippet?: string;
  publishedAt?: Date;
}

export interface EditorialScore extends ScoreBreakdown {
  totalScore: number;
}

export interface ITopic {
  _id?: string;
  workspaceId: string;
  title: string;
  url: string;
  urlHash: string;
  titleHash: string;
  source: TopicSource;
  snippet?: string;
  discoveredAt: Date;
  status: TopicStatus;
  editorialScore?: number;
  scoreBreakdown?: ScoreBreakdown;
  rejectionReason?: string;
  acceptanceReason?: string;
  publishedAt?: Date;
}

export interface IPost {
  _id?: string;
  workspaceId: string;
  topicId: string;
  title: string;
  content: string;
  summary: string;
  whySelected: string;
  whyNow: string;
  sources: string[];
  editorialScore: number;
  scoreBreakdown: ScoreBreakdown;
  persona: string;
  keyTakeaways: string[];
  publishedAt: Date;
}

export interface IActivity {
  _id?: string;
  workspaceId: string;
  timestamp: Date;
  event: ActivityEvent;
  topicTitle?: string;
  topicUrl?: string;
  score?: number;
  reason?: string;
  postId?: string;
  metadata?: Record<string, unknown>;
}

export interface IAgentState {
  _id?: string;
  // Agent state is workspace-owned: each workspace has its own autonomous
  // agent processing lock, run timestamps and counters.
  workspaceId: string;
  agentName: string;
  isProcessing: boolean;
  lastRunAt?: Date;
  lastDiscoveryAt?: Date;
  lastPublicationAt?: Date;
  topicsDiscovered: number;
  topicsRejected: number;
  topicsQueued: number;
  postsPublished: number;
  duplicatesAvoided: number;
  updatedAt: Date;
}

export interface IUser {
  _id?: string;
  email: string;
  name?: string;
  avatarUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IWorkspace {
  _id?: string;
  name: string;
  slug: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IMembership {
  _id?: string;
  userId: string;
  workspaceId: string;
  role: MembershipRole;
  createdAt: Date;
  updatedAt: Date;
}

/* ==========================================================================
   UNIFIED CONTENT ARCHITECTURE DOMAIN TYPES (P1-1)
   Used by both Sociq Studio and Sociq Autopilot.
   ========================================================================== */

export type ContentSourceType = "user" | "autopilot" | "topic" | "import";

export type ContentStatus =
  | "draft"
  | "generating"
  | "ready"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed"
  | "archived";

export type SocialPlatform =
  | "linkedin"
  | "x"
  | "instagram"
  | "facebook"
  | "threads"
  | "generic";

export type ContentFormat =
  | "linkedin_post"
  | "x_post"
  | "x_thread"
  | "instagram_caption"
  | "facebook_post"
  | "generic";

export type MediaType = "image" | "video" | "document";

export type MediaProvider =
  | "generated"
  | "supabase_storage"
  | "cloudinary"
  | "external";

export type PublicationStatus =
  | "queued"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed"
  | "cancelled";

/**
 * ContentIdea — Genesis of a communication intent (from user input or autonomous topic discovery).
 */
export interface IContentIdea {
  _id?: string;
  workspaceId: string;
  title: string;
  description?: string;
  sourceType: ContentSourceType;
  sourceTopicId?: string;
  createdBy?: string;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Content — Canonical generated content piece.
 */
export interface IContent {
  _id?: string;
  workspaceId: string;
  ideaId?: string;
  title?: string;
  canonicalText?: string;
  status: ContentStatus;
  createdBy?: string;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * ContentVariant — Platform-specific adaptation of canonical content.
 */
export interface IContentVariant {
  _id?: string;
  workspaceId: string;
  contentId: string;
  platform: SocialPlatform;
  format: ContentFormat;
  title?: string;
  text: string;
  characterCount?: number;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * MediaAsset — Image/video/document asset associated with content.
 */
export interface IMediaAsset {
  _id?: string;
  workspaceId: string;
  contentId?: string;
  type: MediaType;
  provider: MediaProvider;
  storagePath: string;
  publicUrl?: string;
  mimeType: string;
  width?: number;
  height?: number;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Publication — Specific publication schedule / attempt for a content variant.
 */
export interface IPublication {
  _id?: string;
  workspaceId: string;
  contentVariantId: string;
  socialAccountId?: string;
  status: PublicationStatus;
  scheduledAt?: Date;
  publishedAt?: Date;
  externalPostId?: string;
  errorMessage?: string;
  attemptCount?: number;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CycleSummary {
  cycleId: string;
  durationMs: number;
  discoveredCount: number;
  duplicatesCount: number;
  evaluatedCount: number;
  acceptedCount: number;
  publishedPostId?: string;
  status: "completed" | "skipped" | "error";
  message?: string;
}

export interface CycleResult extends CycleSummary {
  success: boolean;
}

/* ==========================================================================
   AI CONTENT GENERATION ENGINE TYPES (P1-2)
   ========================================================================== */

export interface IGenerationConfig {
  tone?: string;
  audience?: string;
  style?: string;
  language?: string;
  instructions?: string;
}

export interface ISourceContext {
  url?: string;
  title?: string;
  text?: string;
}

export interface IGenerateContentRequest {
  idea: string;
  title?: string;
  description?: string;
  sourceType?: ContentSourceType;
  sourceTopicId?: string;
  sourceContext?: ISourceContext;
  platforms?: SocialPlatform[];
  generationConfig?: IGenerationConfig;
}

export interface IGeneratedContentResponse {
  idea: IContentIdea;
  content: IContent;
  variants: IContentVariant[];
}

