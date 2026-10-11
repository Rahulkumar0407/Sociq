export type TopicSource = "HackerNews" | "GitHub" | "arXiv" | "RSS" | "Manual";

export type TopicStatus =
  | "DISCOVERED"
  | "EVALUATED"
  | "ACCEPTED"
  | "REJECTED"
  | "DISMISSED"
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
  | "content_generation_blocked"
  | "content_generation_failed"
  | "publication_created"
  | "publication_scheduled"
  | "publication_ready"
  | "publication_opened"
  | "publication_publish_started"
  | "publication_api_published"
  | "publication_publish_failed"
  | "publication_retry_scheduled"
  /** A due publication with no active job was re-adopted (missed schedule / failed enqueue). */
  | "publication_recovered"
  /** A scheduled publish was not executed; the browser is not responsible for it. */
  | "publication_missed"
  | "notification_sent"
  | "user_published"
  | "publication_confirmed"
  | "publication_cancelled"
  | "publication_rescheduled"
  | "social_account_attention_required"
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

export type AutomationMode = "autonomous" | "manual";

export interface IAgentState {
  _id?: string;
  // Agent state is workspace-owned: each workspace has its own autonomous
  // agent processing lock, run timestamps and counters.
  workspaceId: string;
  agentName: string;
  isProcessing: boolean;
  automationMode?: AutomationMode;
  automationIntervalMinutes?: number;
  lastRunAt?: Date;
  lastDiscoveryAt?: Date;
  lastPublicationAt?: Date;
  nextAutomationRunAt?: Date;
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
  | "needs-review"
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

export type IContentVariantMap = Partial<Record<SocialPlatform, IContentVariant>>;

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

export type PublicationStatus =
  | "draft"
  | "approved"
  | "scheduled"
  | "ready_to_publish"
  | "user_published"
  | "api_published"
  | "missed"
  | "cancelled"
  | "queued"
  | "publishing"
  | "reconciling"
  | "published"
  | "failed";

export type DeliveryMode = "assisted" | "api";

/**
 * Publication — Specific publication schedule / attempt for a content variant.
 */
export interface IPublication {
  _id?: string;
  workspaceId: string;
  contentId?: string;
  contentVariantId: string;
  platform?: SocialPlatform;
  status: PublicationStatus;
  deliveryMode?: DeliveryMode;
  scheduledAt?: Date;
  /**
   * IANA zone the schedule was entered in (e.g. "Europe/London"), or "UTC"
   * for an absolute instant. `scheduledAt` is always the canonical absolute
   * instant the engine compares; this records the user's INTENT so the entry
   * can be audited and re-displayed, and so a naive local value is never
   * silently reinterpreted in the server's zone.
   */
  timezone?: string;
  reminderAt?: Date | null;
  /**
   * Explicitly nullable so a value can be CLEARED. `undefined` means "leave
   * alone" in every storage backend, so passing `undefined` to clear a field
   * silently does nothing — which is how a rescheduled publication kept a
   * stale `readyAt`.
   */
  readyAt?: Date | null;
  publishedAt?: Date | null;
  userPublishedAt?: Date | null;
  cancelledAt?: Date | null;
  socialAccountId?: string;
  externalPostId?: string;
  externalUrl?: string;
  /** Nullable so a resolved error can be cleared. See `readyAt`. */
  errorMessage?: string | null;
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
  /** Hook structure selector: "auto" (default) or a hookFormulas.ts formula id. */
  hookStyle?: string;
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
  variants: IContentVariantMap;
}

/* ==========================================================================
   PERSONA & WORKSPACE INTEREST TYPES (Phase 1)
   ========================================================================== */

export interface IPersona {
  _id?: string;
  workspaceId: string;
  name: string;
  bio?: string;
  expertise: string[];
  targetAudience?: string;
  tone: string;
  writingStyle: string;
  systemPrompt?: string;
  rules: string[];
  linkedinProfileUrl?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IWorkspaceInterest {
  _id?: string;
  workspaceId: string;
  keyword: string;
  sourceType?: string;
  createdAt?: Date;
}

/* ==========================================================================
   PERSONA STORY BANK (LinkedIn Intelligence Phase 1)
   User-provided facts only — never LLM-generated biography. Every row is
   workspace-scoped and RLS-protected (see 0010_persona_stories.sql).
   ========================================================================== */

export type StoryCategory =
  | "RECEIPT"
  | "SHIPPED"
  | "TURNING_POINT"
  | "SCAR"
  | "POSITION"
  | "ANECDOTE";

export const STORY_CATEGORIES: readonly StoryCategory[] = [
  "RECEIPT",
  "SHIPPED",
  "TURNING_POINT",
  "SCAR",
  "POSITION",
  "ANECDOTE",
] as const;

export interface IPersonaStory {
  _id?: string;
  workspaceId: string;
  category: StoryCategory;
  title: string;
  detail: string;
  metrics?: string;
  tags: string[];
  isPublic?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

/* ==========================================================================
   SUPABASE-NATIVE AUTOMATION ENGINE TYPES (Phase 3)
   ========================================================================== */

export type JobType = "reminder" | "autonomous_cycle" | "notification" | "publish";

export type JobStatus = "queued" | "processing" | "completed" | "failed" | "dead_letter";

export interface IAutomationJob {
  _id?: string;
  workspaceId: string;
  jobType: JobType;
  status: JobStatus;
  publicationId?: string;
  runAt: Date;
  attempts: number;
  maxAttempts?: number;
  lockedAt?: Date;
  lockedBy?: string;
  startedAt?: Date;
  completedAt?: Date;
  failedAt?: Date;
  lastError?: string;
  payload?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IAutomationStats {
  activeMode: AutomationMode;
  lastRunAt?: Date;
  nextRunAt?: Date;
  queuedJobs: number;
  processingJobs: number;
  completedJobs: number;
  failedJobs: number;
  deadLetterJobs: number;
}

/* ==========================================================================
   SOCIAL ACCOUNTS & CHANNEL TARGETS
   ========================================================================== */

export type SocialAccountStatus =
  | "connected"
  | "disconnected"
  | "expired"
  | "error"
  | "attention_required"
  | "assisted_profile";

export interface ISocialAccount {
  _id?: string;
  workspaceId: string;
  platform: SocialPlatform;
  accountHandle: string;
  displayName: string;
  accountId?: string;
  accountName?: string;
  username?: string;
  avatarUrl?: string;
  isActive: boolean; // Persona targets this account as its primary identity for this platform
  status: SocialAccountStatus;
  publishingSupported: boolean;
  hasApiAuth?: boolean;
  authType?: "oauth" | "assisted" | "none";
  scopes?: string[];
  encryptedAccessToken?: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt?: Date;
  connectedAt?: Date;
  lastSyncedAt?: Date;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ConnectSocialAccountInput {
  platform: SocialPlatform;
  accountHandle: string;
  displayName?: string;
  accountId?: string;
  accountName?: string;
  username?: string;
  avatarUrl?: string;
  isActive?: boolean;
  scopes?: string[];
  encryptedAccessToken?: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt?: Date;
  publishingSupported?: boolean;
  metadata?: Record<string, unknown>;
}

/* ==========================================================================
   IN-APP NOTIFICATIONS
   ========================================================================== */

export type InAppNotificationEventType =
  | "account_created"
  | "post_scheduled"
  | "post_published"
  | "post_failed"
  | "post_cancelled"
  | "system_alert";

export interface IInAppNotification {
  _id?: string;
  id?: string;
  workspaceId: string;
  userId?: string;
  eventType: InAppNotificationEventType;
  title: string;
  message: string;
  publicationId?: string;
  contentId?: string;
  actionUrl?: string;
  isRead: boolean;
  readAt?: Date;
  idempotencyKey?: string;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

