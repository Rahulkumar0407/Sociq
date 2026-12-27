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
  /** No candidate group satisfied the evidence-backed trend gates. */
  | "no_qualified_trend"
  | "publication_confirmed"
  /** Autopilot accepted a draft but did not schedule a publication. */
  | "publication_not_scheduled"
  | "publication_cancelled"
  | "publication_rescheduled"
  | "editorial_override_granted"
  | "rejected_idea_used"
  | "social_account_attention_required"
  | "discovery_waiting_for_shared_batch"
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
  /**
   * Provider-supplied facts, preserved at the adapter boundary. Optional so
   * existing callers keep compiling; absence means "the source did not supply
   * it", never "zero".
   */
  providerId?: string;
  publisher?: string;
  sourceKey?: string;
  retrievedAt?: Date;
  sourceUpdatedAt?: Date;
  activity?: SourceActivitySignal;
}

export interface EditorialScore extends ScoreBreakdown {
  totalScore: number;
}

/* ==========================================================================
   TREND EVIDENCE

   A topic is only a "trend" when the evidence says so. These types carry the
   provider facts that actually arrived during discovery — never inferred
   values. Missing evidence stays missing; it is never coerced to zero, and a
   cumulative counter (GitHub total stars) is recorded but flagged as
   non-qualifying.
   ========================================================================== */

export type SourceActivityKind =
  | "points"
  | "comments"
  | "stars"
  | "forks"
  | "pushed"
  | "published";

export interface SourceActivitySignal {
  kind: SourceActivityKind;
  value: number;
  /** What the number means in the source's own terms. */
  label: string;
  /**
   * True only for a CURRENT popularity/activity signal that can qualify a
   * single-source trend on its own (Hacker News points). Cumulative metrics
   * such as GitHub total stars are false: existence is not a surge.
   */
  qualifiesAsTrendSignal: boolean;
}

/**
 * One independently observed piece of source evidence for a candidate.
 * `sourceKey` is the independence key used for corroboration: two different
 * RSS publishers are independent; two items from the same publisher are not.
 */
export interface TrendSourceEvidence {
  source: TopicSource;
  sourceKey: string;
  publisher?: string;
  /** Stable provider identity (HN item id, repo full name, arXiv id, RSS guid). */
  providerId?: string;
  url: string;
  canonicalUrl: string;
  /** Provider publication timestamp, ISO-8601, when the source supplied one. */
  sourcePublishedAt?: string;
  /** Provider update timestamp (GH pushed_at, arXiv updated), ISO-8601. */
  sourceUpdatedAt?: string;
  /** When this process fetched the item, ISO-8601. Always present. */
  retrievedAt: string;
  activity?: SourceActivitySignal;
}

export type TrendFreshnessStatus = "fresh" | "stale" | "unknown";

export interface TrendFreshness {
  status: TrendFreshnessStatus;
  windowHours: number;
  ageHours?: number;
  /** Which provider timestamp the age was computed from. */
  basis: "published" | "updated" | "none";
  referenceAt?: string;
  /** Latest instant at which this evidence still counts as fresh. */
  expiresAt?: string;
}

export interface TrendRelevance {
  /** Configured workspace interests that matched, verbatim. */
  matchedInterests: string[];
  matchedTerms: string[];
  /** True only when the workspace actually has configured interests. */
  interestsConfigured: boolean;
  explanation: string;
}

export type TrendConfidence = "high" | "medium" | "low" | "none";

export interface TrendGateResult {
  gate: "source" | "freshness" | "relevance" | "trend_signal";
  passed: boolean;
  code: string;
  reason: string;
}

export interface TrendAssessment {
  version: 1;
  qualified: boolean;
  confidence: TrendConfidence;
  canonicalUrl: string;
  primarySource: TopicSource;
  independentSourceCount: number;
  corroboratingSources: string[];
  evidence: TrendSourceEvidence[];
  freshness: TrendFreshness;
  relevance: TrendRelevance;
  trendSignal: {
    kind: "cross_source_corroboration" | "source_popularity" | "research_source" | "none";
    detail: string;
  };
  gates: TrendGateResult[];
  /** Copied from the selected source facts; used to expire evidence at publish. */
  evidenceExpiresAt?: string;
  assessedAt: string;
  /** Editorial judgement provenance, added after the judge runs. */
  evaluation?: {
    origin: "model" | "deterministic" | "safe_reject";
    score: number;
    rationale: string;
  };
}

