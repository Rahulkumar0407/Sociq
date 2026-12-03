import type {
  IContentVariant,
  IContentVariantMap,
  IGenerateContentRequest,
  IGeneratedContentResponse,
  IGenerationConfig,
  SocialPlatform,
} from "@/lib/types";
import {
  VoiceProfileSchemaUnavailableError,
  type StorageBackend,
} from "@/lib/db/backend";
import {
  generateWithUserCredentials,
  LLMConfigurationError,
  LLMModelUnavailableError,
  LLMUnavailableError,
  type LLMGenerateResult,
} from "@/lib/llm/client";
import {
  hasUsableUserLLMCredentials,
  requireUsableUserLLMCredentials,
  type UserLLMCredentials,
} from "@/lib/security/userLlmCredentials";
import { AIProviderRequiredError } from "@/lib/llm/errors";
import {
  buildContentGenerationPrompt,
  buildShortOutputExpansionPrompt,
  CONTENT_GENERATOR_SYSTEM_PROMPT,
} from "@/lib/content/prompts";
import { resolveWritingPreferences } from "@/lib/writing-preferences";
import {
  assessLengthCompliance,
  defaultFormatForPlatform,
  resolveContentTargets,
  validateGeneratedOutput,
  validateGenerationRequest,
  type ValidatedGeneratedOutput,
} from "@/lib/content/validator";
import {
  CONTENT_GENERATION_JSON_SCHEMA,
  safeParseGeneratedOutput,
} from "@/lib/content/schemas";
import { getPlatformConfig } from "@/lib/publication/platforms";
import {
  retrieveRelevantStories,
  recentlyUsedStoryIds,
} from "@/lib/content/stories";
import { selectHookFormula } from "@/lib/content/hookFormulas";
import {
  buildVoicePromptSection,
  selectRelevantVoiceExamples,
} from "@/lib/content/voiceProfile";
import { buildGenerationProvenance, sha256Text } from "@/lib/generation/provenance";
import { selectAngle, type AngleSelection } from "@/lib/content/angles";
import {
  buildEvidence,
  formatEvidenceForPrompt,
  evidenceFactCount,
  type Evidence,
} from "@/lib/content/evidence";
import {
  analyzeProvenance,
  summarizeProvenance,
} from "@/lib/content/provenance";
import {
  runSemanticRerank,
  getRerankMode,
  type ShadowRerankResult,
} from "@/lib/content/semanticRerank";
import {
  classifyAngleConfidence,
  shouldRerank,
  type AngleConfidence,
} from "@/lib/content/angleConfidence";
import {
  runQualityGate,
  buildQualityRewritePrompt,
  type GateResult,
} from "@/lib/content/qualityGate";
import {
  validateFinalPost,
  type FinalValidationResult,
} from "@/lib/content/finalValidator";
import { truncate } from "@/lib/agent/text";
import { PlatformAvailabilityError, isPlatformActive } from "@/lib/platformAvailability";

function sanitizeErrorMessage(err: unknown): string {
  if (!err) return "Generation encountered an unexpected error.";
  const msg = (err as Error)?.message || String(err);
  // Strip out API keys or url parameters from error messages if any
  return msg.replace(/key=[a-zA-Z0-9_\-]+/gi, "key=[REDACTED]").slice(0, 300);
}

async function loadVoiceProfileContext(
  backend: StorageBackend,
  workspaceId: string,
): Promise<{
  profile: Awaited<ReturnType<StorageBackend["getVoiceProfile"]>>;
  examples: Awaited<ReturnType<StorageBackend["listVoiceExamples"]>>;
}> {
  try {
    const [profile, examples] = await Promise.all([
      backend.getVoiceProfile(workspaceId),
      backend.listVoiceExamples(workspaceId),
    ]);
    return { profile, examples };
  } catch (error) {
    if (error instanceof VoiceProfileSchemaUnavailableError) {
      console.warn("[voice-profile] Migration 0020 is not applied; generation will proceed without voice personalization.");
      return { profile: null, examples: [] };
    }
    throw error;
  }
}

/**
 * Models sometimes emit literal control characters (raw newlines, tabs) inside
 * JSON strings, which is invalid JSON and would fail the whole generation.
 * Escaped sequences are backslash pairs and pass through untouched; only
 * literal C0 controls are folded to spaces (harmless in prose).
 */
export function sanitizeModelJson(slice: string): string {
  // Fold every C0 control (char codes 0-31: raw newlines, tabs, NUL, …) to a
  // space. Written as an explicit code-point loop so no escape sequence in
  // this source line can ever be misread; escaped JSON sequences (backslash
  // pairs) pass through untouched and structural whitespace stays valid.
  return slice
    .split("")
    .map((ch) => (ch.charCodeAt(0) < 32 ? " " : ch))
    .join("");
}

/**
 * Compact a raw research dump into a bounded context block.
 * Keeps the head (key claims) + a tail sample, capped at ~1500 chars, so the
 * writer grounds on signal without paying for a full page dump every call.
 */
export function compactResearchText(raw: string, maxChars = 1500): string {
  const text = (raw || "").trim().replace(/\s+\n/g, "\n");
  if (text.length <= maxChars) return text;
  const head = text.slice(0, 1000);
  const tail = text.slice(-400);
  return `${head}\n…[compacted ${text.length - 1400} chars]…\n${tail}`;
}

/**
 * Load recent LinkedIn variant texts (bounded) for angle-level novelty.
 * Best-effort: returns [] on any failure. Never rejects a topic — the angle
 * engine only uses these to prefer a genuinely new framing.
 */
async function loadRecentVariantTexts(
  backend: StorageBackend,
  workspaceId: string,
  contents: { _id?: string }[],
  maxContents = 4,
  maxChars = 600,
): Promise<string[]> {
  const out: string[] = [];
  for (const c of contents.slice(0, maxContents)) {
    if (!c._id) continue;
    try {
      const variants = await backend.listContentVariantsByContent(workspaceId, c._id);
      const li = variants.find((v) => v.platform === "linkedin") ?? variants[0];
      if (li?.text) out.push(li.text.slice(0, maxChars));
    } catch {
      // Best-effort memory; ignore.
    }
  }
  return out;
}

/**
 * Calculates a sufficient LLM output token budget based on requested platforms and content depth.
 * Only the active platform set is passed here (today: LinkedIn only), so the
 * budget covers canonical/internal metadata plus one LinkedIn variant. The
 * bounds below stay unchanged so a future active platform still gets room.
 */
export function calculateMaxTokensForRequest(
  platforms: readonly SocialPlatform[],
  config?: IGenerationConfig,
): number {
  let estimatedTokens = 1200; // baseline for canonical text + title + summary + JSON wrapper
  for (const p of platforms) {
    const targets = resolveContentTargets(p, config);
    const platformTokens = Math.ceil(targets.maxChars / 2.2);
    estimatedTokens += platformTokens;
  }
  // Reasoning models (e.g. openai/gpt-oss-120b) consume output budget for internal
  // reasoning tokens before emitting JSON; reserve +1600 headroom to avoid mid-JSON truncation.
  return Math.max(3500, Math.min(6144, estimatedTokens + 1600));
}

/**
 * Explicit deterministic preview/test generator. Production generation does not fall back to it.
 */
