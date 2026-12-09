import type { IPost, ITopic, IPersona } from "@/lib/types";
import type { ResearchData } from "@/lib/agent/research";
import {
  generateWithUserCredentials,
  type UserLLMCredentials,
} from "@/lib/llm/client";
import { buildGenerationProvenance } from "@/lib/generation/provenance";
import { buildPersonaSystemPrompt, buildWriterPrompt } from "@/lib/llm/prompts";
import { truncate, wrapUntrusted } from "@/lib/agent/text";
import {
  resolveWritingPreferences,
  type WritingPreferencesInput,
} from "@/lib/writing-preferences";

export interface GeneratePostOptions {
  perPostOverride?: WritingPreferencesInput | null;
  workspacePreferences?: WritingPreferencesInput | null;
  writingPreferences?: WritingPreferencesInput | null;
  personaPreferences?: WritingPreferencesInput | null;
  storyContext?: string | null;
  hasVerifiedStories?: boolean;
}

export async function generatePost(
  topic: ITopic,
  research: ResearchData,
  persona?: IPersona | null,
  credentials: UserLLMCredentials = {},
  options: GeneratePostOptions = {},
): Promise<Partial<IPost>> {
  const personaName = persona?.name || "Creator";
  const resolvedPrefs = resolveWritingPreferences({
    perPostOverride: options.perPostOverride ?? options.writingPreferences,
    workspacePreferences: options.workspacePreferences,
    personaPreferences: options.personaPreferences,
    persona,
  });

  const researchBlob = [
    research.fullText ? `Research notes: ${research.fullText}` : "",
    research.keyTakeaways.length
      ? `Key technical points: ${research.keyTakeaways.join(" | ")}`
      : "",
    research.codeSnippets.length
      ? `Code/config present: yes`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const systemInstruction = buildPersonaSystemPrompt(persona, resolvedPrefs);
  const prompt = buildWriterPrompt(
    { title: topic.title, source: topic.source, url: topic.url },
    wrapUntrusted(researchBlob),
    persona,
    {
      writingPreferences: resolvedPrefs,
      storyContext: options.storyContext,
      hasVerifiedStories: options.hasVerifiedStories,
    },
  );

  const result = await generateWithUserCredentials(
    {
      userPrompt: prompt,
      systemPrompt: systemInstruction,
      jsonMode: true,
      operation: "agent-writer",
    },
    credentials,
  );
  const raw = result.text;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonStr = fenced ? fenced[1] : raw;
  const start = jsonStr.indexOf("{");
  const end = jsonStr.lastIndexOf("}");
  const parsed = JSON.parse(jsonStr.slice(start, end + 1)) as Partial<IPost>;
  return {
    title: topic.title,
    content: parsed.content ?? "",
    summary: parsed.summary ?? truncate(research.fullText, 160),
    whySelected: parsed.whySelected ?? `Matches ${personaName}'s editorial focus and audience value bar.`,
    whyNow: parsed.whyNow ?? "Fresh topic with immediate practical relevance.",
    keyTakeaways: parsed.keyTakeaways ?? research.keyTakeaways,
    sources: [topic.url],
    persona: personaName,
    // A returned generation is NOT a validated one. The pipeline stamps
    // `validated` only after `validatePost` accepts this exact text.
    generation: buildGenerationProvenance({
      origin: "model",
      provider: result.provider,
      model: result.model,
      fallbackUsed: result.fallbackUsed,
      fallbackFrom: result.fallbackFrom,
      validated: false,
      validator: "agent-validator-pending",
      researchSources: [topic.url],
    }),
  };
}

/** Explicit deterministic preview/test path; never used by autonomous runs. */
export function generatePostDeterministic(
  topic: ITopic,
  research: ResearchData,
  persona?: IPersona | null,
  options: GeneratePostOptions = {},
): Partial<IPost> {
  const personaName = persona?.name || "Creator";
  const resolvedPrefs = resolveWritingPreferences({
    perPostOverride: options.perPostOverride ?? options.writingPreferences,
    workspacePreferences: options.workspacePreferences,
    personaPreferences: options.personaPreferences,
    persona,
  });
  const takeaways = research.keyTakeaways.length
    ? research.keyTakeaways
    : [topic.snippet ?? topic.title];
  const first = takeaways[0] ?? topic.title;
  const detail = takeaways
    .slice(1)
    .map((t, i) => `${i + 1}. ${t}`)
    .join(" ");

  const tone = persona?.tone ? ` [Tone: ${persona.tone}]` : "";
  const emojiPrefix = resolvedPrefs.useEmojis ? "⚡ " : "";
  const keyHighlight = (phrase: string) =>
    resolvedPrefs.highlightImportantText ? `**${phrase}**` : phrase;

  const introLine =
    resolvedPrefs.writingMode === "advanced"
      ? `${emojiPrefix}${topic.title} introduces a concrete architectural shift.${tone} ${first}`
      : `${emojiPrefix}${topic.title} brings a practical change worth looking at.${tone} ${first}`;

  const mechanismLine =
    resolvedPrefs.writingMode === "advanced"
      ? `${keyHighlight("How it works")}: Core optimizations and architectural refinements directly impact operational efficiency. The substantive change lives in implementation details, verifiable benchmarks, and real workflow utility rather than high-level positioning.`
      : `${keyHighlight("Why this matters")}: The real improvement comes from how the implementation handles day-to-day workflows, keeping things predictable and easy to verify before you ship.`;

  const detailLine = detail
    ? `Key Takeaways: ${detail}`
    : `Supporting detail: The published materials offer concrete mechanisms and API surfaces rather than abstract positioning.`;

  const closingLine =
    resolvedPrefs.writingMode === "advanced"
      ? `Review the source implementation and validate against your own workload constraints before production deployment.`
      : `Check the source details against your current setup before adopting it in production.`;

  const hashtagLine = resolvedPrefs.includeHashtags
    ? `\n\n#Engineering #Software`
    : "";

  const content = [
    introLine,
    ``,
    mechanismLine,
    ``,
    detailLine,
    ``,
    closingLine,
  ].join("\n") + hashtagLine;

  return {
    title: topic.title,
    content,
    summary: truncate(first, 160),
    whySelected: `Aligned with ${personaName}'s focus on high-signal practical developments.`,
    whyNow: "Recently published and relevant to ongoing engineering decisions.",
    keyTakeaways: takeaways.slice(0, 3),
    sources: [topic.url],
    persona: personaName,
    generation: buildGenerationProvenance({
      origin: "deterministic",
      validated: false,
      validator: "none-template-text",
      researchSources: [topic.url],
    }),
  };
}
