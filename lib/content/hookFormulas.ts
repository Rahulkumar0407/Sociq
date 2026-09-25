/**
 * LinkedIn hook / structure library (Phase 1).
 *
 * WRITING STRUCTURES, not algorithm hacks. Each formula describes an opening
 * pattern, a logical progression, a purpose, and when to use / avoid it.
 * No reach claims are encoded here — structures generate original writing.
 */

export interface HookFormula {
  id: string;
  name: string;
  /** The opening pattern the draft should follow. */
  openingPattern: string;
  /** How the post logically progresses after the opening. */
  progression: string;
  /** What this structure is for. */
  purpose: string;
  /** Topics/situations where this structure fits. */
  whenToUse: string;
  /** Situations where this structure should be avoided. */
  whenNotToUse: string;
  /** Story categories that naturally feed this structure. */
  fitsStoryCategories: string[];
}

export const HOOK_FORMULAS: readonly HookFormula[] = [
  {
    id: "observation-implication",
    name: "Observation → Implication",
    openingPattern: "Open with one specific, concrete observation from real work.",
    progression: "Observation → why it matters → what changes because of it.",
    purpose: "Turns everyday craft detail into a sharp professional insight.",
    whenToUse: "When the idea comes from something the author actually noticed while building, measuring, or shipping.",
    whenNotToUse: "When the idea is abstract or has no grounding moment — the opening will feel staged.",
    fitsStoryCategories: ["ANECDOTE", "SHIPPED"],
  },
  {
    id: "contrarian-reasoning",
    name: "Contrarian Position → Reasoning",
    openingPattern: "Open with a clear position most peers would initially disagree with.",
    progression: "Position → the reasoning behind it → where the boundary lies.",
    purpose: "Creates productive tension and invites substantive replies.",
    whenToUse: "When the author genuinely holds an uncommon view backed by experience.",
    whenNotToUse: "When disagreeing just for attention — readers detect posture without evidence.",
    fitsStoryCategories: ["POSITION", "SCAR"],
  },
  {
    id: "problem-cause-lesson",
    name: "Problem → Overlooked Cause → Lesson",
    openingPattern: "Open with a painful, specific problem the audience recognizes.",
    progression: "Problem → the cause most people miss → the lesson it taught.",
    purpose: "Reframes a familiar pain with a cause worth discussing.",
    whenToUse: "When there is a real non-obvious cause, ideally one the author discovered the hard way.",
    whenNotToUse: "When the cause is generic advice — the middle collapses into platitude.",
    fitsStoryCategories: ["SCAR", "RECEIPT"],
  },
  {
    id: "before-change-result",
    name: "Before → Change → Result",
    openingPattern: "Open with how things concretely were before.",
    progression: "Before → what changed → the verifiable result.",
    purpose: "Makes progress tangible through contrast.",
    whenToUse: "When there is a real before/after backed by the author's own numbers or shipped work.",
    whenNotToUse: "When the result cannot be stated plainly — vagueness kills the contrast.",
    fitsStoryCategories: ["SHIPPED", "RECEIPT", "TURNING_POINT"],
  },
  {
    id: "receipt-insight",
    name: "Specific Receipt → Insight",
    openingPattern: "Open with one exact number, artifact, or outcome.",
    progression: "Receipt → how it happened → what it proves.",
    purpose: "Specificity earns attention; the insight earns the repost.",
    whenToUse: "When a verified story with real metrics is available — use its exact figures, never rounded-up claims.",
    whenNotToUse: "When no verified receipt exists. Never invent a number to fit this shape.",
    fitsStoryCategories: ["RECEIPT"],
  },
  {
    id: "mistake-mechanism-lesson",
    name: "Mistake → Mechanism → Lesson",
    openingPattern: "Open by admitting a specific mistake, plainly.",
    progression: "Mistake → the mechanism that caused it → the lesson now applied.",
    purpose: "Honesty about failure builds more trust than any success claim.",
    whenToUse: "When the author can name the real mechanism, not just the moral.",
    whenNotToUse: "When the 'mistake' is a humblebrag — the audience will say so in the comments.",
    fitsStoryCategories: ["SCAR", "TURNING_POINT"],
  },
  {
    id: "claim-evidence-conclusion",
    name: "Strong Claim → Evidence → Conclusion",
    openingPattern: "Open with a strong, falsifiable claim.",
    progression: "Claim → two or three pieces of concrete evidence → the conclusion to act on.",
    purpose: "Argumentative posts that hold up under expert scrutiny.",
    whenToUse: "When the claim can be supported with specifics from the author's domain.",
    whenNotToUse: "When evidence is thin — a strong claim with weak support reads as hot take.",
    fitsStoryCategories: ["POSITION", "RECEIPT"],
  },
  {
    id: "earned-observation",
    name: "Earned Observation",
    openingPattern: "Open mid-scene: something already happening, no setup preamble.",
    progression: "Scene → what it reveals → the compact takeaway.",
    purpose: "Skips throat-clearing; the reader arrives inside the insight.",
    whenToUse: "When a vivid anecdote or shipped moment can carry the opening line alone.",
    whenNotToUse: "When context is required first — disorientation is not intrigue.",
    fitsStoryCategories: ["ANECDOTE", "SHIPPED", "TURNING_POINT"],
  },
  {
    id: "myth-correction",
    name: "Common Belief → Correction",
    openingPattern: "Open with the thing 'everyone' in the industry says.",
    progression: "Common belief → where it breaks down → the corrected view.",
    purpose: "Educational contrarianism grounded in practice.",
    whenToUse: "When the author repeatedly encounters the same misconception in real work.",
    whenNotToUse: "When the belief is a strawman nobody serious holds.",
    fitsStoryCategories: ["POSITION", "SCAR"],
  },
  {
    id: "question-earned",
    name: "Earned Question",
    openingPattern: "Open with a specific tension — never a generic question hook.",
    progression: "Tension → the trade-off underneath → an invitation to compare notes.",
    purpose: "Discussion prompts that attract practitioner replies, not platitudes.",
    whenToUse: "When there is a genuine open trade-off in the author's work.",
    whenNotToUse: "As 'What do you think?' appended to a finished lecture — or any generic question opener.",
    fitsStoryCategories: ["ANECDOTE", "POSITION"],
  },
];