export function generateDeterministicContent(
  idea: string,
  title: string | undefined,
  platforms: SocialPlatform[],
  generationConfig?: IGenerationConfig,
): ValidatedGeneratedOutput {
  const headline = (title || truncate(idea, 70)).trim();
  // Safely strip title/headline from start of idea without fragile unescaped RegExp
  let cleanIdea = idea.trim();
  if (title && cleanIdea.toLowerCase().startsWith(title.trim().toLowerCase())) {
    cleanIdea = cleanIdea.slice(title.trim().length).replace(/^[:\s—-]+/, "").trim();
  } else {
    const firstLineBreak = cleanIdea.search(/[\n:]/);
    if (firstLineBreak > 0 && firstLineBreak < 80) {
      const candidateHeadline = cleanIdea.slice(0, firstLineBreak).trim();
      if (candidateHeadline.length >= 10) {
        cleanIdea = cleanIdea.slice(firstLineBreak + 1).replace(/^[:\s—-]+/, "").trim();
      }
    }
  }
  if (!cleanIdea) {
    cleanIdea = idea.trim();
  }
  const rawDepth = generationConfig?.contentDepth ?? "detailed";
  const depth = rawDepth === "custom"
    ? ((generationConfig?.targetMinChars ?? 1200) >= 2100
        ? "deep_dive"
        : (generationConfig?.targetMinChars ?? 1200) >= 1400
        ? "detailed"
        : (generationConfig?.targetMinChars ?? 1200) >= 900
        ? "standard"
        : "quick")
    : rawDepth;

  const canonicalText = [
    `Core Thesis: ${cleanIdea}`,
    ``,
    `Key Insights:`,
    `1. Architectural Impact: Decoupling stateful workloads from low-latency assumptions prevents runtime bottlenecks.`,
    `2. Practical Consideration: Teams must benchmark real-world operational constraints before committing to structural changes.`,
    `3. Ecosystem Evolution: As underlying models and tooling mature, the competitive moat shifts from raw access to software efficiency.`,
    ``,
    `Strategic Recommendation: Audit persistent context handling and system boundaries before scaling adoption.`,
  ].join("\n");

  const variants = platforms.map((platform) => {
    switch (platform) {
      case "linkedin": {
        let bodyParagraphs: string[] = [];

        if (depth === "quick") {
          // 600 - 900 chars
          bodyParagraphs = [
            `${cleanIdea}`,
            `When deploying systems under variable network and compute constraints, standard assumptions around synchronous throughput quickly break down. Teams often optimize for peak speeds when they should be hardening state synchronization and failure boundaries.`,
            `Decoupling long-running operations from synchronous request paths isolates transient hiccups before they degrade the core customer workflow.`,
            `The practical rule: build resilience around variable latency profiles before scaling out your architecture.`,
            `How is your team addressing these constraints in production right now?`,
            `#SoftwareEngineering #Architecture #DevTools #CloudInfrastructure`,
          ];
        } else if (depth === "standard") {
          // 1,000 - 1,500 chars
          bodyParagraphs = [
            `When technical founders and infrastructure teams evaluate emerging tooling, the key factor is rarely an incremental benchmark bump.`,
            `${cleanIdea}`,
            `Standard timeout heuristics and synchronous pipeline architectures often struggle when execution conditions become unpredictable. In distributed environments or agent-driven workflows, treating network partitioning and latency variance as expected states leads to substantially more resilient software.`,
            `Decoupling asynchronous execution queues from immediate client responses allows systems to recover gracefully rather than cascading failures across dependent services. Teams that structure workloads with idempotent transaction IDs avoid the operational nightmare of phantom duplicate requests during brief network drops.`,
            `The takeaway: audit how your pipeline handles persistent context and variable response times before overhauling core infrastructure.`,
            `What trade-offs are you prioritizing in your deployment architecture today?`,
            `#SoftwareEngineering #DistributedSystems #CloudInfrastructure #DevOps #EngineeringLeadership`,
          ];
        } else if (depth === "deep_dive") {
          // 2,200 - 2,800 chars
          bodyParagraphs = [
            `When technical founders and infrastructure teams evaluate emerging tooling, the deciding factor is rarely an incremental benchmark bump.`,
            `${cleanIdea}`,
            `Most distributed architectures operate under implicit assumptions: stable network roundtrips, uniform compute latency, and predictable queue consumption. In production environments—especially those orchestrating multi-agent pipelines, edge deployments, or remote backhauls—those assumptions consistently break down. Standard timeout heuristics and aggressive retry loops often exacerbate downstream contention rather than resolving it.`,
            `A more defensible architectural pattern decouples asynchronous execution queues from synchronous response expectations. By treating variable latency and temporary disconnections as standard operating modes, engineering teams protect upstream dependencies while preserving deterministic state across transactions.`,
            `From an operational standpoint, this requires auditing three specific surfaces:\n1. Context boundary isolation: ensuring long-running operations do not hold active database or job locks.\n2. Idempotency guarantees: structuring retries with persistent operation IDs to prevent duplicate execution across retries.\n3. Graceful degradation: establishing fallback degraded modes when external providers or network paths experience degraded throughput.`,
            `Validating these distributed boundaries in practice requires continuous fault-injection testing rather than relying solely on staging environments with low artificial traffic. Simulating packet loss, throttled third-party API dependencies, and unexpected worker restarts surfaces deadlock risks and unhandled retry storms before they reach user-facing workflows.`,
            `The critical shift is moving from reactive containment after an outage to proactive resilience baked into interface contracts. Teams that invest in clear execution boundaries and defensive retry policies consistently maintain higher system availability under load.`,
            `Before increasing compute budgets or adopting new orchestration frameworks, run a thorough audit on how your existing services manage persistent state under variable network pressure.`,
            `What operational constraints are currently dominating your roadmap?`,
            `#SoftwareEngineering #DistributedSystems #SystemDesign #CloudInfrastructure #EngineeringLeadership #DevOps`,
          ];
        } else {
          // "detailed" (default for LinkedIn: 1,500 - 2,200 chars)
          bodyParagraphs = [
            `When technical founders and infrastructure teams evaluate emerging tooling, the deciding factor is rarely an incremental benchmark bump.`,
            `${cleanIdea}`,
            `Most distributed architectures operate under implicit assumptions: stable network roundtrips, uniform compute latency, and predictable queue consumption. In production environments—especially those orchestrating multi-agent pipelines, edge deployments, or remote backhauls—those assumptions consistently break down. Standard timeout heuristics and aggressive retry loops often exacerbate downstream contention rather than resolving it.`,
            `A more defensible architectural pattern decouples asynchronous execution queues from synchronous response expectations. By treating variable latency and temporary disconnections as standard operating modes, engineering teams protect upstream dependencies while preserving deterministic state across transactions.`,
            `The practical shift is focusing on software adaptability and clear system boundaries before committing to major infrastructure overhauls. Teams that establish resilient retry policies with persistent idempotency keys avoid the hidden operational debt of cascading retries and orphaned jobs.`,
            `Before increasing compute budgets or adopting new orchestration frameworks, run a thorough audit on how your existing services manage persistent state under variable network pressure.`,
            `What operational constraints are currently dominating your roadmap?`,
            `#SoftwareEngineering #DistributedSystems #SystemDesign #CloudInfrastructure #EngineeringLeadership`,
          ];
        }

        const text = bodyParagraphs.join("\n\n");
        return {
          platform,
          format: defaultFormatForPlatform(platform),
          title: headline,
          text,
          characterCount: text.length,
        };
      }
      case "x": {
        const xText = `${truncate(cleanIdea, 180)} Decouple async queues and audit boundaries before scaling. #Tech #Dev`;
        return {
          platform,
          format: defaultFormatForPlatform(platform),
          text: xText,
          characterCount: xText.length,
        };
      }
      case "instagram": {
        const igText = [
          `Key takeaway on ${headline}:\n`,
          `${cleanIdea}\n`,
          `Practical considerations for modern engineering teams:`,
          `• Decouple asynchronous queues from synchronous client responses`,
          `• Design for variable latency as the default state`,
          `• Audit context boundaries before scaling infrastructure\n`,
          `What constraints are you prioritizing in your stack right now?\n`,
          `#Engineering #CloudComputing #TechLeadership #SoftwareArchitecture #DevOps`,
        ].join("\n");
        return {
          platform,
          format: defaultFormatForPlatform(platform),
          title: headline,
          text: igText,
          characterCount: igText.length,
        };
      }
      default:
        return {
          platform,
          format: defaultFormatForPlatform(platform),
          title: headline,
          text: `${cleanIdea}`,
          characterCount: cleanIdea.length,
        };
    }
  });

  return {
    canonical: {
      title: headline,
      text: canonicalText,
      summary: truncate(cleanIdea, 140),
    },
    variants,
  };
}

