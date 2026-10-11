import type {
  IContentVariant,
  IContentVariantMap,
  IGenerateContentRequest,
  IGeneratedContentResponse,
  SocialPlatform,
} from "@/lib/types";
import type { StorageBackend } from "@/lib/db/backend";
import {
  generateStructured,
  isLLMAvailable,
  LLMModelUnavailableError,
  LLMUnavailableError,
  type LLMGenerateResult,
} from "@/lib/llm/client";
import {
  buildContentGenerationPrompt,
  CONTENT_GENERATOR_SYSTEM_PROMPT,
} from "@/lib/content/prompts";
import {
  defaultFormatForPlatform,
  validateGeneratedOutput,
  validateGenerationRequest,
  type ValidatedGeneratedOutput,
} from "@/lib/content/validator";
import {
  retrieveRelevantStories,
  recentlyUsedStoryIds,
} from "@/lib/content/stories";
import { selectHookFormula } from "@/lib/content/hookFormulas";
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

function sanitizeErrorMessage(err: unknown): string {
  if (!err) return "Generation encountered an unexpected error.";
  const msg = (err as Error)?.message || String(err);
  // Strip out API keys or url parameters from error messages if any
  return msg.replace(/key=[a-zA-Z0-9_\-]+/gi, "key=[REDACTED]").slice(0, 300);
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
 * Deterministic fallback content generator when Gemini API is not configured or in offline test mode.
 */
export function generateDeterministicContent(
  idea: string,
  title: string | undefined,
  platforms: SocialPlatform[],
): ValidatedGeneratedOutput {
  const headline = title || truncate(idea, 70);
  const canonicalText = [
    `${headline}`,
    ``,
    `Core Thesis: ${idea}`,
    ``,
    `Key Insights:`,
    `1. Mechanism: Architectural efficiency and optimization directly lower the baseline resource requirements.`,
    `2. Practical Impact: Engineering teams can now achieve higher throughput with lower latency and reduced operational cost.`,
    `3. Industry Context: As models and hardware accelerate, the bottleneck shifts from compute capacity to software efficiency.`,
    ``,
    `Bottom Line: Validating efficiency gains against production workloads is essential before altering architecture.`,
  ].join("\n");

  const variants = platforms.map((platform) => {
    switch (platform) {
      case "linkedin":
        return {
          platform,
          format: defaultFormatForPlatform(platform),
          title: headline,
          text: [
            `${headline}\n`,
            `${idea}\n`,
            `What this changes in practice: software optimizations keep compounding hardware gains, so teams should validate efficiency against production workloads before altering architecture.\n`,
            `How are you seeing this play out in your stack?\n`,
            `#Engineering`,
          ].join("\n"),
          characterCount: 0,
        };
      case "x": {
        const xText = `${truncate(headline, 120)}: ${truncate(idea, 100)}. Key shift: efficiency > raw scale. 🧵👇`;
        return {
          platform,
          format: defaultFormatForPlatform(platform),
          text: xText,
          characterCount: xText.length,
        };
      }
      case "instagram":
        return {
          platform,
          format: defaultFormatForPlatform(platform),
          title: headline,
          text: [
            `The breakdown on ${headline} 💡\n`,
            `${idea}\n`,
            `Here is why this changes the game for creators and engineers alike:`,
            `1️⃣ Lower compute costs`,
            `2️⃣ Faster iteration cycles`,
            `3️⃣ Accessible infrastructure\n`,
            `Drop your thoughts in the comments! 👇\n`,
            `#tech #innovation #future #ai #engineering`,
          ].join("\n"),
          characterCount: 0,
        };
      default:
        return {
          platform,
          format: defaultFormatForPlatform(platform),
          title: headline,
          text: `${headline}\n\n${idea}`,
          characterCount: 0,
        };
    }
  });

  // Calculate character counts
  const finalVariants = variants.map((v) => ({
    ...v,
    characterCount: v.text.length,
  }));

  return {
    canonical: {
      title: headline,
      text: canonicalText,
      summary: truncate(idea, 140),
    },
    variants: finalVariants,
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
}): Promise<IGeneratedContentResponse> {
  const { workspaceId, request, backend, userId, forceDeterministic, forceShadow } = params;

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
    const [persona, excludedStoryIds, recentContents] = await Promise.all([
      backend.getPersona(workspaceId).catch(() => null),
      recentlyUsedStoryIds(backend, workspaceId).catch(() => [] as string[]),
      backend.listContents(workspaceId, { limit: 8 }).catch(() => []),
    ]);
    const mergedConfig = {
      tone: req.generationConfig?.tone || persona?.tone || "analytical, direct, objective",
      audience: req.generationConfig?.audience || persona?.targetAudience || "Professional leaders & builders",
      style: req.generationConfig?.style || persona?.writingStyle || "editorial",
      instructions: req.generationConfig?.instructions || (persona?.rules?.length ? persona.rules.join("; ") : undefined),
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
    try {
      const [stories, recentTexts] = await Promise.all([
        retrieveRelevantStories(
          backend,
          workspaceId,
          {
            idea: `${req.title || ""} ${req.idea} ${req.description || ""}`,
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
    let providerLatencyMs = 0;
    let providerTrace: LLMGenerateResult["providerTrace"] = [];
    let rewriteProvider: string | undefined;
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
      if (target.platform !== "linkedin") return;
      const ctx = {
        idea: req.idea,
        evidenceFacts,
        stories: validatorStories,
        sourceUrl: compactSource?.url,
        userUrls: userSuppliedUrls,
      };
      // Advisory scan of the pre-rewrite draft: recorded, never applied.
      initialValidationCodes = validateFinalPost({ ...ctx, text: initialText }).issues.map((i) => i.code);
      const fvStart = Date.now();
      const result = validateFinalPost({ ...ctx, text: target.text });
      // Escalation: a materially unsupported claim that survives the
      // permitted rewrite must not silently become publishable. Remaining
      // gate HIGHs block; unsupported-claim / fabricated-experience MEDIUMs
      // are escalated to blocking here — the rewrite already had its chance.
      const escalated = [...result.issues];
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

    if (isLLMAvailable() && !forceDeterministic) {
      const prompt = buildContentGenerationPrompt({
        idea: req.idea,
        title: req.title,
        description: req.description,
        platforms: req.platforms,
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
      });

      const personaSystemInstruction = persona
        ? `${CONTENT_GENERATOR_SYSTEM_PROMPT}\n\nCreator Persona Context: You are writing on behalf of ${persona.name}. Tone: ${persona.tone}. Audience: ${persona.targetAudience || "builders"}.`
        : CONTENT_GENERATOR_SYSTEM_PROMPT;

      const generationStart = Date.now();
      // Provider-neutral call: the SAME prompt goes to whichever provider
      // serves (§10). Failover happens inside; the pipeline below (parse →
      // validate → quality gate → conditional rewrite) runs identically.
      const primary = await generateStructured({
        systemPrompt: personaSystemInstruction,
        userPrompt: prompt,
        jsonMode: true,
        operation: "content-generation",
      });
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

      // Validate output structure
      const outputValidation = validateGeneratedOutput(parsed);
      if (!outputValidation.isValid || !outputValidation.data) {
        throw new Error(`AI output validation failed: ${outputValidation.error}`);
      }
      generatedOutput = outputValidation.data;

      // Pre-publish quality gate on the LinkedIn variant (first variant
      // fallback). GOOD DRAFT -> untouched. PROBLEMATIC DRAFT -> one
      // targeted rewrite, accepted only when strictly better.
      const gateTarget =
        generatedOutput.variants.find((v) => v.platform === "linkedin") ??
        generatedOutput.variants[0];
      gateStart = Date.now();
      if (gateTarget) {
        const gateInput = {
          text: gateTarget.text,
          platform: gateTarget.platform,
          idea: req.idea,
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
            });
            const rewriteStart = Date.now();
            // Provider-aware rewrite (§11, §12): prefer the provider that
            // produced the draft (it already demonstrated usable output for
            // this prompt); never return to a known-exhausted one — the
            // failover layer skips cooling-down providers. Budget: ONE
            // generateStructured call, which walks the chain at most once and
            // then stops. No cascade, no loop back to the primary.
            const rewriteResult = await generateStructured({
              systemPrompt: personaSystemInstruction,
              userPrompt: rewritePrompt,
              jsonMode: false,
              operation: "quality-rewrite",
              preferredProvider: primary.provider,
            });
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
      }
    } else {
      // Fallback deterministic generation for offline/test environments
      generatedOutput = generateDeterministicContent(req.idea, req.title, req.platforms);
      const gateTarget =
        generatedOutput.variants.find((v) => v.platform === "linkedin") ??
        generatedOutput.variants[0];
      if (gateTarget) {
        gateResult = runQualityGate({
          text: gateTarget.text,
          platform: gateTarget.platform,
          idea: req.idea,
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

    const finalValidationMeta = fvState.current
      ? {
          accepted: fvState.current.accepted,
          repaired: fvState.current.repaired,
          blocked: fvState.current.blocked,
          issueCodes: fvState.current.issues.map((i) => i.code),
          blockingCodes: fvState.current.issues.filter((i) => i.blocking).map((i) => i.code),
          initialIssueCodes: initialValidationCodes,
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
      const blockedMetadata = {
        blockedAt: new Date().toISOString(),
        blockedReason: `Final publishability gate blocked: ${blockedCodes.join(", ")}`,
        blockingCodes: blockedCodes,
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
        },
      });
      return { idea, content: blockedContent, variants: {} };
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
      },
    });

    // 6. Create ContentVariants
    const variants: IContentVariant[] = [];
    const variantMap: IContentVariantMap = {};
    for (const v of generatedOutput.variants) {
      const variant = await backend.createContentVariant(workspaceId, {
        workspaceId,
        contentId: updatedContent._id!,
        platform: v.platform,
        format: v.format,
        title: v.title,
        text: v.text,
        characterCount: v.characterCount,
        metadata: v.metadata,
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
        selectedAngle: angleSelection.winner.class,
        rewriteTriggered: gateRewrote,
        latencyMs: (updatedContent.metadata as Record<string, unknown> | undefined)?.latencyMs,
      },
    });

    return {
      idea,
      content: updatedContent,
      variants: variantMap,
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
    throw new Error(`Content generation failed: ${sanitizedError}`);
  }
}