export const HOOK_FORMULA_IDS = HOOK_FORMULAS.map((f) => f.id);

export function getHookFormula(id: string | undefined | null): HookFormula | null {
  if (!id) return null;
  const norm = id.trim().toLowerCase();
  return HOOK_FORMULAS.find((f) => f.id === norm) || null;
}

function keywordHits(text: string, words: string[]): number {
  const lower = text.toLowerCase();
  let hits = 0;
  for (const w of words) {
    if (lower.includes(w)) hits += 1;
  }
  return hits;
}

export interface HookSelectionContext {
  idea: string;
  expertise?: string[];
  /** Categories of the stories selected for this draft (may be empty). */
  storyCategories?: string[];
  /** Explicit manual choice from Studio ("auto" or empty = automatic). */
  hookStyle?: string;
}

/**
 * Selects ONE hook structure. Manual id wins when valid; otherwise a small
 * keyword heuristic picks a fitting structure, defaulting to
 * observation-implication. Never returns the whole library.
 */
export function selectHookFormula(ctx: HookSelectionContext): HookFormula {
  const manual = getHookFormula(ctx.hookStyle && ctx.hookStyle !== "auto" ? ctx.hookStyle : null);
  if (manual) return manual;

  const idea = ctx.idea || "";
  const cats = new Set((ctx.storyCategories || []).map((c) => c.toUpperCase()));

  const pick = (id: string): HookFormula =>
    HOOK_FORMULAS.find((f) => f.id === id) || HOOK_FORMULAS[0];

  if (cats.has("RECEIPT")) return pick("receipt-insight");
  if (cats.has("SCAR") && keywordHits(idea, ["mistake", "fail", "wrong", "broke", "regret", "lesson"]) > 0) {
    return pick("mistake-mechanism-lesson");
  }
  if (cats.has("SCAR")) return pick("problem-cause-lesson");
  if (cats.has("POSITION")) return pick("contrarian-reasoning");
  if (cats.has("TURNING_POINT")) return pick("before-change-result");

  if (keywordHits(idea, ["mistake", "fail", "wrong", "regret"]) > 0) return pick("mistake-mechanism-lesson");
  if (keywordHits(idea, ["myth", "everyone says", "common advice", "contrary", "unpopular"]) > 0) {
    return pick("myth-correction");
  }
  if (keywordHits(idea, ["before", "after", "changed", "result", "shipped", "launched"]) > 0) {
    return pick("before-change-result");
  }
  if (keywordHits(idea, ["?", "should you", "trade-off", "tradeoff", "versus", "vs"]) > 0) {
    return pick("question-earned");
  }
  if (keywordHits(idea, ["claim", "truth", "fact", "evidence", "data", "measured"]) > 0) {
    return pick("claim-evidence-conclusion");
  }
  return pick("observation-implication");
}
