import { randomUUID } from "crypto";
import {
  type CycleResult,
  type IActivity,
  type ITopic,
  type IPersona,
  type IPersonaStory,
  type PostingFrequency,
} from "@/lib/types";
import { enqueuePublishJob } from "@/lib/automation/queue";
import type { StorageBackend } from "@/lib/db/backend";
import { ensureStore } from "@/lib/db/connect";
import { discoverTopics, discoverTopicsWithReport } from "@/lib/agent/discovery";
import { isDuplicateTopic, saveDiscoveredTopic } from "@/lib/agent/memory";
import {
  calculateTitleSimilarity,
  generateTitleHash,
  generateUrlHash,
  TITLE_SIMILARITY_THRESHOLD,
} from "@/lib/agent/deduplication";
import { evaluateTopic } from "@/lib/agent/judge";
import { checkPublishingCadence } from "@/lib/agent/cadence";
import { performDeepResearch } from "@/lib/agent/research";
import { generatePost } from "@/lib/agent/writer";
import { validatePost } from "@/lib/agent/validator";
import { ensureTrendingBatch } from "@/lib/trending/service";
import { istDateKey } from "@/lib/trending/canonical";
import {
  assessTrendCandidate,
  describeFailedGates,
  groupCandidateItems,
  isTrendAssessment,
  summarizeTrendAssessment,
} from "@/lib/trending/evidence";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import {
  runQualityGate,
  type GateInput,
} from "@/lib/content/qualityGate";
import {
  validateFinalPost,
  type FinalValidationIssue,
} from "@/lib/content/finalValidator";
import { resolveContentTargets } from "@/lib/content/validator";
import { retrieveRelevantStories } from "@/lib/content/stories";
import { buildEvidence } from "@/lib/content/evidence";
import { compactResearchText } from "@/lib/content/generator";
import { selectHookFormula } from "@/lib/content/hookFormulas";
import type { TrendAssessment, TrendSourceEvidence } from "@/lib/types";
import {
  hasUsableUserLLMCredentials,
  requireUsableUserLLMCredentials,
} from "@/lib/security/userLlmCredentials";
import { AIProviderRequiredError, LLMUnavailableError } from "@/lib/llm/errors";
import type { UserLLMCredentials } from "@/lib/llm/client";
import { enforcePlatformAvailable } from "@/lib/platformAvailability";

const STALE_LOCK_MS = 15 * 60 * 1000;
const MAX_EVALUATED_PER_CYCLE = 20;
// Mirrors the dispatcher missed-deadline policy (dispatcher.ts
// handlePublishJob guard); strictly-greater comparison.
const PUBLISH_DEADLINE_GRACE_MS = 15 * 60 * 1000;

/** Deduplicate evidence records by source identity, keeping the first. */
function mergeEvidence(
  records: readonly TrendSourceEvidence[],
): TrendSourceEvidence[] {
  // One record per (source, canonical page). The shared-batch candidate is rebuilt
  // as a DiscoveredItem WITHOUT providerId/activity, so its evidence record and the
  // batch's own record (which carries the provider's activity, e.g. Hacker News
  // points) describe the same page. Keying on providerId kept both and the trend
  // gate read the first, activity-less one, so no single-source HN story could
  // qualify. Merge them and keep the richer fields.
  const indexByKey = new Map<string, number>();
  const out: TrendSourceEvidence[] = [];
  for (const record of records) {
    const key = `${record.sourceKey}|${record.canonicalUrl}`;
    const at = indexByKey.get(key);
    if (at === undefined) {
      indexByKey.set(key, out.length);
      out.push(record);
      continue;
    }
    out[at] = {
      ...out[at],
      ...Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined)),
    } as TrendSourceEvidence;
  }
  return out;
}

async function logActivity(
  workspaceId: string,
  activity: Omit<IActivity, "timestamp" | "workspaceId">,
  customStore?: StorageBackend,
): Promise<void> {
  const store = customStore ?? (await ensureStore());
  await store.saveActivity(workspaceId, {
    workspaceId,
    timestamp: new Date(),
    ...activity,
  });
}

export async function acquireAutonomousTopicClaim(
  store: StorageBackend,
  workspaceId: string,
  topicId: string,
): Promise<string | null> {
  if (!topicId) return null;
  const claimToken = randomUUID();
  try {
    return (await store.claimTopicForAutonomousGeneration(workspaceId, topicId, claimToken, 300))
      ? claimToken
      : null;
  } catch {
    return null;
  }
}

export async function releaseAutonomousTopicClaim(
  store: StorageBackend,
  workspaceId: string,
  topicId: string,
  claimToken?: string | null,
): Promise<void> {
  if (!claimToken || !topicId) return;
  try {
    await store.releaseTopicGenerationClaim(workspaceId, topicId, claimToken);
  } catch {
    // Best-effort: the claim also expires on its own.
  }
}

/**
 * Reject a topic that failed validation. Keeps the autonomous path's
 * bookkeeping identical for both the cheap structural guard and the full
 * gate + final-validator verdict: mark the topic rejected, count it, log it.
 */
async function rejectTopicForValidation(
  store: StorageBackend,
  workspaceId: string,
  topic: ITopic,
  reason: string,
  metadata?: Record<string, unknown>,
): Promise<undefined> {
  await store.updateTopic(workspaceId, topic._id!, {
    status: "REJECTED",
    rejectionReason: reason,
  });
  const state = await store.getAgentState(workspaceId);
  await store.updateAgentState(workspaceId, {
    topicsRejected: state.topicsRejected + 1,
  });
  await logActivity(workspaceId, {
    event: "validation_failed",
    topicTitle: topic.title,
    reason,
    metadata,
  }, store);
  return undefined;
}

/**
 * Recent LinkedIn variant texts (bounded) for angle-repetition detection.
 * Mirrors the generator's best-effort loader: any failure returns [] and never
 * rejects a topic.
 */
async function loadRecentVariantTexts(
  store: StorageBackend,
  workspaceId: string,
  maxContents = 6,
  maxChars = 600,
): Promise<string[]> {
  const out: string[] = [];
  try {
    const contents = await store.listContents(workspaceId, { limit: maxContents });
    for (const content of contents.slice(0, maxContents)) {
      if (!content._id) continue;
      try {
        const variants = await store.listContentVariantsByContent(workspaceId, content._id);
        const linkedin = variants.find((v) => v.platform === "linkedin") ?? variants[0];
        if (linkedin?.text) out.push(linkedin.text.slice(0, maxChars));
      } catch {
        // Best-effort memory; ignore.
      }
    }
  } catch {
    // Best-effort memory; ignore.
  }
  return out;
}

/**
 * Evergreen synthesis fallback for autonomous occurrences with no reservable
 * topic. Synthesizes a durable, evergreen EVALUATED topic from the persona's
 * real stories and/or expertise/interest anchors so an autonomous slot can
 * still be prepared. Synthesized topics carry NO trendEvidence (never
 * fabricated) and use a synthetic `evergreen.sociq.local` URL with no
 * digits/stats/dates in the title or snippet templates. Returns the first
 * verified saved topic, or null when no candidate survives dedupe/save.
 */
