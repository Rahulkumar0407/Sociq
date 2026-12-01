import type { ITopic } from "@/lib/types";
import { extractMainContent } from "@/lib/agent/extract";
import { fetchText } from "@/lib/agent/http";
import {
  generateWithUserCredentials,
  LLMModelUnavailableError,
  type UserLLMCredentials,
} from "@/lib/llm/client";
import { hasUsableUserLLMCredentials } from "@/lib/security/userLlmCredentials";
import { BYTE_PERSONA_SYSTEM_PROMPT, RESEARCH_SYNTHESIS_PROMPT_TEMPLATE } from "@/lib/llm/prompts";
import { stripHtml, truncate, wrapUntrusted } from "@/lib/agent/text";

export interface ResearchData {
  fullText: string;
  codeSnippets: string[];
  keyTakeaways: string[];
  /** Which path produced the takeaways. Never inferred from success alone. */
  origin: "model" | "deterministic" | "none";
  provider?: string;
  model?: string;
  /** Main-content extraction metadata (optional for backward compat). */
  extraction?: {
    method: "readability" | "striphtml" | "snippet";
    fallbackReason?: string;
    charCount: number;
  };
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
  credentials?: UserLLMCredentials | null,
): Promise<ResearchData> {
  let raw = "";
  try {
    raw = await fetchText(topic.url, { validateUrl: true, maxBytes: 2_000_000 }, 12000);
  } catch {
    raw = "";
  }

  let extraction: ResearchData["extraction"];
  let fullText = topic.snippet ?? "";
  let codeSnippets: string[] = [];
  if (raw) {
    const result = extractMainContent(raw, { url: topic.url });
    fullText = result.text.slice(0, 6000);
    codeSnippets = result.codeSnippets.length ? result.codeSnippets : extractCodeSnippets(raw);
    extraction = { method: result.method, fallbackReason: result.fallbackReason, charCount: result.charCount };
  }

  let keyTakeaways: string[] = [];
  let origin: ResearchData["origin"] = "none";
  let researchProvider: string | undefined;
  let researchModel: string | undefined;

  if (fullText) {
    if (hasUsableUserLLMCredentials(credentials)) {
      try {
        const prompt = RESEARCH_SYNTHESIS_PROMPT_TEMPLATE.replace(
          "{untrustedContent}",
          wrapUntrusted(fullText),
        );
        const result = await generateWithUserCredentials(
          {
            userPrompt: prompt,
            systemPrompt: BYTE_PERSONA_SYSTEM_PROMPT,
            jsonMode: true,
            operation: "agent-research",
          },
          credentials!,
        );
        const out = result.text;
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
        origin = "model";
        researchProvider = result.provider;
        researchModel = result.model;
      } catch (error) {
        if (error instanceof LLMModelUnavailableError) {
          throw error;
        }
        keyTakeaways = heuristicTakeaways(fullText);
        origin = "deterministic";
      }
    } else {
      keyTakeaways = heuristicTakeaways(fullText);
      origin = "deterministic";
    }
  }

  if (keyTakeaways.length === 0 && topic.snippet) {
    keyTakeaways = heuristicTakeaways(topic.snippet);
    if (origin === "none") origin = "deterministic";
  }

  return {
    fullText: truncate(fullText, 4000),
    codeSnippets: codeSnippets.slice(0, 6),
    keyTakeaways: keyTakeaways.slice(0, 4),
    origin,
    provider: researchProvider,
    model: researchModel,
    extraction,
  };
}
