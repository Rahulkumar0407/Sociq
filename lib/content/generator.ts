import type {
  IContentVariant,
  IGenerateContentRequest,
  IGeneratedContentResponse,
  SocialPlatform,
} from "@/lib/types";
import type { StorageBackend } from "@/lib/db/backend";
import { generateLLMResponse, isLLMAvailable } from "@/lib/llm/client";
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
import { truncate } from "@/lib/agent/text";

function sanitizeErrorMessage(err: unknown): string {
  if (!err) return "Generation encountered an unexpected error.";
  const msg = (err as Error)?.message || String(err);
  // Strip out API keys or url parameters from error messages if any
  return msg.replace(/key=[a-zA-Z0-9_\-]+/gi, "key=[REDACTED]").slice(0, 300);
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
            `Why ${headline.toLowerCase()} matters for engineering leaders:\n`,
            `Key breakdown:`,
            `• ${idea}`,
            `• Software optimizations are compounding hardware improvements.`,
            `• What was once a high barrier to entry is becoming a baseline capability.\n`,
            `How is your team adapting to these shifts? Let's discuss below.\n`,
            `#AI #Engineering #Systems #Technology`,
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
}): Promise<IGeneratedContentResponse> {
  const { workspaceId, request, backend, userId, forceDeterministic } = params;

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

    // Load workspace persona to customize voice & tone
    const persona = await backend.getPersona(workspaceId);
    const mergedConfig = {
      tone: req.generationConfig?.tone || persona?.tone || "analytical, direct, objective",
      audience: req.generationConfig?.audience || persona?.targetAudience || "Professional leaders & builders",
      style: req.generationConfig?.style || persona?.writingStyle || "editorial",
      instructions: req.generationConfig?.instructions || (persona?.rules?.length ? persona.rules.join("; ") : undefined),
    };

    if (isLLMAvailable() && !forceDeterministic) {
      const prompt = buildContentGenerationPrompt({
        idea: req.idea,
        title: req.title,
        description: req.description,
        platforms: req.platforms,
        sourceContext: req.sourceContext,
        generationConfig: mergedConfig,
      });

      const personaSystemInstruction = persona
        ? `${CONTENT_GENERATOR_SYSTEM_PROMPT}\n\nCreator Persona Context: You are writing on behalf of ${persona.name}. Tone: ${persona.tone}. Audience: ${persona.targetAudience || "builders"}.`
        : CONTENT_GENERATOR_SYSTEM_PROMPT;

      const rawResponse = await generateLLMResponse(
        prompt,
        personaSystemInstruction,
        true, // JSON mode
      );

      // Extract and parse JSON
      const fenced = rawResponse.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const jsonStr = fenced ? fenced[1] : rawResponse;
      const start = jsonStr.indexOf("{");
      const end = jsonStr.lastIndexOf("}");
      if (start === -1 || end === -1) {
        throw new Error("AI returned invalid non-JSON output.");
      }
      const parsed = JSON.parse(jsonStr.slice(start, end + 1));

      // Validate output structure
      const outputValidation = validateGeneratedOutput(parsed);
      if (!outputValidation.isValid || !outputValidation.data) {
        throw new Error(`AI output validation failed: ${outputValidation.error}`);
      }
      generatedOutput = outputValidation.data;
    } else {
      // Fallback deterministic generation for offline/test environments
      generatedOutput = generateDeterministicContent(req.idea, req.title, req.platforms);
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
      },
    });

    // 6. Create ContentVariants
    const variants: IContentVariant[] = [];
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
      },
    });

    return {
      idea,
      content: updatedContent,
      variants,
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

    throw new Error(`Content generation failed: ${sanitizedError}`);
  }
}