async function synthesizeEvergreenTopic(
  store: StorageBackend,
  workspaceId: string,
  persona: IPersona | null | undefined,
  interestKeywords: string[] | null | undefined,
): Promise<ITopic | null> {
  const expertise = Array.isArray(persona?.expertise)
    ? persona.expertise.filter(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    )
    : [];
  const interests = Array.isArray(interestKeywords)
    ? interestKeywords.filter(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    )
    : [];

  let storyResults: Awaited<ReturnType<typeof retrieveRelevantStories>> = [];
  try {
    storyResults = expertise.length > 0 || interests.length > 0
      ? await retrieveRelevantStories(
        store,
        workspaceId,
        {
          idea: interests.join(" "),
          expertise: expertise.length > 0 ? expertise : undefined,
        },
        2,
      )
      : await retrieveRelevantStories(store, workspaceId, { idea: "", expertise: undefined }, 2);
  } catch {
    storyResults = [];
  }

  if (expertise.length === 0 && interests.length === 0 && storyResults.length === 0) {
    return null;
  }

  const pairTitle = (expertiseValue: string, interestValue: string) =>
    `${expertiseValue} for ${interestValue}: practical foundations`;
  const pairSnippet = (expertiseValue: string, interestValue: string) =>
    `Practical foundations of ${expertiseValue} in the context of ${interestValue}: core concepts, common pitfalls, and a worked approach based on established practice.`;
  const expertiseTitle = (expertiseValue: string) => `${expertiseValue}: practical foundations`;
  const expertiseSnippet = (expertiseValue: string) =>
    `Practical foundations of ${expertiseValue}: core concepts, common pitfalls, and a worked approach based on established practice.`;
  const interestTitle = (interestValue: string) => `${interestValue}: practical foundations`;
  const interestSnippet = (interestValue: string) =>
    `Practical foundations of ${interestValue}: core concepts, common pitfalls, and a worked approach based on established practice.`;

  const fallbackTitle =
    expertise.length > 0 && interests.length > 0
      ? pairTitle(expertise[0], interests[0])
      : expertise.length > 0
        ? expertiseTitle(expertise[0])
        : interests.length > 0
          ? interestTitle(interests[0])
          : null;
  const fallbackSnippet =
    expertise.length > 0 && interests.length > 0
      ? pairSnippet(expertise[0], interests[0])
      : expertise.length > 0
        ? expertiseSnippet(expertise[0])
        : interests.length > 0
          ? interestSnippet(interests[0])
          : "Practical foundations based on established practice and first-hand experience: core concepts, common pitfalls, and a worked approach based on established practice.";

  type EvergreenCandidate = { title: string; snippet: string; storyBacked: boolean };
  const candidates: EvergreenCandidate[] = [];

  // (a) Story-backed first.
  for (const { story } of storyResults.slice(0, 2)) {
    const storyTitle =
      typeof story?.title === "string" && story.title.trim().length > 0 ? story.title : null;
    const title = storyTitle ?? fallbackTitle;
    if (!title) continue;
    const excerpt =
      typeof story?.detail === "string" && story.detail.trim().length > 0
        ? story.detail.slice(0, 400)
        : null;
    const snippet = excerpt
      ? `Grounded in first-hand experience and established practice: ${excerpt}`
      : fallbackSnippet;
    candidates.push({ title, snippet, storyBacked: true });
  }

  // (b) Expertise x interest pairs (expertise outer loop, interest inner).
  for (const expertiseValue of expertise) {
    for (const interestValue of interests) {
      candidates.push({
        title: pairTitle(expertiseValue, interestValue),
        snippet: pairSnippet(expertiseValue, interestValue),
        storyBacked: false,
      });
    }
  }

  // (c) Expertise-only.
  for (const expertiseValue of expertise) {
    candidates.push({
      title: expertiseTitle(expertiseValue),
      snippet: expertiseSnippet(expertiseValue),
      storyBacked: false,
    });
  }

  // (d) Interest-only.
  for (const interestValue of interests) {
    candidates.push({
      title: interestTitle(interestValue),
      snippet: interestSnippet(interestValue),
      storyBacked: false,
    });
  }

  for (const candidate of candidates.slice(0, 12)) {
    const { title, snippet, storyBacked } = candidate;
    try {
      const url = `https://evergreen.sociq.local/topics/${generateTitleHash(title).slice(0, 16)}`;
      const urlHash = generateUrlHash(url);
      const titleHash = generateTitleHash(title);

      const existing = await store.getTopicByHash(workspaceId, urlHash, titleHash);
      if (existing) continue;

      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const recent = await store.getTopicsSince(workspaceId, sevenDaysAgo);
      if (
        recent.some(
          (topic) => calculateTitleSimilarity(title, topic.title) >= TITLE_SIMILARITY_THRESHOLD,
        )
      ) {
        continue;
      }

      let saved: ITopic | null = null;
      try {
        const topicToSave: ITopic = {
          workspaceId,
          title,
          url,
          urlHash,
          titleHash,
          source: "Manual",
          snippet,
          status: "EVALUATED",
          discoveredAt: new Date(),
          editorialScore: storyBacked ? 40 : 30,
        };
        saved = await store.saveTopic(workspaceId, topicToSave);
      } catch {
        continue;
      }
      // A silent-reuse save (e.g. 23505) returns the pre-existing row, whose
      // title will not match this candidate; treat that as a dedupe skip.
      if (saved?._id && saved.title === title) {
        return saved;
      }
    } catch {
      // Per-candidate failure: skip to the next candidate.
      continue;
    }
  }

  return null;
}

/**
 * Compute the next UTC Date corresponding to `postingTime` ("HH:mm") in `timezone`,
 * respecting `frequency` ("daily" | "weekdays" | "three_per_week").
 * Midnight discovery (00:00) schedules for the user's configured daytime slot, never 00:00.
 */
export function computeNextPostingSlot(
  now: Date,
  postingTime = "09:00",
  timezone = "Asia/Kolkata",
  frequency: PostingFrequency = "daily",
): Date {
  const [targetHourStr, targetMinStr] = (postingTime || "09:00").split(":");
  const parsedHour = Number(targetHourStr);
  const parsedMin = Number(targetMinStr);
  const targetHour = Number.isFinite(parsedHour)
    ? Math.min(23, Math.max(0, parsedHour))
    : 9;
  const targetMin = Number.isFinite(parsedMin)
    ? Math.min(59, Math.max(0, parsedMin))
    : 0;

  const getLocalParts = (d: Date) => {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "short",
      hour12: false,
    });
    const parts = Object.fromEntries(
      fmt.formatToParts(d).map((p) => [p.type, p.value]),
    );
    const hour = Number(parts.hour) % 24;
    return {
      year: Number(parts.year),
      month: Number(parts.month),
      day: Number(parts.day),
      hour,
      minute: Number(parts.minute),
      weekday: parts.weekday,
    };
  };

  const isAllowedDay = (weekday: string): boolean => {
    if (frequency === "weekdays") return !["Sat", "Sun"].includes(weekday);
    if (frequency === "three_per_week") return ["Mon", "Wed", "Fri"].includes(weekday);
    return true;
  };

  for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
    const probe = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
    const lp = getLocalParts(probe);
    if (!isAllowedDay(lp.weekday)) continue;

    const probeUtc = Date.UTC(lp.year, lp.month - 1, lp.day, 12, 0, 0, 0);
    const probeLocal = getLocalParts(new Date(probeUtc));
    const offsetMs = probeUtc - Date.UTC(
      probeLocal.year, probeLocal.month - 1, probeLocal.day,
      probeLocal.hour, probeLocal.minute, 0, 0,
    );
    const candidate = new Date(Date.UTC(lp.year, lp.month - 1, lp.day, targetHour, targetMin, 0, 0) + offsetMs);
    if (candidate.getTime() > now.getTime() + 60_000) {
      return candidate;
    }
  }
  return new Date(now.getTime() + 60 * 60 * 1000);
}

