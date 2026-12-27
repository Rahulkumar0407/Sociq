import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AutomationMode,
  ContentFormat,
  ContentSourceType,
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
  ITrendingCandidate,
  IUser,
  IWorkspace,
  IWorkspaceInterest,
  GenerationProvenance,
  JobStatus,
  JobType,
  MediaProvider,
  MediaType,
  MembershipRole,
  OccurrenceOrigin,
  OccurrenceStatus,
  PostingFrequency,
  PublicationStatus,
  ScoreBreakdown,
  SocialPlatform,
  TopicSource,
  TopicStatus,
  TrendAssessment,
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
  VoiceProfileSchemaUnavailableError,
} from "@/lib/db/backend";
import { buildAutomationStatsSummary } from "@/lib/automation/statusCalculator";
import type {
  EmailDeliveryClaim,
  EmailDeliveryClaimResult,
  EmailDeliveryRecord,
  EmailDeliveryState,
  EmailDeliveryUpdate,
  NotificationEvent,
} from "@/lib/email/types";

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

function toDate(value: string | null | undefined): Date | undefined {
  return value ? new Date(value) : undefined;
}

/* ------------------------------- row shapes ------------------------------- */
interface ProfileRow {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}
interface WorkspaceRow {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  created_at: string;
  updated_at: string;
}
interface MemberRow {
  id: string;
  workspace_id: string;
  user_id: string;
  role: MembershipRole;
  created_at: string;
  updated_at: string;
}
interface TopicRow {
  id: string;
  workspace_id: string;
  title: string;
  url: string;
  url_hash: string;
  title_hash: string;
  source: string;
  snippet: string | null;
  discovered_at: string;
  status: string;
  editorial_score: number | null;
  score_breakdown: ScoreBreakdown | null;
  rejection_reason: string | null;
  acceptance_reason: string | null;
  published_at: string | null;
  /** Migration 0017; absent until applied. */
  trend_evidence?: TrendAssessment | null;
  /** Migration 0039; absent until applied. */
  generation_claim_token?: string | null;
  generation_claimed_at?: string | null;
  generation_claim_expires_at?: string | null;
}
/**
 * Row shape for the shared trending cache.
 *
 * There is deliberately NO workspace_id column. A batch is shared, so adding a
 * tenant column would make a cross-tenant key meaningless and tempt a future
 * change into making it per-tenant again.
 */
interface TrendingBatchRow {
  id: string;
  batch_date: string; // date -> "YYYY-MM-DD"
  interest_fingerprint: string;
  canonical_interest_ids: string[];
  taxonomy_version: number;
  discovery_language: string;
  discovery_region: string;
  status: string;
  candidates: ITrendingCandidate[];
  source_evidence: ITrendingBatch["sourceEvidence"];
  llm_ranking_calls: number;
  attempt_count: number;
  max_attempts: number;
  last_error: string | null;
  next_attempt_at: string | null;
  locked_at: string | null;
  locked_by: string | null;
  lease_expires_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}
interface PostRow {
  id: string;
  workspace_id: string;
  topic_id: string | null;
  title: string;
  content: string;
  summary: string;
  why_selected: string;
  why_now: string;
  sources: string[];
  editorial_score: number;
  score_breakdown: ScoreBreakdown;
  persona: string;
  key_takeaways: string[];
  published_at: string;
  /** Migration 0017; absent until applied. */
  generation_provenance?: GenerationProvenance | null;
}
interface ActivityRow {
  id: string;
  workspace_id: string;
  event_at: string;
  event: string;
  topic_title: string | null;
  topic_url: string | null;
  score: number | null;
  reason: string | null;
  post_id: string | null;
  metadata: Record<string, unknown> | null;
}
interface AgentStateRow {
  id: string;
  workspace_id: string;
  agent_name: string;
  is_processing: boolean;
  automation_mode?: string | null;
  automation_interval_minutes?: number | null;
  daily_discovery_enabled?: boolean | null;
  daily_discovery_time?: string | null;
  auto_publish_enabled?: boolean | null;
  publishing_consent?: boolean | null;
  allow_rejected_ideas?: boolean | null;
  posting_time?: string | null;
  posting_times?: string[] | null;
  writing_preferences?: any;
  ai_provider_blocked?: boolean | null;
  ai_provider_block_reason?: string | null;
  ai_provider_block_until?: string | null;
  timezone?: string | null;
  posting_frequency?: string | null;
  last_run_at: string | null;
  last_discovery_at: string | null;
  last_publication_at: string | null;
  next_automation_run_at?: string | null;
  next_preparation_at?: string | null;
  preparation_revision?: number | null;
  next_preparation_revision?: number | null;
  next_preparation_computed_at?: string | null;
  topics_discovered: number;
  topics_rejected: number;
  topics_queued: number;
  posts_published: number;
  duplicates_avoided: number;
  updated_at: string;
}