/* ==========================================================================
   GENERATION PROVENANCE

   The generation path must be recorded, not guessed. `unknown` is the
   correct value for content written before this field existed; it is never
   retroactively relabelled as model-generated.
   ========================================================================== */

export type GenerationOrigin =
  | "model"
  | "deterministic"
  | "user"
  | "user-edit"
  | "unknown";

export interface GenerationProvenance {
  version: 1;
  origin: GenerationOrigin;
  /** Provider that actually served the call, when a model produced the text. */
  provider?: string;
  model?: string;
  fallbackUsed?: boolean;
  fallbackFrom?: string;
  fallbackOrigin?: GenerationOrigin;
  /** Safe diagnostic reason for fallback or failure (never leaks secrets or keys). */
  fallbackReason?: string;
  /** Normalized safe diagnostic code, e.g. CONFIG_MISSING, AUTH_FAILED, RATE_LIMITED. */
  diagnosticCode?: string;
  recordedAt: string;
  /**
   * True only when the exact text this record describes passed the final
   * publishability validator. A successful generation is NOT validation.
   */
  validated: boolean;
  validatedAt?: string;
  /** SHA-256 of the validated final text; detects edits after validation. */
  textSha256?: string;
  validator?: string;
  /** Verifiable HTTP(S) sources the draft was grounded in. */
  researchSources?: string[];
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
  /** Per-gate trend evidence recorded at selection time. */
  trendEvidence?: TrendAssessment;
  /** Autonomous generation claim (migration 0039). Null clears the claim. */
  generationClaimToken?: string | null;
  generationClaimedAt?: Date | null;
  generationClaimExpiresAt?: Date | null;
}

/* ==========================================================================
   SYSTEM-WIDE DAILY TRENDING TOPIC CACHE
   A batch is the shared, persona-free result of ONE discovery + ranking pass
   for one canonical interest combination on one IST calendar date.

   Deliberately contains NO workspace_id, user_id, persona, voice or audience
   fields. Personalisation happens later, per workspace, against the
   workspace-owned `topics` rows materialised from these candidates.
   ========================================================================== */

export type TrendingBatchStatus = "pending" | "running" | "ready" | "failed";

/** Discovery dimensions that genuinely change which sources are queried.
 *  Stored explicitly so a future locale/region-aware discovery pass changes
 *  the key instead of silently serving a wrong batch. */
export interface TrendingDiscoveryDims {
  taxonomyVersion: number;
  discoveryLanguage: string;
  discoveryRegion: string;
}

/** Identity of a batch row. Two workspaces whose canonical interest
 *  fingerprints match share exactly one row. */
export interface TrendingBatchKey extends TrendingDiscoveryDims {
  batchDate: string; // "YYYY-MM-DD", IST calendar date
  interestFingerprint: string; // sha256 hex, never contains personal data
}

/** One ranked candidate inside a batch, with the public evidence it was
 *  derived from and the source timestamps used to score it. */
export interface ITrendingCandidate {
  title: string;
  url: string;
  urlHash: string;
  titleHash: string;
  source: TopicSource;
  snippet?: string;
  publishedAt?: string; // ISO-8601, from the source when published
  fetchedAt: string; // ISO-8601, when this batch's source fetch happened
  editorialScore: number;
  scoreBreakdown: ScoreBreakdown;
  interestMatches: string[]; // canonical interest IDs that matched
  rationale: string;
  /** Every source that carried this story, preserved by the batch grouping. */
  sources?: TopicSource[];
  /** Compact per-source evidence from every grouped member, when available. */
  evidence?: TrendSourceEvidence[];
}

