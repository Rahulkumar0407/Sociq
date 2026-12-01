import type { IPost, ITopic, IPersona } from "@/lib/types";
import type { ResearchData } from "@/lib/agent/research";
import {
  generateWithUserCredentials,
  type UserLLMCredentials,
} from "@/lib/llm/client";
import { buildGenerationProvenance } from "@/lib/generation/provenance";
import { buildPersonaSystemPrompt, buildWriterPrompt } from "@/lib/llm/prompts";
import { truncate, wrapUntrusted } from "@/lib/agent/text";

export async function generatePost(
  topic: ITopic,
  research: ResearchData,
  persona?: IPersona | null,
  credentials: UserLLMCredentials = {},
): Promise<Partial<IPost>> {
  const personaName = persona?.name || "Creator";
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

  const systemInstruction = buildPersonaSystemPrompt(persona);
  const prompt = buildWriterPrompt(
    { title: topic.title, source: topic.source },
    wrapUntrusted(researchBlob),
    persona,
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
): Partial<IPost> {
  const personaName = persona?.name || "Creator";
  const takeaways = research.keyTakeaways.length
    ? research.keyTakeaways
    : [topic.snippet ?? topic.title];
  const first = takeaways[0] ?? topic.title;
  const detail = takeaways
    .slice(1)
    .map((t, i) => `${i + 1}. ${t}`)
    .join(" ");

  const tone = persona?.tone ? ` [Tone: ${persona.tone}]` : "";

  const content = [
    `${topic.title} marks an actionable development worth examining.${tone} ${first}`,
    ``,
    `Mechanism: Core optimizations and architectural refinements directly impact operational efficiency. The substantive change lives in implementation details, verifiable benchmarks, and real workflow utility rather than high-level positioning.`,
    ``,
    detail
      ? `Key Takeaways: ${detail}`
      : `Supporting detail: The published materials offer concrete mechanisms and API surfaces rather than abstract positioning.`,
    ``,
    `Bottom line: Review the source implementation and validate against your own workflow before production deployment. Focus on repeatable metrics and verified utility.`,
  ].join("\n");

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
