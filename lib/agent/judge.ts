import type { EditorialScore, ITopic, IPersona } from "@/lib/types";
import {
  AIProviderRequiredError,
  generateWithUserCredentials,
  LLMModelUnavailableError,
  LLMUnavailableError,
  type UserLLMCredentials,
} from "@/lib/llm/client";
import { hasUsableUserLLMCredentials } from "@/lib/security/userLlmCredentials";
import {
  buildEditorialJudgePrompt,
  buildPersonaSystemPrompt,
} from "@/lib/llm/prompts";
import { wrapUntrusted } from "@/lib/agent/text";

export const ACCEPT_THRESHOLD = 75;
// Lower bar used only by the deterministic fallback judge (no API key), so the
// pipeline still publishes the strongest items out-of-the-box.
export const HEURISTIC_ACCEPT_THRESHOLD = 60;

function extractJson<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("No JSON object found");
  return JSON.parse(raw.slice(start, end + 1)) as T;
}

interface JudgeOutput {
  technicalSignificance: number;
  novelty: number;
  practicalImpact: number;
  personaAlignment: number;
  sourceQuality: number;
  totalScore: number;
  decision: "ACCEPT" | "REJECT";
  rationale: string;
}

export type { JudgeOutput };

/**
 * Deterministic, dependency-free editorial score.
 *
 * Extracted from the former private `heuristicJudge` so that the shared daily
 * trending cache ranks candidates with the SAME signal set the per-workspace
 * judge already uses — the cache must not invent a second, drifting scale.
 *
 * `persona` is optional on purpose. The shared batch is persona-free by
 * construction (it is keyed on interests only), so it calls this with
 * `persona = null` and the workspace's interest labels; per-workspace
 * alignment is still applied later by `evaluateTopic`.
 */
export function scoreTopicDeterministically(
  topic: Pick<ITopic, "title" | "snippet" | "source">,
  persona?: IPersona | null,
  interests?: readonly string[] | null,
): JudgeOutput {
  const text = `${topic.title} ${topic.snippet ?? ""}`.toLowerCase();
  const hasVersion = /\bv?\d+\.\d+(\.\d+)?\b/.test(topic.title);

  const baseKeywords = [
    "inference",
    "latency",
    "throughput",
    "quantization",
    "serving",
    "attention",
    "compiler",
    "kernel",
    "memory",
    "gpu",
    "agent",
    "embedding",
    "architecture",
    "api",
    "framework",
    "database",
    "developer",
  ];

  const customKeywords = [
    ...(persona?.expertise ?? []),
    ...(interests ?? []),
  ]
    .flatMap((k) => k.toLowerCase().split(/[,\s]+/))
    .filter((k) => k.length > 2);

  const combinedKeywords = [...new Set([...baseKeywords, ...customKeywords])];
  const personaHits = combinedKeywords.filter((k) => text.includes(k)).length;

  const sourceQuality =
    topic.source === "arXiv"
      ? 17
      : topic.source === "GitHub"
        ? 16
        : topic.source === "RSS"
          ? 14
          : 12;

  const novelty = hasVersion || text.includes("released") || text.includes("new") ? 15 : 12;
  const technicalSignificance = Math.min(20, 10 + personaHits * 2);
  const practicalImpact =
    topic.source === "GitHub" || text.includes("benchmark") || text.includes("release") ? 15 : 12;
  const personaAlignment = Math.min(20, 8 + personaHits * 2);
  const totalScore =
    sourceQuality + novelty + technicalSignificance + practicalImpact + personaAlignment;

  const personaName = persona?.name || "Workspace";

  return {
    technicalSignificance,
    novelty,
    practicalImpact,
    personaAlignment,
    sourceQuality,
    totalScore,
    decision: totalScore >= HEURISTIC_ACCEPT_THRESHOLD ? "ACCEPT" : "REJECT",
    rationale:
      totalScore >= ACCEPT_THRESHOLD
        ? `Relevant topic closely aligned with ${personaName}'s core focus domains and editorial perspective.`
        : `Does not strongly align with ${personaName}'s current focus areas or editorial bar.`,
  };
}

