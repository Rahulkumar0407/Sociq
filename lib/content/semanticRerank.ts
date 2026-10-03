/**
 * Semantic angle reranker — SHADOW MODE ONLY (Angle Engine v2, §5/§6/§9).
 *
 * Safety contract (structural, not just conventional):
 *  - The production winner is ALWAYS the deterministic winner. This module
 *    only observes: it returns a recommendation plus fallback metadata.
 *  - `SEMANTIC_RERANK_MODE` gates everything: unset/anything-but-"shadow"
 *    means OFF (no LLM call, no latency, no metadata beyond mode:"off").
 *  - The reranker is BLIND: it never sees deterministic scores, so its
 *    judgment is independent, not an echo.
 *  - Output is validated against the candidate set. Invalid class ids,
 *    malformed JSON, timeouts, and quota/auth failures ALL fall back to the
 *    deterministic winner. This function never throws for operational
 *    failures (programming errors aside).
 */
import { generateLLMResponse, getGeminiModel } from "@/lib/llm/client";

export type RerankMode = "off" | "shadow";

export function getRerankMode(): RerankMode {
  return process.env.SEMANTIC_RERANK_MODE?.trim().toLowerCase() === "shadow"
    ? "shadow"
    : "off";
}

export interface RerankCandidate {
  class: string;
  thesis: string;
  whyItFits: string;
}

export interface ShadowRerankInput {
  signalTitle: string;
  idea: string;
  personaName: string;
  expertise: string[];
  audience: string;
  tone: string;
  rules: string[];
  evidenceFacts: string[];
  story: { category: string; title: string; detail: string; metrics?: string } | null;
  recentTitles: string[];
  candidates: RerankCandidate[];
  /** Deterministic winner: fallback target AND flip reference. Never shown. */
  deterministicWinner: string;
}

export type SemanticConfidence = "high" | "medium" | "low";

export interface ShadowRerankResult {
  /** Effective recommendation: reranker pick, or deterministic on fallback. */
  selectedAngle: string;
  rationale: string;
  confidence: SemanticConfidence;
  latencyMs: number;
  model: string;
  didFlip: boolean;
  fallback: boolean;
  fallbackTo: string;
  error?: string;
  promptChars: number;
  estInputTokens: number;
  estOutputTokens: number;
}

/** Blind ranking prompt. Contains NO deterministic scores or totals.
 *
 *  Candidate ids are rendered as a BULLET list with no numbering. A numbered
 *  list invites the model to answer with an index — a live shadow run did
 *  exactly that, returning `{"selectedAngle":"1"}`, which then failed class
 *  validation and fell back. Removing the numbers removes the failure mode
 *  rather than loosening validation to accommodate it. */
export function buildRerankPrompt(input: ShadowRerankInput): string {
  const ids = input.candidates.map((c) => c.class);
  const lines = [
    `You are a LinkedIn angle editor. Pick the ONE angle this specific author should take.`,
    ``,
    `AUTHOR: ${input.personaName} — expertise: ${input.expertise.join(", ") || "general engineering practice"}.`,
    `AUDIENCE: ${input.audience}. TONE: ${input.tone}.`,
    `HOUSE RULES: ${input.rules.join(" | ") || "(none)"}`,
    ``,
    `SIGNAL: ${input.signalTitle} — ${input.idea}`,
    ``,
    `BOUNDED EVIDENCE (only facts you may rely on):`,
    ...input.evidenceFacts.map((f) => `- ${f}`),
    input.story
      ? `VERIFIED USER STORY [${input.story.category}]: ${input.story.title} — ${input.story.detail}${input.story.metrics ? ` (${input.story.metrics})` : ""}`
      : `(no verified user story — do not favor angles that need one)`,
    input.recentTitles.length > 0
      ? `RECENT ANGLES TO DIFFERENTIATE FROM (prefer a fresh framing): ${input.recentTitles.slice(0, 8).join(" | ")}`
      : ``,
    ``,
    `CANDIDATE ANGLES — respond with one of these ids exactly:`,
    ...input.candidates.map((c) => `- "${c.class}" — ${c.thesis} (why it fits: ${c.whyItFits})`),
    ``,
    `Choose the strongest angle for THIS author and THIS audience: the most differentiated post, the best-evidenced, the most worth reading — not the safest summary.`,
    `Reply with JSON only, no other text: {"selectedAngle": "<one id from the list above>", "rationale": "<one sentence>", "confidence": "high|medium|low"}`,
    `Allowed ids: ${ids.join(" | ")}`,
  ];
  return lines.filter((l) => l !== null).join("\n");
}