/**
 * Main AI Content Generation Pipeline Service.
 * Transforms a ContentIdea into canonical Content and platform-adapted ContentVariants.
 */
export async function generateContentFromIdea(params: {
  workspaceId: string;
  request: IGenerateContentRequest;
  backend: StorageBackend;
  userId?: string;
  forceDeterministic?: boolean;
  /**
   * Benchmark-only (§8): run the shadow reranker even when the deterministic
   * engine is HIGH confidence, to measure the reranker's false-flip rate on
   * strong cases. Never set this in production; it only adds a shadow
   * observation and can never change the production winner.
   */
  forceShadow?: boolean;
  userCredentials?: UserLLMCredentials;
}): Promise<IGeneratedContentResponse> {
  const { workspaceId, request, backend, userId, forceDeterministic, forceShadow, userCredentials: explicitCredentials } = params;

  if (!workspaceId?.trim()) {
    throw new Error("A workspaceId is required to generate content.");
  }

  // 1. Validate request bounds
  const validation = validateGenerationRequest(request);
  if (!validation.isValid || !validation.data) {
    throw new Error(`Invalid generation request: ${validation.error}`);
  }
  const req = validation.data;

  // 2. Persist ContentIdea
  const ideaTitle = req.title || truncate(req.idea, 80);
  const idea = await backend.createContentIdea(workspaceId, {
    workspaceId,
    title: ideaTitle,
    description: req.description || req.idea,
    sourceType: req.sourceType || "user",
    sourceTopicId: req.sourceTopicId,
    createdBy: userId,
    metadata: {
      platforms: req.platforms,
      generationConfig: req.generationConfig,
      sourceContext: req.sourceContext,
    },
  });

  // 3. Create Content in "generating" state
  const content = await backend.createContent(workspaceId, {
    workspaceId,
    ideaId: idea._id,
    title: ideaTitle,
    status: "generating",
    createdBy: userId,
  });

  // 4. Log start activity
  await backend.saveActivity(workspaceId, {
    workspaceId,
    timestamp: new Date(),
    event: "content_generation_started",
    topicTitle: ideaTitle,
    metadata: {
      ideaId: idea._id,
      contentId: content._id,
      platforms: req.platforms,
    },
  });

  try {
    let generatedOutput: ValidatedGeneratedOutput;
    const pipelineStart = Date.now();
    const contextStart = Date.now();

    // Parallelize independent loads: persona, recently-used stories, and
    // recent content memory (dedup). Nothing here depends on anything else.
    const [persona, excludedStoryIds, recentContents, workspaceInterestRows, voiceContext] = await Promise.all([
      backend.getPersona(workspaceId).catch(() => null),
      recentlyUsedStoryIds(backend, workspaceId).catch(() => [] as string[]),
      backend.listContents(workspaceId, { limit: 8 }).catch(() => []),
      backend.listInterests(workspaceId),
      loadVoiceProfileContext(backend, workspaceId),
    ]);
    const workspaceInterests = workspaceInterestRows.map((row) => row.keyword);
    const mergedConfig = {
      tone: req.generationConfig?.tone || persona?.tone || "analytical, direct, objective",
      audience: req.generationConfig?.audience || persona?.targetAudience || "Professional leaders & builders",
      style: req.generationConfig?.style || persona?.writingStyle || "editorial",
      instructions: req.generationConfig?.instructions || (persona?.rules?.length ? persona.rules.join("; ") : undefined),
      contentDepth: req.generationConfig?.contentDepth,
      targetMinChars: req.generationConfig?.targetMinChars,
      targetMaxChars: req.generationConfig?.targetMaxChars,
      hookStyle: req.generationConfig?.hookStyle,
      language: req.generationConfig?.language,
    };

    // LinkedIn Intelligence context: retrieve 1-2 relevant verified stories
    // (never the whole bank) and select ONE hook structure. Resolved for
    // both LLM and deterministic paths so metadata stays consistent.
    let retrievedStories: Awaited<ReturnType<typeof retrieveRelevantStories>> = [];
    // selectHookFormula always returns a formula (falls back to default).
    let gateResult: GateResult | null = null;
    let gateRewrote = false;
    let rewriteReason: string[] = [];
    let recentVariantTexts: string[] = [];
    // Final publishability gate (Resilience V2): provider-neutral verdict on
    // the actual final text. initialValidationCodes is the advisory scan of
    // the pre-rewrite draft; finalValidation is decisive.
    // State object (not a bare `let`): assignments happen inside the
    // decideFinalPublishability closure, and a bare `let` would narrow to
    // `null` at every linear-flow read site.
    const fvState: { current: FinalValidationResult | null } = { current: null };
    let initialValidationCodes: string[] = [];
    let finalValidationMs = 0;
    let shortOutputRecovered = false;
    let platformErrors: Record<string, string> = {};
    try {
      const [stories, recentTexts] = await Promise.all([
        retrieveRelevantStories(
          backend,
          workspaceId,
          {
            idea: `${req.title || ""} ${req.idea} ${req.description || ""} ${workspaceInterests.join(" ")}`,
            expertise: persona?.expertise,
            excludeIds: excludedStoryIds,
          },
          2,
        ).catch(() => [] as Awaited<ReturnType<typeof retrieveRelevantStories>>),
        loadRecentVariantTexts(backend, workspaceId, recentContents).catch(() => [] as string[]),
      ]);
      retrievedStories = stories;
      recentVariantTexts = recentTexts;
    } catch {
      retrievedStories = [];
      recentVariantTexts = [];
    }
    const hookFormula = selectHookFormula({
      idea: `${req.title || ""} ${req.idea}`,
      expertise: persona?.expertise,
      storyCategories: retrievedStories.map((r) => r.story.category),
      hookStyle: req.generationConfig?.hookStyle,
    });

    // Memory dedup: surface recent angles so the writer takes a NEW angle
    // instead of repeating the same argument/hook/framing.
    const memoryAngles = recentContents
      .map((c) => c.title || "")
      .filter(Boolean)
      .slice(0, 5);
    const noveltyHint =
      memoryAngles.length > 0
        ? `Recent SOCIQ angles to DIFFERENTIATE from (new angle, evidence, or implication required — do not repeat): ${memoryAngles.join(" | ")}`
        : "";
    const mergedInstructions = [mergedConfig.instructions, noveltyHint].filter(Boolean).join("\n");
    const effectiveConfig = { ...mergedConfig, instructions: mergedInstructions || undefined };

    // Compact research context: never pass a raw page dump. Bound the source
    // excerpt so context stays fast and the writer grounds on claims, not noise.
    const compactSource = req.sourceContext
      ? {
          ...req.sourceContext,
          text: req.sourceContext.text ? compactResearchText(req.sourceContext.text) : undefined,
        }
      : undefined;

    // Bounded evidence object: key facts / claims / source / uncertainty /
    // examples / caveats. The writer grounds every factual sentence here.
    const evidence: Evidence = buildEvidence(compactSource, req.idea);
    const evidenceBlock = formatEvidenceForPrompt(evidence);

    // Angle engine (deterministic, zero LLM): 2–4 candidates scored on persona
    // relevance, audience usefulness, evidence, novelty vs recent posts, voice
    // compatibility, and signal strength. Only the winner reaches the writer.
    const angleStart = Date.now();
    const angleSelection: AngleSelection = selectAngle({
      idea: req.idea,
      title: req.title,
      description: req.description,
      expertise: persona?.expertise,
      audience: mergedConfig.audience,
      rules: persona?.rules,
      stories: retrievedStories.map((r) => r.story),
      evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
      hasSource: Boolean(compactSource?.url || compactSource?.title),
      recentTitles: recentContents.map((c) => c.title || "").filter(Boolean).slice(0, 8),
      recentTexts: recentVariantTexts,
    });
    const relevantVoiceExamples = selectRelevantVoiceExamples(voiceContext.examples, {
      topic: `${req.title || ""} ${req.idea}`,
      angle: `${angleSelection.winner.class} ${angleSelection.winner.thesis}`,
    });
    const voiceGuidance = buildVoicePromptSection(voiceContext.profile, relevantVoiceExamples);
    const angleMs = Date.now() - angleStart;
    const contextAssemblyMs = Date.now() - contextStart;
    // Explicit confidence profile (§4): HIGH means the deterministic winner
    // stands on its own; AMBIGUOUS means a named set of conditions failed and
    // the decision is worth a second opinion.
    const angleConfidence: AngleConfidence = classifyAngleConfidence(
      angleSelection,
      `${req.title || ""} ${req.idea}`.trim(),
    );
    // Semantic rerank SHADOW ONLY (SEMANTIC_RERANK_MODE=shadow). Observes the
    // same decision the deterministic engine just made, records its own
    // recommendation + latency, and NEVER changes the production winner.
    //
    // TRIGGERED, not always-on: the reranker runs only when confidence is
    // AMBIGUOUS. Running it on every draft would make the shadow trial
    // indistinguishable from a production dependency and would pay ~2s and a
    // model call on cases the deterministic engine already decides well.
    // `forceShadow` exists for the benchmark's high-confidence CONTROL group
    // (§8), which must run the reranker on cases that would not trigger it.
    let semanticShadow: ShadowRerankResult | undefined;
    const shadowRequested = getRerankMode() === "shadow";
    const shadowTriggered = shouldRerank(angleConfidence) || Boolean(forceShadow);
    if (shadowRequested && shadowTriggered) {
      semanticShadow = await runSemanticRerank({
        signalTitle: req.title || "",
        idea: req.idea,
        personaName: persona?.name || "author",
        expertise: persona?.expertise || [],
        audience: mergedConfig.audience,
        tone: mergedConfig.tone,
        rules: persona?.rules || [],
        evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
        story: retrievedStories[0]
          ? {
              category: retrievedStories[0].story.category,
              title: retrievedStories[0].story.title,
              detail: retrievedStories[0].story.detail,
              metrics: retrievedStories[0].story.metrics || undefined,
            }
          : null,
        recentTitles: recentContents.map((c) => c.title || "").filter(Boolean).slice(0, 8),
        candidates: angleSelection.candidates.map((c) => ({
          class: c.class,
          thesis: c.thesis,
          whyItFits: c.whyItFits,
        })),
        deterministicWinner: angleSelection.winner.class,
      });
    }
    let generationMs = 0;
    let rewriteMs = 0;
    let modelUsed = "deterministic";
    // Provider telemetry (§14). The generator never branches on provider —
    // these are recordings, not decisions. providerTrace carries the full
    // per-attempt walk (secret-free by construction in the LLM layer).
    let providerUsed: string | undefined;
    let fallbackTriggered = false;
    let fallbackFrom: string | undefined;
    let fallbackReason: string | undefined;
    let diagnosticCode: string | undefined;
    let providerLatencyMs = 0;
    let providerTrace: LLMGenerateResult["providerTrace"] = [];
    let rewriteProvider: string | undefined;
    let initialDraftText: string | undefined;
    let recoveredDraftText: string | undefined;
    let recoveryAttempted = false;
    let gateStart = Date.now();

    // Final publishability gate (Resilience V2 P0-1/P0-2). Provider-neutral:
    // identical acceptance criteria no matter which provider served the
    // draft. Runs advisory on the pre-rewrite draft (recorded only) and
    // decisively on the final text with one bounded deterministic repair
    // pass. Never an LLM call, never a cross-provider cascade.
    const evidenceFacts = [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples];
    const userSuppliedUrls = [req.title || "", req.idea, req.description || ""].flatMap(
      (s) => s.match(/https?:\/\/[^\s)>\]"']+/gi) || [],
    );
    const validatorStories = retrievedStories.map((r) => ({
      title: r.story.title,
      detail: r.story.detail,
      metrics: r.story.metrics,
      category: r.story.category,
    }));
    const decideFinalPublishability = (
      initialText: string,
      target: { text: string; characterCount: number; platform: SocialPlatform },
    ): void => {
      // Final publishability is only enforced for active platforms. Disabled
      // platforms never produce variants today; if one is re-enabled later, the
      // per-platform contract below must be extended before that happens.
      if (!isPlatformActive(target.platform)) return;
      const ctx = {
        idea: req.idea,
        evidenceFacts,
        stories: validatorStories,
        sourceUrl: compactSource?.url,
        userUrls: userSuppliedUrls,
      };
      // Advisory scan of the pre-rewrite draft: recorded, never applied.
      initialValidationCodes = validateFinalPost({ ...ctx, platform: target.platform, text: initialText }).issues.map((i) => i.code);
      const fvStart = Date.now();
      const result = validateFinalPost({ ...ctx, platform: target.platform, text: target.text });
      // Escalation: a materially unsupported claim that survives the
      // permitted rewrite must not silently become publishable. Remaining
      // gate HIGHs block; unsupported-claim / fabricated-experience MEDIUMs
      // are escalated to blocking here — the rewrite already had its chance.
      const escalated = [...result.issues];
      const bounds = resolveContentTargets(target.platform, effectiveConfig);
      const platformLimit = getPlatformConfig(target.platform).charLimit;
      const isStrictCustom = effectiveConfig.contentDepth === "custom";
      const hardMax = isStrictCustom ? bounds.maxChars : platformLimit;
      if (result.text.length > hardMax) {
        escalated.push({
          code: "platform-character-limit",
          severity: "high",
          blocking: true,
          repaired: false,
          message: `Final ${target.platform} text exceeds its ${hardMax}-character limit.`,
        });
      } else if (isStrictCustom && bounds.minChars !== undefined && result.text.length < bounds.minChars) {
        escalated.push({
          code: "content-depth-minimum",
          severity: "high",
          blocking: true,
          repaired: false,
          message: `Final ${target.platform} text is below its ${bounds.minChars}-character minimum.`,
        });
      }
      if (gateResult) {
        for (const g of gateResult.issues) {
          if (g.severity === "high" || g.code === "unsupported-claim" || g.code === "possible-fabricated-experience") {
            if (!escalated.some((e) => e.code === g.code)) {
              escalated.push({
                code: g.code,
                severity: g.severity,
                blocking: true,
                repaired: false,
                message: `Quality-gate issue persists after rewrite: ${g.message}`,
              });
            }
          }
        }
      }
      const blocked = escalated.some((i) => i.blocking);
      fvState.current = {
        text: result.text,
        accepted: !blocked,
        repaired: result.repaired,
        blocked,
        issues: escalated,
      };
      finalValidationMs = Date.now() - fvStart;
      // Repaired text is adopted only when the verdict is accept; a blocked
      // draft keeps its safest original state for human review.
      if (result.repaired && !blocked) {
        target.text = result.text;
        target.characterCount = result.text.length;
      }
    };

    if (!forceDeterministic) {
      if (!userId && !explicitCredentials) {
        throw new AIProviderRequiredError(
          "Sign in with a workspace that has a configured Groq or Gemini API key to generate content.",
        );
      }

      const userCredentials =
        explicitCredentials ?? (await requireUsableUserLLMCredentials(userId!, workspaceId));
      if (!hasUsableUserLLMCredentials(userCredentials)) {
        throw new AIProviderRequiredError(
          "Add a Groq or Gemini API key in Settings before generating content.",
        );
      }

      const agentState = await backend.getAgentState(workspaceId).catch(() => null);
      const resolvedWritingPreferences = resolveWritingPreferences({
        perPostOverride: request.writingPreferences,
        workspacePreferences: agentState?.writingPreferences,
      });

      const prompt = buildContentGenerationPrompt({
        idea: req.idea,
        title: req.title,
        description: req.description,
        platforms: req.platforms,
        workspaceInterests,
        sourceContext: compactSource,
        generationConfig: effectiveConfig,
        stories: retrievedStories.map((r) => ({
          title: r.story.title,
          detail: r.story.detail,
          metrics: r.story.metrics,
          category: r.story.category,
        })),
        hookFormula: {
          name: hookFormula.name,
          openingPattern: hookFormula.openingPattern,
          progression: hookFormula.progression,
        },
        angle: { class: angleSelection.winner.class, thesis: angleSelection.winner.thesis },
        relevance: angleSelection.relevance,
        evidenceBlock,
        voiceProfile: voiceContext.profile,
        voiceExamples: relevantVoiceExamples,
        writingPreferences: resolvedWritingPreferences,
      });

      const personaSystemInstruction = persona
        ? `${CONTENT_GENERATOR_SYSTEM_PROMPT}\n\nCreator Persona Context: You are writing on behalf of ${persona.name}. Tone: ${persona.tone}. Audience: ${persona.targetAudience || "builders"}.`
        : CONTENT_GENERATOR_SYSTEM_PROMPT;

      const generationStart = Date.now();
      const requestMaxTokens = calculateMaxTokensForRequest(req.platforms, effectiveConfig);
      // Personalized writing is isolated from platform discovery credentials.
      const primary = await generateWithUserCredentials({
        systemPrompt: personaSystemInstruction,
        userPrompt: prompt,
        jsonMode: true,
        jsonSchema: CONTENT_GENERATION_JSON_SCHEMA,
        operation: "content-generation",
        maxTokens: requestMaxTokens,
      }, userCredentials);
      const rawResponse = primary.text;
      generationMs = Date.now() - generationStart;
      modelUsed = primary.model;
      providerUsed = primary.provider;
      fallbackTriggered = primary.fallbackUsed;
      fallbackFrom = primary.fallbackFrom;
      fallbackReason = primary.fallbackReason;
      providerLatencyMs = primary.latencyMs;
      providerTrace = primary.providerTrace;

      // Extract and parse JSON
      const fenced = rawResponse.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const jsonStr = fenced ? fenced[1] : rawResponse;
      const start = jsonStr.indexOf("{");
      const end = jsonStr.lastIndexOf("}");
      if (start === -1 || end === -1) {
        throw new Error("AI returned invalid non-JSON output.");
      }
      const parsed = JSON.parse(sanitizeModelJson(jsonStr.slice(start, end + 1)));

      // Structural schema validation (shape only; semantics checked below).
      const schemaCheck = safeParseGeneratedOutput(parsed);
      if (!schemaCheck.success) {
        throw new Error("AI output validation failed: malformed generated output.");
      }

      // Symmetric bounded length recovery:
      // 1. Preserve the initial validly parsed LinkedIn draft.
      // 2. If above hard platform limit (or preferred max), attempt deterministic paragraph fitting.
      // 3. If below preferred min, attempt at most ONE targeted expansion without filler.
      // 4. Never discard a usable draft solely because an ordinary depth preset missed its range.
      const parsedVariants = schemaCheck.data.variants;
      const linkedinDraft = parsedVariants.find((v) => v.platform?.toLowerCase().trim() === "linkedin");

      const fitParagraphsWithinLimit = (text: string, maxChars: number): string | null => {
        const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
        if (paragraphs.length <= 1) return null;
        // Preserve trailing hashtag line if present so endings stay intact
        const last = paragraphs[paragraphs.length - 1];
        const hasHashtagTail = /^#[A-Za-z0-9_]+(?:\s+#[A-Za-z0-9_]+)*$/.test(last);
        const tail = hasHashtagTail ? last : null;
        const bodyParas = tail ? paragraphs.slice(0, -1) : paragraphs;
        const reserve = tail ? tail.length + 2 : 0;
        let candidate = "";
        for (const p of bodyParas) {
          const next = candidate ? `${candidate}\n\n${p}` : p;
          if (next.length + reserve <= maxChars) {
            candidate = next;
          } else {
            break;
          }
        }
        if (!candidate) return null;
        const combined = tail ? `${candidate}\n\n${tail}` : candidate;
        return combined.length <= maxChars ? combined : null;
      };

      if (linkedinDraft && typeof linkedinDraft.text === "string") {
        const trimmedDraftText = linkedinDraft.text.trim();
        initialDraftText = trimmedDraftText;
        const linkedinBounds = resolveContentTargets("linkedin", effectiveConfig);
        const platformLimit = getPlatformConfig("linkedin").charLimit;

        if (trimmedDraftText.length > platformLimit) {
          const fitted = fitParagraphsWithinLimit(trimmedDraftText, platformLimit);
          if (fitted) {
            linkedinDraft.text = fitted;
            recoveredDraftText = fitted;
            shortOutputRecovered = true;
          }
        } else if (trimmedDraftText.length > linkedinBounds.maxChars) {
          const fitted = fitParagraphsWithinLimit(trimmedDraftText, linkedinBounds.maxChars);
          if (fitted && (linkedinBounds.minChars === undefined || fitted.length >= linkedinBounds.minChars)) {
            linkedinDraft.text = fitted;
            recoveredDraftText = fitted;
            shortOutputRecovered = true;
          }
        } else if (
          req.expandShortDraft === true &&
          linkedinBounds.minChars !== undefined &&
          trimmedDraftText.length < linkedinBounds.minChars
        ) {
          const initialLength = trimmedDraftText.length;
          recoveryAttempted = true;
          try {
            const expansionPrompt = buildShortOutputExpansionPrompt({
              text: trimmedDraftText,
              platform: "linkedin",
              currentLength: initialLength,
              minChars: linkedinBounds.minChars,
              maxChars: linkedinBounds.maxChars,
              idea: req.idea,
              evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
              stories: retrievedStories.map((r) => r.story),
              voice: effectiveConfig.tone,
              voiceGuidance,
            });
            const expansionResult = await generateWithUserCredentials({
              systemPrompt: personaSystemInstruction,
              userPrompt: expansionPrompt,
              jsonMode: false,
              operation: "short-output-expansion",
              maxTokens: 4500,
            }, userCredentials);
            const expandedText = expansionResult.text.trim();
            recoveredDraftText = expandedText;
            let adoptedText: string | null = null;

            if (expandedText.length <= platformLimit && expandedText.length >= linkedinBounds.minChars) {
              if (expandedText.length <= linkedinBounds.maxChars) {
                adoptedText = expandedText;
              } else {
                const fitted = fitParagraphsWithinLimit(expandedText, linkedinBounds.maxChars);
                adoptedText = fitted && fitted.length >= linkedinBounds.minChars ? fitted : expandedText;
              }
            } else if (expandedText.length > platformLimit) {
              const fitted = fitParagraphsWithinLimit(expandedText, platformLimit);
              if (fitted && fitted.length > initialLength) {
                adoptedText = fitted;
              }
            } else if (expandedText.length > initialLength) {
              // Keep the longer, genuinely expanded draft even if still below preferred minChars;
              // never append synthetic bridging filler.
              adoptedText = expandedText;
            }

            if (adoptedText) {
              linkedinDraft.text = adoptedText;
              if (adoptedText.length >= linkedinBounds.minChars && adoptedText.length <= platformLimit) {
                shortOutputRecovered = true;
              }
            }
          } catch (expandErr) {
            if (expandErr instanceof LLMModelUnavailableError) {
              throw expandErr;
            }
            // Best-effort recovery; preserve initial valid draft.
          }
        }
      }

      // Validate output structure with advisoryDepthBounds: true so ordinary
      // preferred depth presets return an editable draft + lengthAdvisory instead
      // of throwing a fatal 500. Hard platform limits (3,000 chars) remain strict.
      const outputValidation = validateGeneratedOutput(schemaCheck.data, {
        platforms: req.platforms,
        generationConfig: effectiveConfig,
        allowPartial: true,
        advisoryDepthBounds: true,
      });
      if (!outputValidation.isValid || !outputValidation.data) {
        throw new Error(`AI output validation failed: ${outputValidation.error}`);
      }
      generatedOutput = outputValidation.data;
      platformErrors = outputValidation.data.platformErrors ?? {};

      // Pre-publish quality gate on the LinkedIn variant (first variant
      // fallback). GOOD DRAFT -> untouched. PROBLEMATIC DRAFT -> one
      // targeted rewrite, accepted only when strictly better.
      const gateTarget = generatedOutput.variants.find((v) => v.platform === "linkedin");
      gateStart = Date.now();
      if (gateTarget) {
        const gateInput = {
          text: gateTarget.text,
          platform: gateTarget.platform,
          idea: req.idea,
          contentDepth: effectiveConfig.contentDepth,
          targetMinChars: effectiveConfig.targetMinChars,
          targetMaxChars: effectiveConfig.targetMaxChars,
          stories: retrievedStories.map((r) => r.story),
          hookFormula,
          personaRules: persona?.rules,
          recentTexts: recentVariantTexts,
          evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
        };
        gateResult = runQualityGate(gateInput);
        if (gateResult.needsRewrite) {
          rewriteReason = gateResult.issues
            .filter((i) => i.severity !== "low")
            .map((i) => i.code);
          try {
            const rewritePrompt = buildQualityRewritePrompt({
              text: gateTarget.text,
              platform: gateTarget.platform,
              issues: gateResult.issues,
              voice: effectiveConfig.tone,
              voiceGuidance,
            });
            const rewriteStart = Date.now();
            // Rewrites must use the same user's credentials as the initial
            // draft; they can never fall back to platform discovery keys.
            const rewriteResult = await generateWithUserCredentials({
              systemPrompt: personaSystemInstruction,
              userPrompt: rewritePrompt,
              jsonMode: false,
              operation: "quality-rewrite",
            }, userCredentials);
            const rewritten = rewriteResult.text.trim();
            rewriteMs = Date.now() - rewriteStart;
            rewriteProvider = rewriteResult.provider;
            if (rewritten.length > 20) {
              const recheck = runQualityGate({ ...gateInput, text: rewritten });
              const highs = (r: GateResult) =>
                r.issues.filter((i) => i.severity === "high").length;
              const mediums = (r: GateResult) =>
                r.issues.filter((i) => i.severity === "medium").length;
              // A rewrite that leaks the model JSON envelope is never an
              // improvement, regardless of the high/medium counts.
              const rewroteEnvelope = recheck.issues.some((i) => i.code === "json-envelope");
              if (
                !rewroteEnvelope &&
                (highs(recheck) < highs(gateResult) ||
                  (highs(recheck) === 0 && mediums(recheck) < mediums(gateResult)))
              ) {
                gateTarget.text = rewritten;
                gateTarget.characterCount = rewritten.length;
                gateResult = recheck;
                gateRewrote = true;
              }
            }
          } catch (rewriteError) {
            if (rewriteError instanceof LLMModelUnavailableError) {
              throw rewriteError;
            }
            // Other rewrite failures are best-effort; the original draft stands.
          }
        }
        // Decisive final gate on the actual final text (post-rewrite applied).
        decideFinalPublishability(gateInput.text, gateTarget);

        // Bounded automatic repair: when the final gate blocks on an
        // unsupported claim/number, attempt ONE targeted repair request using
        // the user's own API key, then re-run the complete final validation.
        // Never loops; never bypasses validation.
        const initialBlockedCodes = fvState.current?.issues.filter((i) => i.blocking).map((i) => i.code) ?? [];
        const repairable = initialBlockedCodes.some((c) =>
          ["unverified-number", "unsupported-claim", "possible-fabricated-experience", "absolute-claim", "fabricated-url"].includes(c),
        );
        if (fvState.current?.blocked && repairable && !recoveryAttempted) {
          recoveryAttempted = true;
          try {
            const repairIssues = fvState.current.issues.map((i) => ({
              code: i.code,
              pass: "semantic" as const,
              severity: (i.severity === "high" ? "high" : "medium") as "high" | "medium" | "low",
              message: i.message,
            }));
            const repairPrompt = buildQualityRewritePrompt({
              text: gateTarget.text,
              platform: gateTarget.platform,
              issues: repairIssues,
              voice: effectiveConfig.tone,
              voiceGuidance,
            });
            const repairResult = await generateWithUserCredentials(
              {
                systemPrompt: personaSystemInstruction,
                userPrompt: repairPrompt,
                jsonMode: false,
                operation: "final-validation-repair",
                maxTokens: requestMaxTokens,
              },
              userCredentials,
            );
            const repairedText = (repairResult.text || "").trim();
            if (repairedText.length > 20) {
              const recheckGate = runQualityGate({ ...gateInput, text: repairedText });
              const highs = (r: GateResult) => r.issues.filter((i) => i.severity === "high").length;
              const mediums = (r: GateResult) => r.issues.filter((i) => i.severity === "medium").length;
              if (
                highs(recheckGate) <= highs(gateResult ?? { passed: false, needsRewrite: false, issues: [] }) &&
                !(recheckGate.issues.some((i) => i.code === "json-envelope"))
              ) {
                gateResult = recheckGate;
                gateRewrote = true;
              }
              gateTarget.text = repairedText;
              gateTarget.characterCount = repairedText.length;
              decideFinalPublishability(repairedText, gateTarget);
            }
          } catch (repairErr) {
            if (repairErr instanceof LLMModelUnavailableError) {
              throw repairErr;
            }
            // Best-effort; keep blocked draft.
          }
        }
      }
    } else {
      // Fallback deterministic generation for offline/test environments
      fallbackTriggered = true;
      providerUsed = "deterministic";
      modelUsed = "deterministic";
      fallbackReason = "Deterministic generation explicitly requested";
      diagnosticCode = "FORCE_DETERMINISTIC";
      generatedOutput = generateDeterministicContent(req.idea, req.title, req.platforms, effectiveConfig);
      const outputValidation = validateGeneratedOutput(generatedOutput, {
        platforms: req.platforms,
        generationConfig: effectiveConfig,
        allowPartial: true,
      });
      if (!outputValidation.isValid || !outputValidation.data) {
        throw new Error(`Deterministic output validation failed: ${outputValidation.error}`);
      }
      generatedOutput = outputValidation.data;
      platformErrors = outputValidation.data.platformErrors ?? {};
      const gateTarget =
        generatedOutput.variants.find((v) => v.platform === "linkedin") ??
        generatedOutput.variants[0];
      if (gateTarget) {
        gateResult = runQualityGate({
          text: gateTarget.text,
          platform: gateTarget.platform,
          idea: req.idea,
          contentDepth: effectiveConfig.contentDepth,
          targetMinChars: effectiveConfig.targetMinChars,
          targetMaxChars: effectiveConfig.targetMaxChars,
          stories: retrievedStories.map((r) => r.story),
          personaRules: persona?.rules,
          recentTexts: recentVariantTexts,
          evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
        });
        decideFinalPublishability(gateTarget.text, gateTarget);
      }
    }
    const qualityGateMs = Date.now() - gateStart;

    // Claim provenance on the final LinkedIn text (post-rewrite when applied).
    const finalLinkedInText =
      generatedOutput.variants.find((v) => v.platform === "linkedin")?.text ??
      generatedOutput.variants[0]?.text ??
      "";
    const claimProvenance = summarizeProvenance(
      analyzeProvenance({
        text: finalLinkedInText,
        idea: req.idea,
        evidenceFacts: [...evidence.keyFacts, ...evidence.importantClaims, ...evidence.usefulExamples],
        stories: retrievedStories.map((r) => r.story),
      }),
    );

    // ------------------------------------------------------------------
    // Generation provenance. Recorded from the branch that actually ran,
    // never from "the call returned". The content-level record stays
    // unvalidated on purpose: only the platform variant that the final
    // validator actually inspected may claim validation, with the hash of
    // that exact text.
    // ------------------------------------------------------------------
    const finalValidationText = fvState.current?.text ?? finalLinkedInText;
    const finalAccepted =
      !!fvState.current?.accepted && !fvState.current?.blocked;
    const usedModelPath = modelUsed !== "deterministic";
    const researchSources = [compactSource?.url, ...userSuppliedUrls].filter(
      (url): url is string => typeof url === "string" && url.length > 0,
    );
    const generationBase = buildGenerationProvenance({
      origin: usedModelPath ? "model" : "deterministic",
      provider: usedModelPath ? providerUsed : undefined,
      model: usedModelPath ? modelUsed : undefined,
      fallbackUsed: fallbackTriggered,
      fallbackFrom,
      fallbackReason,
      diagnosticCode,
      validated: false,
      validator: usedModelPath ? "final-validator-pending-variant" : "deterministic-template",
      researchSources,
    });

    const finalValidationMeta = fvState.current
      ? {
          accepted: fvState.current.accepted,
          repaired: fvState.current.repaired,
          blocked: fvState.current.blocked,
          issueCodes: fvState.current.issues.map((i) => i.code),
          blockingCodes: fvState.current.issues.filter((i) => i.blocking).map((i) => i.code),
          initialIssueCodes: initialValidationCodes,
          generationOrigin: generationBase.origin,
          textSha256: finalAccepted ? sha256Text(finalValidationText) : undefined,
        }
      : undefined;

    // Blocked by the final publishability gate: persist a review-required
    // result. No variants are created — nothing here may auto-publish or
    // enter the scheduler. Provider telemetry is preserved so the reviewer
    // (and the benchmark) can see exactly which provider produced it.
    //
    // The blocked draft text is kept in metadata (never canonicalText: the
    // dispatcher falls back to canonicalText when a variant is missing, so a
    // blocked canonical would be sendable). The generate-response caller and
    // the review workflow read it from metadata.blockedDraftText.
    if (fvState.current?.blocked) {
      const blockedCodes = fvState.current.issues.filter((i) => i.blocking).map((i) => i.code);
      const blockedStatements = fvState.current.issues.filter((i) => i.blocking).map((i) => i.message);
      const blockedMetadata = {
        blockedAt: new Date().toISOString(),
        blockedReason: "Some technical claims could not be verified.",
        blockingCodes: blockedCodes,
        blockedStatements,
        blockedDraftText: fvState.current.text.slice(0, 4000),
        blockedDraftLength: fvState.current.text.length,
        modelUsed,
        provider: providerUsed,
        fallbackTriggered,
        fallbackFrom,
        fallbackReason,
        providerLatencyMs,
        providerTrace,
        rewriteProvider,
        latencyMs: {
          contextAssembly: contextAssemblyMs,
          angleSelection: angleMs,
          generation: generationMs,
          qualityGate: qualityGateMs,
          rewrite: rewriteMs,
          shadowRerank: semanticShadow?.latencyMs ?? 0,
          finalValidation: finalValidationMs,
          totalDraft: Date.now() - pipelineStart,
        },
        rewriteTriggered: gateRewrote,
        rewriteReason,
        finalValidation: finalValidationMeta,
        generation: {
          ...generationBase,
          validated: false,
          validator: "final-validator-blocked",
          textSha256: sha256Text(fvState.current.text),
        },
        qualityGate: gateResult
          ? {
              passed: gateResult.passed,
              issueCodes: gateResult.issues.map((i) => i.code),
              rewrote: gateRewrote,
            }
          : undefined,
      };
      // The `needs-review` status requires migration 0013 on the target
      // database. If it is not applied yet, the status write fails with a
      // check-constraint violation — but the block itself must still persist
      // with its reason (as `failed` + blocked metadata) rather than
      // degrading into a generic generation failure. Either way no variants
      // are created and nothing becomes publishable.
      let blockedContent;
      try {
        blockedContent = await backend.updateContent(workspaceId, content._id!, {
          title: ideaTitle,
          status: "needs-review",
          metadata: blockedMetadata,
        });
      } catch (statusErr) {
        blockedContent = await backend.updateContent(workspaceId, content._id!, {
          title: ideaTitle,
          status: "failed",
          metadata: {
            ...blockedMetadata,
            statusFallback: "needs-review status not supported by database; see migration 0013",
            statusFallbackError: (statusErr as Error)?.message?.slice(0, 200),
          },
        });
      }
      await backend.saveActivity(workspaceId, {
        workspaceId,
        timestamp: new Date(),
        event: "content_generation_blocked",
        topicTitle: ideaTitle,
        reason: `Blocked: ${blockedCodes.join(", ")}`,
        metadata: {
          ideaId: idea._id,
          contentId: content._id,
          modelUsed,
          provider: providerUsed,
          blockingCodes: blockedCodes,
          generationOrigin: generationBase.origin,
        },
      });
      return {
        idea,
        content: blockedContent,
        variants: {},
        isBlocked: true,
        blockedReason: blockedMetadata.blockedReason,
        blockingCodes: blockedCodes,
        blockedStatements,
        blockedDraftText: fvState.current.text.slice(0, 4000),
        outcomeStatus: "needs_review",
      };
    }

    // 5. Update Content to "ready"
    const updatedContent = await backend.updateContent(workspaceId, content._id!, {
      title: generatedOutput.canonical.title,
      canonicalText: generatedOutput.canonical.text,
      status: "ready",
      metadata: {
        summary: generatedOutput.canonical.summary,
        generationConfig: req.generationConfig,
        generatedAt: new Date().toISOString(),
        modelUsed,
        shortOutputRecovered,
        ...(Object.keys(platformErrors).length > 0 ? { platformErrors } : {}),
        // §14 provider telemetry (additive; existing keys untouched).
        provider: providerUsed,
        fallbackTriggered,
        fallbackFrom,
        fallbackReason,
        providerLatencyMs,
        providerTrace,
        rewriteProvider,
        latencyMs: {
          contextAssembly: contextAssemblyMs,
          angleSelection: angleMs,
          generation: generationMs,
          qualityGate: qualityGateMs,
          rewrite: rewriteMs,
          shadowRerank: semanticShadow?.latencyMs ?? 0,
          finalValidation: finalValidationMs,
          totalDraft: Date.now() - pipelineStart,
        },
        rewriteTriggered: gateRewrote,
        rewriteReason,
        finalValidation: finalValidationMeta,
        generation: generationBase,
        selectedAngle: {
          class: angleSelection.winner.class,
          thesis: angleSelection.winner.thesis,
          score: angleSelection.winner.scores.total,
        },
        // §4 confidence profile: the trigger, its dimensions and its reasons,
        // so every shadow case is auditable without re-running selection.
        angleConfidence: {
          level: angleConfidence.level,
          reasons: angleConfidence.reasons,
          facts: angleConfidence.facts,
        },
        angleCoverage: {
          eligibleSpecific: angleSelection.coverage.eligibleSpecific,
          coverageFailure: angleSelection.coverage.coverageFailure,
          dominantTrait: angleSelection.coverage.profile.dominantTrait,
          evidenceLevel: angleSelection.coverage.profile.evidenceLevel,
          audienceKind: angleSelection.coverage.profile.audienceKind,
          expertiseMatch: angleSelection.coverage.profile.expertiseMatch,
        },
        // Shadow-only observation. Production winner is ALWAYS selectedAngle
        // above; semanticShadow never feeds any downstream decision.
        semanticShadow: semanticShadow
          ? {
              mode: getRerankMode(),
              // Why the reranker ran: "trigger" (confidence was AMBIGUOUS) or
              // "control" (forced, for the high-confidence control group).
              reason: forceShadow && !shouldRerank(angleConfidence) ? "control" : "trigger",
              selectedAngle: semanticShadow.selectedAngle,
              rationale: semanticShadow.rationale,
              confidence: semanticShadow.confidence,
              didFlip: semanticShadow.didFlip,
              fallback: semanticShadow.fallback,
              error: semanticShadow.error,
              model: semanticShadow.model,
            }
          : undefined,
        angleCandidates: angleSelection.candidates.map((c) => ({
          class: c.class,
          total: c.scores.total,
          scores: c.scores,
        })),
        relevance: angleSelection.relevance,
        evidenceFacts: evidenceFactCount(evidence),
        claimProvenance,
        usedStoryIds: retrievedStories
          .map((r) => r.story._id)
          .filter((id): id is string => !!id),
        hookFormulaId: hookFormula?.id,
        qualityGate: gateResult
          ? {
              passed: gateResult.passed,
              issueCodes: gateResult.issues.map((i) => i.code),
              rewrote: gateRewrote,
            }
          : undefined,
        lengthAdvisory: (() => {
          const pv =
            generatedOutput.variants.find((v) => v.platform === "linkedin") ??
            generatedOutput.variants[0];
          return pv ? assessLengthCompliance(pv.platform, pv.characterCount, effectiveConfig) : undefined;
        })(),
        stageTexts: usedModelPath
          ? {
              initialDraftChars: initialDraftText?.length,
              initialDraftText,
              recoveredDraftChars: recoveredDraftText?.length,
              recoveredDraftText,
              recoveryAttempted,
            }
          : undefined,
      },
    });

    // 6. Create ContentVariants
    const variants: IContentVariant[] = [];
    const variantMap: IContentVariantMap = {};
    for (const v of generatedOutput.variants) {
      const variantValidated =
        usedModelPath &&
        isPlatformActive(v.platform) &&
        finalAccepted &&
        v.text === finalValidationText;
      const variantMetadata = {
        ...(v.metadata ?? {}),
        generation: {
          ...generationBase,
          validated: variantValidated,
          validatedAt: variantValidated ? new Date().toISOString() : undefined,
          textSha256: variantValidated ? sha256Text(v.text) : undefined,
          validator:
            !usedModelPath
              ? "deterministic-template"
              : v.platform === "linkedin"
                ? "final-validator"
                : "final-validator-not-run-for-platform",
        },
      };
      const variant = await backend.createContentVariant(workspaceId, {
        workspaceId,
        contentId: updatedContent._id!,
        platform: v.platform,
        format: v.format,
        title: v.title,
        text: v.text,
        characterCount: v.characterCount,
        metadata: variantMetadata,
      });
      variants.push(variant);
      variantMap[variant.platform] = variant;
    }

    // 7. Log completion activity
    await backend.saveActivity(workspaceId, {
      workspaceId,
      timestamp: new Date(),
      event: "content_generation_completed",
      topicTitle: updatedContent.title || ideaTitle,
      metadata: {
        ideaId: idea._id,
        contentId: updatedContent._id,
        variantCount: variants.length,
        platforms: variants.map((v) => v.platform),
        modelUsed,
        generationOrigin: generationBase.origin,
        generationProvider: generationBase.provider,
        selectedAngle: angleSelection.winner.class,
        rewriteTriggered: gateRewrote,
        latencyMs: (updatedContent.metadata as Record<string, unknown> | undefined)?.latencyMs,
      },
    });

    const primaryVariantForLength =
      generatedOutput.variants.find((v) => v.platform === "linkedin") ??
      generatedOutput.variants[0];
    const lengthAdvisory = primaryVariantForLength
      ? assessLengthCompliance(
          primaryVariantForLength.platform,
          primaryVariantForLength.characterCount,
          effectiveConfig,
        )
      : undefined;
    const outcomeStatus: IGeneratedContentResponse["outcomeStatus"] =
      lengthAdvisory && lengthAdvisory.status !== "within_preferred"
        ? "accepted_with_length_advisory"
        : "accepted_in_preferred_range";

    return {
      idea,
      content: updatedContent,
      variants: variantMap,
      ...(lengthAdvisory ? { lengthAdvisory } : {}),
      outcomeStatus,
    };
  } catch (error) {
    const sanitizedError = sanitizeErrorMessage(error);

    // Transition Content to "failed"
    await backend.updateContent(workspaceId, content._id!, {
      status: "failed",
      metadata: {
        error: sanitizedError,
        failedAt: new Date().toISOString(),
      },
    });

    // Log failure activity
    await backend.saveActivity(workspaceId, {
      workspaceId,
      timestamp: new Date(),
      event: "content_generation_failed",
      topicTitle: ideaTitle,
      reason: sanitizedError,
      metadata: {
        ideaId: idea._id,
        contentId: content._id,
      },
    });

    if (error instanceof LLMUnavailableError) {
      throw error;
    }
    // Controlled platform rejection must reach the API boundary unchanged so
    // it can be rendered as a 422 body from platformErrorBody().
    if (error instanceof PlatformAvailabilityError) {
      throw error;
    }
    throw new Error(`Content generation failed: ${sanitizedError}`);
  }
}