interface AutomationJobRow {
  id: string;
  workspace_id: string;
  job_type: string;
  status: string;
  publication_id: string | null;
  run_at: string;
  attempts: number;
  max_attempts: number;
  locked_at: string | null;
  locked_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  failed_at: string | null;
  last_error: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

// Unified Content Row Shapes
interface ContentIdeaRow {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  source_type: string;
  source_topic_id: string | null;
  created_by: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface ContentRow {
  id: string;
  workspace_id: string;
  occurrence_id?: string | null;
  idea_id: string | null;
  title: string | null;
  canonical_text: string | null;
  status: string;
  created_by: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface ContentVariantRow {
  id: string;
  workspace_id: string;
  content_id: string;
  platform: string;
  format: string;
  title: string | null;
  text: string;
  character_count: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface MediaAssetRow {
  id: string;
  workspace_id: string;
  content_id: string | null;
  type: string;
  provider: string;
  storage_path: string;
  public_url: string | null;
  mime_type: string;
  width: number | null;
  height: number | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface PublicationRow {
  id: string;
  workspace_id: string;
  occurrence_id?: string | null;
  content_id: string | null;
  content_variant_id: string;
  platform: string | null;
  delivery_mode: string;
  status: string;
  scheduled_at: string | null;
  reminder_at: string | null;
  ready_at: string | null;
  published_at: string | null;
  user_published_at: string | null;
  cancelled_at: string | null;
  social_account_id: string | null;
  external_post_id: string | null;
  error_message: string | null;
  attempt_count: number;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  // Columns added by migration 0011_linkedin_production.sql. Optional in the
  // type because the migration is applied manually and may not be present in
  // a given environment — see `hasOperationIdColumn`.
  operation_id?: string | null;
  timezone?: string | null;
  started_at?: string | null;
  next_retry_at?: string | null;
  last_error_code?: string | null;
  last_error_message?: string | null;
  publish_latency_ms?: number | null;
  external_post_urn?: string | null;
  permalink?: string | null;
}

interface PersonaRow {
  id: string;
  workspace_id: string;
  name: string;
  bio: string | null;
  expertise: string[] | null;
  target_audience: string | null;
  tone: string;
  writing_style: string;
  system_prompt: string | null;
  rules: string[] | null;
  linkedin_profile_url?: string | null;
  created_at: string;
  updated_at: string;
}

interface WorkspaceInterestRow {
  id: string;
  workspace_id: string;
  keyword: string;
  source_type: string;
  created_at: string;
}

interface PersonaStoryRow {
  id: string;
  workspace_id: string;
  category: string;
  title: string;
  detail: string;
  metrics: string | null;
  tags: string[] | null;
  is_public: boolean | null;
  created_at: string;
  updated_at: string;
}

interface PersonaVoiceProfileRow {
  workspace_id: string;
  profile: IPersonaVoiceProfile["profile"];
  source_example_ids: string[];
  version: 1;
  generated_at: string;
  updated_at: string;
}

interface PersonaVoiceExampleRow {
  id: string;
  workspace_id: string;
  original_text: string;
  topic: string;
  angle: string;
  category: string;
  approval_status: "pending" | "approved";
  source: "user_submitted";
  source_reference: string | null;
  approved_at: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

interface InAppNotificationRow {
  id: string;
  workspace_id: string;
  user_id: string | null;
  event_type: string;
  title: string;
  message: string;
  publication_id: string | null;
  content_id: string | null;
  action_url: string | null;
  is_read: boolean;
  read_at: string | null;
  idempotency_key: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

interface EmailDeliveryRow {
  idempotency_key: string;
  workspace_id: string | null;
  event_type: string;
  recipient_email: string;
  recipient_name: string | null;
  status: string;
  attempts: number;
  last_error: string | null;
  provider_message_id: string | null;
  next_retry_at: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

function mapEmailDelivery(r: EmailDeliveryRow): EmailDeliveryRecord {
  return {
    idempotencyKey: r.idempotency_key,
    event: r.event_type as NotificationEvent,
    workspaceId: r.workspace_id ?? undefined,
    recipientEmail: r.recipient_email,
    recipientName: r.recipient_name ?? undefined,
    payload: r.payload ?? {},
    status: r.status as EmailDeliveryState,
    attempts: r.attempts ?? 0,
    lastError: r.last_error ?? undefined,
    providerMessageId: r.provider_message_id ?? undefined,
    nextRetryAt: toDate(r.next_retry_at),
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapInAppNotification(r: InAppNotificationRow): IInAppNotification {
  return {
    _id: r.id,
    id: r.id,
    workspaceId: r.workspace_id,
    userId: r.user_id ?? undefined,
    eventType: r.event_type as any,
    title: r.title,
    message: r.message,
    publicationId: r.publication_id ?? undefined,
    contentId: r.content_id ?? undefined,
    actionUrl: r.action_url ?? undefined,
    isRead: r.is_read,
    readAt: toDate(r.read_at),
    idempotencyKey: r.idempotency_key ?? undefined,
    metadata: r.metadata ?? {},
    createdAt: toDate(r.created_at),
    updatedAt: toDate(r.updated_at),
  };
}

/* ------------------------------- mappers ---------------------------------- */
function mapProfile(r: ProfileRow): IUser {
  return {
    _id: r.id,
    email: r.email,
    name: r.name ?? undefined,
    avatarUrl: r.avatar_url ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}
function mapWorkspace(r: WorkspaceRow): IWorkspace {
  return {
    _id: r.id,
    name: r.name,
    slug: r.slug,
    ownerId: r.owner_id,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}
function mapMember(r: MemberRow): IMembership {
  return {
    _id: r.id,
    userId: r.user_id,
    workspaceId: r.workspace_id,
    role: r.role,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}
function mapTopic(r: TopicRow): ITopic {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    title: r.title,
    url: r.url,
    urlHash: r.url_hash,
    titleHash: r.title_hash,
    source: r.source as TopicSource,
    snippet: r.snippet ?? undefined,
    discoveredAt: new Date(r.discovered_at),
    status: r.status as TopicStatus,
    editorialScore: r.editorial_score ?? undefined,
    scoreBreakdown: r.score_breakdown ?? undefined,
    rejectionReason: r.rejection_reason ?? undefined,
    acceptanceReason: r.acceptance_reason ?? undefined,
    publishedAt: toDate(r.published_at),
    trendEvidence: r.trend_evidence ?? undefined,
    generationClaimToken: r.generation_claim_token ?? null,
    generationClaimedAt: toDate(r.generation_claimed_at) ?? null,
    generationClaimExpiresAt: toDate(r.generation_claim_expires_at) ?? null,
  };
}
function mapTrendingBatch(r: TrendingBatchRow): ITrendingBatch {
  return {
    _id: r.id,
    batchDate: r.batch_date,
    interestFingerprint: r.interest_fingerprint,
    canonicalInterestIds: r.canonical_interest_ids ?? [],
    taxonomyVersion: r.taxonomy_version,
    discoveryLanguage: r.discovery_language,
    discoveryRegion: r.discovery_region,
    status: r.status as ITrendingBatch["status"],
    candidates: r.candidates ?? [],
    sourceEvidence: r.source_evidence ?? {
      fetchedAt: r.created_at,
      sources: [],
      rawItemCount: 0,
      dedupedItemCount: 0,
    },
    llmRankingCalls: r.llm_ranking_calls ?? 0,
    attemptCount: r.attempt_count ?? 0,
    maxAttempts: r.max_attempts ?? 3,
    lastError: r.last_error ?? undefined,
    nextAttemptAt: toDate(r.next_attempt_at),
    lockedAt: toDate(r.locked_at),
    lockedBy: r.locked_by ?? undefined,
    leaseExpiresAt: toDate(r.lease_expires_at),
    startedAt: toDate(r.started_at),
    completedAt: toDate(r.completed_at),
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}
function mapPost(r: PostRow): IPost {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    topicId: r.topic_id ?? "",
    title: r.title,
    content: r.content,
    summary: r.summary,
    whySelected: r.why_selected,
    whyNow: r.why_now,
    sources: r.sources ?? [],
    editorialScore: r.editorial_score,
    scoreBreakdown: r.score_breakdown,
    persona: r.persona,
    keyTakeaways: r.key_takeaways ?? [],
    publishedAt: new Date(r.published_at),
    generation: r.generation_provenance ?? undefined,
  };
}
function mapActivity(r: ActivityRow): IActivity {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    timestamp: new Date(r.event_at),
    event: r.event as IActivity["event"],
    topicTitle: r.topic_title ?? undefined,
    topicUrl: r.topic_url ?? undefined,
    score: r.score ?? undefined,
    reason: r.reason ?? undefined,
    postId: r.post_id ?? undefined,
    metadata: r.metadata ?? undefined,
  };
}
function mapAgentState(r: AgentStateRow): IAgentState {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    agentName: r.agent_name,
    isProcessing: r.is_processing,
    automationMode: (r.automation_mode as AutomationMode) || "autonomous",
    automationIntervalMinutes: r.automation_interval_minutes ?? 30,
    dailyDiscoveryEnabled: r.daily_discovery_enabled ?? true,
    dailyDiscoveryTime: r.daily_discovery_time ?? "00:00",
    autoPublishEnabled: r.auto_publish_enabled ?? false,
    publishingConsent: r.publishing_consent ?? false,
    allowRejectedIdeas: r.allow_rejected_ideas ?? false,
    postingTime: r.posting_time ?? "09:00",
    postingTimes: Array.isArray(r.posting_times) ? r.posting_times : undefined,
    writingPreferences: r.writing_preferences
      ? normalizeWritingPreferences(r.writing_preferences)
      : undefined,
    aiProviderBlocked: r.ai_provider_blocked ?? false,
    aiProviderBlockReason: r.ai_provider_block_reason ?? undefined,
    aiProviderBlockUntil: toDate(r.ai_provider_block_until),
    timezone: r.timezone ?? "Asia/Kolkata",
    postingFrequency: (r.posting_frequency as import("@/lib/types").PostingFrequency) ?? "daily",
    lastRunAt: toDate(r.last_run_at),
    lastDiscoveryAt: toDate(r.last_discovery_at),
    lastPublicationAt: toDate(r.last_publication_at),
    nextAutomationRunAt: toDate(r.next_automation_run_at),
    nextPreparationAt: toDate(r.next_preparation_at),
    preparationRevision: r.preparation_revision ?? 0,
    nextPreparationRevision: r.next_preparation_revision ?? undefined,
    nextPreparationComputedAt: toDate(r.next_preparation_computed_at),
    topicsDiscovered: r.topics_discovered,
    topicsRejected: r.topics_rejected,
    topicsQueued: r.topics_queued,
    postsPublished: r.posts_published,
    duplicatesAvoided: r.duplicates_avoided,
    updatedAt: new Date(r.updated_at),
  };
}

function mapAutomationJob(r: AutomationJobRow): IAutomationJob {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    jobType: r.job_type as JobType,
    status: r.status as JobStatus,
    publicationId: r.publication_id ?? undefined,
    runAt: new Date(r.run_at),
    attempts: r.attempts,
    maxAttempts: r.max_attempts,
    lockedAt: toDate(r.locked_at),
    lockedBy: r.locked_by ?? undefined,
    claimToken: (r as unknown as { claim_token?: string | null }).claim_token ?? undefined,
    leaseVersion: (r as unknown as { lease_version?: number | null }).lease_version ?? 0,
    startedAt: toDate(r.started_at),
    completedAt: toDate(r.completed_at),
    failedAt: toDate(r.failed_at),
    lastError: r.last_error ?? undefined,
    payload: r.payload ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapContentIdea(r: ContentIdeaRow): IContentIdea {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    title: r.title,
    description: r.description ?? undefined,
    sourceType: r.source_type as ContentSourceType,
    sourceTopicId: r.source_topic_id ?? undefined,
    createdBy: r.created_by ?? undefined,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapContent(r: ContentRow): IContent {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    occurrenceId: r.occurrence_id ?? undefined,
    ideaId: r.idea_id ?? undefined,
    title: r.title ?? undefined,
    canonicalText: r.canonical_text ?? undefined,
    status: r.status as ContentStatus,
    createdBy: r.created_by ?? undefined,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapContentVariant(r: ContentVariantRow): IContentVariant {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    contentId: r.content_id,
    platform: r.platform as SocialPlatform,
    format: r.format as ContentFormat,
    title: r.title ?? undefined,
    text: r.text,
    characterCount: r.character_count,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapMediaAsset(r: MediaAssetRow): IMediaAsset {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    contentId: r.content_id ?? undefined,
    type: r.type as MediaType,
    provider: r.provider as MediaProvider,
    storagePath: r.storage_path,
    publicUrl: r.public_url ?? undefined,
    mimeType: r.mime_type,
    width: r.width ?? undefined,
    height: r.height ?? undefined,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapPublication(r: PublicationRow): IPublication {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    occurrenceId: r.occurrence_id ?? undefined,
    contentId: r.content_id ?? undefined,
    contentVariantId: r.content_variant_id,
    platform: (r.platform as SocialPlatform) ?? undefined,
    status: r.status as PublicationStatus,
    deliveryMode: (r.delivery_mode as any) ?? "assisted",
    scheduledAt: toDate(r.scheduled_at),
    reminderAt: toDate(r.reminder_at),
    readyAt: toDate(r.ready_at),
    publishedAt: toDate(r.published_at),
    userPublishedAt: toDate(r.user_published_at),
    cancelledAt: toDate(r.cancelled_at),
    socialAccountId: r.social_account_id ?? undefined,
    externalPostId: r.external_post_id ?? undefined,
    externalUrl: (r as any).external_url ?? undefined,
    errorMessage: r.error_message ?? undefined,
    attemptCount: r.attempt_count,
    // Fall back to the JSONB copy when the dedicated column is absent
    // (migration 0011 not yet applied), so behaviour is identical either way.
    timezone: r.timezone ?? (r.metadata?.timezone as string | undefined) ?? undefined,
    metadata: r.metadata ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapPersona(r: PersonaRow): IPersona {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    name: r.name,
    bio: r.bio ?? undefined,
    expertise: r.expertise ?? [],
    targetAudience: r.target_audience ?? undefined,
    tone: r.tone,
    writingStyle: r.writing_style,
    systemPrompt: r.system_prompt ?? undefined,
    rules: r.rules ?? [],
    linkedinProfileUrl: r.linkedin_profile_url ?? (r as any).linkedinProfileUrl ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapWorkspaceInterest(r: WorkspaceInterestRow): IWorkspaceInterest {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    keyword: r.keyword,
    sourceType: r.source_type,
    createdAt: new Date(r.created_at),
  };
}

function mapPersonaStory(r: PersonaStoryRow): IPersonaStory {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    category: r.category as IPersonaStory["category"],
    title: r.title,
    detail: r.detail,
    metrics: r.metrics ?? undefined,
    tags: r.tags ?? [],
    isPublic: r.is_public ?? false,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapPersonaVoiceProfile(r: PersonaVoiceProfileRow): IPersonaVoiceProfile {
  return {
    workspaceId: r.workspace_id,
    profile: r.profile,
    sourceExampleIds: r.source_example_ids ?? [],
    version: 1,
    generatedAt: new Date(r.generated_at),
    updatedAt: new Date(r.updated_at),
  };
}

function mapPersonaVoiceExample(r: PersonaVoiceExampleRow): IPersonaVoiceExample {
  return {
    _id: r.id,
    workspaceId: r.workspace_id,
    originalText: r.original_text,
    topic: r.topic,
    angle: r.angle,
    category: r.category,
    approvalStatus: r.approval_status,
    source: r.source,
    sourceReference: r.source_reference ?? undefined,
    approvedAt: r.approved_at ? new Date(r.approved_at) : undefined,
    approvedBy: r.approved_by ?? undefined,
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
  };
}

function failVoiceProfile(context: string, error: { message: string; code?: string } | null): never {
  if (error?.code === "42P01" || error?.code === "PGRST205") {
    throw new VoiceProfileSchemaUnavailableError();
  }
  return fail(context, error);
}


function fail(context: string, error: { message: string } | null): never {
  throw new Error(`[supabase] ${context}: ${error?.message ?? "unknown error"}`);
}

/**
 * Supabase (PostgreSQL) storage backend — the authoritative application data
 * layer. It preserves the existing StorageBackend business interface while
 * translating the camelCase domain model to snake_case columns. Every method
 * is explicitly workspace-scoped in application code, in addition to the RLS
 * enforced by Postgres.
 *
 * The client injected here is normally the privileged (service-role) client,
 * used for server-side business logic and background jobs that always pass an
 * explicit workspace_id.
 */
export class SupabaseBackend implements StorageBackend {
  constructor(private readonly client: SupabaseClient) {}

  /**
   * Cached result of "does `publications` have the columns migration 0011
   * adds?". `null` = not yet probed.
   *
   * WHY THIS EXISTS: migration 0011 creates `operation_id` and
   * `publications_workspace_operation_unique`, but the application never wrote
   * `operation_id` — everything went to the `metadata` JSONB. A unique index
   * over a column that is NULL on every row is filtered out by its own
   * `WHERE operation_id is not null` predicate, so it enforced nothing and
   * duplicate prevention rested entirely on an in-process check.
   *
   * 0011 is applied MANUALLY (agents must never run migrations), so the
   * column may or may not exist. Rather than assume, probe once and degrade
   * to the JSONB copy when absent — identical behaviour, no crash.
   */
  private hasOperationIdColumn: boolean | null = null;
  /**
   * Migration 0017 adds `topics.trend_evidence` and
   * `posts.generation_provenance`. The app must keep working before the
   * migration is applied, so writes are conditioned on a one-time probe and
   * reads tolerate the column being absent. This mirrors
   * `supportsOperationIdColumn`.
   */
  private hasTrendEvidenceColumn: boolean | null = null;
  private hasGenerationProvenanceColumn: boolean | null = null;

  private async hasColumn(table: string, column: string): Promise<boolean> {
    try {
      const { error } = await this.client
        .from(table)
        .select(column)
        .limit(1);
      return !error;
    } catch {
      return false;
    }
  }

  private async supportsTrendEvidenceColumn(): Promise<boolean> {
    if (this.hasTrendEvidenceColumn !== null) return this.hasTrendEvidenceColumn;
    this.hasTrendEvidenceColumn = await this.hasColumn("topics", "trend_evidence");
    return this.hasTrendEvidenceColumn;
  }

  private async supportsGenerationProvenanceColumn(): Promise<boolean> {
    if (this.hasGenerationProvenanceColumn !== null) {
      return this.hasGenerationProvenanceColumn;
    }
    this.hasGenerationProvenanceColumn = await this.hasColumn(
      "posts",
      "generation_provenance",
    );
    return this.hasGenerationProvenanceColumn;
  }

  private async supportsOperationColumns(): Promise<boolean> {
    if (this.hasOperationIdColumn !== null) return this.hasOperationIdColumn;
    try {
      const { data, error } = await this.client
        .from("publications")
        .select("operation_id")
        .limit(1);
      // A missing column surfaces as an error, not as an empty result.
      this.hasOperationIdColumn = !error;
    } catch {
      this.hasOperationIdColumn = false;
    }
    return this.hasOperationIdColumn;
  }

  async init(): Promise<void> {
    // Connection is stateless (HTTP/PostgREST). Nothing to initialize.
  }

  kind(): "supabase" | "memory" {
    return "supabase";
  }

  /* ------------------------------- users -------------------------------- */
  async createUser(user: CreateUserInput): Promise<IUser> {
    const payload: Record<string, unknown> = {
      email: user.email.toLowerCase(),
      name: user.name ?? null,
      avatar_url: user.avatarUrl ?? null,
    };
    if (user._id) payload.id = user._id;
    const { data, error } = await this.client
      .from("profiles")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createUser", error);
    return mapProfile(data as ProfileRow);
  }

  async getUserById(id: string): Promise<IUser | null> {
    const { data, error } = await this.client
      .from("profiles")
      .select()
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getUserById", error);
    return data ? mapProfile(data as ProfileRow) : null;
  }

  async getUserByEmail(email: string): Promise<IUser | null> {
    const { data, error } = await this.client
      .from("profiles")
      .select()
      .ilike("email", email.toLowerCase())
      .maybeSingle();
    if (error) fail("getUserByEmail", error);
    return data ? mapProfile(data as ProfileRow) : null;
  }

  /* ----------------------------- workspaces ----------------------------- */
  async createWorkspace(
    workspace: Omit<IWorkspace, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IWorkspace> {
    const { data, error } = await this.client
      .from("workspaces")
      .insert({
        name: workspace.name,
        slug: workspace.slug.toLowerCase(),
        owner_id: workspace.ownerId,
      })
      .select()
      .single();
    if (error || !data) fail("createWorkspace", error);
    return mapWorkspace(data as WorkspaceRow);
  }

  async getWorkspaceById(id: string): Promise<IWorkspace | null> {
    const { data, error } = await this.client
      .from("workspaces")
      .select()
      .eq("id", id)
      .maybeSingle();
    if (error) fail("getWorkspaceById", error);
    return data ? mapWorkspace(data as WorkspaceRow) : null;
  }

  async getWorkspaceBySlug(slug: string): Promise<IWorkspace | null> {
    const { data, error } = await this.client
      .from("workspaces")
      .select()
      .eq("slug", slug.toLowerCase())
      .maybeSingle();
    if (error) fail("getWorkspaceBySlug", error);
    return data ? mapWorkspace(data as WorkspaceRow) : null;
  }

  async listWorkspaces(): Promise<IWorkspace[]> {
    const { data, error } = await this.client
      .from("workspaces")
      .select()
      .order("created_at", { ascending: true });
    if (error) fail("listWorkspaces", error);
    return (data as WorkspaceRow[]).map(mapWorkspace);
  }

  /* ----------------------------- memberships ---------------------------- */
  async createMembership(
    membership: Omit<IMembership, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IMembership> {
    const { data, error } = await this.client
      .from("workspace_members")
      .insert({
        workspace_id: membership.workspaceId,
        user_id: membership.userId,
        role: membership.role,
      })
      .select()
      .single();
    if (error || !data) fail("createMembership", error);
    return mapMember(data as MemberRow);
  }

  async getMembership(
    userId: string,
    workspaceId: string,
  ): Promise<IMembership | null> {
    const { data, error } = await this.client
      .from("workspace_members")
      .select()
      .eq("user_id", userId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (error) fail("getMembership", error);
    return data ? mapMember(data as MemberRow) : null;
  }

  async listMembershipsForUser(userId: string): Promise<IMembership[]> {
    const { data, error } = await this.client
      .from("workspace_members")
      .select()
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) fail("listMembershipsForUser", error);
    return (data as MemberRow[]).map(mapMember);
  }

  /* ------------------------------- topics ------------------------------- */
  async getTopics(workspaceId: string, opts?: {
    limit?: number;
    status?: TopicStatus;
    since?: Date;
  }): Promise<ITopic[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("topics")
      .select()
      .eq("workspace_id", scoped)
      .order("discovered_at", { ascending: false });
    if (opts?.status) query = query.eq("status", opts.status);
    if (opts?.since) query = query.gte("discovered_at", opts.since.toISOString());
    if (opts?.limit) query = query.limit(opts.limit);
    const { data, error } = await query;
    if (error) fail("getTopics", error);
    return (data as TopicRow[]).map(mapTopic);
  }

  async getTopicByHash(
    workspaceId: string,
    urlHash: string,
    titleHash: string,
  ): Promise<ITopic | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("topics")
      .select()
      .eq("workspace_id", scoped)
      .or(`url_hash.eq.${urlHash},title_hash.eq.${titleHash}`)
      .limit(1)
      .maybeSingle();
    if (error) fail("getTopicByHash", error);
    return data ? mapTopic(data as TopicRow) : null;
  }

  async getTopicsSince(workspaceId: string, since: Date): Promise<ITopic[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("topics")
      .select()
      .eq("workspace_id", scoped)
      .gte("discovered_at", since.toISOString());
    if (error) fail("getTopicsSince", error);
    return (data as TopicRow[]).map(mapTopic);
  }

  private topicToRow(
    topic: ITopic,
    workspaceId: string,
    includeTrendEvidence: boolean,
  ): Record<string, unknown> {
    const row: Record<string, unknown> = {
      workspace_id: workspaceId,
      title: topic.title,
      url: topic.url,
      url_hash: topic.urlHash,
      title_hash: topic.titleHash,
      source: topic.source,
      snippet: topic.snippet ?? null,
      discovered_at: new Date(topic.discoveredAt).toISOString(),
      status: topic.status,
      editorial_score: topic.editorialScore ?? null,
      score_breakdown: topic.scoreBreakdown ?? null,
      rejection_reason: topic.rejectionReason ?? null,
      acceptance_reason: topic.acceptanceReason ?? null,
      published_at: topic.publishedAt
        ? new Date(topic.publishedAt).toISOString()
        : null,
    };
    // Omitted entirely (not written as null) until migration 0017 is applied,
    // so a pre-migration database keeps working.
    if (includeTrendEvidence && topic.trendEvidence !== undefined) {
      row.trend_evidence = topic.trendEvidence;
    }
    // Generation claim fields (0039) are NEVER written by ordinary topic
    // saves: only the claim/release/verify RPCs may modify them. Omitting
    // preserves any claim held by another writer (a re-saved mapped topic
    // carries explicit nulls and must not clear a live claim).
    return row;
  }

  async saveTopic(workspaceId: string, topic: ITopic): Promise<ITopic> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, topic.workspaceId);
    const row = this.topicToRow(
      topic,
      scoped,
      await this.supportsTrendEvidenceColumn(),
    );

    if (topic._id) {
      const { data, error } = await this.client
        .from("topics")
        .update(row)
        .eq("id", topic._id)
        .eq("workspace_id", scoped)
        .select()
        .maybeSingle();
      if (error) fail("saveTopic(update)", error);
      if (data) return mapTopic(data as TopicRow);
    }

    const insertRow = topic._id ? { id: topic._id, ...row } : row;
    const { data, error } = await this.client
      .from("topics")
      .insert(insertRow)
      .select()
      .single();
    if (data) return mapTopic(data as TopicRow);
    // Migration 0035 makes (workspace_id, url_hash) unique. A 23505 here
    // means a concurrent cycle won the insert race for the same canonical
    // URL: reuse the winning row idempotently instead of failing, so both
    // callers observe the same topic. (Pre-0035 databases never raise
    // 23505 on this path, so this is a no-op there.)
    if (error?.code === "23505" && topic.urlHash) {
      const { data: existing } = await this.client
        .from("topics")
        .select()
        .eq("workspace_id", scoped)
        .eq("url_hash", topic.urlHash)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (existing) return mapTopic(existing as TopicRow);
    }
    fail("saveTopic(insert)", error);
  }

  async getTopicById(workspaceId: string, topicId: string): Promise<ITopic | null> {
    const scoped = requireWorkspaceId(workspaceId);
    if (!isUuid(topicId)) return null;
    const { data, error } = await this.client
      .from("topics")
      .select()
      .eq("workspace_id", scoped)
      .eq("id", topicId)
      .maybeSingle();
    if (error) fail("getTopicById", error);
    return data ? mapTopic(data as TopicRow) : null;
  }

  async updateTopic(
    workspaceId: string,
    id: string,
    update: Omit<Partial<ITopic>, "workspaceId">,
  ): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    if ("workspaceId" in update && update.workspaceId !== undefined) {
      throw new Error("A topic workspaceId cannot be changed through an update.");
    }
    const row: Record<string, unknown> = {};
    if (update.title !== undefined) row.title = update.title;
    if (update.url !== undefined) row.url = update.url;
    if (update.urlHash !== undefined) row.url_hash = update.urlHash;
    if (update.titleHash !== undefined) row.title_hash = update.titleHash;
    if (update.source !== undefined) row.source = update.source;
    if (update.snippet !== undefined) row.snippet = update.snippet;
    if (update.discoveredAt !== undefined)
      row.discovered_at = new Date(update.discoveredAt).toISOString();
    if (update.status !== undefined) row.status = update.status;
    if (update.editorialScore !== undefined)
      row.editorial_score = update.editorialScore;
    if (update.scoreBreakdown !== undefined)
      row.score_breakdown = update.scoreBreakdown;
    if (update.rejectionReason !== undefined)
      row.rejection_reason = update.rejectionReason;
    if (update.acceptanceReason !== undefined)
      row.acceptance_reason = update.acceptanceReason;
    if (update.publishedAt !== undefined)
      row.published_at = update.publishedAt
        ? new Date(update.publishedAt).toISOString()
        : null;
    if (
      update.trendEvidence !== undefined &&
      (await this.supportsTrendEvidenceColumn())
    ) {
      row.trend_evidence = update.trendEvidence;
    }
    // generationClaim* keys are deliberately ignored here: ordinary topic
    // updates must never overwrite claim ownership (RPCs only).
    if (Object.keys(row).length === 0) return;

    const { error } = await this.client
      .from("topics")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped);
    if (error) fail("updateTopic", error);
  }

  async claimTopicForAutonomousGeneration(workspaceId: string, topicId: string, claimToken: string, leaseSeconds?: number): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client.rpc("claim_topic_for_autonomous_generation", {
      p_workspace_id: scoped,
      p_topic_id: topicId,
      p_claim_token: claimToken,
      p_lease_seconds: leaseSeconds ?? 300,
    });
    if (error) fail("claimTopicForAutonomousGeneration", error);
    return data === true;
  }

  async releaseTopicGenerationClaim(workspaceId: string, topicId: string, claimToken: string): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client.rpc("release_topic_generation_claim", {
      p_workspace_id: scoped,
      p_topic_id: topicId,
      p_claim_token: claimToken,
    });
    if (error) fail("releaseTopicGenerationClaim", error);
    return data === true;
  }

  async verifyTopicGenerationClaim(workspaceId: string, topicId: string, claimToken: string, leaseSeconds?: number): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client.rpc("verify_topic_generation_claim", {
      p_workspace_id: scoped,
      p_topic_id: topicId,
      p_claim_token: claimToken,
      p_lease_seconds: leaseSeconds ?? 300,
    });
    if (error) fail("verifyTopicGenerationClaim", error);
    return data === true;
  }

  /* ------------------------------- posts -------------------------------- */
  async getPosts(workspaceId: string, limit?: number): Promise<IPost[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("posts")
      .select()
      .eq("workspace_id", scoped)
      .order("published_at", { ascending: false });
    if (limit) query = query.limit(limit);
    const { data, error } = await query;
    if (error) fail("getPosts", error);
    return (data as PostRow[]).map(mapPost);
  }

  async savePost(workspaceId: string, post: IPost): Promise<IPost> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, post.workspaceId);
    const row: Record<string, unknown> = {
      workspace_id: scoped,
      topic_id: post.topicId || null,
      title: post.title,
      content: post.content,
      summary: post.summary,
      why_selected: post.whySelected ?? (post as unknown as Record<string, unknown>).why_selected ?? "",
      why_now: post.whyNow ?? (post as unknown as Record<string, unknown>).why_now ?? "",
      sources: post.sources ?? [],
      editorial_score: post.editorialScore ?? (post as unknown as Record<string, unknown>).editorial_score ?? 0,
      score_breakdown: post.scoreBreakdown ?? (post as unknown as Record<string, unknown>).score_breakdown ?? null,
      persona: post.persona ?? "Byte",
      key_takeaways: post.keyTakeaways ?? (post as unknown as Record<string, unknown>).key_takeaways ?? [],
      published_at: new Date(post.publishedAt ?? Date.now()).toISOString(),
    };
    if (
      post.generation !== undefined &&
      (await this.supportsGenerationProvenanceColumn())
    ) {
      row.generation_provenance = post.generation;
    }
    if (post._id) row.id = post._id;
    const { data, error } = await this.client
      .from("posts")
      .insert(row)
      .select()
      .single();
    if (error || !data) fail("savePost", error);
    return mapPost(data as PostRow);
  }

  /* ----------------------------- activities ----------------------------- */
  async getActivities(workspaceId: string, limit?: number): Promise<IActivity[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("activities")
      .select()
      .eq("workspace_id", scoped)
      .order("event_at", { ascending: false });
    if (limit) query = query.limit(limit);
    const { data, error } = await query;
    if (error) fail("getActivities", error);
    return (data as ActivityRow[]).map(mapActivity);
  }

  async saveActivity(workspaceId: string, activity: IActivity): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, activity.workspaceId);
    const { error } = await this.client.from("activities").insert({
      workspace_id: scoped,
      event_at: new Date(activity.timestamp).toISOString(),
      event: activity.event,
      topic_title: activity.topicTitle ?? null,
      topic_url: activity.topicUrl ?? null,
      score: activity.score ?? null,
      reason: activity.reason ?? null,
      post_id: activity.postId ?? null,
      metadata: activity.metadata ?? null,
    });
    if (error) fail("saveActivity", error);
  }

  private async hydrateFallbackPreferences(
    workspaceId: string,
    state: IAgentState,
    rawRow?: AgentStateRow,
  ): Promise<IAgentState> {
    // When migration 0022 and daily_discovery_time are already applied, native columns are present on agent_state.
    if (
      rawRow &&
      typeof rawRow.auto_publish_enabled === "boolean" &&
      rawRow.daily_discovery_time !== undefined
    ) {
      return state;
    }
    const { data: ev, error: evErr } = await this.client
      .from("activities")
      .select("metadata")
      .eq("workspace_id", workspaceId)
      .eq("event", "autopilot_preferences_updated")
      .order("event_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (evErr) {
      return state;
    }
    const meta = (ev?.metadata ?? null) as Record<string, unknown> | null;
    if (!meta) return state;
    return {
      ...state,
      ...(typeof meta.dailyDiscoveryEnabled === "boolean"
        ? { dailyDiscoveryEnabled: meta.dailyDiscoveryEnabled }
        : {}),
      ...(typeof meta.dailyDiscoveryTime === "string"
        ? { dailyDiscoveryTime: meta.dailyDiscoveryTime }
        : {}),
      ...(typeof meta.autoPublishEnabled === "boolean"
        ? { autoPublishEnabled: meta.autoPublishEnabled }
        : {}),
      ...(typeof meta.publishingConsent === "boolean"
        ? { publishingConsent: meta.publishingConsent }
        : {}),
      ...(typeof meta.allowRejectedIdeas === "boolean"
        ? { allowRejectedIdeas: meta.allowRejectedIdeas }
        : {}),
      ...(typeof meta.postingTime === "string" ? { postingTime: meta.postingTime } : {}),
      ...(typeof meta.timezone === "string" ? { timezone: meta.timezone } : {}),
      ...(typeof meta.postingFrequency === "string"
        ? { postingFrequency: meta.postingFrequency as import("@/lib/types").PostingFrequency }
        : {}),
    };
  }

  /* ---------------------------- agent state ----------------------------- */
  async getAgentState(workspaceId: string): Promise<IAgentState> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("agent_state")
      .select()
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getAgentState", error);
    if (data) {
      const row = data as AgentStateRow;
      return this.hydrateFallbackPreferences(scoped, mapAgentState(row), row);
    }

    const { data: created, error: insErr } = await this.client
      .from("agent_state")
      .insert({ workspace_id: scoped, agent_name: "Byte" })
      .select()
      .single();
    if (insErr || !created) {
      // Another concurrent caller may have created it; re-read.
      const { data: reread } = await this.client
        .from("agent_state")
        .select()
        .eq("workspace_id", scoped)
        .maybeSingle();
      if (reread) return mapAgentState(reread as AgentStateRow);
      fail("getAgentState(create)", insErr);
    }
    return mapAgentState(created as AgentStateRow);
  }

  async listScheduleSlots(workspaceId: string): Promise<import("@/lib/types").IScheduleSlot[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("publishing_schedule_slots")
      .select()
      .eq("workspace_id", scoped);
    if (error) fail("listScheduleSlots", error);
    return (data ?? []).map((r: any) => ({
      _id: r.id,
      workspaceId: r.workspace_id,
      localTime: r.local_time,
      enabled: r.enabled ?? true,
      frequency: r.frequency ?? "daily",
      preparationLeadMinutes: r.preparation_lead_minutes ?? 30,
      revision: r.revision ?? 1,
    }));
  }

  async ensureScheduleSlots(workspaceId: string, times: string[]): Promise<IScheduleSlot[]> {
    const scoped = requireWorkspaceId(workspaceId);
    for (const t of times) {
      const { error } = await this.client
        .from("publishing_schedule_slots")
        .upsert({ workspace_id: scoped, local_time: t, enabled: true, preparation_lead_minutes: 30 }, { onConflict: "workspace_id,local_time" });
      if (error) fail("ensureScheduleSlots", error);
    }
    return this.listScheduleSlots(scoped);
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
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client.rpc("sync_publishing_schedule_slots", {
      p_workspace_id: scoped,
      p_local_times: opts.times,
      p_frequency: opts.frequency,
      p_enabled: opts.enabled,
      p_preparation_lead_minutes: opts.preparationLeadMinutes ?? 30,
    });
    if (error) fail("syncScheduleSlots", error);
    return (data ?? []).map((r: any) => ({
      _id: r.id,
      workspaceId: r.workspace_id,
      localTime: r.local_time,
      enabled: r.enabled ?? true,
      frequency: r.frequency ?? "daily",
      preparationLeadMinutes: r.preparation_lead_minutes ?? 30,
      revision: r.revision ?? 1,
    }));
  }

  async updateAgentState(
    workspaceId: string,
    update: Partial<IAgentState>,
  ): Promise<IAgentState> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = await this.getAgentState(scoped); // ensure the row exists

    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };

    // Phase 2.2: transactional invalidation. If a scheduling-relevant field
    // changes (and this is not an explicit nextPreparationAt write from the
    // sweep), invalidate next_preparation_at and bump the revision so stale
    // future timestamps can never suppress due work.
    const schedulingRelevant =
      update.automationMode !== undefined ||
      update.autoPublishEnabled !== undefined ||
      update.publishingConsent !== undefined ||
      update.aiProviderBlocked !== undefined ||
      update.aiProviderBlockReason !== undefined ||
      update.aiProviderBlockUntil !== undefined ||
      update.timezone !== undefined ||
      update.postingTime !== undefined ||
      update.postingTimes !== undefined ||
      update.postingFrequency !== undefined ||
      update.allowRejectedIdeas !== undefined;
    const isSweepWrite = "nextPreparationAt" in update;

    if (schedulingRelevant && !isSweepWrite) {
      // Invalidation handled by sociq_invalidate_preparation RPC after update.
      // (Revision increment + next_preparation_at = NULL, atomic.)
    }

    if (update.agentName !== undefined) row.agent_name = update.agentName;
    if (update.isProcessing !== undefined) row.is_processing = update.isProcessing;
    if (update.lastRunAt !== undefined)
      row.last_run_at = update.lastRunAt ? new Date(update.lastRunAt).toISOString() : null;
    if (update.lastDiscoveryAt !== undefined)
      row.last_discovery_at = update.lastDiscoveryAt
        ? new Date(update.lastDiscoveryAt).toISOString()
        : null;
    if (update.lastPublicationAt !== undefined)
      row.last_publication_at = update.lastPublicationAt
        ? new Date(update.lastPublicationAt).toISOString()
        : null;
    if (update.topicsDiscovered !== undefined)
      row.topics_discovered = update.topicsDiscovered;
    if (update.topicsRejected !== undefined)
      row.topics_rejected = update.topicsRejected;
    if (update.topicsQueued !== undefined) row.topics_queued = update.topicsQueued;
    if (update.postsPublished !== undefined)
      row.posts_published = update.postsPublished;
    if (update.duplicatesAvoided !== undefined)
      row.duplicates_avoided = update.duplicatesAvoided;
    if ("nextAutomationRunAt" in update)
      row.next_automation_run_at = update.nextAutomationRunAt
        ? new Date(update.nextAutomationRunAt).toISOString()
        : null;
    if ("nextPreparationAt" in update)
      row.next_preparation_at = update.nextPreparationAt
        ? new Date(update.nextPreparationAt).toISOString()
        : null;
    if ("preparationRevision" in update)
      row.preparation_revision = update.preparationRevision ?? 0;
    if ("nextPreparationRevision" in update)
      row.next_preparation_revision = update.nextPreparationRevision ?? null;
    if ("aiProviderBlocked" in update)
      row.ai_provider_blocked = update.aiProviderBlocked ?? false;
    if ("aiProviderBlockReason" in update)
      row.ai_provider_block_reason = update.aiProviderBlockReason ?? null;
    if ("aiProviderBlockUntil" in update)
      row.ai_provider_block_until = update.aiProviderBlockUntil
        ? new Date(update.aiProviderBlockUntil).toISOString()
        : null;

    const { data, error } = await this.client
      .from("agent_state")
      .update(row)
      .eq("workspace_id", scoped)
      .select()
      .single();
    if (error || !data) fail("updateAgentState", error);

    // Phase 2.3: atomic invalidation for scheduling-relevant mutations.
    if (schedulingRelevant && !isSweepWrite) {
      try {
        await this.invalidatePreparation(scoped);
      } catch {
        // Best-effort; RPC reconciliation will recover.
      }
    }

    return mapAgentState(data as AgentStateRow);
  }

  async updateAgentStateScheduling(
    workspaceId: string,
    update: Partial<IAgentState>,
  ): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    await this.client.rpc("sociq_update_agent_state_scheduling", {
      p_workspace_id: scoped,
      p_automation_mode: update.automationMode ?? null,
      p_auto_publish_enabled: update.autoPublishEnabled ?? null,
      p_publishing_consent: update.publishingConsent ?? null,
      p_ai_provider_blocked: update.aiProviderBlocked ?? null,
      p_ai_provider_block_reason: update.aiProviderBlockReason ?? null,
      p_ai_provider_block_until: update.aiProviderBlockUntil ? new Date(update.aiProviderBlockUntil).toISOString() : null,
      p_timezone: update.timezone ?? null,
      p_posting_time: update.postingTime ?? null,
      p_posting_frequency: update.postingFrequency ?? null,
    });
  }

  async getQueueDiagnostics(): Promise<Record<string, unknown>> {
    const { data, error } = await this.client.rpc("sociq_queue_diagnostics");
    if (error) {
      console.warn("[getQueueDiagnostics] rpc failed:", error.message);
      return {};
    }
    return (data as Record<string, unknown>) || {};
  }

  async persistPreparationCAS(
    workspaceId: string,
    value: Date | null,
    expectedRevision: number,
  ): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client.rpc("sociq_persist_preparation", {
      p_workspace_id: scoped,
      p_value: value ? value.toISOString() : null,
      p_expected_revision: expectedRevision,
    });
    if (error) {
      console.warn("[persistPreparationCAS] rpc failed:", error.message);
      return false;
    }
    return data === true;
  }

  async invalidatePreparation(workspaceId: string): Promise<number> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client.rpc("sociq_invalidate_preparation", {
      p_workspace_id: scoped,
    });
    if (error) {
      console.warn("[invalidatePreparation] rpc failed:", error.message);
      return 0;
    }
    return typeof data === "number" ? data : 0;
  }