export interface ITrendingBatch extends TrendingBatchKey {
  _id?: string;
  canonicalInterestIds: string[];
  status: TrendingBatchStatus;
  candidates: ITrendingCandidate[];
  sourceEvidence: {
    fetchedAt: string;
    sources: { source: TopicSource; ok: boolean; itemCount: number }[];
    rawItemCount: number;
    dedupedItemCount: number;
    rankingProvider?: "groq" | "gemini";
    rankingModel?: string;
    rankedAt?: string;
    expiresAt?: string;
    /** Per-source failure classes. Contains no URLs, prompts or credentials. */
    sourceErrors?: string[];
  };
  llmRankingCalls: number;
  attemptCount: number;
  maxAttempts: number;
  lastError?: string;
  /** Earliest time a failed batch may be retried. Undefined when exhausted. */
  nextAttemptAt?: Date;
  lockedAt?: Date;
  lockedBy?: string;
  leaseExpiresAt?: Date;
  startedAt?: Date;
  completedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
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
  /** Generation timestamp used for feed ordering; never publication proof. */
  publishedAt: Date;
  /** Which path wrote this post, and whether that exact text was validated. */
  generation?: GenerationProvenance;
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

export type PostingFrequency = "daily" | "weekdays" | "three_per_week";

export type WritingMode = "simple" | "advanced";

export interface WritingPreferences {
  writingMode: WritingMode;
  useEmojis: boolean;
  highlightImportantText: boolean;
  includeHashtags: boolean;
  /** @deprecated Legacy alias retained for backward compatibility with older UI components. */
  englishComplexity?: WritingMode;
  /** @deprecated Legacy alias retained for backward compatibility with older UI components. */
  highlightImportant?: boolean;
}

export type OccurrenceOrigin = "autonomous" | "user_selected" | "manual";

export type OccurrenceStatus =
  | "planned"
  | "preparing"
  | "awaiting_approval"
  | "scheduled"
  | "publishing"
  | "published"
  | "needs_reconciliation"
  | "needs_attention"
  | "failed"
  | "cancelled"
  | "skipped"
  | "missed";

export interface IScheduledSlotOccurrence {
  _id: string;
  workspaceId: string;
  slotId?: string | null;
  localDate: string;
  scheduledAt: Date;
  preparationAt?: Date | null;
  timezone?: string | null;
  platform: SocialPlatform;
  title?: string | null;
  ideaId?: string | null;
  publicationId?: string | null;
  origin: OccurrenceOrigin;
  status: OccurrenceStatus;
  authorizeGeneration?: boolean;
  authorizeAutoPublish?: boolean;
  errorMessage?: string | null;
  cancelledAt?: Date | null;
  writingPreferencesOverride?: Partial<WritingPreferences> | null;
  idempotencyKey: string;
  scheduleRevision: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface NextScheduledOccurrence {
  slotId: string;
  localTime: string;
  localDate: string;
  scheduledAt: string;
  preparationAt: string;
  preparationLeadMinutes: number;
  enabled: boolean;
  frequency: PostingFrequency;
  timezone: string;
}

export interface IScheduleSlot {
  _id: string;
  workspaceId: string;
  localTime: string;
  enabled: boolean;
  frequency: string;
  preparationLeadMinutes: number;
  revision: number;
}

export interface IAgentState {
  _id?: string;
  // Agent state is workspace-owned: each workspace has its own autonomous
  // agent processing lock, run timestamps and counters.
  workspaceId: string;
  agentName: string;
  isProcessing: boolean;
  automationMode?: AutomationMode;
  automationIntervalMinutes?: number;
  dailyDiscoveryEnabled?: boolean;
  dailyDiscoveryTime?: string;
  autoPublishEnabled?: boolean;
  publishingConsent?: boolean;
  allowRejectedIdeas?: boolean;
  postingTime?: string;
  postingTimes?: string[];
  writingPreferences?: Partial<WritingPreferences>;
  aiProviderBlocked?: boolean;
  aiProviderBlockReason?: string;
  aiProviderBlockUntil?: Date;
  timezone?: string;
  postingFrequency?: PostingFrequency;
  lastRunAt?: Date;
  lastDiscoveryAt?: Date;
  lastAttemptedDiscoveryAt?: Date;
  lastPublicationAt?: Date;
  schedulerVerified?: boolean;
  nextAutomationRunAt?: Date;
  nextPreparationAt?: Date;
  preparationRevision?: number;
  nextPreparationRevision?: number;
  nextPreparationComputedAt?: Date;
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
  occurrenceId?: string;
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
  occurrenceId?: string;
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
  batchState?: "fresh" | "stale" | "building" | "unavailable" | "direct";
}

/* ==========================================================================
   AI CONTENT GENERATION ENGINE TYPES (P1-2)
   ========================================================================== */

export type ContentDepth = "quick" | "standard" | "detailed" | "deep_dive" | "custom";

export interface DepthSpec {
  id: ContentDepth;
  label: string;
  minChars: number;
  maxChars: number;
  description: string;
}

export const DEPTH_CONFIGS: Record<ContentDepth, DepthSpec> = {
  quick: {
    id: "quick",
    label: "Quick thought",
    minChars: 600,
    maxChars: 900,
    description: "600–900 characters",
  },
  standard: {
    id: "standard",
    label: "Standard",
    minChars: 1000,
    maxChars: 1500,
    description: "1,000–1,500 characters",
  },
  detailed: {
    id: "detailed",
    label: "Detailed",
    minChars: 1500,
    maxChars: 2200,
    description: "1,500–2,200 characters (LinkedIn default)",
  },
  deep_dive: {
    id: "deep_dive",
    label: "Deep dive",
    minChars: 2200,
    maxChars: 2800,
    description: "2,200–2,800 characters",
  },
  custom: {
    id: "custom",
    label: "Custom",
    minChars: 600,
    maxChars: 3000,
    description: "Custom character target",
  },
};

export interface IGenerationConfig {
  tone?: string;
  audience?: string;
  style?: string;
  language?: string;
  instructions?: string;
  /** Hook structure selector: "auto" (default) or a hookFormulas.ts formula id. */
  hookStyle?: string;
  /** User-selected content depth / length preference */
  contentDepth?: ContentDepth;
  targetMinChars?: number;
  targetMaxChars?: number;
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
  writingPreferences?: Partial<WritingPreferences>;
  /** Only expand a below-preferred draft when the user explicitly requests a fuller version. */
  expandShortDraft?: boolean;
}

export type GenerationOutcomeStatus =
  | "accepted_in_preferred_range"
  | "accepted_with_length_advisory"
  | "needs_review"
  | "needs_more_context"
  | "malformed_output"
  | "provider_failure";

export interface LengthAdvisory {
  platform: SocialPlatform;
  status:
    | "within_preferred"
    | "below_preferred"
    | "above_preferred"
    | "above_platform_limit";
  actualChars: number;
  preferredMinChars?: number;
  preferredMaxChars?: number;
  platformLimit: number;
  depth: ContentDepth;
  message?: string;
}

export interface IGeneratedContentResponse {
  idea: IContentIdea;
  content: IContent;
  variants: IContentVariantMap;
  isBlocked?: boolean;
  blockedReason?: string;
  blockingCodes?: string[];
  blockedDraftText?: string;
  blockedStatements?: string[];
  lengthAdvisory?: LengthAdvisory;
  outcomeStatus?: GenerationOutcomeStatus;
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

export interface VoiceProfileDistribution {
  averageSentenceWords: number;
  sentenceWordsStdDev: number;
  averageParagraphWords: number;
  averageParagraphsPerExample: number;
  punctuationPer100Words: Record<string, number>;
  questionsPer100Sentences: number;
  emDashesPer100Words: number;
  hashtagsPer100Words: number;
}

export interface VoiceProfileLexicalPreferences {
  preferredTerms: string[];
  disallowedPhrases: string[];
  contractionPreference: "frequent" | "occasional" | "rare";
  formality: "formal" | "conversational" | "mixed" | "not_inferred";
  firstPerson: "frequent" | "occasional" | "rare";
  secondPerson: "frequent" | "occasional" | "rare";
  observationalLanguage: "frequent" | "occasional" | "rare";
}

export interface VoiceProfileStructure {
  openingStyles: string[];
  closingStyles: string[];
  bulletPreference: "frequent" | "occasional" | "rare";
  exampleUse: "frequent" | "occasional" | "rare";
  numberUse: "frequent" | "occasional" | "rare";
  linkUse: "frequent" | "occasional" | "rare";
}

export interface VoiceProfileStance {
  assertiveness: "not_inferred" | "cautious" | "balanced" | "assertive";
  humor: "not_inferred" | "rare" | "occasional" | "frequent";
  opinionStrength: "not_inferred" | "measured" | "clear" | "strong";
  firstPersonStorytelling: "not_inferred" | "rare" | "occasional" | "frequent";
}

export interface VoiceProfileFeatures {
  distribution: VoiceProfileDistribution;
  lexical: VoiceProfileLexicalPreferences;
  structure: VoiceProfileStructure;
  stance: VoiceProfileStance;
}

export interface IPersonaVoiceProfile {
  _id?: string;
  workspaceId: string;
  profile: VoiceProfileFeatures;
  sourceExampleIds: string[];
  version: 1;
  generatedAt: Date;
  updatedAt?: Date;
}

export interface IPersonaVoiceExample {
  _id?: string;
  workspaceId: string;
  originalText: string;
  topic: string;
  angle: string;
  category: string;
  approvalStatus: "pending" | "approved";
  source: "user_submitted";
  sourceReference?: string;
  approvedAt?: Date;
  approvedBy?: string;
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
  claimToken?: string;
  leaseVersion?: number;
  startedAt?: Date;
  completedAt?: Date;
  failedAt?: Date;
  lastError?: string;
  payload?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
}

export type AutomationFailureCategory =
  | "retryable"
  | "requires_user_action"
  | "terminal"
  | "ambiguous";

export type AutomationOperationalStatus =
  | "disabled"
  | "scheduled"
  | "running"
  | "delayed"
  | "needs_attention"
  | "scheduler_unavailable";

export interface IFailedAutomationJobSummary {
  id: string;
  jobType: JobType;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  createdAt?: string;
  lastAttemptAt?: string;
  category: AutomationFailureCategory;
  errorCode?: string;
  safeReason: string;
  recommendedAction: string;
  retryable: boolean;
  publicationId?: string;
  resolved: boolean;
}

export interface IAutomationStats {
  activeMode: AutomationMode;
  dailyDiscoveryEnabled: boolean;
  dailyDiscoveryTime: string;
  autoPublishEnabled: boolean;
  publishingConsent: boolean;
  allowRejectedIdeas: boolean;
  postingTime: string;
  postingTimes?: string[];
  writingPreferences?: Partial<WritingPreferences>;
  scheduleSlots?: IScheduleSlot[];
  nextScheduledOccurrences?: NextScheduledOccurrence[];
  timezone: string;
  postingFrequency: PostingFrequency;
  lastRunAt?: Date;
  lastDiscoveryAt?: Date;
  lastAttemptedDiscoveryAt?: Date;
  lastPublicationAt?: Date;
  schedulerVerified?: boolean;
  nextRunAt?: Date;
  nextDiscoveryAt?: Date;
  nextPublicationAt?: Date;
  operationalStatus?: AutomationOperationalStatus;
  operationalMessage?: string;
  queuedJobs: number;
  processingJobs: number;
  completedJobs: number;
  failedJobs: number;
  deadLetterJobs: number;
  unresolvedFailureCount?: number;
  recentFailures?: IFailedAutomationJobSummary[];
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
  /**
   * Computed by the server for API responses. Never used as stored truth;
   * it records whether the token, recorded scopes, status and member identity
   * currently support direct publication.
   */
  readiness?: {
    ready: boolean;
    reasons: string[];
    hasToken: boolean;
    /** Proven readability of the stored ciphertext with this runtime's key;
     *  null when the caller could not probe it. */
    tokenReadable: boolean | null;
    tokenExpired: boolean;
    canRefreshToken: boolean;
    scopeRecorded: boolean;
    authorUrnResolvable: boolean;
    reconnectAvailable: boolean;
  };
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
  | "post_published_scheduled"
  | "post_published_autonomous"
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