export async function publishTopic(
  workspaceId: string,
  topic: ITopic,
  totalScore: number,
  breakdown: ITopic["scoreBreakdown"],
  persona?: IPersona | null,
  customStore?: StorageBackend,
  writerCredentials: UserLLMCredentials = {},
  dependencies: {
    research?: typeof performDeepResearch;
    generate?: typeof generatePost;
  } = {},
  occurrenceScheduledAt?: Date,
  occurrenceId?: string,
  generationClaimToken?: string,
): Promise<string | undefined> {
  const store = customStore ?? (await ensureStore());
  if (occurrenceId) {
    const existingPubs = await store.listPublications(workspaceId);
    const existingPub = existingPubs.find((p) => p.occurrenceId === occurrenceId);
    if (existingPub) {
      return existingPub.metadata && typeof (existingPub.metadata as Record<string, unknown>).postId === "string"
        ? ((existingPub.metadata as Record<string, unknown>).postId as string)
        : existingPub._id;
    }
  }
  if (generationClaimToken) {
    let claimValid = false;
    if (topic._id) {
      try {
        claimValid = await store.verifyTopicGenerationClaim(workspaceId, topic._id, generationClaimToken, 300);
      } catch {
        claimValid = false;
      }
    }
    if (!claimValid) return undefined;
  }
  const research = await (dependencies.research ?? performDeepResearch)(
    topic,
    writerCredentials,
  );
  await logActivity(workspaceId, {
    event: "research_completed",
    topicTitle: topic.title,
  }, store);

  const initialAgentState = await store.getAgentState(workspaceId).catch(() => null);
  const draft = await (dependencies.generate ?? generatePost)(
    topic,
    research,
    persona,
    writerCredentials,
    {
      workspacePreferences: initialAgentState?.writingPreferences,
    },
  );
  await logActivity(workspaceId, {
    event: "post_generated",
    topicTitle: topic.title,
    metadata: {
      writerOrigin: draft.generation?.origin ?? "unknown",
      writerProvider: draft.generation?.provider,
      writerModel: draft.generation?.model,
      researchOrigin: research.origin,
      researchProvider: research.provider,
      researchModel: research.model,
      researchExtraction: research.extraction?.method,
      researchExtractionFallback: research.extraction?.fallbackReason,
    },
  }, store);


  // Cheap structural guard first: 100–400 words, hype/emoji limits, rationale
  // and source presence. This rejects obvious junk before paying for the
  // full quality gate, but on its own it is NOT proof of publishability.
  const validation = validatePost(draft, {
    writingPreferences: initialAgentState?.writingPreferences,
  });
  if (!validation.isValid) {
    return rejectTopicForValidation(
      store,
      workspaceId,
      topic,
      `Validation failed: ${validation.error}`,
      { stage: "structural-validation" },
    );
  }

  const personaName = persona?.name || "Creator";
  const idea = `${topic.title}\n${topic.snippet ?? ""}`;
  const platform = "linkedin" as const;
  // Explicit declaration + enforcement: autopilot writes only active-platform
  // drafts. No X/Instagram variant or publication is ever created here.
  enforcePlatformAvailable(platform, "autonomous content generation");
  const contentDepth = "custom" as const;
  const targetMinChars = 900;
  const targetMaxChars = 1600;

  // Autopilot drafts now pass the same Studio-grade quality gate + final
  // publishability validator before they are persisted. Reuse the existing
  // validators rather than reimplementing their rules.
  const [storyResults, recentTexts] = await Promise.all([
    retrieveRelevantStories(
      store,
      workspaceId,
      { idea: topic.title, expertise: persona?.expertise },
      2,
    ).catch(() => [] as Awaited<ReturnType<typeof retrieveRelevantStories>>),
    loadRecentVariantTexts(store, workspaceId),
  ]);
  const stories: IPersonaStory[] = storyResults.map((result) => result.story);
  const hookFormula = selectHookFormula({
    idea,
    expertise: persona?.expertise,
    storyCategories: stories.map((story) => story.category),
  });

  // Bounded research evidence: the writer was grounded on the compacted
  // research text and its key takeaways, so both are trusted claim sources.
  const compactSource = compactResearchText(research.fullText || "");
  const evidence = buildEvidence(
    { title: topic.title, url: topic.url, text: compactSource },
    idea,
  );
  const evidenceFacts = [...new Set([
    ...evidence.keyFacts,
    ...evidence.importantClaims,
    ...evidence.usefulExamples,
    ...(research.keyTakeaways || []),
  ])];

  const gateInput: GateInput = {
    text: draft.content ?? "",
    platform,
    idea,
    contentDepth,
    targetMinChars,
    targetMaxChars,
    stories,
    hookFormula,
    personaRules: persona?.rules,
    recentTexts,
    evidenceFacts,
    sourceUrl: topic.url,
  };
  const gateResult = runQualityGate(gateInput);
  const gateCodes = gateResult.issues.map((issue) => issue.code);

  // Final validator context, mirroring the Studio generation path.
  // One targeted LLM rewrite is deliberately NOT issued here: Workstream C
  // forbids a second model call per draft. The final validator's bounded
  // deterministic repair is the only post-gate text change.
  const ctx = {
    idea,
    evidenceFacts,
    stories: stories.map((story) => ({
      title: story.title,
      detail: story.detail,
      metrics: story.metrics,
      category: story.category,
    })),
    sourceUrl: topic.url,
    userUrls: idea.match(/https?:\/\/[^\s)>"']+/gi) ?? [],
  };

  // Advisory scan of the pre-repair text: recorded, never applied.
  const initialValidationCodes = validateFinalPost({
    ...ctx,
    text: gateInput.text,
  }).issues.map((issue) => issue.code);

  const finalValidation = validateFinalPost({ ...ctx, text: gateInput.text });
  const escalated: FinalValidationIssue[] = [...finalValidation.issues];
  const bounds = resolveContentTargets(platform, {
    contentDepth,
    targetMinChars,
    targetMaxChars,
  });
  if (finalValidation.text.length > bounds.maxChars) {
    escalated.push({
      code: "platform-character-limit",
      severity: "high",
      blocking: true,
      repaired: false,
      message: `Final ${platform} text exceeds its ${bounds.maxChars}-character limit.`,
    });
  } else if (bounds.minChars !== undefined && finalValidation.text.length < bounds.minChars) {
    escalated.push({
      code: "content-depth-minimum",
      severity: "high",
      blocking: true,
      repaired: false,
      message: `Final ${platform} text is below its ${bounds.minChars}-character minimum.`,
    });
  }
  // Escalation: without a rewrite, every surviving gate HIGH, plus the two
  // materially unbacked-claim MEDIUMs, is blocking. The draft does not get a
  // second chance to look better than it is.
  for (const issue of gateResult.issues) {
    if (
      issue.severity === "high" ||
      issue.code === "unsupported-claim" ||
      issue.code === "possible-fabricated-experience"
    ) {
      if (!escalated.some((existing) => existing.code === issue.code)) {
        escalated.push({
          code: issue.code,
          severity: issue.severity,
          blocking: true,
          repaired: false,
          message: `Quality-gate issue persists: ${issue.message}`,
        });
      }
    }
  }

  const blocked = escalated.some((issue) => issue.blocking);
  if (blocked) {
    const blockingCodes = [...new Set(
      escalated.filter((issue) => issue.blocking).map((issue) => issue.code),
    )];
    return rejectTopicForValidation(
      store,
      workspaceId,
      topic,
      `Final validation blocked: ${blockingCodes.join(", ")}`,
      {
        stage: "final-validation",
        gateIssues: gateCodes,
        initialValidationCodes,
        blockingIssues: blockingCodes,
      },
    );
  }

  // Repaired text is adopted only when the verdict is accept; a blocked draft
  // never becomes publishable. No Publication is created here — this persists
  // generated writing as an IPost draft only.
  const finalContent = finalValidation.repaired ? finalValidation.text : gateInput.text;

  // Provenance is stamped ONLY after acceptance. Only model-produced text that
  // passed the final validator claims validation, against the exact hash of the
  // persisted text. Deterministic template text stays explicitly unvalidated.
  const writerProvenance = draft.generation;
  const generation = buildGenerationProvenance({
    origin: writerProvenance?.origin ?? "unknown",
    provider: writerProvenance?.provider,
    model: writerProvenance?.model,
    fallbackUsed: writerProvenance?.fallbackUsed,
    fallbackFrom: writerProvenance?.fallbackFrom,
    fallbackOrigin: writerProvenance?.fallbackOrigin,
    fallbackReason: writerProvenance?.fallbackReason,
    diagnosticCode: writerProvenance?.diagnosticCode,
    validated: writerProvenance?.origin === "model",
    validatedAt:
      writerProvenance?.origin === "model" ? new Date().toISOString() : undefined,
    textSha256:
      writerProvenance?.origin === "model" ? sha256Text(finalContent) : undefined,
    validator:
      writerProvenance?.origin === "model"
        ? "final-validator"
        : writerProvenance
          ? "agent-validator"
          : "agent-writer-missing-provenance",
    researchSources: [topic.url],
  });

  // This persists generated writing, not a social publication. The post's
  // legacy timestamp is a creation time; publication truth lives on
  // IPublication and cannot be inferred here.
  const post = await store.savePost(workspaceId, {
    workspaceId,
    topicId: topic._id!,
    title: draft.title ?? topic.title,
    content: finalContent,
    summary: draft.summary ?? "",
    whySelected: draft.whySelected ?? "",
    whyNow: draft.whyNow ?? "",
    sources: draft.sources ?? [topic.url],
    editorialScore: totalScore,
    scoreBreakdown: breakdown ?? {
      technicalSignificance: 0,
      novelty: 0,
      practicalImpact: 0,
      personaAlignment: 0,
      sourceQuality: 0,
    },
    persona: personaName,
    keyTakeaways: draft.keyTakeaways ?? [],
    publishedAt: new Date(),
    generation,
  });
  await store.updateTopic(workspaceId, topic._id!, {
    status: "ACCEPTED",
  });
  await logActivity(workspaceId, {
    event: "content_generation_completed",
    topicTitle: topic.title,
    postId: post._id,
    score: totalScore,
    metadata: {
      gateIssues: gateCodes,
      initialValidationCodes,
      validator: generation.validator,
      repaired: finalValidation.repaired,
    },
  }, store);

  // Autopilot-to-Publication Bridge: ONLY schedule automatic LinkedIn publishing
  // when the workspace has explicitly enabled autonomous mode, autoPublishEnabled,
  // and publishingConsent, and the draft is model-validated with a healthy LinkedIn account.
  const agentState = await store.getAgentState(workspaceId);
  const occurrence = occurrenceId
    ? await store.getSlotOccurrenceById(workspaceId, occurrenceId).catch(() => null)
    : null;
  const isUserSelectedOccurrence = occurrence?.origin === "user_selected";

  // Trend evidence is an optional preference/diagnostic, never a publishing
  // or preparation blocker: qualified evidence is recorded in content
  // metadata below when present, but its absence does not disable
  // auto-publish for either autonomous or user_selected occurrences.
  const autoPublishAllowed = isUserSelectedOccurrence
    ? occurrence.authorizeAutoPublish === true && generation.validated === true
    : agentState.automationMode === "autonomous" &&
      agentState.autoPublishEnabled === true &&
      agentState.publishingConsent === true &&
      generation.validated === true;

  const shouldPersistDraftForApproval =
    isUserSelectedOccurrence && !autoPublishAllowed && Boolean(post._id);

  if ((autoPublishAllowed || shouldPersistDraftForApproval) && post._id) {
    if (generationClaimToken) {
      let claimValid = false;
      if (topic._id) {
        try {
          claimValid = await store.verifyTopicGenerationClaim(workspaceId, topic._id, generationClaimToken, 300);
        } catch {
          claimValid = false;
        }
      }
      if (!claimValid) return undefined;
    }
    const accounts = await store.listSocialAccounts(workspaceId);
    const linkedInAccount = accounts.find(
      (a) =>
        a.platform === "linkedin" &&
        a.status === "connected" &&
        (!Array.isArray(a.scopes) || a.scopes.length === 0 || a.scopes.includes("w_member_social")),
    );
    if (linkedInAccount || shouldPersistDraftForApproval) {
      const existingPubs = (
        await store.listPublications(workspaceId, { platform: "linkedin" })
      ).filter((p) => (p.metadata as Record<string, unknown> | undefined)?.postId === post._id);
      if (existingPubs.length === 0) {
        const tz = occurrence?.timezone || agentState.timezone || "Asia/Kolkata";
        const candidateTimes =
          agentState.postingTimes && agentState.postingTimes.length > 0
            ? agentState.postingTimes
            : [agentState.postingTime || "09:00"];
        const scheduledAt = occurrenceScheduledAt
          ? occurrenceScheduledAt
          : occurrence?.scheduledAt
            ? new Date(occurrence.scheduledAt)
            : candidateTimes
                .map((t) =>
                  computeNextPostingSlot(
                    new Date(),
                    t,
                    tz,
                    agentState.postingFrequency || "daily",
                  ),
                )
                .sort((a, b) => a.getTime() - b.getTime())[0];

        // Avoid duplicate automatic publications for the same posting slot:
        // if another autopilot publication is already scheduled within 5
        // minutes of this slot, skip creating a second one.
        const linkedInPubs = await store.listPublications(workspaceId, { platform: "linkedin" });
        const occupyingPub =
          !isUserSelectedOccurrence
            ? linkedInPubs.find((p) => {
                const meta = p.metadata as Record<string, unknown> | undefined;
                return (
                  meta?.source === "autopilot" &&
                  p.scheduledAt &&
                  Math.abs(new Date(p.scheduledAt).getTime() - scheduledAt.getTime()) <= 5 * 60 * 1000
                );
              })
            : undefined;
        const slotOccupied = Boolean(occupyingPub);
        if (slotOccupied) {
          await logActivity(workspaceId, {
            event: "publication_not_scheduled",
            topicTitle: topic.title,
            metadata: { reason: "slot_already_occupied", scheduledAt: scheduledAt.toISOString() },
          }, store);
          // The slot is already served (e.g. by a concurrent discovery cycle
          // that created the publication without an occurrence link). Link
          // this occurrence to the occupying publication instead of leaving
          // it `planned` forever with no publication pointer.
          if (occurrenceId && occupyingPub?._id) {
            await store
              .updateSlotOccurrence(workspaceId, occurrenceId, {
                publicationId: occupyingPub._id,
                status: occupyingPub.status === "draft" ? "awaiting_approval" : "scheduled",
              })
              .catch(() => {});
          }
          // skip publication creation
        } else {
          // Bridge deadline (D1): refuse publication creation for a slot
          // already expired beyond the shared grace window. No idea,
          // content, or publication rows and no publish job are created.
          if (occurrence && scheduledAt && Date.now() - scheduledAt.getTime() > PUBLISH_DEADLINE_GRACE_MS) {
            try {
              if (typeof store.terminalizeSlotOccurrenceIfActive === "function") {
                await store.terminalizeSlotOccurrenceIfActive(workspaceId, occurrenceId!, {
                  status: "missed",
                  errorMessage: "[MISSED_DEADLINE] Publication slot expired before dispatch.",
                  expectedScheduledAt: scheduledAt,
                });
              }
            } catch { /* best-effort */ }
            return undefined;
          }
          const writingPrefsMeta = occurrence?.writingPreferencesOverride
            ? { writingPreferences: occurrence.writingPreferencesOverride }
            : {};
          const ideaRecord = await store.createContentIdea(workspaceId, {
            workspaceId,
            title: topic.title,
            sourceType: isUserSelectedOccurrence ? "topic" : "autopilot",
            sourceTopicId: topic._id,
          });
          const contentRecord = await store.createContent(workspaceId, {
            workspaceId,
            ideaId: ideaRecord._id!,
            title: topic.title,
            canonicalText: finalContent,
            status: generation.validated === true ? "ready" : "needs-review",
            occurrenceId,
            metadata: { generation, ...(isTrendAssessment(topic?.trendEvidence) ? { trendEvidence: topic.trendEvidence } : {}), ...writingPrefsMeta },
          });
          const variantRecord = await store.createContentVariant(workspaceId, {
            workspaceId,
            contentId: contentRecord._id!,
            platform: "linkedin",
            format: "linkedin_post",
            title: topic.title,
            text: finalContent,
            characterCount: finalContent.length,
            metadata: { generation, ...writingPrefsMeta },
          });
          const willAutoPublish = autoPublishAllowed && Boolean(linkedInAccount);
          const pub = await store.createPublication(workspaceId, {
            workspaceId,
            contentId: contentRecord._id!,
            contentVariantId: variantRecord._id!,
            platform: "linkedin",
            deliveryMode: willAutoPublish ? "api" : "assisted",
            status: willAutoPublish ? "scheduled" : "draft",
            socialAccountId: linkedInAccount?._id,
            scheduledAt,
            timezone: tz,
            occurrenceId,
            metadata: {
              operationId: randomUUID(),
              // Atomic fence token (migration 0040 trigger): the publications
              // INSERT re-validates this token against topics.generation_claim_token
              // in the same transaction, so a stale owner cannot commit even if
              // it was taken over between the bridge verify and this insert.
              ...(generationClaimToken ? { generationClaimToken } : {}),
              source: isUserSelectedOccurrence ? "user_selected" : "autopilot",
              automationAuthorized: willAutoPublish,
              postId: post._id,
              content: finalContent,
              generation,
              ...writingPrefsMeta,
            },
          });
          if (occurrenceId) {
            await store
              .updateSlotOccurrence(workspaceId, occurrenceId, {
                publicationId: pub._id ?? null,
                status: willAutoPublish ? "scheduled" : "awaiting_approval",
              })
              .catch(() => {});
          }
          if (pub._id && willAutoPublish) {
            await enqueuePublishJob(workspaceId, pub._id, scheduledAt, store);
            await logActivity(workspaceId, {
              event: "publication_scheduled",
              topicTitle: topic.title,
              postId: post._id,
              metadata: {
                source: isUserSelectedOccurrence ? "user_selected" : "autopilot",
                publicationId: pub._id,
                scheduledAt: scheduledAt.toISOString(),
                timezone: tz,
              },
            }, store);
          }
        } // close slotOccupied else
      }
    }
  }

  return post._id;
}

/**
 * Run a single autonomous discovery→judge→publish cycle for ONE workspace.
 *
 * A workspace_id is always required and explicit. This function never operates
 * across workspaces implicitly. Persistence goes through the resolved storage
 * backend (Supabase in production via the privileged client for background
 * runs), always scoped to `workspaceId`.
 */
export async function runAutonomousCycle(
  workspaceId: string,
  customStore?: StorageBackend,
  options?: {
    userId?: string;
    credentials?: UserLLMCredentials;
    discoveryOnly?: boolean;
    /** End-to-end deadline in ms from now (default 120000). */
    deadlineMs?: number;
    /** Optional occurrence-bound scheduled timestamp. */
    scheduledAt?: Date;
    /** Optional occurrence ID for idea reservation. */
    occurrenceId?: string;
    /** Whether this run is bound to a persisted occurrence. */
    occurrenceBound?: boolean;
    /** Optional dependency overrides (e.g. mocked LLM generation). */
    dependencies?: { research?: typeof performDeepResearch; generate?: typeof generatePost };
  },
): Promise<CycleResult & { errorCode?: string; timedOut?: boolean }> {
  if (!workspaceId?.trim()) {
    throw new Error("runAutonomousCycle requires an explicit workspaceId.");
  }
  const start = Date.now();
  const deadlineMs = options?.deadlineMs ?? 120_000;
  const deadlineAt = start + deadlineMs;
  const cycleId = `cycle_${Date.now()}`;
  const store = customStore ?? (await ensureStore());
  await store.init();

  let reservedIdeaId: string | null = null;
  let reservationMissed = false;
  if (options?.occurrenceId) {
    const occId = options.occurrenceId;
    try {
      reservedIdeaId = await store.reserveIdeaForOccurrence(workspaceId, occId);
      if (!reservedIdeaId) {
        // Do not return yet: an autonomous occurrence may still be served by
        // evergreen synthesis once persona/anchors are loaded inside the try
        // below. Non-occurrence runs never enter this branch.
        reservationMissed = true;
      }
    } catch (err) {
      console.error("[pipeline] Idea reservation failed for occurrence", occId, err instanceof Error ? err.message : err);
      return { success: false, message: "Idea reservation failed.", errorCode: "IDEA_RESERVATION_FAILED" } as any;
    }
  }

  if (options?.occurrenceBound && !options?.scheduledAt) {
    return { success: false, message: "Missing occurrence scheduling data.", errorCode: "OCCURRENCE_DATA_MISSING" } as any;
  }

  // Load workspace-specific persona and interests
  const persona = await store.getPersona(workspaceId);
  const interestRows = await store.listInterests(workspaceId);
  const interestKeywords = interestRows.map((i: { keyword: string }) => i.keyword);
  let writerCredentialsPromise: Promise<UserLLMCredentials> | undefined;
  const getWriterCredentials = (): Promise<UserLLMCredentials> => {
    if (!writerCredentialsPromise) {
      writerCredentialsPromise = (async () => {
        if (options?.credentials !== undefined) {
          if (!hasUsableUserLLMCredentials(options.credentials)) {
            throw new AIProviderRequiredError();
          }
          return options.credentials;
        }
        const workspace = await store.getWorkspaceById(workspaceId);
        if (!workspace) throw new Error("Workspace not found for autonomous writing.");
        const targetUserId = options?.userId ?? workspace.ownerId;
        return requireUsableUserLLMCredentials(targetUserId, workspaceId);
      })();
    }
    return writerCredentialsPromise;
  };

  const current = await store.getAgentState(workspaceId);
  const lastUpdate = current.updatedAt ? new Date(current.updatedAt).getTime() : 0;
  const lockFresh = current.isProcessing && Date.now() - lastUpdate < STALE_LOCK_MS;
  if (lockFresh) {
    return {
      success: false,
      cycleId,
      durationMs: Date.now() - start,
      discoveredCount: 0,
      duplicatesCount: 0,
      evaluatedCount: 0,
      acceptedCount: 0,
      status: "skipped",
      message: "Cycle already in progress",
    };
  }

  await store.updateAgentState(workspaceId, {
    isProcessing: true,
    lastRunAt: new Date(),
  });

  const summary = {
    discoveredCount: 0,
    duplicatesCount: 0,
    evaluatedCount: 0,
    acceptedCount: 0,
    publishedPostId: undefined as string | undefined,
  };
  let sharedBatchUnavailable = false;
  let sharedBatchFailed = false;
  let sharedBatchError: string | undefined;

  try {
    if (options?.occurrenceId && reservationMissed && !reservedIdeaId && !options?.discoveryOnly) {
      const occ = await store.getSlotOccurrenceById(workspaceId, options.occurrenceId).catch(() => null);
      if (occ?.origin === "autonomous") {
        const synthesized = await synthesizeEvergreenTopic(
          store,
          workspaceId,
          persona,
          interestKeywords,
        ).catch(() => null);
        if (synthesized?._id) {
          try {
            await store.updateSlotOccurrence(workspaceId, options.occurrenceId, { ideaId: synthesized._id });
            reservedIdeaId = synthesized._id;
          } catch {
            // Fall through to the insufficient-ideas return below.
          }
        }
      }
      if (!reservedIdeaId) {
        return { success: false, message: "Insufficient eligible ideas.", errorCode: "INSUFFICIENT_IDEAS" } as any;
      }
    }

    if (options?.occurrenceId && reservedIdeaId && !options?.discoveryOnly) {
      const existingContents = await store.listContents(workspaceId);
      const existingPubs = await store.listPublications(workspaceId);
      const alreadyPrepared =
        existingContents.some((c) => c.occurrenceId === options.occurrenceId) ||
        existingPubs.some((p) => p.occurrenceId === options.occurrenceId);
      if (alreadyPrepared) {
        return {
          success: true,
          cycleId,
          durationMs: Date.now() - start,
          discoveredCount: 0,
          duplicatesCount: 0,
          evaluatedCount: 0,
          acceptedCount: 0,
          status: "completed",
          message: "Occurrence already prepared idempotently.",
        };
      }

      const allTopics = await store.getTopics(workspaceId);
      const reservedTopic = allTopics.find((t: ITopic) => t._id === reservedIdeaId);
      if (!reservedTopic) {
        return {
          success: false,
          cycleId,
          durationMs: Date.now() - start,
          discoveredCount: 0,
          duplicatesCount: 0,
          evaluatedCount: 0,
          acceptedCount: 0,
          status: "error",
          errorCode: "RESERVED_IDEA_NOT_FOUND",
          message: "Reserved idea could not be loaded.",
        };
      }

      const occ = await store.getSlotOccurrenceById(workspaceId, options.occurrenceId).catch(() => null);
      // Prep-start deadline (D2): refuse preparation for a slot already
      // expired beyond the shared grace window, before any generation.
      // Do NOT release ideaId: explicit reschedule resets missed->planned
      // and reuses the reserved idea.
      if (occ?.scheduledAt && Date.now() - new Date(occ.scheduledAt).getTime() > PUBLISH_DEADLINE_GRACE_MS) {
        try {
          if (typeof store.terminalizeSlotOccurrenceIfActive === "function") {
            await store.terminalizeSlotOccurrenceIfActive(workspaceId, options.occurrenceId, {
              status: "missed",
              errorMessage: "[MISSED_DEADLINE] Publication slot expired before dispatch.",
              expectedScheduledAt: new Date(occ.scheduledAt),
            });
          }
        } catch { /* occurrence state best-effort; failure outcome below is the contract */ }
        return {
          success: false,
          cycleId,
          durationMs: Date.now() - start,
          discoveredCount: 0,
          duplicatesCount: 0,
          evaluatedCount: 1,
          acceptedCount: 0,
          status: "error",
          errorCode: "MISSED_DEADLINE",
          message: "[MISSED_DEADLINE] Publication slot expired before dispatch.",
        };
      }
      // A topic rejected by content validation must not be regenerated on
      // every retry of this occurrence: release the reservation and fail
      // (bounded job retry -> dead-letter; next occurrence reserves a
      // different eligible topic). user_selected occurrences are exempt
      // (explicit user choice to reuse a rejected topic stays possible).
      if (occ?.origin !== "user_selected" && reservedTopic.status === "REJECTED") {
        try {
          await store.updateSlotOccurrence(workspaceId, options.occurrenceId, { ideaId: null });
        } catch {
          // Release failed: still surface failure so the bounded job retry applies.
        }
        return {
          success: false,
          cycleId,
          durationMs: Date.now() - start,
          discoveredCount: 0,
          duplicatesCount: 0,
          evaluatedCount: 1,
          acceptedCount: 0,
          status: "error",
          errorCode: "TOPIC_REJECTED",
          message: "Reserved topic was rejected by content validation; reservation released.",
        };
      }

      // Autonomous topic exclusivity (defense-in-depth behind migration
      // 0038 / memory reservation): a topic published via the discovery
      // (non-occurrence) cycle has no occurrence link, so it can still be
      // reserved here. If it already has a LIVE publication — via
      // publications.content_id -> contents.idea_id ->
      // content_ideas.source_topic_id — refuse to generate a second one
      // from the same topic / canonical URL. user_selected reuse stays
      // allowed; draft/failed/cancelled/missed publications do not block.
      if (occ?.origin !== "user_selected") {
        const ideas = await store.listContentIdeas(workspaceId);
        const contents = await store.listContents(workspaceId);
        const pubs = await store.listPublications(workspaceId);
        const ideaIdsForTopic = new Set(
          ideas
            .filter((idea) => idea.sourceTopicId === reservedIdeaId && idea._id)
            .map((idea) => idea._id!),
        );
        const contentIdsForTopic = new Set(
          contents
            .filter((c) => c.ideaId && c._id && ideaIdsForTopic.has(c.ideaId))
            .map((c) => c._id!),
        );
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
        const duplicatePub = pubs.find(
          (p) => p.contentId && contentIdsForTopic.has(p.contentId) && livePublicationStatuses.includes(p.status),
        );
        if (duplicatePub) {
          try {
            await store.updateSlotOccurrence(workspaceId, options.occurrenceId, { ideaId: null });
          } catch {
            // Release failed: still surface failure (never fabricate success) so the job retries / dead-letters.
          }
          return {
            success: false,
            cycleId,
            durationMs: Date.now() - start,
            discoveredCount: 0,
            duplicatesCount: 0,
            evaluatedCount: 1,
            acceptedCount: 0,
            status: "error",
            errorCode: "DUPLICATE_TOPIC_ALREADY_PUBLISHED",
            message: "Reserved topic already has a live publication; reservation released.",
          };
        }
      }

      // Autonomous occurrences acquire the generation claim AFTER the
      // duplicate-live-publication checks above and BEFORE
      // publishTopic. user_selected occurrences take no claim (explicit
      // user reuse is preserved). A contended claim fails retryable and
      // deliberately does NOT release the occurrence idea reservation.
      let reservedGenerationClaimToken: string | undefined;
      if (occ?.origin !== "user_selected") {
        const acquired = await acquireAutonomousTopicClaim(
          store,
          workspaceId,
          reservedTopic._id ?? reservedIdeaId,
        );
        if (!acquired) {
          return {
            success: false,
            cycleId,
            durationMs: Date.now() - start,
            discoveredCount: 0,
            duplicatesCount: 0,
            evaluatedCount: 1,
            acceptedCount: 0,
            status: "error",
            errorCode: "TOPIC_GENERATION_CLAIMED",
            message: "Topic generation is already claimed by another autonomous cycle; retry later.",
          };
        }
        reservedGenerationClaimToken = acquired;
      }

      try {
        const qScore = reservedTopic.editorialScore ?? 0;
        const qBreakdown = reservedTopic.scoreBreakdown ?? {
          technicalSignificance: 0,
          novelty: 0,
          practicalImpact: 0,
          personaAlignment: 0,
          sourceQuality: 0,
        };
        const pid = await publishTopic(
          workspaceId,
          reservedTopic,
          qScore,
          qBreakdown,
          persona,
          store,
          await getWriterCredentials(),
          options?.dependencies ?? {},
          options?.scheduledAt,
          options.occurrenceId,
          reservedGenerationClaimToken,
        );
        if (pid) summary.publishedPostId = pid;
        const pubsAfter = await store.listPublications(workspaceId);
        // Prepared = a publication bound to this occurrence, or this occurrence
        // linked to the publication that already occupies its slot (created by
        // a concurrent discovery cycle — see bridge slot_already_occupied).
        const occAfter = await store
          .getSlotOccurrenceById(workspaceId, options.occurrenceId)
          .catch(() => null);
        const preparedPub =
          pubsAfter.find((p) => p.occurrenceId === options.occurrenceId) ??
          (occAfter?.publicationId
            ? pubsAfter.find((p) => p._id === occAfter.publicationId)
            : undefined);
        if (!pid || !preparedPub) {
          return {
            success: false,
            cycleId,
            durationMs: Date.now() - start,
            discoveredCount: 0,
            duplicatesCount: 0,
            evaluatedCount: 1,
            acceptedCount: 0,
            status: "error",
            errorCode: "OCCURRENCE_PREPARATION_INCOMPLETE",
            message: !pid
              ? "Occurrence preparation incomplete: publishTopic returned no post id (validation reject); no publication was created for this occurrence."
              : "Occurrence preparation incomplete: publishTopic returned a post id but no publication was created for this occurrence (autopilot bridge declined).",
          };
        }
        return {
          success: true,
          cycleId,
          durationMs: Date.now() - start,
          discoveredCount: 0,
          duplicatesCount: 0,
          evaluatedCount: 1,
          acceptedCount: 1,
          status: "completed",
          publishedPostId: summary.publishedPostId,
        };
      } finally {
        await releaseAutonomousTopicClaim(
          store,
          workspaceId,
          reservedTopic._id ?? reservedIdeaId,
          reservedGenerationClaimToken,
        );
      }
    }

    // LAYER B BYOK GATE:
    // Resolve and validate the user's/owner's BYOK credentials BEFORE any
    // discovery or AI execution. Missing or unreadable credentials fail
    // immediately with AI_PROVIDER_REQUIRED without advancing lastDiscoveryAt.
    const userCredentials = await getWriterCredentials();

    // SHARED TRENDING CACHE FIRST (Layer A: 0 LLM calls, raw public research).
    //
    // Workspaces with identical interests resolve to one shared batch, so the
    // discovery + ranking work happens once between them instead of once per
    // workspace. This only changes WHERE candidate topics come from: the loop
    // below still runs the same duplicate checks, the same persona-aware
    // `evaluateTopic` LLM judge, the same cadence gate and the same research +
    // write + validation steps. Personalisation is untouched.
    //
    // When interests are configured, a missing shared batch is not bypassed by
    // per-workspace discovery. Doing so would defeat deduplication and could
    // repeatedly fetch public feeds while the shared provider/cache is down.
    //
    // ORDER MATTERS: the cache is consulted BEFORE any direct fetch. Running
    // discovery first and then discarding it on a cache hit would double the
    // network cost on exactly the runs the cache exists to make cheap.
    let cacheSource = "direct-discovery";
    let cacheFreshness = "n/a";
    let items: Awaited<ReturnType<typeof discoverTopics>> | null = null;
    /** Full per-source evidence from the shared batch, keyed by candidate URL. */
    const sharedEvidence = new Map<string, TrendSourceEvidence[]>();

    if (interestKeywords.length > 0) {
      const shared = await ensureTrendingBatch({
        store,
        interestKeywords,
        buildInline: true,
        workerId: `cycle_${cycleId}`,
        // Per-cycle discovery override keeps tests offline and lets the batch
        // report per-source evidence exactly as the scheduled run does.
        discovery: () => discoverTopicsWithReport(undefined, interestKeywords, Math.max(1, deadlineAt - Date.now())),
      });

      if (shared.batch.status === "ready" && shared.batch.candidates.length > 0) {
        for (const candidate of shared.batch.candidates) {
          if (candidate.evidence?.length) {
            sharedEvidence.set(candidate.url, candidate.evidence);
          }
        }
        items = shared.batch.candidates.map((candidate) => ({
          title: candidate.title,
          url: candidate.url,
          source: candidate.source,
          snippet: candidate.snippet,
          publishedAt: candidate.publishedAt
            ? new Date(candidate.publishedAt)
            : undefined,
          sourceKey: candidate.source,
          retrievedAt: candidate.fetchedAt
            ? new Date(candidate.fetchedAt)
            : undefined,
        }));
        cacheSource = "shared-batch";
        cacheFreshness = shared.freshness;
      } else {
        sharedBatchUnavailable = true;
        if (shared.batch.status === "failed") {
          sharedBatchFailed = true;
          sharedBatchError =
            shared.batch.lastError || "Shared topic discovery failed.";
        }
        cacheSource = "shared-batch-unavailable";
        cacheFreshness = shared.freshness;
      }
    }

    // A direct global discovery is only used when there is no personalized
    // interest set to key and share.
    if (items === null) {
      items = interestKeywords.length > 0
        ? []
        : await discoverTopics(undefined, interestKeywords, Math.max(1, deadlineAt - Date.now()));
    }

    await logActivity(workspaceId, {
      event: "discovery_started",
      metadata: {
        count: items.length,
        cycleId,
        interests: interestKeywords,
        cacheSource,
        cacheFreshness,
        batchDate: istDateKey(),
      },
    });

    let evaluatedThisCycle = 0;
    let trendRejectedCount = 0;

    // Group equivalent stories BEFORE acceptance so corroboration is real and
    // no source provenance is silently dropped.
    const candidateGroups = groupCandidateItems(items, new Date());
    const gateFailureCounts: Record<string, number> = {};

    let timedOut = false;
    for (const baseGroup of candidateGroups) {
      if (Date.now() >= deadlineAt) {
        timedOut = true;
        break;
      }
      const item = baseGroup.primary;
      const fromSharedBatch = baseGroup.members.flatMap(
        (member) => sharedEvidence.get(member.url) ?? [],
      );
      const group =
        fromSharedBatch.length > 0
          ? {
            ...baseGroup,
            evidence: mergeEvidence([...baseGroup.evidence, ...fromSharedBatch]),
          }
          : baseGroup;
      const assessment = assessTrendCandidate(group, interestKeywords, new Date());

      const dup = await isDuplicateTopic(workspaceId, item);
      let revivedTopic: ITopic | null = null;
      if (dup.isDuplicate) {
        const existing = await store.getTopicByHash(
          workspaceId,
          generateUrlHash(item.url),
          generateTitleHash(item.title),
        );
        if (existing?.status === "REJECTED" && assessment.qualified === true && existing._id) {
          const reassessedAt = new Date();
          await store.updateTopic(workspaceId, existing._id, {
            trendEvidence: assessment,
            status: "DISCOVERED",
            rejectionReason: null as never,
            discoveredAt: reassessedAt,
            snippet: item.snippet,
          });
          revivedTopic = {
            ...existing,
            trendEvidence: assessment,
            status: "DISCOVERED",
            rejectionReason: undefined,
            discoveredAt: reassessedAt,
            snippet: item.snippet,
          };
          await logActivity(workspaceId, {
            event: "topic_reassessed" as IActivity["event"],
            topicTitle: item.title,
            topicUrl: item.url,
            metadata: {
              cycleId,
              trendQualified: assessment.qualified,
              trendConfidence: assessment.confidence,
              independentSourceCount: assessment.independentSourceCount,
              corroboratingSources: assessment.corroboratingSources,
            },
          });
        } else {
          summary.duplicatesCount++;
          await store.updateAgentState(workspaceId, {
            duplicatesAvoided:
              (await store.getAgentState(workspaceId)).duplicatesAvoided + 1,
          });
          await logActivity(workspaceId, {
            event: "duplicate_detected",
            topicTitle: item.title,
            topicUrl: item.url,
            reason: dup.reason,
          });
          continue;
        }
      }

      const topic = revivedTopic ?? await saveDiscoveredTopic(
        workspaceId,
        item,
        "DISCOVERED",
        assessment,
      );
      summary.discoveredCount++;
      await store.updateAgentState(workspaceId, {
        topicsDiscovered:
          (await store.getAgentState(workspaceId)).topicsDiscovered + 1,
      });
      await logActivity(workspaceId, {
        event: "topic_discovered",
        topicTitle: topic.title,
        topicUrl: topic.url,
        metadata: {
          trendQualified: assessment.qualified,
          trendConfidence: assessment.confidence,
          independentSourceCount: assessment.independentSourceCount,
          corroboratingSources: assessment.corroboratingSources,
        },
      });

      // A candidate that cannot prove it is a trend is rejected BEFORE any
      // LLM judgement is spent on it. No forced selection: an explicit
      // no-qualified-trend result is a valid cycle outcome.
      if (!assessment.qualified) {
        trendRejectedCount++;
        for (const failed of assessment.gates.filter((g) => !g.passed)) {
          gateFailureCounts[failed.code] =
            (gateFailureCounts[failed.code] ?? 0) + 1;
        }
        await store.updateTopic(workspaceId, topic._id!, {
          status: "REJECTED",
          rejectionReason: `Trend acceptance failed — ${describeFailedGates(assessment)}`,
          trendEvidence: assessment,
        });
        await store.updateAgentState(workspaceId, {
          topicsRejected:
            (await store.getAgentState(workspaceId)).topicsRejected + 1,
        });
        await logActivity(workspaceId, {
          event: "topic_rejected",
          topicTitle: topic.title,
          topicUrl: topic.url,
          reason: describeFailedGates(assessment),
          metadata: summarizeTrendAssessment(assessment),
        });
        continue;
      }

      if (evaluatedThisCycle >= MAX_EVALUATED_PER_CYCLE) continue;

      const { score, decision, rationale, origin: judgeOrigin } =
        await evaluateTopic(topic, persona, interestKeywords, userCredentials, {
          throwOnLLMError: true,
        });
      summary.evaluatedCount++;
      evaluatedThisCycle++;

      const breakdown = {
        technicalSignificance: score.technicalSignificance,
        novelty: score.novelty,
        practicalImpact: score.practicalImpact,
        personaAlignment: score.personaAlignment,
        sourceQuality: score.sourceQuality,
      };

      const assessed: TrendAssessment = {
        ...assessment,
        evaluation: {
          origin: judgeOrigin,
          score: score.totalScore,
          rationale,
        },
      };

      const acceptanceReason =
        decision === "ACCEPT"
          ? `Trend qualified (${assessment.confidence} confidence): ${assessment.trendSignal.detail} ${assessment.relevance.explanation} Judge (${judgeOrigin}): ${rationale}`
          : undefined;
      const rejectionReason =
        decision === "REJECT"
          ? `Evidence gates passed, but editorial review rejected: ${rationale}`
          : undefined;

      await store.updateTopic(workspaceId, topic._id!, {
        status: decision === "REJECT" ? "REJECTED" : "EVALUATED",
        editorialScore: score.totalScore,
        scoreBreakdown: breakdown,
        rejectionReason,
        acceptanceReason,
        trendEvidence: assessed,
      });
      await logActivity(workspaceId, {
        event: "topic_evaluated",
        topicTitle: topic.title,
        score: score.totalScore,
        metadata: { judgeOrigin, trendConfidence: assessment.confidence },
      });

      if (decision === "REJECT") {
        await store.updateAgentState(workspaceId, {
          topicsRejected:
            (await store.getAgentState(workspaceId)).topicsRejected + 1,
        });
        await logActivity(workspaceId, {
          event: "topic_rejected",
          topicTitle: topic.title,
          topicUrl: topic.url,
          score: score.totalScore,
          reason: rejectionReason ?? rationale,
          metadata: { judgeOrigin, judgeScore: score.totalScore },
        });
        continue;
      }

      summary.acceptedCount++;
      await logActivity(workspaceId, {
        event: "topic_accepted",
        topicTitle: topic.title,
        topicUrl: topic.url,
        score: score.totalScore,
      });

      const cadence = await checkPublishingCadence(workspaceId);
      if (!cadence.canPublish) {
        await store.updateTopic(workspaceId, topic._id!, {
          status: "QUEUED",
        });
        await store.updateAgentState(workspaceId, {
          topicsQueued:
            (await store.getAgentState(workspaceId)).topicsQueued + 1,
        });
        await logActivity(workspaceId, {
          event: "cadence_deferred",
          topicTitle: topic.title,
          reason: cadence.reason,
        });
        continue;
      }

      if (options?.discoveryOnly) {
        // Discovery-only mode: persist the evaluated idea and stop. No deep
        // research, content generation or publication is performed, so manual
        // "Check for topics" stays fast and cheap.
        await store.updateTopic(workspaceId, topic._id!, { status: "EVALUATED" });
      } else {
        const claimToken = topic._id
          ? await acquireAutonomousTopicClaim(store, workspaceId, topic._id)
          : null;
        if (!claimToken) {
          await logActivity(workspaceId, {
            event: "duplicate_detected",
            topicTitle: topic.title,
            topicUrl: topic.url,
            reason: "generation_claim_contended: another autonomous cycle is already generating this topic",
          }, store);
          continue;
        }
        try {
          const pid = await publishTopic(
            workspaceId,
            topic,
            score.totalScore,
            breakdown,
            persona,
            store,
            await getWriterCredentials(),
            options?.dependencies ?? {},
            options?.scheduledAt,
            undefined,
            claimToken,
          );
          if (pid) summary.publishedPostId = pid;
        } finally {
          await releaseAutonomousTopicClaim(store, workspaceId, topic._id!, claimToken);
        }
      }
    }

    // Drain accepted-but-deferred (QUEUED) topics as cadence allows.
    // Discovery-only mode skips publication entirely.
    if (!options?.discoveryOnly) {
      const queued = (
        await store.getTopics(workspaceId, { status: "QUEUED" })
      ).sort(
        (a: ITopic, b: ITopic) => +new Date(a.discoveredAt) - +new Date(b.discoveredAt),
      );
      for (const q of queued) {
        const cadence = await checkPublishingCadence(workspaceId);
        if (!cadence.canPublish) {
          await logActivity(workspaceId, {
            event: "cadence_deferred",
            topicTitle: q.title,
            reason: cadence.reason,
          });
          break;
        }
        const claimToken = q._id
          ? await acquireAutonomousTopicClaim(store, workspaceId, q._id)
          : null;
        if (!claimToken) {
          await logActivity(workspaceId, {
            event: "duplicate_detected",
            topicTitle: q.title,
            topicUrl: q.url,
            reason: "generation_claim_contended: another autonomous cycle is already generating this topic",
          }, store);
          continue;
        }
        try {
          const qScore = q.editorialScore ?? 0;
          const qBreakdown = q.scoreBreakdown ?? {
            technicalSignificance: 0,
            novelty: 0,
            practicalImpact: 0,
            personaAlignment: 0,
            sourceQuality: 0,
          };
          const pid = await publishTopic(
            workspaceId,
            q,
            qScore,
            qBreakdown,
            persona,
            store,
            await getWriterCredentials(),
            options?.dependencies ?? {},
            options?.scheduledAt,
            undefined,
            claimToken,
          );
          if (pid) summary.publishedPostId = pid;
        } finally {
          await releaseAutonomousTopicClaim(store, workspaceId, q._id!, claimToken);
        }
      }
    }

    if (summary.acceptedCount === 0) {
      await logActivity(workspaceId, {
        event: sharedBatchUnavailable ? "discovery_waiting_for_shared_batch" : "no_qualified_trend",
        reason: sharedBatchUnavailable
          ? "No fresh or permitted stale shared discovery batch was available."
          : `No candidate group satisfied the trend acceptance gates ` +
          `(${candidateGroups.length} group(s), ${trendRejectedCount} gate rejection(s)).`,
        metadata: {
          cycleId,
          candidateGroups: candidateGroups.length,
          trendRejectedCount,
          gateFailureCounts,
          interestsConfigured: interestKeywords.length > 0,
          cacheSource,
        },
      });
    }

    if (sharedBatchFailed) {
      await logActivity(workspaceId, {
        event: "error",
        reason: sharedBatchError,
        metadata: { cycleId, cacheSource, cacheFreshness },
      });
      return {
        success: false,
        cycleId,
        durationMs: Date.now() - start,
        discoveredCount: summary.discoveredCount,
        duplicatesCount: summary.duplicatesCount,
        evaluatedCount: summary.evaluatedCount,
        acceptedCount: summary.acceptedCount,
        status: "error",
        message: sharedBatchError,
      };
    }

    if (!sharedBatchUnavailable && (cacheSource === "direct-discovery" || cacheFreshness === "fresh" || cacheFreshness === "n/a")) {
      await store.updateAgentState(workspaceId, {
        lastDiscoveryAt: new Date(),
      });
    }

    // Missed-slot transparency: record why no publication was scheduled so the
    // dashboard can distinguish a configured posting time from an actual job.
    if (!summary.publishedPostId) {
      const st = await store.getAgentState(workspaceId);
      const autoAllowed =
        st.automationMode === "autonomous" &&
        st.autoPublishEnabled === true &&
        st.publishingConsent === true;
      await logActivity(workspaceId, {
        event: "publication_missed",
        reason: autoAllowed
          ? "No eligible validated draft was available for the configured posting slot."
          : "Automatic publishing is not enabled or consent is missing.",
        metadata: { cycleId, acceptedCount: summary.acceptedCount },
      });
    }

    const _agentState = await store.getAgentState(workspaceId);
    // Allow rejected ideas fallback (when enabled and no approved ideas).
    if (
      _agentState.allowRejectedIdeas === true &&
      summary.acceptedCount === 0 &&
      !options?.discoveryOnly
    ) {
      const rejectedTopics = (await store.getTopics(workspaceId, { status: "REJECTED" }))
        .filter((t) => /NO_POPULARITY|THRESHOLD|RELEVANCE/i.test(t.rejectionReason || ""))
        .sort((a, b) => (b.editorialScore ?? 0) - (a.editorialScore ?? 0))
        .slice(0, 1);
      for (const rt of rejectedTopics) {
        try {
          const claimToken = rt._id
            ? await acquireAutonomousTopicClaim(store, workspaceId, rt._id)
            : null;
          if (!claimToken) continue;
          try {
            const pid = await publishTopic(workspaceId, rt, rt.editorialScore ?? 0, rt.scoreBreakdown ?? ({} as any), persona, store, await getWriterCredentials(), {}, undefined, undefined, claimToken);
            if (pid) summary.publishedPostId = pid;
            await logActivity(workspaceId, { event: "rejected_idea_used", topicTitle: rt.title, metadata: { cycleId } }, store);
          } finally {
            await releaseAutonomousTopicClaim(store, workspaceId, rt._id!, claimToken);
          }
        } catch {
          // Best-effort fallback; do not fail the cycle.
        }
      }
    }

    await logActivity(workspaceId, {
      event: "cycle_completed",
      metadata: { ...summary, cycleId },
    });

    const timeoutMessage = timedOut
      ? `Discovery stopped at the 120-second deadline; ${summary.acceptedCount} topic(s) persisted as partial results.`
      : undefined;
    return {
      success: !timedOut || summary.acceptedCount > 0,
      cycleId,
      durationMs: Date.now() - start,
      discoveredCount: summary.discoveredCount,
      duplicatesCount: summary.duplicatesCount,
      evaluatedCount: summary.evaluatedCount,
      acceptedCount: summary.acceptedCount,
      status: timedOut && summary.acceptedCount === 0 ? "error" : "completed",
      timedOut,
      batchState: sharedBatchUnavailable ? "unavailable" : cacheSource === "direct-discovery" ? "direct" : cacheFreshness === "fresh" ? "fresh" : cacheFreshness === "stale" ? "stale" : "building",
      publishedPostId: summary.publishedPostId,
      ...(timedOut && summary.acceptedCount === 0
        ? { errorCode: "DISCOVERY_TIMEOUT" }
        : {}),
      message:
        timeoutMessage ??
        (sharedBatchUnavailable
          ? "Shared topic discovery is not ready. No per-workspace feed fallback was run."
          : summary.acceptedCount === 0
            ? `No qualified trend: ${trendRejectedCount} candidate group(s) failed the acceptance gates.`
            : undefined),
    };
  } catch (err) {
    const errorMsg = (err as Error).message;
    const errorCode = err instanceof LLMUnavailableError ? err.errorCode : undefined;
    await logActivity(workspaceId, {
      event: "error",
      reason: errorMsg,
      metadata: { cycleId, ...(errorCode ? { errorCode } : {}) },
    });
    return {
      success: false,
      cycleId,
      durationMs: Date.now() - start,
      discoveredCount: summary.discoveredCount,
      duplicatesCount: summary.duplicatesCount,
      evaluatedCount: summary.evaluatedCount,
      acceptedCount: summary.acceptedCount,
      status: "error",
      ...(errorCode ? { errorCode } : {}),
      message: errorMsg,
    };
  } finally {
    await store.updateAgentState(workspaceId, {
      isProcessing: false,
    });
  }
}

/**
 * Orchestrate an autonomous cycle across ALL known workspaces sequentially.
 *
 * Used by the background CRON trigger (/api/agent/run and scripts/worker.ts).
 * Workspaces are discovered, then processed ONE BY ONE with their explicit
 * workspaceId — preserving tenant isolation. One failure cannot block the
 * others.
 */
export async function runAutonomousCycleForAllWorkspaces(): Promise<
  { workspaceId: string; result: CycleResult }[]
> {
  const store = await ensureStore();
  await store.init();

  const workspaces = await store.listWorkspaces();
  const results: { workspaceId: string; result: CycleResult }[] = [];

  for (const ws of workspaces) {
    const id = ws._id!;
    try {
      const result = await runAutonomousCycle(id);
      results.push({ workspaceId: id, result });
    } catch (err) {
      results.push({
        workspaceId: id,
        result: {
          success: false,
          cycleId: `cycle_error_${Date.now()}`,
          durationMs: 0,
          discoveredCount: 0,
          duplicatesCount: 0,
          evaluatedCount: 0,
          acceptedCount: 0,
          status: "error",
          message: (err as Error).message,
        },
      });
    }
  }

  return results;
}