  async listDuePreparationWorkspaces(now: Date, limit: number): Promise<string[]> {
    const { data, error } = await this.client.rpc("sociq_due_preparation_workspaces", {
      p_now: now.toISOString(),
      p_limit: limit,
    });
    if (error) {
      console.warn("[listDuePreparationWorkspaces] rpc failed:", error.message);
      return [];
    }
    return (data || []).map((r: any) => r.workspace_id);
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

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      title: idea.title,
      description: idea.description ?? null,
      source_type: idea.sourceType,
      source_topic_id: idea.sourceTopicId ?? null,
      created_by: idea.createdBy ?? null,
      metadata: idea.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("content_ideas")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createContentIdea", error);
    return mapContentIdea(data as ContentIdeaRow);
  }

  async getContentIdeaById(
    workspaceId: string,
    id: string,
  ): Promise<IContentIdea | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("content_ideas")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getContentIdeaById", error);
    return data ? mapContentIdea(data as ContentIdeaRow) : null;
  }

  async listContentIdeas(
    workspaceId: string,
    opts?: { limit?: number; sourceTopicId?: string },
  ): Promise<IContentIdea[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("content_ideas")
      .select()
      .eq("workspace_id", scoped)
      .order("created_at", { ascending: false });

    if (opts?.sourceTopicId) query = query.eq("source_topic_id", opts.sourceTopicId);
    if (opts?.limit) query = query.limit(opts.limit);

    const { data, error } = await query;
    if (error) fail("listContentIdeas", error);
    return (data as ContentIdeaRow[]).map(mapContentIdea);
  }

  // Content (Canonical)
  async createContent(
    workspaceId: string,
    content: Omit<IContent, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContent> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, content.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      idea_id: content.ideaId ?? null,
      occurrence_id: (content as any).occurrenceId ?? null,
      title: content.title ?? null,
      canonical_text: content.canonicalText ?? null,
      status: content.status ?? "draft",
      created_by: content.createdBy ?? null,
      metadata: content.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("contents")
      .insert(payload)
      .select()
      .single();
    if (error) {
      if (error.code === "23505" && (content as any).occurrenceId) {
        const { data: existing } = await this.client
          .from("contents")
          .select()
          .eq("workspace_id", scoped)
          .eq("occurrence_id", (content as any).occurrenceId)
          .maybeSingle();
        if (existing) return mapContent(existing as ContentRow);
      }
      fail("createContent", error);
    }
    if (!data) fail("createContent", error);
    return mapContent(data as ContentRow);
  }

