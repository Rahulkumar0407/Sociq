import type { EditorialScore, ITopic } from "@/lib/types";
import { generateLLMResponse, isLLMAvailable, LLMUnavailableError } from "@/lib/llm/client";
import {
  BYTE_PERSONA_SYSTEM_PROMPT,
  EDITORIAL_JUDGE_PROMPT_TEMPLATE,
} from "@/lib/llm/prompts";
import { wrapUntrusted } from "@/lib/agent/text";

export const ACCEPT_THRESHOLD = 75;
// Lower bar used only by the deterministic fallback judge (no API key), so the
// pipeline still publishes the strongest technical items out-of-the-box.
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

// Deterministic fallback used when Gemini is unavailable, so the autonomous
// pipeline still produces editorial decisions (lower confidence).
function heuristicJudge(topic: ITopic): JudgeOutput {
  const text = `${topic.title} ${topic.snippet ?? ""}`.toLowerCase();
  const hasVersion = /\bv?\d+\.\d+(\.\d+)?\b/.test(topic.title);
  const infraKw = [
    "kv cache",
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
    "tpu",
    "benchmark",
    "rag",
    "fine-tun",
    "agent",
    "embedding",
  ];
  const personaHits = infraKw.filter((k) => text.includes(k)).length;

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
  const practicalImpact = topic.source === "GitHub" || text.includes("benchmark") || text.includes("release") ? 15 : 12;
  const personaAlignment = Math.min(20, 8 + personaHits * 2);
  const totalScore =
    sourceQuality + novelty + technicalSignificance + practicalImpact + personaAlignment;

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
        ? "Heuristic pass: concrete technical release aligned with Byte's infra/agent domains (LLM unavailable — low-confidence fallback)."
        : "Heuristic reject: insufficient concrete technical signal for Byte's editorial bar (LLM unavailable — low-confidence fallback).",
  };
}

export async function evaluateTopic(topic: ITopic): Promise<{
  score: EditorialScore;
  decision: "ACCEPT" | "REJECT";
  rationale: string;
}> {
  const untrusted = wrapUntrusted(`${topic.title}\n${topic.snippet ?? ""}`);
  const prompt = EDITORIAL_JUDGE_PROMPT_TEMPLATE.replace("{title}", topic.title)
    .replace("{source}", topic.source)
    .replace("{untrustedContent}", untrusted);

  if (!isLLMAvailable()) {
    const h = heuristicJudge(topic);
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
      rationale: h.rationale,
    };
  }

  try {
    const raw = await generateLLMResponse(prompt, BYTE_PERSONA_SYSTEM_PROMPT, true);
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
    };
  } catch (err) {
    if (err instanceof LLMUnavailableError) {
      const h = heuristicJudge(topic);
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
        rationale: h.rationale,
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
      rationale: `Judgment failed: ${(err as Error).message}. Marked REJECT to avoid unsupported publication.`,
    };
  }
}