type GenerateFn = (prompt: string, system: string, jsonMode: boolean) => Promise<string>;

export interface RerankOptions {
  generate?: GenerateFn;
  timeoutMs?: number;
  model?: string;
}

const DEFAULT_TIMEOUT_MS = 45000;

function sanitizeConfidence(raw: unknown): SemanticConfidence {
  return raw === "high" || raw === "medium" || raw === "low" ? raw : "medium";
}

function fallbackResult(
  input: ShadowRerankInput,
  latencyMs: number,
  model: string,
  error: string,
  promptChars: number,
): ShadowRerankResult {
  return {
    selectedAngle: input.deterministicWinner,
    rationale: "fallback to deterministic winner",
    confidence: "low",
    latencyMs,
    model,
    didFlip: false,
    fallback: true,
    fallbackTo: input.deterministicWinner,
    error: error.slice(0, 300),
    promptChars,
    estInputTokens: Math.round(promptChars / 4),
    estOutputTokens: 0,
  };
}

export async function runSemanticRerank(
  input: ShadowRerankInput,
  opts: RerankOptions = {},
): Promise<ShadowRerankResult> {
  const model = opts.model || getGeminiModel();
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const generate: GenerateFn = opts.generate || generateLLMResponse;
  const prompt = buildRerankPrompt(input);
  const valid = new Set(input.candidates.map((c) => c.class));
  const t0 = Date.now();
  const elapsed = (): number => Date.now() - t0;
  const attempt = (async (): Promise<ShadowRerankResult> => {
    const raw = await generate(
      prompt,
      "You are a terse editorial judge. JSON only, no commentary.",
      true,
    );
    const trimmed = raw.trim();
    // Prose around the JSON object is tolerated (common with LLMs), but a
    // top-level ARRAY is a schema violation. Silently unwrapping it would
    // salvage a pick AND hide the malformed-output rate the audit reports,
    // so it is rejected instead.
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start === -1 || end === -1 || trimmed.startsWith("[")) {
      return fallbackResult(input, elapsed(), model, "Reranker returned non-JSON output.", prompt.length);
    }
    let parsed: { selectedAngle?: unknown; rationale?: unknown; confidence?: unknown };
    try {
      parsed = JSON.parse(raw.slice(start, end + 1)) as typeof parsed;
    } catch {
      return fallbackResult(input, elapsed(), model, "Reranker returned unparseable JSON.", prompt.length);
    }
    const pick = typeof parsed.selectedAngle === "string" ? parsed.selectedAngle : "";
    if (!valid.has(pick)) {
      return fallbackResult(
        input, elapsed(), model,
        `Reranker returned invalid class id ${JSON.stringify(pick).slice(0, 80)}; valid: ${[...valid].join(", ")}.`,
        prompt.length,
      );
    }
    return {
      selectedAngle: pick,
      rationale: String(parsed.rationale || "").slice(0, 300) || "no rationale given",
      confidence: sanitizeConfidence(parsed.confidence),
      latencyMs: elapsed(),
      model,
      didFlip: pick !== input.deterministicWinner,
      fallback: false,
      fallbackTo: input.deterministicWinner,
      promptChars: prompt.length,
      estInputTokens: Math.round(prompt.length / 4),
      estOutputTokens: Math.round(raw.length / 4),
    };
  })();

  // Timeout races the call; on expiry the waiter resolves first and the
  // result is a fallback. The handle is cleared on settle so scripts exit.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ShadowRerankResult>((resolve) => {
    timer = setTimeout(() => {
      resolve(fallbackResult(input, elapsed(), model, `Reranker timed out after ${timeoutMs}ms.`, prompt.length));
    }, timeoutMs);
  });
  const result = await Promise.race([attempt.catch((err: unknown): ShadowRerankResult => {
    const msg = err instanceof Error ? err.message : String(err);
    return fallbackResult(input, elapsed(), model, msg, prompt.length);
  }), timeout]);
  if (timer) clearTimeout(timer);
  return result;
}
