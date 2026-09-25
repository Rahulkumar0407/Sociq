import type { ITopic } from "@/lib/types";
import { fetchText } from "@/lib/agent/http";
import {
  generateLLMResponse,
  isLLMAvailable,
  LLMModelUnavailableError,
} from "@/lib/llm/client";
import { BYTE_PERSONA_SYSTEM_PROMPT, RESEARCH_SYNTHESIS_PROMPT_TEMPLATE } from "@/lib/llm/prompts";
import { stripHtml, truncate, wrapUntrusted } from "@/lib/agent/text";

export interface ResearchData {
  fullText: string;
  codeSnippets: string[];
  keyTakeaways: string[];
}

function extractCodeSnippets(raw: string): string[] {
  const snippets: string[] = [];
  const fenceRegex = /```(?:[a-zA-Z0-9]+)?\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = fenceRegex.exec(raw)) && snippets.length < 5) {
    const code = m[1].trim();
    if (code.length > 20) snippets.push(truncate(code, 600));
  }
  const preRegex = /<pre[^>]*>([\s\S]*?)<\/pre>/gi;
  while ((m = preRegex.exec(raw)) && snippets.length < 5) {
    const code = stripHtml(m[1]).trim();
    if (code.length > 20) snippets.push(truncate(code, 600));
  }
  return snippets;
}

function heuristicTakeaways(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 40 && s.length < 240);
  return sentences.slice(0, 4);
}

export async function performDeepResearch(
  topic: ITopic,
): Promise<ResearchData> {
  let raw = "";
  try {
    raw = await fetchText(topic.url, {}, 12000);
  } catch {
    raw = "";
  }

  const fullText = raw ? stripHtml(raw).slice(0, 6000) : topic.snippet ?? "";
  const codeSnippets = raw ? extractCodeSnippets(raw) : [];

  let keyTakeaways: string[] = [];
  if (fullText) {
    if (isLLMAvailable()) {
      try {
        const prompt = RESEARCH_SYNTHESIS_PROMPT_TEMPLATE.replace(
          "{untrustedContent}",
          wrapUntrusted(fullText),
        );
        const out = await generateLLMResponse(prompt, BYTE_PERSONA_SYSTEM_PROMPT, true);
        const fenced = out.match(/```(?:json)?\s*([\s\S]*?)```/i);
        const jsonStr = fenced ? fenced[1] : out;
        const parsed = JSON.parse(jsonStr) as {
          keyTakeaways?: string[];
          codeSnippets?: string[];
        };
        keyTakeaways = (parsed.keyTakeaways ?? []).slice(0, 4);
        if (parsed.codeSnippets?.length) {
          codeSnippets.push(...parsed.codeSnippets.slice(0, 3).map((c) => truncate(c, 600)));
        }
      } catch (error) {
        if (error instanceof LLMModelUnavailableError) {
          throw error;
        }
        keyTakeaways = heuristicTakeaways(fullText);
      }
    } else {
      keyTakeaways = heuristicTakeaways(fullText);
    }
  }

  if (keyTakeaways.length === 0 && topic.snippet) {
    keyTakeaways = heuristicTakeaways(topic.snippet);
  }

  return {
    fullText: truncate(fullText, 4000),
    codeSnippets: codeSnippets.slice(0, 6),
    keyTakeaways: keyTakeaways.slice(0, 4),
  };
}
