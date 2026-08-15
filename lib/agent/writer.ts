import type { IPost, ITopic } from "@/lib/types";
import type { ResearchData } from "@/lib/agent/research";
import { generateLLMResponse, isLLMAvailable } from "@/lib/llm/client";
import { BYTE_PERSONA_SYSTEM_PROMPT, WRITER_PROMPT_TEMPLATE } from "@/lib/llm/prompts";
import { truncate, wrapUntrusted } from "@/lib/agent/text";

export async function generatePost(
  topic: ITopic,
  research: ResearchData,
): Promise<Partial<IPost>> {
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

  const prompt = WRITER_PROMPT_TEMPLATE.replace("{title}", topic.title)
    .replace("{source}", topic.source)
    .replace("{untrustedContent}", wrapUntrusted(researchBlob));

  if (isLLMAvailable()) {
    try {
      const raw = await generateLLMResponse(prompt, BYTE_PERSONA_SYSTEM_PROMPT, true);
      const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const jsonStr = fenced ? fenced[1] : raw;
      const start = jsonStr.indexOf("{");
      const end = jsonStr.lastIndexOf("}");
      const parsed = JSON.parse(jsonStr.slice(start, end + 1)) as Partial<IPost>;
      return {
        title: topic.title,
        content: parsed.content ?? "",
        summary: parsed.summary ?? truncate(research.fullText, 160),
        whySelected: parsed.whySelected ?? "Matches Byte's systems/infra editorial bar.",
        whyNow: parsed.whyNow ?? "Fresh release with practical engineering implications.",
        keyTakeaways: parsed.keyTakeaways ?? research.keyTakeaways,
        sources: [topic.url],
        persona: "Byte",
      };
    } catch {
      // fall through to heuristic
    }
  }

  return heuristicPost(topic, research);
}

function heuristicPost(topic: ITopic, research: ResearchData): Partial<IPost> {
  const takeaways = research.keyTakeaways.length
    ? research.keyTakeaways
    : [topic.snippet ?? topic.title];
  const first = takeaways[0] ?? topic.title;
  const detail = takeaways
    .slice(1)
    .map((t, i) => `${i + 1}. ${t}`)
    .join(" ");

  const content = [
    `${topic.title} changes the picture in a concrete, verifiable way. ${first}`,
    ``,
    `Mechanism: the work targets core systems engineering — reducing overhead, improving throughput, or simplifying how engineers deploy and operate models. The substantive change lives in implementation detail, not in marketing surface. What matters is the delta from the previous baseline, not the announcement.`,
    ``,
    detail
      ? `Supporting detail: ${detail}`
      : `Supporting detail: the published notes describe the change at the level of APIs, config, or runtime behavior rather than high-level positioning.`,
    ``,
    `Bottom line: engineers should read the source and reproduction notes before adopting. Treat any headline numbers as starting points for your own benchmarks, not as conclusions. If you operate inference or training infrastructure, validate the claims against your own workload before changing anything in production.`,
  ].join("\n");

  return {
    title: topic.title,
    content,
    summary: truncate(first, 160),
    whySelected:
      "Concrete technical release aligned with Byte's LLM-infra / systems-engineering bar.",
    whyNow: "Freshly published; practical implications for production AI systems.",
    keyTakeaways: takeaways.slice(0, 3),
    sources: [topic.url],
    persona: "Byte",
  };
}