  async getContentById(workspaceId: string, id: string): Promise<IContent | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("contents")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getContentById", error);
    return data ? mapContent(data as ContentRow) : null;
  }

  async updateContent(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IContent>, "workspaceId">,
  ): Promise<IContent> {
    const scoped = requireWorkspaceId(workspaceId);
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (update.ideaId !== undefined) row.idea_id = update.ideaId;
    if (update.title !== undefined) row.title = update.title;
    if (update.canonicalText !== undefined) row.canonical_text = update.canonicalText;
    if (update.status !== undefined) row.status = update.status;
    if (update.metadata !== undefined) row.metadata = update.metadata;

    const { data, error } = await this.client
      .from("contents")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped)
      .select()
      .single();
    if (error || !data) fail("updateContent", error);
    return mapContent(data as ContentRow);
  }

  async listContents(
    workspaceId: string,
    opts?: { status?: ContentStatus; limit?: number },
  ): Promise<IContent[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("contents")
      .select()
      .eq("workspace_id", scoped)
      .order("created_at", { ascending: false });

    if (opts?.status) query = query.eq("status", opts.status);
    if (opts?.limit) query = query.limit(opts.limit);

    const { data, error } = await query;
    if (error) fail("listContents", error);
    return (data as ContentRow[]).map(mapContent);
  }

  // Content Variants (Platform-Specific)
  async createContentVariant(
    workspaceId: string,
    variant: Omit<IContentVariant, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IContentVariant> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, variant.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      content_id: variant.contentId,
      platform: variant.platform,
      format: variant.format ?? "generic",
      title: variant.title ?? null,
      text: variant.text,
      character_count: variant.characterCount ?? variant.text.length,
      metadata: variant.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("content_variants")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createContentVariant", error);
    return mapContentVariant(data as ContentVariantRow);
  }

  async getContentVariantById(
    workspaceId: string,
    id: string,
  ): Promise<IContentVariant | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("content_variants")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getContentVariantById", error);
    return data ? mapContentVariant(data as ContentVariantRow) : null;
  }

  async updateContentVariant(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IContentVariant>, "workspaceId" | "contentId">,
  ): Promise<IContentVariant> {
    const scoped = requireWorkspaceId(workspaceId);
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (update.platform !== undefined) row.platform = update.platform;
    if (update.format !== undefined) row.format = update.format;
    if (update.title !== undefined) row.title = update.title;
    if (update.text !== undefined) {
      row.text = update.text;
      row.character_count = update.characterCount ?? update.text.length;
    } else if (update.characterCount !== undefined) {
      row.character_count = update.characterCount;
    }
    if (update.metadata !== undefined) row.metadata = update.metadata;

    const { data, error } = await this.client
      .from("content_variants")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped)
      .select()
      .single();
    if (error || !data) fail("updateContentVariant", error);
    return mapContentVariant(data as ContentVariantRow);
  }

  async listContentVariantsByContent(
    workspaceId: string,
    contentId: string,
  ): Promise<IContentVariant[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("content_variants")
      .select()
      .eq("workspace_id", scoped)
      .eq("content_id", contentId)
      .order("created_at", { ascending: true });
    if (error) fail("listContentVariantsByContent", error);
    return (data as ContentVariantRow[]).map(mapContentVariant);
  }

  // Media Assets
  async createMediaAsset(
    workspaceId: string,
    asset: Omit<IMediaAsset, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IMediaAsset> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, asset.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      content_id: asset.contentId ?? null,
      type: asset.type,
      provider: asset.provider ?? "generated",
      storage_path: asset.storagePath,
      public_url: asset.publicUrl ?? null,
      mime_type: asset.mimeType ?? "image/png",
      width: asset.width ?? null,
      height: asset.height ?? null,
      metadata: asset.metadata ?? null,
    };

    const { data, error } = await this.client
      .from("media_assets")
      .insert(payload)
      .select()
      .single();
    if (error || !data) fail("createMediaAsset", error);
    return mapMediaAsset(data as MediaAssetRow);
  }

  async getMediaAssetById(
    workspaceId: string,
    id: string,
  ): Promise<IMediaAsset | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("media_assets")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getMediaAssetById", error);
    return data ? mapMediaAsset(data as MediaAssetRow) : null;
  }

  async listMediaAssetsByContent(
    workspaceId: string,
    contentId: string,
  ): Promise<IMediaAsset[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("media_assets")
      .select()
      .eq("workspace_id", scoped)
      .eq("content_id", contentId)
      .order("created_at", { ascending: true });
    if (error) fail("listMediaAssetsByContent", error);
    return (data as MediaAssetRow[]).map(mapMediaAsset);
  }

  // Publications
  async createPublication(
    workspaceId: string,
    pub: Omit<IPublication, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPublication> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, pub.workspaceId);

    const payload: Record<string, unknown> = {
      workspace_id: scoped,
      occurrence_id: pub.occurrenceId ?? null,
      content_id: pub.contentId ?? null,
      content_variant_id: pub.contentVariantId,
      platform: pub.platform ?? null,
      delivery_mode: pub.deliveryMode ?? "assisted",
      status: pub.status ?? "draft",
      scheduled_at: pub.scheduledAt ? new Date(pub.scheduledAt).toISOString() : null,
      reminder_at: pub.reminderAt ? new Date(pub.reminderAt).toISOString() : null,
      ready_at: pub.readyAt ? new Date(pub.readyAt).toISOString() : null,
      published_at: pub.publishedAt ? new Date(pub.publishedAt).toISOString() : null,
      user_published_at: pub.userPublishedAt ? new Date(pub.userPublishedAt).toISOString() : null,
      cancelled_at: pub.cancelledAt ? new Date(pub.cancelledAt).toISOString() : null,
      social_account_id: pub.socialAccountId ?? null,
      external_post_id: pub.externalPostId ?? null,
      external_url: pub.externalUrl ?? null,
      error_message: pub.errorMessage ?? null,
      attempt_count: pub.attemptCount ?? 0,
      metadata: pub.metadata ?? null,
    };

    // Write the dedicated columns when the schema has them, so the unique
    // index in migration 0011 has something to enforce. When it does not, the
    // JSONB copy in `metadata` remains the single source and behaviour is
    // unchanged.
    if (await this.supportsOperationColumns()) {
      const metaOperationId = (pub.metadata as Record<string, unknown> | undefined)?.operationId;
      if (typeof metaOperationId === "string" && metaOperationId.trim()) {
        payload.operation_id = metaOperationId.trim();
      }
      if (pub.timezone) payload.timezone = pub.timezone;
    }

    const { data, error } = await this.client
      .from("publications")
      .insert(payload)
      .select()
      .single();
    if (error) {
      if (error.code === "23505" && pub.occurrenceId) {
        const { data: existing } = await this.client
          .from("publications")
          .select()
          .eq("workspace_id", scoped)
          .eq("occurrence_id", pub.occurrenceId)
          .maybeSingle();
        if (existing) return mapPublication(existing as PublicationRow);
      }
      fail("createPublication", error);
    }
    if (!data) fail("createPublication", error);
    return mapPublication(data as PublicationRow);
  }

  async getPublicationById(
    workspaceId: string,
    id: string,
  ): Promise<IPublication | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("publications")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) fail("getPublicationById", error);
    return data ? mapPublication(data as PublicationRow) : null;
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
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (update.contentId !== undefined) row.content_id = update.contentId;
    if (update.platform !== undefined) row.platform = update.platform;
    if (update.deliveryMode !== undefined) row.delivery_mode = update.deliveryMode;
    if (update.socialAccountId !== undefined) row.social_account_id = update.socialAccountId;
    if (update.status !== undefined) row.status = update.status;
    if (update.scheduledAt !== undefined)
      row.scheduled_at = update.scheduledAt ? new Date(update.scheduledAt).toISOString() : null;
    if (update.timezone !== undefined) row.timezone = update.timezone;
    // Keep the indexed column aligned with the JSONB copy. Only written when
    // the column exists, so a pre-0011 database is unaffected.
    if (update.metadata !== undefined) {
      const metaOperationId = (update.metadata as Record<string, unknown>)?.operationId;
      if (typeof metaOperationId === "string" && metaOperationId.trim() && (await this.supportsOperationColumns())) {
        row.operation_id = metaOperationId.trim();
      }
    }
    if (update.reminderAt !== undefined)
      row.reminder_at = update.reminderAt ? new Date(update.reminderAt).toISOString() : null;
    if (update.readyAt !== undefined)
      row.ready_at = update.readyAt ? new Date(update.readyAt).toISOString() : null;
    if (update.publishedAt !== undefined)
      row.published_at = update.publishedAt ? new Date(update.publishedAt).toISOString() : null;
    if (update.userPublishedAt !== undefined)
      row.user_published_at = update.userPublishedAt ? new Date(update.userPublishedAt).toISOString() : null;
    if (update.cancelledAt !== undefined)
      row.cancelled_at = update.cancelledAt ? new Date(update.cancelledAt).toISOString() : null;
    if (update.externalPostId !== undefined) row.external_post_id = update.externalPostId;
    if (update.externalUrl !== undefined) row.external_url = update.externalUrl;
    if (update.errorMessage !== undefined) row.error_message = update.errorMessage;
    if (update.attemptCount !== undefined) row.attempt_count = update.attemptCount;
    if (update.metadata !== undefined) row.metadata = update.metadata;

    let query = this.client
      .from("publications")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped);

    // Compare-and-set. Without this predicate the write is a blind overwrite:
    // a worker transitioning `scheduled -> publishing` can silently undo a
    // cancel that landed a moment earlier, and a cancelled post then publishes
    // anyway. `.select()` returning zero rows is the lost race, not an error.
    if (options?.expectedStatus) {
      const allowed = Array.isArray(options.expectedStatus)
        ? options.expectedStatus
        : [options.expectedStatus];
      query = query.in("status", allowed);
    }
    if (options?.expectedPublishingClaimToken !== undefined) {
      query = query.filter(
        "metadata->>publishingClaimToken",
        "eq",
        options.expectedPublishingClaimToken,
      );
    }

    const { data, error } = await query.select();
    if (error) fail("updatePublication", error);
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error(
        `updatePublication: no row matched for ${id}. The publication's status changed concurrently; refusing the stale write.`,
      );
    }
    return mapPublication(data[0] as PublicationRow);
  }

  async listPublicationsByVariant(
    workspaceId: string,
    contentVariantId: string,
  ): Promise<IPublication[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("publications")
      .select()
      .eq("workspace_id", scoped)
      .eq("content_variant_id", contentVariantId)
      .order("created_at", { ascending: false });
    if (error) fail("listPublicationsByVariant", error);
    return (data as PublicationRow[]).map(mapPublication);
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

    try {
      let accQuery = this.client.from("social_accounts").select("id").eq("platform", platform);
      if (accountId) {
        accQuery = accQuery.eq("account_id", accountId);
      } else if (accountHandle) {
        accQuery = accQuery.ilike("username", accountHandle.replace(/^@/, ""));
      }

      const { data: accRows } = await accQuery;
      if (!accRows || accRows.length === 0) return null;
      const accountIds = accRows.map((r: { id: string }) => r.id);

      const activeStatuses = [
        "scheduled",
        "publishing",
        "reconciling",
        "ready_to_publish",
        "api_published",
        "published",
      ];

      let pubQuery = this.client
        .from("publications")
        .select()
        .in("social_account_id", accountIds)
        .in("status", activeStatuses)
        .order("created_at", { ascending: false })
        .limit(50);

      if (excludePublicationId) {
        pubQuery = pubQuery.neq("id", excludePublicationId);
      }

      const { data: pubRows, error } = await pubQuery;
      if (error || !pubRows || pubRows.length === 0) return null;

      for (const row of pubRows as PublicationRow[]) {
        const pub = mapPublication(row);
        const meta = (pub.metadata || {}) as Record<string, unknown>;
        const pubSha = (meta.textSha256 as string) || (meta.exactTextSha256 as string);
        const pubText = (meta.customEditedText as string) || (meta.content as string);

        if (textSha256 && pubSha && textSha256 === pubSha) return pub;
        if (exactText && pubText && exactText.trim() === pubText.trim()) return pub;
      }
      return null;
    } catch {
      return null;
    }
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
    let query = this.client
      .from("publications")
      .select()
      .eq("workspace_id", scoped)
      .order("created_at", { ascending: false });

    if (opts?.status) {
      if (Array.isArray(opts.status)) {
        query = query.in("status", opts.status);
      } else {
        query = query.eq("status", opts.status);
      }
    }
    if (opts?.platform) query = query.eq("platform", opts.platform);
    if (opts?.limit) query = query.limit(opts.limit);

    const { data, error } = await query;
    if (error) fail("listPublications", error);
    return (data as PublicationRow[]).map(mapPublication);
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
    const iso = now.toISOString();
    let query = this.client
      .from("publications")
      .select()
      .in("status", ["scheduled", "missed"])
      .not("reminder_at", "is", null)
      .lte("reminder_at", iso)
      .order("reminder_at", { ascending: true });

    if (workspaceId) {
      query = query.eq("workspace_id", workspaceId);
    }

    const { data, error } = await query;
    if (error) fail("getPublicationsReadyForReminder", error);
    return (data as PublicationRow[]).map(mapPublication);
  }

  /**
   * Recovery path. Publications that are due (or overdue) and have no active
   * execution record. Covers three real failures:
   *   - the enqueue that follows publication creation failed, leaving a
   *     scheduled publication with no execution record at all;
   *   - the worker was down when the schedule came due (a missed schedule);
   *   - the row is missing the timestamp its own enqueue branch keys on, so
   *     the branch never matched and nothing was ever armed.
   *
   * ALL delivery modes are included. This used to filter
   * `delivery_mode = 'api'`, which combined with an assisted publication that
   * had no reminder_at to make assisted posts invisible to every worker path:
   * they stayed `scheduled` indefinitely. The active-job check below uses the
   * job type the delivery mode is actually driven by.
   */
  async listPublicationsDueForPublish(
    now: Date,
    workspaceId?: string,
  ): Promise<IPublication[]> {
    const iso = now.toISOString();
    let query = this.client
      .from("publications")
      .select()
      .in("status", ["scheduled", "missed"])
      .not("scheduled_at", "is", null)
      .lte("scheduled_at", iso)
      .order("scheduled_at", { ascending: true })
      .limit(200);
    if (workspaceId) query = query.eq("workspace_id", workspaceId);

    const { data, error } = await query;
    if (error) fail("listPublicationsDueForPublish", error);
    const rows = (data as PublicationRow[]).map(mapPublication);

    // Exactly-one-execution-record: drop anything already owned by a live job.
    // Checked in memory because the partial unique index only guards inserts,
    // not this read.
    const out: IPublication[] = [];
    for (const pub of rows) {
      if (!pub._id) continue;
      const jobType = pub.deliveryMode === "assisted" ? "reminder" : "publish";
      const active = await this.hasActiveJobForPublication(pub.workspaceId, pub._id, jobType);
      if (!active) out.push(pub);
    }
    return out;
  }

  async getActiveJobsForPublication(
    workspaceId: string,
    publicationId: string,
  ): Promise<IAutomationJob[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("automation_jobs")
      .select()
      .eq("workspace_id", scoped)
      .eq("publication_id", publicationId)
      .in("status", ["queued", "processing"]);
    if (error) fail("getActiveJobsForPublication", error);
    return (data as AutomationJobRow[]).map(mapAutomationJob);
  }

  async hasActiveJobForPublication(
    workspaceId: string,
    publicationId: string,
    jobType: JobType,
  ): Promise<boolean> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("automation_jobs")
      .select("id")
      .eq("workspace_id", scoped)
      .eq("publication_id", publicationId)
      .eq("job_type", jobType)
      .in("status", ["queued", "processing"])
      .limit(1);
    if (error) fail("hasActiveJobForPublication", error);
    return Array.isArray(data) && data.length > 0;
  }

  /* --------------------------------------------------------------------------
     PERSONA & WORKSPACE INTERESTS (Phase 1)
     -------------------------------------------------------------------------- */

  private static personasMemory = new Map<string, IPersona>();
  private static interestsMemory = new Map<string, IWorkspaceInterest[]>();
  private static storiesMemory = new Map<string, IPersonaStory[]>();

  async getPersona(workspaceId: string): Promise<IPersona | null> {
    const scoped = requireWorkspaceId(workspaceId);
    try {
      const { data, error } = await this.client
        .from("personas")
        .select()
        .eq("workspace_id", scoped)
        .maybeSingle();
      if (!error && data) return mapPersona(data as PersonaRow);
    } catch {
      // Fall through to memory
    }
    return SupabaseBackend.personasMemory.get(scoped) || null;
  }

  async savePersona(
    workspaceId: string,
    persona: Omit<IPersona, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPersona> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, persona.workspaceId);
    const now = new Date();
    const row: Record<string, unknown> = {
      workspace_id: scoped,
      name: persona.name,
      bio: persona.bio ?? null,
      expertise: persona.expertise ?? [],
      target_audience: persona.targetAudience ?? null,
      tone: persona.tone ?? "analytical",
      writing_style: persona.writingStyle ?? "editorial",
      system_prompt: persona.systemPrompt ?? null,
      rules: persona.rules ?? [],
    };
    if (persona.linkedinProfileUrl !== undefined) {
      row.linkedin_profile_url = persona.linkedinProfileUrl;
    }

    try {
      const { data, error } = await this.client
        .from("personas")
        .insert(row)
        .select()
        .single();
      if (!error && data) return mapPersona(data as PersonaRow);
      if (error) {
        throw new Error(`Failed to save persona in database: ${error.message}`);
      }
    } catch (err) {
      if ((err as Error)?.message?.includes("Failed to save persona in database")) {
        throw err;
      }
      // Fall through to memory only if database client is unconfigured or offline
    }

    const saved: IPersona = {
      _id: (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2)),
      ...persona,
      workspaceId: scoped,
      createdAt: now,
      updatedAt: now,
    };
    SupabaseBackend.personasMemory.set(scoped, saved);
    return { ...saved };
  }

  async updatePersona(
    workspaceId: string,
    update: Partial<IPersona>,
  ): Promise<IPersona> {
    const scoped = requireWorkspaceId(workspaceId);
    const now = new Date();
    const row: Record<string, unknown> = {};
    if (update.name !== undefined) row.name = update.name;
    if (update.bio !== undefined) row.bio = update.bio;
    if (update.expertise !== undefined) row.expertise = update.expertise;
    if (update.targetAudience !== undefined) row.target_audience = update.targetAudience;
    if (update.tone !== undefined) row.tone = update.tone;
    if (update.writingStyle !== undefined) row.writing_style = update.writingStyle;
    if (update.systemPrompt !== undefined) row.system_prompt = update.systemPrompt;
    if (update.rules !== undefined) row.rules = update.rules;
    if (update.linkedinProfileUrl !== undefined) row.linkedin_profile_url = update.linkedinProfileUrl;

    try {
      const { data, error } = await this.client
        .from("personas")
        .update(row)
        .eq("workspace_id", scoped)
        .select()
        .single();
      if (!error && data) return mapPersona(data as PersonaRow);
      if (error) {
        throw new Error(`Failed to update persona in database: ${error.message}`);
      }
    } catch (err) {
      if ((err as Error)?.message?.includes("Failed to update persona in database")) {
        throw err;
      }
      // Fall through to memory only if database client is unconfigured or offline
    }

    const existing = SupabaseBackend.personasMemory.get(scoped);
    if (!existing) throw new Error("Persona not found.");
    const updated: IPersona = {
      ...existing,
      ...update,
      workspaceId: scoped,
      updatedAt: now,
    };
    SupabaseBackend.personasMemory.set(scoped, updated);
    return { ...updated };
  }

  async listInterests(workspaceId: string): Promise<IWorkspaceInterest[]> {
    const scoped = requireWorkspaceId(workspaceId);
    try {
      const { data, error } = await this.client
        .from("workspace_interests")
        .select()
        .eq("workspace_id", scoped)
        .order("created_at", { ascending: false });
      if (!error && data) return (data as WorkspaceInterestRow[]).map(mapWorkspaceInterest);
    } catch {
      // Fall through to memory
    }
    const list = SupabaseBackend.interestsMemory.get(scoped) || [];
    return [...list];
  }

  async addInterest(
    workspaceId: string,
    keyword: string,
    sourceType = "all",
  ): Promise<IWorkspaceInterest> {
    const scoped = requireWorkspaceId(workspaceId);
    const trimmed = keyword.trim();
    if (!trimmed) throw new Error("Interest keyword cannot be empty.");
    const now = new Date();

    const row = {
      workspace_id: scoped,
      keyword: trimmed,
      source_type: sourceType,
    };

    try {
      const { data, error } = await this.client
        .from("workspace_interests")
        .insert(row)
        .select()
        .single();
      if (!error && data) return mapWorkspaceInterest(data as WorkspaceInterestRow);
    } catch {
      // Fall through to memory
    }

    const created: IWorkspaceInterest = {
      _id: (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2)),
      workspaceId: scoped,
      keyword: trimmed,
      sourceType,
      createdAt: now,
    };
    const list = SupabaseBackend.interestsMemory.get(scoped) || [];
    list.unshift(created);
    SupabaseBackend.interestsMemory.set(scoped, list);
    return { ...created };
  }

  async removeInterest(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    try {
      await this.client
        .from("workspace_interests")
        .delete()
        .eq("id", id)
        .eq("workspace_id", scoped);
    } catch {
      // Fall through to memory
    }
    const list = SupabaseBackend.interestsMemory.get(scoped) || [];
    SupabaseBackend.interestsMemory.set(
      scoped,
      list.filter((i) => i._id !== id),
    );
  }

  /* --------------------------------------------------------------------------
     PERSONA STORY BANK (LinkedIn Intelligence Phase 1)
     -------------------------------------------------------------------------- */

  async listStories(workspaceId: string): Promise<IPersonaStory[]> {
    const scoped = requireWorkspaceId(workspaceId);
    try {
      const { data, error } = await this.client
        .from("persona_stories")
        .select()
        .eq("workspace_id", scoped)
        .order("created_at", { ascending: false });
      if (!error && data) return (data as PersonaStoryRow[]).map(mapPersonaStory);
    } catch {
      // Fall through to memory
    }
    return [...(SupabaseBackend.storiesMemory.get(scoped) || [])];
  }

  async createStory(
    workspaceId: string,
    story: Omit<IPersonaStory, "_id" | "createdAt" | "updatedAt">,
  ): Promise<IPersonaStory> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, story.workspaceId);
    const now = new Date();
    const row = {
      workspace_id: scoped,
      category: story.category,
      title: story.title,
      detail: story.detail,
      metrics: story.metrics ?? null,
      tags: story.tags ?? [],
      is_public: story.isPublic ?? false,
    };
    try {
      const { data, error } = await this.client
        .from("persona_stories")
        .insert(row)
        .select()
        .single();
      if (!error && data) return mapPersonaStory(data as PersonaStoryRow);
    } catch {
      // Fall through to memory
    }
    const created: IPersonaStory = {
      _id: (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2)),
      ...story,
      workspaceId: scoped,
      createdAt: now,
      updatedAt: now,
    };
    const list = SupabaseBackend.storiesMemory.get(scoped) || [];
    list.unshift(created);
    SupabaseBackend.storiesMemory.set(scoped, list);
    return { ...created };
  }

  async updateStory(
    workspaceId: string,
    id: string,
    update: Omit<Partial<IPersonaStory>, "_id" | "workspaceId" | "createdAt" | "updatedAt">,
  ): Promise<IPersonaStory> {
    const scoped = requireWorkspaceId(workspaceId);
    const row: Record<string, unknown> = {};
    if (update.category !== undefined) row.category = update.category;
    if (update.title !== undefined) row.title = update.title;
    if (update.detail !== undefined) row.detail = update.detail;
    if (update.metrics !== undefined) row.metrics = update.metrics ?? null;
    if (update.tags !== undefined) row.tags = update.tags;
    if (update.isPublic !== undefined) row.is_public = update.isPublic;
    try {
      const { data, error } = await this.client
        .from("persona_stories")
        .update(row)
        .eq("id", id)
        .eq("workspace_id", scoped)
        .select()
        .single();
      if (!error && data) return mapPersonaStory(data as PersonaStoryRow);
    } catch {
      // Fall through to memory
    }
    const list = SupabaseBackend.storiesMemory.get(scoped) || [];
    const idx = list.findIndex((s) => s._id === id);
    if (idx === -1) throw new Error("Story not found.");
    const updated: IPersonaStory = {
      ...list[idx],
      ...update,
      workspaceId: scoped,
      updatedAt: new Date(),
    };
    list[idx] = updated;
    SupabaseBackend.storiesMemory.set(scoped, list);
    return { ...updated };
  }

  async deleteStory(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    try {
      await this.client
        .from("persona_stories")
        .delete()
        .eq("id", id)
        .eq("workspace_id", scoped);
    } catch {
      // Fall through to memory
    }
    const list = SupabaseBackend.storiesMemory.get(scoped) || [];
    SupabaseBackend.storiesMemory.set(
      scoped,
      list.filter((s) => s._id !== id),
    );
  }

  async getVoiceProfile(workspaceId: string): Promise<IPersonaVoiceProfile | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("persona_voice_profiles")
      .select()
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (error) failVoiceProfile("getVoiceProfile", error);
    return data ? mapPersonaVoiceProfile(data as PersonaVoiceProfileRow) : null;
  }

  async saveVoiceProfile(
    workspaceId: string,
    profile: IPersonaVoiceProfile,
  ): Promise<IPersonaVoiceProfile> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, profile.workspaceId);
    const examples = await this.listVoiceExamples(scoped);
    const approvedIds = new Set(
      examples
        .filter((example) => example.approvalStatus === "approved")
        .map((example) => example._id),
    );
    if (
      profile.sourceExampleIds.length < 3 ||
      profile.sourceExampleIds.length > 5 ||
      profile.sourceExampleIds.some((id) => !approvedIds.has(id))
    ) {
      throw new Error("Voice profiles may only use 3–5 currently approved examples.");
    }

    const row = {
      workspace_id: scoped,
      profile: profile.profile,
      source_example_ids: profile.sourceExampleIds,
      version: 1,
      generated_at: profile.generatedAt.toISOString(),
    };
    const { data, error } = await this.client
      .from("persona_voice_profiles")
      .upsert(row, { onConflict: "workspace_id" })
      .select()
      .single();
    if (error) failVoiceProfile("saveVoiceProfile", error);
    return mapPersonaVoiceProfile(data as PersonaVoiceProfileRow);
  }

  async deleteVoiceProfile(workspaceId: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const { error } = await this.client
      .from("persona_voice_profiles")
      .delete()
      .eq("workspace_id", scoped);
    if (error) failVoiceProfile("deleteVoiceProfile", error);
  }

  async listVoiceExamples(workspaceId: string): Promise<IPersonaVoiceExample[]> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("persona_voice_examples")
      .select()
      .eq("workspace_id", scoped)
      .order("created_at", { ascending: false });
    if (error) failVoiceProfile("listVoiceExamples", error);
    return (data as PersonaVoiceExampleRow[] | null)?.map(mapPersonaVoiceExample) ?? [];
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
    const row = {
      workspace_id: scoped,
      original_text: example.originalText,
      topic: example.topic,
      angle: example.angle,
      category: example.category,
      approval_status: "pending",
      source: "user_submitted",
      source_reference: example.sourceReference ?? null,
    };
    const { data, error } = await this.client
      .from("persona_voice_examples")
      .insert(row)
      .select()
      .single();
    if (error) failVoiceProfile("createVoiceExample", error);
    return mapPersonaVoiceExample(data as PersonaVoiceExampleRow);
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
    const { data: current, error: currentError } = await this.client
      .from("persona_voice_examples")
      .select()
      .eq("id", id)
      .eq("workspace_id", scoped)
      .maybeSingle();
    if (currentError) failVoiceProfile("updateVoiceExample", currentError);
    if (!current) throw new Error("Voice example not found.");

    if (update.approvalStatus === "approved" && current.approval_status !== "approved") {
      const { count, error } = await this.client
        .from("persona_voice_examples")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", scoped)
        .eq("approval_status", "approved");
      if (error) failVoiceProfile("countApprovedVoiceExamples", error);
      if ((count ?? 0) >= 5) throw new Error("A persona can have at most 5 approved voice examples.");
    }

    const row: Record<string, unknown> = {};
    if (update.originalText !== undefined) row.original_text = update.originalText;
    if (update.topic !== undefined) row.topic = update.topic;
    if (update.angle !== undefined) row.angle = update.angle;
    if (update.category !== undefined) row.category = update.category;
    if (update.sourceReference !== undefined) row.source_reference = update.sourceReference ?? null;
    if (update.approvalStatus !== undefined) {
      row.approval_status = update.approvalStatus;
      if (update.approvalStatus === "approved" && current.approval_status !== "approved") {
        row.approved_at = new Date().toISOString();
        row.approved_by = update.approvedBy ?? null;
      } else if (update.approvalStatus === "pending") {
        row.approved_at = null;
        row.approved_by = null;
      }
    }
    const { data, error } = await this.client
      .from("persona_voice_examples")
      .update(row)
      .eq("id", id)
      .eq("workspace_id", scoped)
      .select()
      .single();
    if (error) failVoiceProfile("updateVoiceExample", error);
    return mapPersonaVoiceExample(data as PersonaVoiceExampleRow);
  }

  async deleteVoiceExample(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const { error } = await this.client
      .from("persona_voice_examples")
      .delete()
      .eq("id", id)
      .eq("workspace_id", scoped);
    if (error) failVoiceProfile("deleteVoiceExample", error);
  }

  /* --------------------------------------------------------------------------
     AUTOMATION ENGINE & JOBS (Phase 3)
     -------------------------------------------------------------------------- */

  async createAutomationJob(
    job: Omit<IAutomationJob, "_id" | "createdAt" | "updatedAt" | "attempts">,
  ): Promise<IAutomationJob> {
    const scoped = requireWorkspaceId(job.workspaceId);
    const row = {
      workspace_id: scoped,
      job_type: job.jobType,
      status: job.status || "queued",
      publication_id: job.publicationId || null,
      run_at: job.runAt ? job.runAt.toISOString() : new Date().toISOString(),
      max_attempts: job.maxAttempts || 5,
      payload: job.payload || null,
    };

    const { data, error } = await this.client
      .from("automation_jobs")
      .insert(row)
      .select()
      .single();

    if (error) {
      // Postgres error 23505 = unique_violation (e.g. automation_jobs_active_reminder_idx or automation_jobs_active_cycle_idx)
      if (
        (error as any).code === "23505" ||
        error.message?.includes("duplicate key value violates unique constraint")
      ) {
        let query = this.client
          .from("automation_jobs")
          .select()
          .eq("workspace_id", scoped)
          .eq("job_type", job.jobType)
          .in("status", ["queued", "processing"]);

        if (job.publicationId) {
          query = query.eq("publication_id", job.publicationId);
        }
        const occId = (job.payload as any)?.occurrenceId;
        if (occId) {
          query = query.eq("payload->>occurrenceId", occId);
        } else if (job.jobType === "autonomous_cycle") {
          // legacy: global dedup
        }

        const { data: existingJob, error: findErr } = await query
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!findErr && existingJob) {
          // Publish Now: an older scheduled job already exists for this
          // publication. Reuse it but make it immediately eligible and carry
          // the new publishNowClaimToken so the handler does not abort.
          const existingPayload = (existingJob as any).payload || {};
          const newPayload = { ...existingPayload, ...(job.payload || {}) };
          if (job.jobType === "publish" && job.payload?.publishNowClaimToken) {
            const { data: updated, error: updErr } = await this.client
              .from("automation_jobs")
              .update({
                status: "queued",
                run_at: (job.runAt ? job.runAt : new Date()).toISOString(),
                attempts: 0,
                locked_at: null,
                locked_by: null,
                failed_at: null,
                payload: newPayload,
                updated_at: new Date().toISOString(),
              })
              .eq("id", (existingJob as any).id)
              .eq("workspace_id", scoped)
              .in("status", ["queued", "failed"])
              .select()
              .maybeSingle();
            if (!updErr && updated) {
              return mapAutomationJob(updated as AutomationJobRow);
            }
          }
          return mapAutomationJob(existingJob as AutomationJobRow);
        }
      }

      fail("createAutomationJob", error);
    }
    if (!data) fail("createAutomationJob", error);
    return mapAutomationJob(data as AutomationJobRow);
  }

  async claimAutomationJobs(
    workerId: string,
    batchSize = 10,
    workspaceId?: string,
    jobTypes?: JobType[],
    _now = new Date(),
    publicationId?: string,
    immediate?: boolean,
  ): Promise<IAutomationJob[]> {
    // Authoritative atomic claim via PostgreSQL FOR UPDATE SKIP LOCKED RPC.
    // Fail closed if the RPC or migration 0030 is unavailable — never fall
    // back to a non-atomic application-level select/update loop.
    const { data, error } = await this.client.rpc("claim_automation_jobs", {
      p_worker_id: workerId,
      p_batch_size: batchSize,
      p_workspace_id: workspaceId || null,
      p_job_types: jobTypes && jobTypes.length > 0 ? jobTypes : null,
      p_publication_id: publicationId || null,
      p_immediate: immediate === true,
    });

    if (error) {
      fail("claimAutomationJobs:rpc", error);
    }
    if (!Array.isArray(data)) {
      throw new Error("claimAutomationJobs:rpc returned non-array payload; failing closed.");
    }

    const rows = data as AutomationJobRow[];
    for (const r of rows) {
      if (!(r as unknown as { claim_token?: string | null }).claim_token) {
        throw new Error(
          "claimAutomationJobs:rpc returned a job without claim_token; migration 0030_worker_lease_fencing.sql is required.",
        );
      }
    }

    if (!jobTypes || jobTypes.length === 0) {
      return rows.map(mapAutomationJob);
    }
    return rows.filter((r) => jobTypes.includes(r.job_type as JobType)).map(mapAutomationJob);
  }

  async heartbeatAutomationJob(
    jobId: string,
    workerId: string,
    claimToken: string,
    now = new Date(),
  ): Promise<boolean> {
    if (!claimToken) return false;
    try {
      const { data, error } = await this.client.rpc("heartbeat_automation_job", {
        p_job_id: jobId,
        p_worker_id: workerId,
        p_claim_token: claimToken,
      });
      if (!error && typeof data === "boolean") {
        return data;
      }
    } catch {
      // Fall through to conditional update fallback
    }

    const nowIso = now.toISOString();
    const { data, error } = await this.client
      .from("automation_jobs")
      .update({
        locked_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", jobId)
      .eq("status", "processing")
      .eq("locked_by", workerId)
      .eq("claim_token", claimToken)
      .select("id");
    if (error) return false;
    return Array.isArray(data) && data.length > 0;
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
    const nowIso = now.toISOString();
    const { data, error } = await this.client
      .from("automation_jobs")
      .update({
        status: "completed",
        completed_at: nowIso,
        locked_at: null,
        locked_by: null,
        claim_token: null,
        // Clear stale failure text so a completed job never resurfaces old errors.
        last_error: null,
        failed_at: null,
        updated_at: nowIso,
      })
      .eq("id", jobId)
      .eq("status", "processing")
      .eq("locked_by", workerId)
      .eq("claim_token", claimToken)
      .select();

    if (error) fail("completeAutomationJob", error);
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error(`completeAutomationJob: job ${jobId} is not held by ${workerId} (lease fenced).`);
    }
    return mapAutomationJob(data[0] as AutomationJobRow);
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
    const nowIso = now.toISOString();
    const status: JobStatus = isDeadLetter ? "dead_letter" : "queued";

    const { data, error } = await this.client
      .from("automation_jobs")
      .update({
        status,
        failed_at: nowIso,
        last_error: errorMsg,
        run_at: nextRunAt ? nextRunAt.toISOString() : nowIso,
        locked_at: null,
        locked_by: null,
        claim_token: null,
        updated_at: nowIso,
      })
      .eq("id", jobId)
      .eq("status", "processing")
      .eq("locked_by", workerId)
      .eq("claim_token", claimToken)
      .select();

    if (error) fail("failAutomationJob", error);
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error(`failAutomationJob: job ${jobId} is not held by ${workerId} (lease fenced).`);
    }
    return mapAutomationJob(data[0] as AutomationJobRow);
  }

  async getAutomationJob(workspaceId: string, jobId: string): Promise<IAutomationJob | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("automation_jobs")
      .select()
      .eq("id", jobId)
      .eq("workspace_id", scoped)
      .maybeSingle();

    if (error) fail("getAutomationJob", error);
    return data ? mapAutomationJob(data as AutomationJobRow) : null;
  }

  async getActiveAutonomousJob(workspaceId: string): Promise<IAutomationJob | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const { data, error } = await this.client
      .from("automation_jobs")
      .select()
      .eq("workspace_id", scoped)
      .eq("job_type", "autonomous_cycle")
      .in("status", ["queued", "processing"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) fail("getActiveAutonomousJob", error);
    return data ? mapAutomationJob(data as AutomationJobRow) : null;
  }

  async listAutomationJobs(
    workspaceId: string,
    opts?: { status?: JobStatus | JobStatus[]; limit?: number },
  ): Promise<IAutomationJob[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("automation_jobs")
      .select()
      .eq("workspace_id", scoped)
      .order("created_at", { ascending: false });

    if (opts?.status) {
      const statuses = Array.isArray(opts.status) ? opts.status : [opts.status];
      query = query.in("status", statuses);
    }
    if (opts?.limit && opts.limit > 0) {
      query = query.limit(opts.limit);
    }

    const { data, error } = await query;
    if (error) fail("listAutomationJobs", error);
    return ((data as AutomationJobRow[] | null) || []).map(mapAutomationJob);
  }

  async requeueAutomationJob(
    workspaceId: string,
    jobId: string,
    runAt = new Date(),
  ): Promise<IAutomationJob | null> {
    const scoped = requireWorkspaceId(workspaceId);
    const nowIso = new Date().toISOString();
    const { data, error } = await this.client
      .from("automation_jobs")
      .update({
        status: "queued",
        run_at: runAt.toISOString(),
        attempts: 0,
        locked_at: null,
        locked_by: null,
        failed_at: null,
        updated_at: nowIso,
      })
      .eq("workspace_id", scoped)
      .eq("id", jobId)
      .in("status", ["failed", "dead_letter"])
      .select()
      .maybeSingle();

    // Concurrency-safe: a unique-index conflict (23505) means an active job of
    // the same kind already exists; skip this historical job instead of failing.
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === "23505") return null;
      fail("requeueAutomationJob", error);
    }
    return data ? mapAutomationJob(data as AutomationJobRow) : null;
  }

  async cancelAutomationJobsForPublication(workspaceId: string, publicationId: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const nowIso = new Date().toISOString();
    const { error } = await this.client
      .from("automation_jobs")
      .update({
        status: "dead_letter",
        last_error: "Publication cancelled by user.",
        locked_at: null,
        locked_by: null,
        updated_at: nowIso,
      })
      .eq("workspace_id", scoped)
      .eq("publication_id", publicationId)
      .in("status", ["queued", "processing"]);

    if (error) fail("cancelAutomationJobsForPublication", error);
  }

  async updateAutomationJobTiming(
    workspaceId: string,
    publicationId: string,
    newRunAt: Date,
    jobType?: JobType,
  ): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const nowIso = new Date().toISOString();
    let query = this.client
      .from("automation_jobs")
      .update({
        run_at: newRunAt.toISOString(),
        updated_at: nowIso,
      })
      .eq("workspace_id", scoped)
      .eq("publication_id", publicationId)
      .in("status", ["queued", "processing"]);

    // Without a job_type filter, rescheduling the publish time also drags the
    // REMINDER job along, which silently suppresses the reminder the user
    // asked to keep.
    if (jobType) query = query.eq("job_type", jobType);

    const { error } = await query;
    if (error) fail("updateAutomationJobTiming", error);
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
    const existing = await this.getAgentState(scoped);

    const basePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.mode !== undefined) basePayload.automation_mode = patch.mode;
    if (patch.intervalMinutes !== undefined) {
      basePayload.automation_interval_minutes = patch.intervalMinutes;
    }

    const fullPayload: Record<string, unknown> = { ...basePayload };
    if (patch.dailyDiscoveryEnabled !== undefined) {
      fullPayload.daily_discovery_enabled = patch.dailyDiscoveryEnabled;
    }
    if (patch.dailyDiscoveryTime !== undefined) {
      fullPayload.daily_discovery_time = patch.dailyDiscoveryTime;
    }
    if (patch.autoPublishEnabled !== undefined) {
      fullPayload.auto_publish_enabled = patch.autoPublishEnabled;
    }
    if (patch.publishingConsent !== undefined) {
      fullPayload.publishing_consent = patch.publishingConsent;
    }
    if (patch.allowRejectedIdeas !== undefined) {
      fullPayload.allow_rejected_ideas = patch.allowRejectedIdeas;
    }
    if (patch.postingTime !== undefined) fullPayload.posting_time = patch.postingTime;
    if (patch.postingTimes !== undefined) {
      fullPayload.posting_times = patch.postingTimes;
      if (patch.postingTime === undefined && patch.postingTimes.length > 0) {
        fullPayload.posting_time = patch.postingTimes[0];
      }
    } else if (patch.postingTime !== undefined && !existing.postingTimes?.length) {
      fullPayload.posting_times = [patch.postingTime];
    }
    if (patch.writingPreferences !== undefined) {
      fullPayload.writing_preferences = normalizeWritingPreferences(
        patch.writingPreferences,
        existing.writingPreferences,
      );
    }
    if (patch.aiProviderBlocked !== undefined) fullPayload.ai_provider_blocked = patch.aiProviderBlocked;
    if (patch.aiProviderBlockReason !== undefined) fullPayload.ai_provider_block_reason = patch.aiProviderBlockReason;
    if (patch.aiProviderBlockUntil !== undefined) fullPayload.ai_provider_block_until = patch.aiProviderBlockUntil;
    if (patch.timezone !== undefined) fullPayload.timezone = patch.timezone;
    if (patch.postingFrequency !== undefined) {
      fullPayload.posting_frequency = patch.postingFrequency;
    }

    const { data, error } = await this.client
      .from("agent_state")
      .update(fullPayload)
      .eq("workspace_id", scoped)
      .select()
      .single();

    if (!error && data) {
      return mapAgentState(data as AgentStateRow);
    }

    // If migration 0022 or daily_discovery_time is not yet applied, persist base columns on agent_state
    // and store extended preferences durably in activities metadata.
    const msg = error?.message || "";
    const isMissingColumn =
      error?.code === "42703" ||
      error?.code === "PGRST204" ||
      msg.includes("column") ||
      msg.includes("schema cache");
    if (!isMissingColumn) {
      fail("setWorkspaceAutomationPreferences", error);
    }

    let baseRow: AgentStateRow | null = null;
    if (Object.keys(basePayload).length > 1) {
      const { data: baseData, error: baseErr } = await this.client
        .from("agent_state")
        .update(basePayload)
        .eq("workspace_id", scoped)
        .select()
        .single();
      if (baseErr || !baseData) fail("setWorkspaceAutomationPreferences(base)", baseErr);
      baseRow = baseData as AgentStateRow;
    }

    const mergedMeta = {
      dailyDiscoveryEnabled:
        patch.dailyDiscoveryEnabled ?? existing.dailyDiscoveryEnabled ?? true,
      dailyDiscoveryTime:
        patch.dailyDiscoveryTime ?? existing.dailyDiscoveryTime ?? "00:00",
      autoPublishEnabled:
        patch.autoPublishEnabled ?? existing.autoPublishEnabled ?? false,
      publishingConsent:
        patch.publishingConsent ?? existing.publishingConsent ?? false,
      allowRejectedIdeas:
        patch.allowRejectedIdeas ?? existing.allowRejectedIdeas ?? false,
      postingTime: patch.postingTime ?? existing.postingTime ?? "09:00",
      postingTimes: patch.postingTimes ?? existing.postingTimes ?? [],
      writingPreferences: patch.writingPreferences ?? existing.writingPreferences,
      timezone: patch.timezone ?? existing.timezone ?? "Asia/Kolkata",
      postingFrequency:
        patch.postingFrequency ?? existing.postingFrequency ?? "daily",
    };

    const { error: evErr } = await this.client.from("activities").insert({
      workspace_id: scoped,
      event: "autopilot_preferences_updated",
      event_at: new Date().toISOString(),
      metadata: mergedMeta,
    });
    if (evErr) {
      fail("setWorkspaceAutomationPreferences(fallback)", evErr);
    }

    const mapped = baseRow ? mapAgentState(baseRow) : existing;
    return {
      ...mapped,
      ...mergedMeta,
    };
  }

  /* --------------------------------------------------------------------------
     SOCIAL ACCOUNTS
     -------------------------------------------------------------------------- */

  // In-memory fallback map when custom table is not yet migrated in Supabase
  private static socialAccountsMemory = new Map<string, ISocialAccount[]>();

  async listSocialAccounts(workspaceId: string): Promise<ISocialAccount[]> {
    const scoped = requireWorkspaceId(workspaceId);
    try {
      const { data, error } = await this.client
        .from("social_accounts")
        .select("*")
        .eq("workspace_id", scoped)
        .order("created_at", { ascending: false });

      if (!error && data) {
        return data.map((r: Record<string, unknown>) => ({
          _id: r.id as string,
          workspaceId: r.workspace_id as string,
          platform: r.platform as SocialPlatform,
          accountHandle: (r.username ? (String(r.username).startsWith("@") ? String(r.username) : `@${r.username}`) : (r.account_name as string)) || "@unknown",
          displayName: (r.account_name as string) || (r.username as string) || "Unknown",
          accountId: (r.account_id as string) || undefined,
          accountName: (r.account_name as string) || undefined,
          username: (r.username as string) || undefined,
          avatarUrl: r.avatar_url as string | undefined,
          isActive: Boolean(r.is_active),
          status: (r.status as import("@/lib/types").SocialAccountStatus) || "connected",
          publishingSupported: Boolean(r.publishing_supported ?? true),
          scopes: (r.scopes as string[]) || undefined,
          encryptedAccessToken: (r.encrypted_access_token as string) || undefined,
          encryptedRefreshToken: (r.encrypted_refresh_token as string) || undefined,
          tokenExpiresAt: r.token_expires_at ? new Date(r.token_expires_at as string) : undefined,
          connectedAt: r.created_at ? new Date(r.created_at as string) : undefined,
          lastSyncedAt: r.updated_at ? new Date(r.updated_at as string) : undefined,
          metadata: r.metadata as Record<string, unknown> | undefined,
          createdAt: r.created_at ? new Date(r.created_at as string) : undefined,
          updatedAt: r.updated_at ? new Date(r.updated_at as string) : undefined,
        }));
      }
    } catch {
      // Table doesn't exist or query failed; proceed to memory fallback
    }

    const list = SupabaseBackend.socialAccountsMemory.get(scoped) || [];
    return [...list];
  }

  async getSocialAccount(workspaceId: string, id: string): Promise<ISocialAccount | null> {
    const list = await this.listSocialAccounts(workspaceId);
    return list.find((a) => a._id === id) || null;
  }

  async createSocialAccount(
    workspaceId: string,
    account: Omit<ISocialAccount, "_id" | "createdAt" | "updatedAt">,
  ): Promise<ISocialAccount> {
    const scoped = requireWorkspaceId(workspaceId);
    assertWorkspaceMatch(scoped, account.workspaceId);
    const now = new Date();
    const id = (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2));

    try {
      if (account.isActive) {
        await this.client
          .from("social_accounts")
          .update({ is_active: false })
          .eq("workspace_id", scoped);
      }

      const { data, error } = await this.client
        .from("social_accounts")
        .upsert(
          {
            workspace_id: scoped,
            platform: account.platform,
            account_id: account.accountId || account.accountHandle,
            account_name: account.accountName || account.displayName || account.accountHandle,
            username: account.username || account.accountHandle?.replace(/^@/, "") || null,
            avatar_url: account.avatarUrl || null,
            is_active: Boolean(account.isActive),
            status: account.status || "connected",
            publishing_supported: Boolean(account.publishingSupported ?? true),
            scopes: account.scopes || [],
            encrypted_access_token: account.encryptedAccessToken || "",
            encrypted_refresh_token: account.encryptedRefreshToken || null,
            token_expires_at: account.tokenExpiresAt ? account.tokenExpiresAt.toISOString() : null,
            metadata: account.metadata || {},
            created_at: now.toISOString(),
            updated_at: now.toISOString(),
          },
          { onConflict: "workspace_id,platform,account_id" }
        )
        .select()
        .single();

      if (error) {
        console.error("[db] Supabase social_accounts upsert error:", error.message || error);
        throw new Error(`Failed to save social account: ${error.message}`);
      }

      if (data) {
        const r = data as Record<string, unknown>;
        return {
          _id: r.id as string,
          workspaceId: r.workspace_id as string,
          platform: r.platform as SocialPlatform,
          accountHandle: (r.username ? (String(r.username).startsWith("@") ? String(r.username) : `@${r.username}`) : (r.account_name as string)) || account.accountHandle,
          displayName: (r.account_name as string) || account.displayName || account.accountHandle,
          accountId: (r.account_id as string) || account.accountId,
          accountName: (r.account_name as string) || account.accountName,
          username: (r.username as string) || account.username,
          avatarUrl: r.avatar_url as string | undefined,
          isActive: Boolean(r.is_active),
          status: (r.status as import("@/lib/types").SocialAccountStatus) || "connected",
          publishingSupported: Boolean(r.publishing_supported ?? true),
          scopes: (r.scopes as string[]) || account.scopes,
          encryptedAccessToken: (r.encrypted_access_token as string) || account.encryptedAccessToken,
          encryptedRefreshToken: (r.encrypted_refresh_token as string) || account.encryptedRefreshToken,
          tokenExpiresAt: r.token_expires_at ? new Date(r.token_expires_at as string) : account.tokenExpiresAt,
          connectedAt: r.created_at ? new Date(r.created_at as string) : now,
          lastSyncedAt: r.updated_at ? new Date(r.updated_at as string) : now,
          metadata: r.metadata as Record<string, unknown> | undefined,
          createdAt: r.created_at ? new Date(r.created_at as string) : now,
          updatedAt: r.updated_at ? new Date(r.updated_at as string) : now,
        };
      }
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        throw err;
      }
      // Memory fallback for offline test environments
    }

    const currentList = SupabaseBackend.socialAccountsMemory.get(scoped) || [];
    if (account.isActive) {
      for (const item of currentList) {
        item.isActive = false;
        item.updatedAt = now;
      }
    }

    // Check for existing account to update idempotently
    const existingIdx = currentList.findIndex(
      (item) =>
        item.platform === account.platform &&
        ((account.accountId && item.accountId === account.accountId) ||
          item.accountHandle === account.accountHandle)
    );

    if (existingIdx >= 0) {
      const existing = currentList[existingIdx];
      const updated: ISocialAccount = {
        ...existing,
        ...account,
        _id: existing._id,
        workspaceId: scoped,
        connectedAt: account.connectedAt || existing.connectedAt || now,
        lastSyncedAt: now,
        updatedAt: now,
      };
      currentList[existingIdx] = updated;
      SupabaseBackend.socialAccountsMemory.set(scoped, currentList);
      return { ...updated };
    }

    const created: ISocialAccount = {
      _id: id,
      ...account,
      workspaceId: scoped,
      connectedAt: account.connectedAt || now,
      lastSyncedAt: account.lastSyncedAt || now,
      createdAt: now,
      updatedAt: now,
    };
    currentList.push(created);
    SupabaseBackend.socialAccountsMemory.set(scoped, currentList);
    return { ...created };
  }

  async updateSocialAccount(
    workspaceId: string,
    id: string,
    update: Partial<ISocialAccount>,
  ): Promise<ISocialAccount> {
    const scoped = requireWorkspaceId(workspaceId);
    const now = new Date();

    if (update.isActive === true) {
      await this.setActiveSocialAccount(scoped, id);
    }

    try {
      const updateRow: Record<string, unknown> = { updated_at: now.toISOString() };
      if (update.accountName !== undefined || update.displayName !== undefined) {
        updateRow.account_name = update.accountName || update.displayName;
      }
      if (update.username !== undefined || update.accountHandle !== undefined) {
        updateRow.username = (update.username || update.accountHandle || "").replace(/^@/, "");
      }
      if (update.avatarUrl !== undefined) updateRow.avatar_url = update.avatarUrl;
      if (update.isActive !== undefined) updateRow.is_active = update.isActive;
      if (update.status !== undefined) updateRow.status = update.status;
      if (update.publishingSupported !== undefined) updateRow.publishing_supported = update.publishingSupported;
      if (update.metadata !== undefined) updateRow.metadata = update.metadata;
      if (update.encryptedAccessToken !== undefined)
        updateRow.encrypted_access_token = update.encryptedAccessToken;
      if (update.encryptedRefreshToken !== undefined)
        updateRow.encrypted_refresh_token = update.encryptedRefreshToken || null;
      if (update.tokenExpiresAt !== undefined)
        updateRow.token_expires_at = update.tokenExpiresAt
          ? new Date(update.tokenExpiresAt as unknown as string | Date).toISOString()
          : null;
      if (update.scopes !== undefined) updateRow.scopes = update.scopes;

      const { data, error } = await this.client
        .from("social_accounts")
        .update(updateRow)
        .eq("id", id)
        .eq("workspace_id", scoped)
        .select()
        .single();

      if (error) {
        console.error("[db] Supabase updateSocialAccount error:", error.message || error);
        throw new Error(`Failed to update social account: ${error.message}`);
      }

      if (data) {
        const r = data as Record<string, unknown>;
        const username = r.username as string | undefined;
        const accountName = r.account_name as string | undefined;
        return {
          _id: r.id as string,
          workspaceId: r.workspace_id as string,
          platform: r.platform as SocialPlatform,
          accountHandle:
            (username
              ? String(username).startsWith("@")
                ? String(username)
                : `@${username}`
              : accountName) || "@unknown",
          displayName: accountName || username || "Unknown",
          accountId: (r.account_id as string) || undefined,
          accountName: accountName || undefined,
          username: username || undefined,
          avatarUrl: (r.avatar_url as string) || undefined,
          isActive: Boolean(r.is_active),
          status: (r.status as import("@/lib/types").SocialAccountStatus) || "connected",
          publishingSupported: Boolean(r.publishing_supported ?? true),
          scopes: (r.scopes as string[]) || undefined,
          encryptedAccessToken: (r.encrypted_access_token as string) || undefined,
          encryptedRefreshToken: (r.encrypted_refresh_token as string) || undefined,
          tokenExpiresAt: r.token_expires_at ? new Date(r.token_expires_at as string) : undefined,
          connectedAt: r.created_at ? new Date(r.created_at as string) : undefined,
          lastSyncedAt: r.updated_at ? new Date(r.updated_at as string) : undefined,
          metadata: r.metadata as Record<string, unknown> | undefined,
          createdAt: r.created_at ? new Date(r.created_at as string) : undefined,
          updatedAt: r.updated_at ? new Date(r.updated_at as string) : undefined,
        };
      }
    } catch {
      // Memory fallback
    }

    const currentList = SupabaseBackend.socialAccountsMemory.get(scoped) || [];
    const idx = currentList.findIndex((a) => a._id === id);
    if (idx === -1) throw new Error(`Social account ${id} not found.`);
    const existing = currentList[idx];
    const updated: ISocialAccount = {
      ...existing,
      ...update,
      workspaceId: scoped,
      _id: existing._id,
      updatedAt: now,
    };
    currentList[idx] = updated;
    SupabaseBackend.socialAccountsMemory.set(scoped, currentList);
    return { ...updated };
  }

  async deleteSocialAccount(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const existing = await this.getSocialAccount(scoped, id);
    try {
      await this.client
        .from("social_accounts")
        .delete()
        .eq("id", id)
        .eq("workspace_id", scoped);

      if (existing?.isActive) {
        const remaining = await this.listSocialAccounts(scoped);
        if (remaining.length > 0) {
          await this.setActiveSocialAccount(scoped, remaining[0]._id!);
        }
      }
    } catch {
      // Fallback
    }

    const currentList = SupabaseBackend.socialAccountsMemory.get(scoped) || [];
    const filtered = currentList.filter((a) => a._id !== id);
    if (existing?.isActive && filtered.length > 0) {
      filtered[0].isActive = true;
      filtered[0].updatedAt = new Date();
    }
    SupabaseBackend.socialAccountsMemory.set(scoped, filtered);
  }

  async setActiveSocialAccount(workspaceId: string, id: string): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const acc = await this.getSocialAccount(scoped, id);
    if (!acc) throw new Error(`Social account ${id} not found.`);

    try {
      await this.client
        .from("social_accounts")
        .update({ is_active: false })
        .eq("workspace_id", scoped);

      await this.client
        .from("social_accounts")
        .update({ is_active: true, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("workspace_id", scoped);
    } catch {
      // Fallback
    }

    const currentList = SupabaseBackend.socialAccountsMemory.get(scoped) || [];
    for (const item of currentList) {
      item.isActive = item._id === id;
      item.updatedAt = new Date();
    }
    SupabaseBackend.socialAccountsMemory.set(scoped, currentList);
  }

  /* --------------------------------------------------------------------------
     IN-APP NOTIFICATIONS
     -------------------------------------------------------------------------- */
  private static inAppNotificationsMemory = new Map<string, IInAppNotification[]>();

  async createInAppNotification(
    workspaceId: string,
    notification: Omit<IInAppNotification, "_id" | "id" | "createdAt" | "updatedAt">,
  ): Promise<IInAppNotification> {
    const scoped = requireWorkspaceId(workspaceId);
    const now = new Date();
    const id = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2);

    try {
      const { data, error } = await this.client
        .from("in_app_notifications")
        .insert({
          id,
          workspace_id: scoped,
          user_id: notification.userId ?? null,
          event_type: notification.eventType,
          title: notification.title,
          message: notification.message,
          publication_id: notification.publicationId ?? null,
          content_id: notification.contentId ?? null,
          action_url: notification.actionUrl ?? null,
          is_read: notification.isRead ?? false,
          read_at: notification.readAt ? notification.readAt.toISOString() : null,
          idempotency_key: notification.idempotencyKey ?? null,
          metadata: notification.metadata ?? {},
          created_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .select()
        .single();

      if (!error && data) {
        return mapInAppNotification(data as InAppNotificationRow);
      }
      if (error && (error.code === "23505" || error.message?.includes("unique"))) {
        const { data: existing } = await this.client
          .from("in_app_notifications")
          .select()
          .eq("workspace_id", scoped)
          .eq("idempotency_key", notification.idempotencyKey)
          .single();
        if (existing) {
          return mapInAppNotification(existing as InAppNotificationRow);
        }
      }
    } catch {
      // Fallback to memory
    }

    const currentList = SupabaseBackend.inAppNotificationsMemory.get(scoped) || [];
    if (notification.idempotencyKey) {
      const existing = currentList.find((n) => n.idempotencyKey === notification.idempotencyKey);
      if (existing) return { ...existing };
    }
    const created: IInAppNotification = {
      _id: id,
      id,
      ...notification,
      workspaceId: scoped,
      isRead: notification.isRead ?? false,
      createdAt: now,
      updatedAt: now,
    };
    currentList.unshift(created);
    SupabaseBackend.inAppNotificationsMemory.set(scoped, currentList);
    return { ...created };
  }

  async listInAppNotifications(
    workspaceId: string,
    opts?: { limit?: number; unreadOnly?: boolean },
  ): Promise<IInAppNotification[]> {
    const scoped = requireWorkspaceId(workspaceId);

    try {
      let query = this.client
        .from("in_app_notifications")
        .select()
        .eq("workspace_id", scoped)
        .order("created_at", { ascending: false });

      if (opts?.unreadOnly) {
        query = query.eq("is_read", false);
      }
      if (opts?.limit) {
        query = query.limit(opts.limit);
      }

      const { data, error } = await query;
      if (!error && data) {
        return (data as InAppNotificationRow[]).map(mapInAppNotification);
      }
    } catch {
      // Fallback
    }

    let items = (SupabaseBackend.inAppNotificationsMemory.get(scoped) || []).slice();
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
    const now = new Date();

    try {
      const { error } = await this.client
        .from("in_app_notifications")
        .update({ is_read: true, read_at: now.toISOString(), updated_at: now.toISOString() })
        .eq("workspace_id", scoped)
        .eq("id", notificationId);

      if (!error) return true;
    } catch {
      // Fallback
    }

    const items = SupabaseBackend.inAppNotificationsMemory.get(scoped) || [];
    const target = items.find((n) => n._id === notificationId || n.id === notificationId);
    if (target) {
      target.isRead = true;
      target.readAt = now;
      target.updatedAt = now;
      return true;
    }
    return false;
  }

  async markAllInAppNotificationsRead(workspaceId: string): Promise<number> {
    const scoped = requireWorkspaceId(workspaceId);
    const now = new Date();

    try {
      const { data, error } = await this.client
        .from("in_app_notifications")
        .update({ is_read: true, read_at: now.toISOString(), updated_at: now.toISOString() })
        .eq("workspace_id", scoped)
        .eq("is_read", false)
        .select();

      if (!error && data) {
        return data.length;
      }
    } catch {
      // Fallback
    }

    const items = SupabaseBackend.inAppNotificationsMemory.get(scoped) || [];
    let count = 0;
    for (const item of items) {
      if (!item.isRead) {
        item.isRead = true;
        item.readAt = now;
        item.updatedAt = now;
        count++;
      }
    }
    return count;
  }

  async getUnreadNotificationCount(workspaceId: string): Promise<number> {
    const scoped = requireWorkspaceId(workspaceId);

    try {
      const { count, error } = await this.client
        .from("in_app_notifications")
        .select("*", { count: "exact", head: true })
        .eq("workspace_id", scoped)
        .eq("is_read", false);

      if (!error && typeof count === "number") {
        return count;
      }
    } catch {
      // Fallback
    }

    const items = SupabaseBackend.inAppNotificationsMemory.get(scoped) || [];
    return items.filter((n) => !n.isRead).length;
  }

  /* --------------------------------------------------------------------------
     SYSTEM-WIDE DAILY TRENDING TOPIC CACHE
     --------------------------------------------------------------------------
     Cross-tenant on purpose. These tables hold no workspace/user reference, so
     the service-role client is the only writer and every read is reached from
     code that has already resolved an authenticated workspace or is the
     scheduled refresh.
     -------------------------------------------------------------------------- */

  async listAllWorkspaceInterests(): Promise<IWorkspaceInterest[]> {
    const { data, error } = await this.client
      .from("workspace_interests")
      .select()
      .order("created_at", { ascending: false });
    if (error) fail("listAllWorkspaceInterests", error);
    return (data as WorkspaceInterestRow[]).map(mapWorkspaceInterest);
  }

  async getTrendingBatch(key: TrendingBatchKey): Promise<ITrendingBatch | null> {
    const { data, error } = await this.client
      .from("trending_batches")
      .select()
      .eq("batch_date", key.batchDate)
      .eq("interest_fingerprint", key.interestFingerprint)
      .eq("taxonomy_version", key.taxonomyVersion)
      .eq("discovery_language", key.discoveryLanguage)
      .eq("discovery_region", key.discoveryRegion)
      .maybeSingle();
    if (error) fail("getTrendingBatch", error);
    return data ? mapTrendingBatch(data as TrendingBatchRow) : null;
  }

  async createTrendingBatch(
    batch: Omit<
      ITrendingBatch,
      "_id" | "createdAt" | "updatedAt" | "attemptCount" | "maxAttempts"
    > & { maxAttempts?: number },
  ): Promise<ITrendingBatch> {
    const now = new Date();
    const row = {
      batch_date: batch.batchDate,
      interest_fingerprint: batch.interestFingerprint,
      canonical_interest_ids: batch.canonicalInterestIds,
      taxonomy_version: batch.taxonomyVersion,
      discovery_language: batch.discoveryLanguage,
      discovery_region: batch.discoveryRegion,
      status: batch.status,
      candidates: batch.candidates,
      source_evidence: batch.sourceEvidence,
      llm_ranking_calls: batch.llmRankingCalls ?? 0,
      max_attempts: batch.maxAttempts ?? 3,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    };

    // The unique index on the logical key is what makes this insert-if-absent.
    // A conflicting concurrent insert is not an error here — it is the
    // expected outcome of two users hitting a cold cache at the same moment.
    const { data, error } = await this.client
      .from("trending_batches")
      .insert(row)
      .select()
      .single();

    if (!error && data) return mapTrendingBatch(data as TrendingBatchRow);
    if (error && error.code !== "23505") fail("createTrendingBatch", error);

    const existing = await this.getTrendingBatch(batch);
    if (!existing) fail("createTrendingBatch", { message: "insert conflicted but row not found" });
    return existing;
  }

  async claimTrendingBatches(
    workerId: string,
    batchSize: number,
    opts?: { batchDate?: string; key?: TrendingBatchKey },
  ): Promise<ITrendingBatch[]> {
    // A cold-cache request claims one exact key. The SQL function is the
    // durable cross-instance coordination boundary; the unique index alone
    // only deduplicates row creation, not provider work.
    try {
      const { data, error } = opts?.key
        ? await this.client.rpc("claim_trending_batch", {
            p_worker_id: workerId,
            p_batch_date: opts.key.batchDate,
            p_interest_fingerprint: opts.key.interestFingerprint,
            p_taxonomy_version: opts.key.taxonomyVersion,
            p_discovery_language: opts.key.discoveryLanguage,
            p_discovery_region: opts.key.discoveryRegion,
            p_lease_seconds: Math.floor(STALE_TRENDING_BATCH_LOCK_MS / 1000),
          })
        : await this.client.rpc("claim_trending_batches", {
            p_worker_id: workerId,
            p_batch_size: batchSize,
            p_batch_date: opts?.batchDate ?? null,
            p_stale_after_seconds: Math.floor(STALE_TRENDING_BATCH_LOCK_MS / 1000),
          });

      if (!error && Array.isArray(data)) {
        return (data as TrendingBatchRow[]).map(mapTrendingBatch);
      }
    } catch {
      // Fall through to the JS fallback below.
    }

    // Fallback for environments where the RPC migration is not installed.
    // Conditional updates still provide compare-and-set claim behavior.
    const now = new Date();
    const nowIso = now.toISOString();
    const staleBefore = new Date(now.getTime() - STALE_TRENDING_BATCH_LOCK_MS).toISOString();
    const leaseIso = new Date(now.getTime() + STALE_TRENDING_BATCH_LOCK_MS).toISOString();

    const { data: expired, error: expiredErr } = await this.client
      .from("trending_batches")
      .select()
      .eq("status", "running")
      .or(
        `lease_expires_at.lte.${nowIso},and(lease_expires_at.is.null,locked_at.lte.${staleBefore})`,
      );
    if (expiredErr) fail("claimTrendingBatches", expiredErr);
    for (const row of (expired ?? []) as TrendingBatchRow[]) {
      if ((row.attempt_count ?? 0) < (row.max_attempts ?? TRENDING_MAX_ATTEMPTS)) continue;
      await this.client
        .from("trending_batches")
        .update({
          status: "failed",
          last_error: "Lease expired after the final attempt.",
          next_attempt_at: null,
          locked_at: null,
          locked_by: null,
          lease_expires_at: null,
          updated_at: nowIso,
        })
        .eq("id", row.id)
        .eq("status", "running")
        .eq("attempt_count", row.attempt_count)
        .select()
        .maybeSingle();
    }

    let query = this.client
      .from("trending_batches")
      .select()
      .or(
        `and(status.eq.pending,attempt_count.lt.${TRENDING_MAX_ATTEMPTS}),` +
          `and(status.eq.failed,attempt_count.lt.${TRENDING_MAX_ATTEMPTS},or(next_attempt_at.is.null,next_attempt_at.lte.${nowIso})),` +
          `and(status.eq.running,attempt_count.lt.${TRENDING_MAX_ATTEMPTS},or(lease_expires_at.lte.${nowIso},and(lease_expires_at.is.null,locked_at.lte.${staleBefore}))),` +
          `and(status.eq.ready,source_evidence->>expiresAt.lte.${nowIso})`,
      )
      .order("batch_date", { ascending: true })
      .limit(batchSize);

    if (opts?.key) {
      query = query
        .eq("batch_date", opts.key.batchDate)
        .eq("interest_fingerprint", opts.key.interestFingerprint)
        .eq("taxonomy_version", opts.key.taxonomyVersion)
        .eq("discovery_language", opts.key.discoveryLanguage)
        .eq("discovery_region", opts.key.discoveryRegion);
    } else if (opts?.batchDate) {
      query = query.eq("batch_date", opts.batchDate);
    }
    const { data: candidates, error: findErr } = await query;
    if (findErr) fail("claimTrendingBatches", findErr);

    const claimed: ITrendingBatch[] = [];

    // A contender must still match the selected status, generation, and due
    // predicate when its conditional update reaches the database.
    for (const row of (candidates ?? []) as TrendingBatchRow[]) {
      let claimQuery = this.client
        .from("trending_batches")
        .update({
          status: "running",
          locked_at: nowIso,
          locked_by: workerId,
          lease_expires_at: leaseIso,
          started_at: row.started_at ?? nowIso,
          attempt_count:
            row.status === "ready" ? 1 : (row.attempt_count ?? 0) + 1,
          next_attempt_at: null,
          updated_at: nowIso,
        })
        .eq("id", row.id)
        .eq("status", row.status);

      if (row.status === "failed") {
        claimQuery = claimQuery.or(
          `next_attempt_at.is.null,next_attempt_at.lte.${nowIso}`,
        );
      } else if (row.status === "running") {
        claimQuery = claimQuery.or(
          `lease_expires_at.lte.${nowIso},and(lease_expires_at.is.null,locked_at.lte.${staleBefore})`,
        );
      } else if (row.status === "ready") {
        claimQuery = claimQuery
          .filter("source_evidence->>expiresAt", "lte", nowIso);
      } else {
        claimQuery = claimQuery
          .eq("attempt_count", row.attempt_count)
          .lt("attempt_count", row.max_attempts ?? TRENDING_MAX_ATTEMPTS);
      }

      const { data: updated, error: claimErr } = await claimQuery.select().maybeSingle();
      if (!claimErr && updated) {
        claimed.push(mapTrendingBatch(updated as TrendingBatchRow));
      }
    }

    return claimed;
  }

  async updateTrendingBatch(
    id: string,
    update: Partial<Omit<ITrendingBatch, "_id" | "batchDate" | "interestFingerprint">>,
    expectedClaim?: TrendingClaimFence,
    options?: { expectedStatus?: ITrendingBatch["status"] },
  ): Promise<ITrendingBatch | null> {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (update.status !== undefined) patch.status = update.status;
    if (update.candidates !== undefined) patch.candidates = update.candidates;
    if (update.sourceEvidence !== undefined) patch.source_evidence = update.sourceEvidence;
    if (update.llmRankingCalls !== undefined) patch.llm_ranking_calls = update.llmRankingCalls;
    if (update.canonicalInterestIds !== undefined)
      patch.canonical_interest_ids = update.canonicalInterestIds;
    if (Object.prototype.hasOwnProperty.call(update, "lastError"))
      patch.last_error = update.lastError ?? null;
    if (Object.prototype.hasOwnProperty.call(update, "nextAttemptAt"))
      patch.next_attempt_at = update.nextAttemptAt
        ? new Date(update.nextAttemptAt).toISOString()
        : null;
    if (Object.prototype.hasOwnProperty.call(update, "lockedAt"))
      patch.locked_at = update.lockedAt ? new Date(update.lockedAt).toISOString() : null;
    if (Object.prototype.hasOwnProperty.call(update, "lockedBy"))
      patch.locked_by = update.lockedBy ?? null;
    if (Object.prototype.hasOwnProperty.call(update, "leaseExpiresAt"))
      patch.lease_expires_at = update.leaseExpiresAt
        ? new Date(update.leaseExpiresAt).toISOString()
        : null;
    if (update.startedAt !== undefined)
      patch.started_at = update.startedAt ? new Date(update.startedAt).toISOString() : null;
    if (update.completedAt !== undefined)
      patch.completed_at = update.completedAt ? new Date(update.completedAt).toISOString() : null;

    let query = this.client
      .from("trending_batches")
      .update(patch)
      .eq("id", id);
    if (options?.expectedStatus) {
      query = query.eq("status", options.expectedStatus);
    }
    if (expectedClaim) {
      query = query
        .eq("status", "running")
        .eq("locked_by", expectedClaim.workerId)
        .eq("attempt_count", expectedClaim.attemptCount)
        .gt("lease_expires_at", new Date().toISOString());
    }
    const { data, error } = await query.select().maybeSingle();

    if (error) fail("updateTrendingBatch", error);
    return data ? mapTrendingBatch(data as TrendingBatchRow) : null;
  }

  async getLatestReadyTrendingBatch(
    interestFingerprint: string,
    dims: Omit<TrendingBatchKey, "batchDate" | "interestFingerprint">,
    beforeDate: string,
    notBeforeDate?: string,
  ): Promise<ITrendingBatch | null> {
    let query = this.client
      .from("trending_batches")
      .select()
      .eq("interest_fingerprint", interestFingerprint)
      .eq("taxonomy_version", dims.taxonomyVersion)
      .eq("discovery_language", dims.discoveryLanguage)
      .eq("discovery_region", dims.discoveryRegion)
      .eq("status", "ready")
      .lt("batch_date", beforeDate)
      .order("batch_date", { ascending: false })
      .limit(1);
    if (notBeforeDate) query = query.gte("batch_date", notBeforeDate);
    const { data, error } = await query.maybeSingle();

    if (error) fail("getLatestReadyTrendingBatch", error);
    return data ? mapTrendingBatch(data as TrendingBatchRow) : null;
  }

  async countReadyTrendingBatches(batchDate: string): Promise<number> {
    const { count, error } = await this.client
      .from("trending_batches")
      .select("id", { count: "exact", head: true })
      .eq("batch_date", batchDate)
      .eq("status", "ready");
    if (error) fail("countReadyTrendingBatches", error);
    return typeof count === "number" ? count : 0;
  }

  async deleteTrendingBatchesBefore(batchDate: string): Promise<number> {
    // A batch still being built is never pruned; it is live work, not history.
    const { data, error } = await this.client
      .from("trending_batches")
      .delete()
      .lt("batch_date", batchDate)
      .in("status", ["ready", "failed", "pending"])
      .select("id");
    if (error) fail("deleteTrendingBatchesBefore", error);
    return (data ?? []).length;
  }

  /* --------------------------------------------------------------------------
     DURABLE EMAIL DELIVERY LEDGER
     --------------------------------------------------------------------------
     Backed by `public.email_deliveries` (migration 0016). The table is
     service-role only and may not exist in an environment until the migration
     is applied manually. In that case (or during any ledger outage) the code
     degrades to an in-process Map and reports `durable: false` to the service.
     Email must never be blocked by a ledger problem, and a ledger failure must
     never be surfaced as a publication/account failure.
     -------------------------------------------------------------------------- */
  private static emailDeliveriesMemory = new Map<string, EmailDeliveryRecord>();
  private static emailLedgerWarned = false;

  private warnEmailLedgerFallback(): void {
    if (SupabaseBackend.emailLedgerWarned) return;
    SupabaseBackend.emailLedgerWarned = true;
    // Deliberately contains no table names, recipient addresses or error
    // bodies: this runs in every server process and is not a debugging dump.
    console.warn("[email] Durable email ledger unavailable; using in-process fallback.");
  }

  async reserveSlotOccurrence(input: {
    workspaceId: string;
    slotId: string;
    localDate: string;
    scheduledAt: Date;
    expectedRevision: number;
    origin?: string;
  }): Promise<{ occurrenceId: string; scheduledAt: Date; created: boolean; conflict: boolean }> {
    const { data, error } = await this.client.rpc("reserve_scheduled_slot_occurrence", {
      p_workspace_id: input.workspaceId,
      p_slot_id: input.slotId,
      p_local_date: input.localDate,
      p_scheduled_at: input.scheduledAt.toISOString(),
      p_expected_revision: input.expectedRevision,
      p_origin: input.origin ?? "autonomous",
    });
    if (error) {
      throw new Error(error.message || "Slot reservation failed");
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      occurrenceId: row.occurrence_id,
      scheduledAt: new Date(row.scheduled_at),
      created: row.created === true,
      conflict: row.conflict === true,
    };
  }

  async reserveIdeaForOccurrence(workspaceId: string, occurrenceId: string): Promise<string | null> {
    const { data, error } = await this.client.rpc("reserve_idea_for_occurrence", {
      p_workspace_id: workspaceId,
      p_occurrence_id: occurrenceId,
    });
    if (error) throw new Error(error.message || "Idea reservation failed");
    return data ?? null;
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
    const scoped = requireWorkspaceId(input.workspaceId);
    const { data, error } = await this.client.rpc("reserve_topic_for_schedule", {
      p_workspace_id: scoped,
      p_topic_id: input.topicId,
      p_slot_id: input.slotId ?? null,
      p_local_date: input.localDate,
      p_scheduled_at: input.scheduledAt.toISOString(),
      p_timezone: input.timezone,
      p_authorize_generation: input.authorizeGeneration,
      p_authorize_auto_publish: input.authorizeAutoPublish,
      p_replace_existing: input.replaceExisting,
      p_platform: input.platform ?? "linkedin",
      p_writing_preferences_override: input.writingPreferencesOverride ?? null,
    });
    if (error) {
      if (error.code === "23505" || /duplicate key value/i.test(error.message || "")) {
        const isTopicDup = /topic|idea/i.test(error.message || "");
        return {
          conflict: true,
          conflictCode: isTopicDup ? "IDEA_ALREADY_SCHEDULED" : "SLOT_OCCUPIED",
        };
      }
      throw new Error(error.message || "Topic schedule reservation failed");
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      throw new Error("Topic schedule reservation returned no result");
    }
    if (row.conflict) {
      return {
        conflict: true,
        conflictCode: row.conflict_code ?? "SLOT_OCCUPIED",
        existing: row.existing_occurrence_id
          ? {
              occurrenceId: row.existing_occurrence_id,
              status: row.existing_status ?? undefined,
              origin: row.existing_origin ?? undefined,
              ideaId: row.existing_idea_id ?? undefined,
              publicationId: row.existing_publication_id ?? undefined,
              scheduledAt: row.existing_scheduled_at ? new Date(row.existing_scheduled_at) : undefined,
            }
          : undefined,
      };
    }
    return {
      conflict: false,
      occurrenceId: row.occurrence_id,
      scheduledAt: row.scheduled_at ? new Date(row.scheduled_at) : input.scheduledAt,
      status: (row.status as OccurrenceStatus) ?? "planned",
      replacedOccurrenceId: row.replaced_occurrence_id ?? undefined,
      replacedPublicationId: row.replaced_publication_id ?? undefined,
    };
  }

  private mapSlotOccurrence(r: any): IScheduledSlotOccurrence {
    return {
      _id: r.id,
      workspaceId: r.workspace_id,
      slotId: r.slot_id ?? null,
      localDate: r.local_date,
      scheduledAt: new Date(r.scheduled_at),
      preparationAt: r.preparation_at ? new Date(r.preparation_at) : null,
      timezone: r.timezone ?? null,
      platform: (r.platform as SocialPlatform) || "linkedin",
      title: r.title ?? null,
      ideaId: r.idea_id ?? null,
      publicationId: r.publication_id ?? null,
      origin: (r.origin as OccurrenceOrigin) || "autonomous",
      status: (r.status as OccurrenceStatus) || "planned",
      authorizeGeneration: r.authorize_generation ?? false,
      authorizeAutoPublish: r.authorize_auto_publish ?? false,
      errorMessage: r.error_message ?? null,
      cancelledAt: r.cancelled_at ? new Date(r.cancelled_at) : null,
      writingPreferencesOverride: r.writing_preferences_override ?? null,
      idempotencyKey: r.idempotency_key,
      scheduleRevision: r.schedule_revision ?? 1,
      createdAt: r.created_at ? new Date(r.created_at) : undefined,
      updatedAt: r.updated_at ? new Date(r.updated_at) : undefined,
    };
  }

  async listSlotOccurrences(
    workspaceId: string,
    opts?: {
      from?: Date;
      to?: Date;
      status?: OccurrenceStatus[];
      limit?: number;
    },
  ): Promise<IScheduledSlotOccurrence[]> {
    const scoped = requireWorkspaceId(workspaceId);
    let query = this.client
      .from("scheduled_slot_occurrences")
      .select()
      .eq("workspace_id", scoped)
      .order("scheduled_at", { ascending: true });
    if (opts?.from) query = query.gte("scheduled_at", opts.from.toISOString());
    if (opts?.to) query = query.lte("scheduled_at", opts.to.toISOString());
    if (opts?.status && opts.status.length > 0) query = query.in("status", opts.status);
    if (opts?.limit) query = query.limit(opts.limit);
    const { data, error } = await query;
    if (error) fail("listSlotOccurrences", error);
    return (data ?? []).map((r: any) => this.mapSlotOccurrence(r));
  }

  async getSlotOccurrenceById(
    workspaceId: string,
    occurrenceId: string,
  ): Promise<IScheduledSlotOccurrence | null> {
    const scoped = requireWorkspaceId(workspaceId);
    if (!isUuid(occurrenceId)) return null;
    const { data, error } = await this.client
      .from("scheduled_slot_occurrences")
      .select()
      .eq("workspace_id", scoped)
      .eq("id", occurrenceId)
      .maybeSingle();
    if (error) fail("getSlotOccurrenceById", error);
    return data ? this.mapSlotOccurrence(data) : null;
  }

  async updateSlotOccurrence(
    workspaceId: string,
    occurrenceId: string,
    update: Partial<IScheduledSlotOccurrence>,
  ): Promise<IScheduledSlotOccurrence> {
    const scoped = requireWorkspaceId(workspaceId);
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (update.slotId !== undefined) row.slot_id = update.slotId;
    if (update.localDate !== undefined) row.local_date = update.localDate;
    if (update.scheduledAt !== undefined) row.scheduled_at = new Date(update.scheduledAt).toISOString();
    if (update.preparationAt !== undefined) {
      row.preparation_at = update.preparationAt ? new Date(update.preparationAt).toISOString() : null;
    }
    if (update.timezone !== undefined) row.timezone = update.timezone;
    if (update.platform !== undefined) row.platform = update.platform;
    if (update.title !== undefined) row.title = update.title;
    if (update.ideaId !== undefined) row.idea_id = update.ideaId;
    if (update.publicationId !== undefined) row.publication_id = update.publicationId;
    if (update.origin !== undefined) row.origin = update.origin;
    if (update.status !== undefined) row.status = update.status;
    if (update.authorizeGeneration !== undefined) row.authorize_generation = update.authorizeGeneration;
    if (update.authorizeAutoPublish !== undefined) row.authorize_auto_publish = update.authorizeAutoPublish;
    if (update.errorMessage !== undefined) row.error_message = update.errorMessage;
    if (update.cancelledAt !== undefined) {
      row.cancelled_at = update.cancelledAt ? new Date(update.cancelledAt).toISOString() : null;
    }
    if (update.writingPreferencesOverride !== undefined) {
      row.writing_preferences_override = update.writingPreferencesOverride;
    }
    const { data, error } = await this.client
      .from("scheduled_slot_occurrences")
      .update(row)
      .eq("workspace_id", scoped)
      .eq("id", occurrenceId)
      .select()
      .single();
    if (error || !data) fail("updateSlotOccurrence", error);
    return this.mapSlotOccurrence(data);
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
    // ONE conditional PostgREST update: the workspace/status/publication
    // (and, when provided, scheduled_at) predicates are part of the same
    // statement as the write, so there is no read-guard-then-write window
    // against a concurrent cancel, publication-link, or reschedule. Zero
    // rows updated means the conditions no longer hold — not an error.
    let query = this.client
      .from("scheduled_slot_occurrences")
      .update({
        status: update.status,
        error_message: update.errorMessage,
        updated_at: new Date().toISOString(),
      })
      .eq("workspace_id", scoped)
      .eq("id", occurrenceId)
      .in("status", ["planned", "preparing"])
      .is("publication_id", null);
    if (update.expectedScheduledAt) {
      query = query.eq("scheduled_at", new Date(update.expectedScheduledAt).toISOString());
    }
    const { data, error } = await query.select("id");
    if (error) fail("terminalizeSlotOccurrenceIfActive", error);
    return (data?.length ?? 0) > 0;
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
    // ONE conditional PostgREST update: workspace/status/publication
    // predicates (and, when provided, scheduled_at equality) are part of
    // the same statement as the write, so there is no read-guard-then-write
    // window. The publication predicate admits an unlinked occurrence or
    // one already linked to THIS publication — never one linked elsewhere.
    // publicationId is a uuid (comma-safe) in the .or() filter. Zero rows
    // updated means the conditions no longer hold — not an error.
    let query = this.client
      .from("scheduled_slot_occurrences")
      .update({
        status: update.status,
        error_message: update.errorMessage,
        publication_id: update.publicationId,
        updated_at: new Date().toISOString(),
      })
      .eq("workspace_id", scoped)
      .eq("id", occurrenceId)
      .in("status", [
        "planned",
        "preparing",
        "awaiting_approval",
        "scheduled",
        "publishing",
        "needs_reconciliation",
        "needs_attention",
      ])
      .or(`publication_id.is.null,publication_id.eq.${update.publicationId}`);
    if (update.expectedScheduledAt) {
      query = query.eq("scheduled_at", new Date(update.expectedScheduledAt).toISOString());
    }
    const { data, error } = await query.select("id");
    if (error) fail("terminalizeLinkedSlotOccurrence", error);
    return (data?.length ?? 0) > 0;
  }

  async cancelAutomationJobsForOccurrence(
    workspaceId: string,
    occurrenceId: string,
    reason = "Occurrence cancelled by user.",
  ): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const nowIso = new Date().toISOString();
    const { error } = await this.client
      .from("automation_jobs")
      .update({
        status: "dead_letter",
        last_error: reason,
        locked_at: null,
        locked_by: null,
        claim_token: null,
        failed_at: nowIso,
        updated_at: nowIso,
      })
      .eq("workspace_id", scoped)
      .in("status", ["queued", "processing"])
      .eq("payload->>occurrenceId", occurrenceId);
    if (error) fail("cancelAutomationJobsForOccurrence", error);
  }

  async updateAutomationJobTimingForOccurrence(
    workspaceId: string,
    occurrenceId: string,
    newRunAt: Date,
  ): Promise<void> {
    const scoped = requireWorkspaceId(workspaceId);
    const nowIso = new Date().toISOString();
    const { error } = await this.client
      .from("automation_jobs")
      .update({
        run_at: newRunAt.toISOString(),
        updated_at: nowIso,
      })
      .eq("workspace_id", scoped)
      .eq("status", "queued")
      .eq("payload->>occurrenceId", occurrenceId);
    if (error) fail("updateAutomationJobTimingForOccurrence", error);
  }

  async claimEmailDelivery(
    claim: EmailDeliveryClaim,
    now: Date = new Date(),
  ): Promise<EmailDeliveryClaimResult> {
    // A workspace id that is not a UUID (legacy fixtures) must not make the
    // FK insert fail and demote every delivery to the volatile fallback.
    const workspaceId =
      claim.workspaceId && isUuid(claim.workspaceId) ? claim.workspaceId : null;

    try {
      const { data, error } = await this.client
        .from("email_deliveries")
        .insert({
          idempotency_key: claim.idempotencyKey,
          workspace_id: workspaceId,
          event_type: claim.event,
          recipient_email: claim.recipientEmail,
          recipient_name: claim.recipientName ?? null,
          status: "pending",
          attempts: 0,
          payload: claim.payload ?? {},
          created_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .select()
        .single();

      if (!error && data) {
        return {
          claimed: true,
          durable: true,
          record: mapEmailDelivery(data as EmailDeliveryRow),
        };
      }

      if (
        error &&
        (error.code === "23505" ||
          error.message?.toLowerCase().includes("duplicate key"))
      ) {
        try {
          const { data: existing } = await this.client
            .from("email_deliveries")
            .select()
            .eq("idempotency_key", claim.idempotencyKey)
            .maybeSingle();
          if (existing) {
            return {
              claimed: false,
              durable: true,
              record: mapEmailDelivery(existing as EmailDeliveryRow),
            };
          }
        } catch {
          // Fall through to the duplicate placeholder below.
        }
        // The unique conflict proves another writer owns the key. Do not
        // resend just because the follow-up read failed.
        return {
          claimed: false,
          durable: true,
          record: {
            ...claim,
            payload: claim.payload ? { ...claim.payload } : undefined,
            status: "pending",
            attempts: 0,
            createdAt: new Date(now),
            updatedAt: new Date(now),
          },
        };
      }

      this.warnEmailLedgerFallback();
    } catch {
      this.warnEmailLedgerFallback();
    }

    return this.claimEmailDeliveryInMemory(claim, now);
  }

  async updateEmailDelivery(
    idempotencyKey: string,
    update: EmailDeliveryUpdate,
    now: Date = new Date(),
  ): Promise<void> {
    const patch: Record<string, unknown> = { updated_at: now.toISOString() };
    if (update.status !== undefined) patch.status = update.status;
    if (update.attempts !== undefined) patch.attempts = update.attempts;
    if (update.lastError !== undefined) patch.last_error = update.lastError || null;
    if (update.providerMessageId !== undefined) {
      patch.provider_message_id = update.providerMessageId;
    }
    if (update.nextRetryAt !== undefined) {
      patch.next_retry_at = update.nextRetryAt
        ? new Date(update.nextRetryAt).toISOString()
        : null;
    }

    try {
      const { data, error } = await this.client
        .from("email_deliveries")
        .update(patch)
        .eq("idempotency_key", idempotencyKey)
        .select("idempotency_key")
        .maybeSingle();

      if (!error && data) return;
      this.warnEmailLedgerFallback();
    } catch {
      this.warnEmailLedgerFallback();
    }

    this.updateEmailDeliveryInMemory(idempotencyKey, update, now);
  }

  async getEmailDelivery(
    idempotencyKey: string,
  ): Promise<EmailDeliveryRecord | null> {
    try {
      const { data, error } = await this.client
        .from("email_deliveries")
        .select()
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (!error && data) return mapEmailDelivery(data as EmailDeliveryRow);
      if (error) this.warnEmailLedgerFallback();
    } catch {
      this.warnEmailLedgerFallback();
    }

    return this.getEmailDeliveryInMemory(idempotencyKey);
  }

  async listRetryableEmailDeliveries(
    now: Date,
    limit: number = 25,
  ): Promise<EmailDeliveryRecord[]> {
    const cap = Math.min(Math.max(Math.floor(limit) || 25, 1), 100);
    const nowIso = now.toISOString();
    const stalePendingBefore = new Date(
      now.getTime() - 10 * 60 * 1000,
    ).toISOString();

    const memoryRecords = this.listRetryableEmailDeliveriesInMemory(now, cap);

    try {
      const { data, error } = await this.client
        .from("email_deliveries")
        .select()
        .or(
          `and(status.eq.failed,next_retry_at.lte.${nowIso}),` +
            `and(status.eq.pending,created_at.lt.${stalePendingBefore})`,
        )
        .order("next_retry_at", { ascending: true, nullsFirst: false })
        .limit(cap);

      if (!error && data) {
        const merged = new Map<string, EmailDeliveryRecord>();
        for (const record of memoryRecords) {
          merged.set(record.idempotencyKey, record);
        }
        for (const row of data as EmailDeliveryRow[]) {
          const record = mapEmailDelivery(row);
          merged.set(record.idempotencyKey, record);
        }
        return [...merged.values()]
          .sort(
            (a, b) =>
              (a.nextRetryAt?.getTime() ?? a.createdAt.getTime()) -
                (b.nextRetryAt?.getTime() ?? b.createdAt.getTime()) ||
              a.createdAt.getTime() - b.createdAt.getTime(),
          )
          .slice(0, cap);
      }

      this.warnEmailLedgerFallback();
    } catch {
      this.warnEmailLedgerFallback();
    }

    return memoryRecords;
  }

  private claimEmailDeliveryInMemory(
    claim: EmailDeliveryClaim,
    now: Date,
  ): EmailDeliveryClaimResult {
    const existing = SupabaseBackend.emailDeliveriesMemory.get(
      claim.idempotencyKey,
    );
    if (existing) {
      return {
        claimed: false,
        durable: false,
        record: cloneEmailDeliveryRecord(existing),
      };
    }

    const record: EmailDeliveryRecord = {
      ...claim,
      payload: claim.payload ? { ...claim.payload } : undefined,
      status: "pending",
      attempts: 0,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    };
    SupabaseBackend.emailDeliveriesMemory.set(claim.idempotencyKey, record);
    return {
      claimed: true,
      durable: false,
      record: cloneEmailDeliveryRecord(record),
    };
  }

  private updateEmailDeliveryInMemory(
    idempotencyKey: string,
    update: EmailDeliveryUpdate,
    now: Date,
  ): void {
    const record = SupabaseBackend.emailDeliveriesMemory.get(idempotencyKey);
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
  }

  private getEmailDeliveryInMemory(
    idempotencyKey: string,
  ): EmailDeliveryRecord | null {
    const record = SupabaseBackend.emailDeliveriesMemory.get(idempotencyKey);
    return record ? cloneEmailDeliveryRecord(record) : null;
  }

  private listRetryableEmailDeliveriesInMemory(
    now: Date,
    limit: number,
  ): EmailDeliveryRecord[] {
    const nowMs = now.getTime();
    const stalePendingBefore = nowMs - 10 * 60 * 1000;

    return [...SupabaseBackend.emailDeliveriesMemory.values()]
      .filter((record) => {
        if (record.status === "failed") {
          return !!record.nextRetryAt && record.nextRetryAt.getTime() <= nowMs;
        }
        if (record.status === "pending") {
          return record.createdAt.getTime() <= stalePendingBefore;
        }
        return false;
      })
      .sort(
        (a, b) =>
          (a.nextRetryAt?.getTime() ?? a.createdAt.getTime()) -
            (b.nextRetryAt?.getTime() ?? b.createdAt.getTime()) ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .slice(0, limit)
      .map(cloneEmailDeliveryRecord);
  }

  async recordOAuthStateNonce(input: {
    nonce: string;
    userId: string;
    workspaceId: string;
    platform: string;
    expiresAt: Date;
  }): Promise<void> {
    const { error } = await this.client.from("oauth_state_nonces").insert({
      nonce: input.nonce,
      user_id: input.userId,
      workspace_id: input.workspaceId,
      platform: input.platform,
      expires_at: input.expiresAt.toISOString(),
    });
    if (error) fail("recordOAuthStateNonce", error);
  }

  async consumeOAuthStateNonce(input: {
    nonce: string;
    userId: string;
    workspaceId: string;
    platform: string;
  }): Promise<boolean> {
    const { data, error } = await this.client.rpc("consume_oauth_state_nonce", {
      p_nonce: input.nonce,
      p_user_id: input.userId,
      p_workspace_id: input.workspaceId,
      p_platform: input.platform,
    });
    if (error) fail("consumeOAuthStateNonce", error);
    return data === true;
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function cloneEmailDeliveryRecord(
  record: EmailDeliveryRecord,
): EmailDeliveryRecord {
  return {
    ...record,
    payload: record.payload ? { ...record.payload } : undefined,
    nextRetryAt: record.nextRetryAt ? new Date(record.nextRetryAt) : undefined,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  };
}