export async function evaluateTopic(
  topic: ITopic,
  persona?: IPersona | null,
  interests?: string[] | null,
  credentials?: UserLLMCredentials | null,
  options?: { throwOnLLMError?: boolean },
): Promise<{
  score: EditorialScore;
  decision: "ACCEPT" | "REJECT";
  rationale: string;
  /** Which path produced this judgement. Deterministic is never called AI. */
  origin: "model" | "deterministic" | "safe_reject";
  provider?: string;
  model?: string;
}> {
  const untrusted = wrapUntrusted(`${topic.title}\n${topic.snippet ?? ""}`);
  const prompt = buildEditorialJudgePrompt(
    { title: topic.title, source: topic.source },
    untrusted,
    persona,
    interests,
  );
  const systemInstruction = buildPersonaSystemPrompt(persona);

  if (!hasUsableUserLLMCredentials(credentials)) {
    if (options?.throwOnLLMError) {
      throw new AIProviderRequiredError();
    }
    const h = scoreTopicDeterministically(topic, persona, interests);
    return {
      score: {
        technicalSignificance: h.technicalSignificance,
        novelty: h.novelty,
        practicalImpact: h.practicalImpact,
        personaAlignment: h.personaAlignment,
        sourceQuality: h.sourceQuality,
        totalScore: h.totalScore,
      },
      decision: h.decision,
      rationale: `Deterministic heuristic (no verified LLM provider configured; this is not an AI evaluation): ${h.rationale}`,
      origin: "deterministic",
    };
  }

  try {
    const result = await generateWithUserCredentials(
      {
        userPrompt: prompt,
        systemPrompt: systemInstruction,
        jsonMode: true,
        operation: "editorial-judge",
      },
      credentials!,
    );
    const raw = result.text;
    const parsed = extractJson<JudgeOutput>(raw);
    const clamp = (n: number) => Math.max(0, Math.min(20, Math.round(n)));
    const breakdown = {
      technicalSignificance: clamp(parsed.technicalSignificance),
      novelty: clamp(parsed.novelty),
      practicalImpact: clamp(parsed.practicalImpact),
      personaAlignment: clamp(parsed.personaAlignment),
      sourceQuality: clamp(parsed.sourceQuality),
    };
    const totalScore = Object.values(breakdown).reduce((a, b) => a + b, 0);
    const decision: "ACCEPT" | "REJECT" =
      totalScore >= ACCEPT_THRESHOLD && parsed.decision !== "REJECT"
        ? "ACCEPT"
        : "REJECT";
    return {
      score: { ...breakdown, totalScore },
      decision,
      rationale: parsed.rationale ?? "No rationale provided.",
      origin: "model",
      provider: result.provider,
      model: result.model,
    };
  } catch (err) {
    if (options?.throwOnLLMError && err instanceof LLMUnavailableError) {
      throw err;
    }
    if (err instanceof LLMModelUnavailableError) {
      throw err;
    }
    if (err instanceof LLMUnavailableError) {
      const h = scoreTopicDeterministically(topic, persona, interests);
      return {
        score: {
          technicalSignificance: h.technicalSignificance,
          novelty: h.novelty,
          practicalImpact: h.practicalImpact,
          personaAlignment: h.personaAlignment,
          sourceQuality: h.sourceQuality,
          totalScore: h.totalScore,
        },
        decision: h.decision,
        rationale: `Deterministic heuristic (no verified LLM provider was available; this is not an AI evaluation): ${h.rationale}`,
        origin: "deterministic",
      };
    }
    // Parse/other failure → safe reject, never hallucinate an acceptance.
    return {
      score: {
        technicalSignificance: 0,
        novelty: 0,
        practicalImpact: 0,
        personaAlignment: 0,
        sourceQuality: 0,
        totalScore: 0,
      },
      decision: "REJECT",
      rationale:
        "A verified LLM provider was configured but evaluation failed; safe-rejected rather than accepted without a judgement.",
      origin: "safe_reject",
    };
  }
}
