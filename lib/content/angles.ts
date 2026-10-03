/**
 * LinkedIn angle engine (Quality Engine v2).
 *
 * Before the writer runs, this module produces 2–4 candidate angles for the
 * selected signal and picks ONE winner. Fully deterministic — zero LLM calls —
 * so angle selection is fast, repeatable, and measurable.
 *
 * Only the winning angle is passed into the writer. Candidates and scores are
 * recorded in content metadata for the evaluation harness, never shown to the
 * user unless useful.
 */
import type { IPersonaStory } from "@/lib/types";
import {
  buildPersonaProfile,
  scorePersonaRelevance,
  ruleAffinityBonus,
  expertiseAffinityBonus,
  genericSpecificityPenalty,
  type PersonaProfile,
} from "@/lib/content/personaProfile";
import { characterizeSignal, type SignalProfile, type SignalTrait } from "@/lib/content/signalProfile";

export type AngleClass =
  | "observation"
  | "contrarian"
  | "practical"
  | "technical-breakdown"
  | "lesson"
  | "experience"
  | "implication"
  | "framework"
  | "trend-interpretation"
  | "question";

export interface AngleScores {
  personaRelevance: number;
  audienceUsefulness: number;
  evidenceAvailable: number;
  novelty: number;
  voiceCompatibility: number;
  signalStrength: number;
  total: number;
}

export interface AngleCandidate {
  class: AngleClass;
  /** One-sentence internal thesis the writer must argue — not user-facing copy. */
  thesis: string;
  whyItFits: string;
  scores: AngleScores;
}

export interface AngleInput {
  idea: string;
  title?: string;
  description?: string;
  expertise?: string[];
  audience?: string;
  rules?: string[];
  /** Stories retrieved for this draft (verified user facts). */
  stories?: IPersonaStory[];
  /** Bounded evidence facts (from the evidence module). */
  evidenceFacts?: string[];
  /** Whether a research source is attached. */
  hasSource?: boolean;
  /** Recent post titles/texts for angle-level novelty (never a rejection). */
  recentTitles?: string[];
  recentTexts?: string[];
}

export interface RelevanceContext {
  signal: string;
  whyRelevant: string;
  userExpertise: string;
  likelyAudience: string;
  bestAngle: string;
}

export interface AngleSelection {
  winner: AngleCandidate;
  candidates: AngleCandidate[];
  relevance: RelevanceContext;
  /** Which specific angles were eligible, and why. Feeds confidence (§4). */
  coverage: CandidateCoverage;
}

/* ------------------------------------------------------------------ */
/* Token helpers (local; stopword-filtered Jaccard)                     */
/* ------------------------------------------------------------------ */

const STOPWORDS = new Set(
  "a,an,the,and,or,but,of,to,in,on,for,with,from,by,at,as,is,are,was,were,be,been,being,it,its,this,that,these,those,i,you,we,they,he,she,my,your,our,their,me,us,him,her,not,no,so,if,then,than,too,very,just,about,into,over,after,before,between,how,what,when,where,why,which,who,will,would,can,could,should,do,does,did,have,has,had,all,any,each,more,most,other,some,such,only,own,same,out,up,down,off,new".split(
    ",",
  ),
);

function tokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of (text || "").toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length >= 3 && !STOPWORDS.has(w)) out.add(w);
  }
  return out;
}

/** Recall-oriented coverage: fraction of `needles` present in `haystack` (0..1). */
function coverage(haystack: string, needles: string[]): number {
  const h = tokens(haystack);
  const n = new Set<string>();
  for (const term of needles) for (const w of tokens(term)) n.add(w);
  if (n.size === 0) return 0;
  let hit = 0;
  for (const w of n) if (h.has(w)) hit++;
  return hit / n.size;
}

/** Word-level Jaccard overlap, 0..1. Exported for gate + eval reuse. */
export function jaccardSimilarity(a: string, b: string): number {
  const sa = tokens(a);
  const sb = tokens(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter++;
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

/* ------------------------------------------------------------------ */
/* Candidate construction                                               */
/* ------------------------------------------------------------------ */

function headlineOf(input: AngleInput): string {
  return (input.title || input.idea || "").trim().split("\n")[0].slice(0, 120) || "this development";
}

/** Fixed tie-break priority: specific > generic. */
const CLASS_PRIORITY: AngleClass[] = [
  "experience",
  "technical-breakdown",
  "contrarian",
  "lesson",
  "practical",
  "trend-interpretation",
  "implication",
  "framework",
  "question",
  "observation",
];

function storyCategories(input: AngleInput): Set<string> {
  return new Set((input.stories || []).map((s) => (s.category || "").toUpperCase()));
}

const NARRATIVE_STORIES = new Set(["ANECDOTE", "SHIPPED", "TURNING_POINT"]);

/** Does the signal make a claim about HOW or WHICH, not just about a number? */
function hasMethodClaim(profile: SignalProfile): boolean {
  return (
    profile.traits.has("procedure") ||
    profile.traits.has("practice") ||
    profile.traits.has("directive") ||
    profile.traits.has("guidance") ||
    profile.traits.has("contradiction")
  );
}

/**
 * Which specific angles are ELIGIBLE for this signal, and why.
 *
 * Eligibility is a conjunction of three conditions per class, not a keyword
 * test — the v1 form missed the right angle whenever the phrasing was novel
 * or the material to argue from was missing:
 *
 *   1. signal character   — does the signal actually contain this angle's
 *                           subject matter (traits from signalProfile)?
 *   2. evidence           — is there anything to argue from (story, bounded
 *                           fact, source)? An angle that needs evidence must
 *                           not be proposed when there is none.
 *   3. audience           — does the reader want this angle? A quantified
 *                           result is actionable for a doing audience and an
 *                           object of interpretation for a research audience;
 *                           the same signal is not the same post for each.
 *
 * Persona expertise deliberately does NOT create eligibility. It decides
 * between eligible candidates two ways: a `boost` flag that promotes a class
 * ahead of the specificity cap (so expertise changes which candidates
 * SURVIVE the cap — a real effect on coverage), and the existing
 * `expertiseAffinityBonus` in scoring. Letting a voice rule mint eligibility
 * was a v2 regression: a persona whose rules say "show the mechanism" then
 * won every case with that rule, mechanism content or not.
 */
function eligibleAngles(
  profile: SignalProfile,
): { cls: AngleClass; reason: string; boost: boolean }[] {
  const out: { cls: AngleClass; reason: string; boost: boolean }[] = [];
  const cats = profile.storyCategories;
  const isDoing = profile.audienceKind === "practitioner" || profile.audienceKind === "leader";
  const isAnalyst = profile.audienceKind === "practitioner-research";
  const isEducator = profile.audienceKind === "educator";
  const has = (t: SignalTrait): boolean => profile.traits.has(t);
  const cat = (c: string): boolean => cats.has(c);

  // ── experience: needs a narrative story to tell ─────────────────
  if (profile.hasStory && [...cats].some((c) => NARRATIVE_STORIES.has(c))) {
    out.push({ cls: "experience", reason: "verified narrative story available", boost: false });
  } else if (has("account") && profile.hasStory) {
    out.push({ cls: "experience", reason: "first-person signal with attached story", boost: false });
  }

  // ── technical-breakdown: needs mechanism character ──────────────
  if (has("mechanism")) {
    out.push({
      cls: "technical-breakdown",
      reason: `signal carries mechanism character${profile.expertiseMatch ? " matching the persona's expertise" : ""}`,
      boost: profile.expertiseMatch,
    });
  }

  // ── contrarian: needs a claim to push against ───────────────────
  if (has("contradiction") && profile.evidenceLevel !== "none") {
    out.push({ cls: "contrarian", reason: "signal states a belief reality contradicts, with evidence", boost: false });
  } else if (cat("POSITION") && profile.evidenceLevel !== "none") {
    out.push({ cls: "contrarian", reason: "verified POSITION story with evidence attached", boost: false });
  }

  // ── lesson: needs failure material, from a story or the signal ────
  if (has("failure") && profile.evidenceLevel !== "none") {
    out.push({ cls: "lesson", reason: "signal carries failure material with evidence attached", boost: false });
  } else if (cat("SCAR")) {
    out.push({ cls: "lesson", reason: "verified SCAR story available", boost: false });
  }

  // ── practical: needs something actionable ────────────────────────
  if (has("directive") || has("guidance")) {
    out.push({ cls: "practical", reason: "signal is directive/guidance — directly actionable", boost: false });
  } else if (has("practice")) {
    out.push({ cls: "practical", reason: "signal reports a repeatable practice that works or does not", boost: false });
  } else if (has("procedure") && isDoing) {
    out.push({ cls: "practical", reason: "repeatable process this audience can act on", boost: false });
  } else if (has("metric") && profile.evidenceLevel !== "none" && isDoing && hasMethodClaim(profile)) {
    // A quantified result is actionable only when the signal ALSO says
    // something about method, choice, or advice. Without that, a bare
    // number is a reported finding to interpret, not advice to hand over —
    // and firing `practical` on every metric turned the engine into a
    // monoculture (15/36 winners, down from 7 distinct classes to 6).
    out.push({ cls: "practical", reason: `measured result about a method, actionable for a ${profile.audienceKind} audience`, boost: false });
  } else if (has("tension") && profile.evidenceLevel !== "none" && isDoing) {
    out.push({ cls: "practical", reason: "signal ranks options by outcome — the pick is the story", boost: false });
  }

  // ── trend-interpretation: needs a change AND something checkable ─
  if (has("change") && (profile.hasCheckableFact || profile.hasSource)) {
    out.push({ cls: "trend-interpretation", reason: "announced change with a checkable claim attached", boost: false });
  } else if (has("metric") && profile.hasSource && isAnalyst) {
    out.push({ cls: "trend-interpretation", reason: "sourced finding for an audience that reads findings", boost: false });
  }

  // ── framework: needs a method worth distilling ───────────────────
  if (has("procedure") && profile.evidenceLevel !== "none") {
    out.push({ cls: "framework", reason: "repeatable method present with evidence", boost: false });
  } else if (has("practice") && isEducator) {
    out.push({ cls: "framework", reason: "a practice the persona teaches as a method", boost: false });
  }

  // ── question/tension: needs genuine open tension ─────────────────
  if (has("tension") && profile.evidenceLevel !== "none") {
    out.push({ cls: "question", reason: "signal contains a real trade-off with evidence on both sides", boost: false });
  }

  return out;
}

/** Dominant-trait framing for the two universal fallbacks. Keeps the fallback
 *  theses from being pure boilerplate without inventing new generic classes. */
function fallbackTheses(head: string, profile: SignalProfile): Record<"implication" | "observation", string> {
  const t = profile.dominantTrait;
  if (t === "failure") {
    return {
      implication: `What "${head}" should change about how teams guard against this.`,
      observation: `The one thing "${head}" reveals that a benchmark number alone would hide.`,
    };
  }
  if (t === "metric") {
    return {
      implication: `What the numbers behind "${head}" mean for the next decision.`,
      observation: `What the figure in "${head}" does not tell you.`,
    };
  }
  if (t === "change") {
    return {
      implication: `What "${head}" changes about what teams should do next.`,
      observation: `What survived contact with production in "${head}".`,
    };
  }
  if (t === "mechanism") {
    return {
      implication: `Why the mechanism behind "${head}" decides the outcome.`,
      observation: `The part of "${head}" that is load-bearing, and the part that is not.`,
    };
  }
  if (t === "practice") {
    return {
      implication: `What "${head}" says about the habits that actually stick.`,
      observation: `The habit behind "${head}" that the numbers were measuring all along.`,
    };
  }
  return {
    implication: `Why "${head}" changes what teams should do next.`,
    observation: `One concrete observation from "${head}" — and why it matters.`,
  };
}

/** Audience-aware action phrasing so a thesis is not developer-speak served to
 *  a student, a founder, or an analyst. */
function actionPhrase(kind: SignalProfile["audienceKind"]): string {
  switch (kind) {
    case "leader": return "on your team this quarter";
    case "educator": return "in your next study session";
    case "practitioner-research": return "in your next experiment";
    default: return "in your own stack this week";
  }
}

function landingPhrase(kind: SignalProfile["audienceKind"]): string {
  switch (kind) {
    case "leader": return "and where leadership actually lands";
    case "educator": return "and where learners actually land";
    case "practitioner-research": return "and where the evidence actually lands";
    default: return "and where practitioners land";
  }
}

/** Single characterization pass shared by proposal and coverage reporting. */
function planCandidates(input: AngleInput): { profile: SignalProfile; candidates: AngleCandidate[]; eligible: { cls: AngleClass; reason: string; boost: boolean }[] } {
  const head = headlineOf(input);
  const profile = characterizeSignal({
    title: input.title,
    idea: input.idea,
    description: input.description,
    evidenceFacts: input.evidenceFacts,
    hasSource: input.hasSource,
    stories: input.stories,
    expertise: input.expertise,
    audience: input.audience,
  });
  const out: AngleCandidate[] = [];
  const push = (c: AngleClass, thesis: string, whyItFits: string) => {
    if (out.some((a) => a.class === c)) return;
    out.push({ class: c, thesis, whyItFits, scores: blankScores() });
  };

  // Eligible specific angles, most-specific first. Persona-expertise matches
  // lead, because the cap below is what decides coverage when more than three
  // angles are eligible.
  const eligible = eligibleAngles(profile);
  eligible.sort((a, b) => {
    if (a.boost !== b.boost) return a.boost ? -1 : 1;
    return CLASS_PRIORITY.indexOf(a.cls) - CLASS_PRIORITY.indexOf(b.cls);
  });
  const THESIS: Record<string, (h: string, p: SignalProfile) => string> = {
    experience: (h) => `What "${h}" looked like from inside real work — and what it proves.`,
    "technical-breakdown": (h) => `How "${h}" actually works under the hood, and why the mechanism matters.`,
    contrarian: (h) => `The common take on "${h}" is wrong — here is the corrected view.`,
    lesson: (h) => `The painful, specific problem behind "${h}" and the lesson it taught.`,
    practical: (h, p) => `What to actually do about "${h}" ${actionPhrase(p.audienceKind)}.`,
    "trend-interpretation": (h) => `What "${h}" means for practitioners — beyond the announcement.`,
    framework: (h) => `A compact decision framework distilled from "${h}".`,
    question: (h, p) => `The real trade-off inside "${h}" — ${landingPhrase(p.audienceKind)}.`,
  };
  for (const e of eligible) {
    const make = THESIS[e.cls];
    if (make) push(e.cls, make(head, profile), e.reason);
  }

  // Fallbacks guarantee 2+ candidates without inventing evidence. They are
  // trait-framed so the last resort still speaks to what the signal is.
  const fb = fallbackTheses(head, profile);
  push("implication", fb.implication, "Every signal has an implication for the audience.");
  push("observation", fb.observation, "Universal fallback grounded in the signal itself.");

  return { profile, candidates: out.slice(0, 4), eligible };
}

export function proposeAngles(input: AngleInput): AngleCandidate[] {
  return planCandidates(input).candidates;
}

export interface CandidateCoverage {
  profile: SignalProfile;
  classes: AngleClass[];
  eligibleSpecific: AngleClass[];
  /** True when no specific angle was eligible — a construction failure. */
  coverageFailure: boolean;
  reasons: string[];
}

const SPECIFIC_CLASSES: AngleClass[] = [
  "experience", "technical-breakdown", "contrarian", "lesson",
  "practical", "trend-interpretation", "framework", "question",
];

/**
 * Coverage audit for the angle constructor (deterministic, zero LLM).
 * Reports which specific angles were eligible and why, so a "coverage
 * failure" is explainable rather than just counted. Reuses a single
 * characterization pass so `selectAngle` pays for it exactly once.
 */
export function analyzeCandidateCoverage(input: AngleInput): CandidateCoverage {
  const { profile, candidates, eligible } = planCandidates(input);
  const eligibleSpecific = eligible
    .filter((e) => SPECIFIC_CLASSES.includes(e.cls))
    .sort((a, b) => {
      if (a.boost !== b.boost) return a.boost ? -1 : 1;
      return CLASS_PRIORITY.indexOf(a.cls) - CLASS_PRIORITY.indexOf(b.cls);
    })
    .map((e) => e.cls);
  return {
    profile,
    classes: candidates.map((c) => c.class),
    eligibleSpecific,
    coverageFailure: eligibleSpecific.length === 0,
    reasons: eligible.map((e) => `${e.cls}: ${e.reason}`),
  };
}


function blankScores(): AngleScores {
  return {
    personaRelevance: 0,
    audienceUsefulness: 0,
    evidenceAvailable: 0,
    novelty: 0,
    voiceCompatibility: 0,
    signalStrength: 0,
    total: 0,
  };
}

/* ------------------------------------------------------------------ */
/* Scoring                                                              */
/* ------------------------------------------------------------------ */

const CLASS_STORY_FIT: Record<AngleClass, string[]> = {
  observation: ["ANECDOTE", "SHIPPED"],
  contrarian: ["POSITION", "SCAR"],
  practical: ["SHIPPED", "RECEIPT"],
  "technical-breakdown": ["RECEIPT", "SHIPPED"],
  lesson: ["SCAR", "TURNING_POINT"],
  experience: ["ANECDOTE", "SHIPPED", "TURNING_POINT", "RECEIPT"],
  implication: ["POSITION", "RECEIPT"],
  framework: ["SHIPPED", "POSITION"],
  "trend-interpretation": ["POSITION", "RECEIPT"],
  question: ["ANECDOTE", "POSITION"],
};

function clamp(n: number, lo = 0, hi = 5): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Halves-preserving clamp for finer score gradation (fewer dead ties). */
function halves(n: number): number {
  return clamp(Math.round(n * 2) / 2);
}

function scoreCandidate(
  c: AngleCandidate,
  input: AngleInput,
  profile: PersonaProfile,
): AngleScores {
  const signal = `${input.title || ""} ${input.idea} ${input.description || ""}`;
  const audienceWords = (input.audience || "").split(/[^a-zA-Z]+/).filter((w) => w.length >= 3);
  const facts = input.evidenceFacts || [];
  const cats = storyCategories(input);
  const recent = [...(input.recentTitles || []), ...(input.recentTexts || [])];

  // Persona relevance: topic-grounded overlap of signal against the user's
  // expanded vocabulary (expertise, audience, rules, story topics). Replaces
  // literal keyword equality, which scored ~zero on most cases. Scored at
  // SIGNAL level only, so it is identical for every candidate in a case and
  // the profile is built once per selection, not once per candidate.
  const personaRelevance = scorePersonaRelevance(signal, profile);

  // Audience usefulness: same gradation; practical/question earn +1 when the
  // signal is actionable or genuinely open.
  const audienceUsefulness = halves(
    coverage(
      `${signal} ${c.thesis}`,
      audienceWords.length ? audienceWords : ["engineer", "team", "build", "practitioner", "leader"],
    ) * 5 + (c.class === "practical" || c.class === "question" ? 1 : 0),
  );

  // Evidence available: story fit + bounded facts.
  const fit = CLASS_STORY_FIT[c.class].some((cat) => cats.has(cat)) ? 2 : 0;
  const evidenceAvailable = clamp(fit + Math.min(3, facts.length));

  // Thesis specificity: concrete anchors (numbers, named terms) in the
  // thesis itself break ties toward angles that commit to something.
  const thesisConcrete = /\d/.test(c.thesis) ? 0.5 : 0;
  const thesisNamed = /\b[A-Z][a-zA-Z]{2,}/.test(c.thesis) ? 0.5 : 0;

  // Novelty vs recent posts: scored on the SIGNAL, not the thesis. Theses
  // are headline-slotted templates, so thesis-vs-title Jaccard measures
  // template-word overlap ("What to actually do about…") rather than idea
  // repetition — measured: it systematically taxed practical/question by ~2
  // points and handed wins to observation. Cross-post framing memory is a
  // real need, but template text cannot supply it; same score for all
  // candidates in a case, varying across cases.
  let novelty = 4; // neutral when no memory exists
  if (recent.length > 0) {
    let maxSim = 0;
    for (const r of recent) maxSim = Math.max(maxSim, jaccardSimilarity(signal, r));
    novelty = clamp(5 - Math.round(maxSim * 6));
  }

  // Voice compatibility: penalize classes that clash with explicit rules.
  const rules = (input.rules || []).join("\n").toLowerCase();
  let voiceCompatibility = 5;
  if ((c.class === "contrarian" || c.class === "question") && /non-controversial|avoid controversy|stay neutral|never (disagree|critic)/.test(rules)) {
    voiceCompatibility = 2;
  }
  if (c.class === "experience" && /no personal|impersonal|never (share|use) personal/.test(rules)) {
    voiceCompatibility = 2;
  }

  // Signal strength: numbers + facts + source.
  const numbers = (signal.match(/\d/g) || []).length > 0 ? 1 : 0;
  const signalStrength = clamp(numbers + Math.min(3, facts.length) + (input.hasSource ? 1 : 0));

  const total =
    personaRelevance * 3 + audienceUsefulness * 2 + evidenceAvailable * 3 +
    novelty * 2 + voiceCompatibility + signalStrength * 2 +
    thesisConcrete + thesisNamed +
    ruleAffinityBonus(input.rules, c.class) +
    expertiseAffinityBonus(input.expertise, c.class);
  return { personaRelevance, audienceUsefulness, evidenceAvailable, novelty, voiceCompatibility, signalStrength, total: Math.round(total * 10) / 10 };
}

/* ------------------------------------------------------------------ */
/* Selection + user-specific reason                                     */
/* ------------------------------------------------------------------ */

export function selectAngle(input: AngleInput): AngleSelection {
  // One signal characterization and one persona profile for the whole
  // selection: persona relevance is a signal-level, case-level dimension, so
  // rebuilding either per candidate repeated identical work four times.
  const plan = planCandidates(input);
  const profile = buildPersonaProfile({
    expertise: input.expertise,
    audience: input.audience,
    rules: input.rules,
    stories: input.stories,
  });
  const candidates = plan.candidates.map((c) => ({ ...c, scores: scoreCandidate(c, input, profile) }));
  // Second pass: generic-fallback penalty, decided against the full scored
  // field (needs other candidates' evidence/persona levels).
  const scoredField = candidates.map((c) => ({
    class: c.class,
    personaRelevance: c.scores.personaRelevance,
    evidenceAvailable: c.scores.evidenceAvailable,
  }));
  for (const c of candidates) {
    c.scores.total = Math.round(
      (c.scores.total + genericSpecificityPenalty(c.class, scoredField)) * 10,
    ) / 10;
  }
  const sorted = [...candidates].sort((a, b) => {
    if (b.scores.total !== a.scores.total) return b.scores.total - a.scores.total;
    return CLASS_PRIORITY.indexOf(a.class) - CLASS_PRIORITY.indexOf(b.class);
  });
  const winner = sorted[0];
  const eligibleSpecific = plan.eligible
    .filter((e) => SPECIFIC_CLASSES.includes(e.cls))
    .sort((a, b) => {
      if (a.boost !== b.boost) return a.boost ? -1 : 1;
      return CLASS_PRIORITY.indexOf(a.cls) - CLASS_PRIORITY.indexOf(b.cls);
    })
    .map((e) => e.cls);

  const expertiseTerms = (input.expertise || []).slice(0, 3).join(", ") || "general engineering practice";
  const storyCount = (input.stories || []).length;
  const storyNote = storyCount > 0
    ? `grounded in ${storyCount} verified story/stories`
    : "no personal story fits — write from documented knowledge, no invented experience";
  const signal = (input.title || input.idea || "").trim().slice(0, 200);
  const relevance: RelevanceContext = {
    signal,
    whyRelevant: `Overlaps the user's expertise (${expertiseTerms}); ${storyNote}; evidence: ${(input.evidenceFacts || []).length} bounded facts${input.hasSource ? " + source" : ""}.`,
    userExpertise: expertiseTerms,
    likelyAudience: input.audience || "practitioners and engineering leaders",
    bestAngle: `${winner.class}: ${winner.thesis}`,
  };
  return {
    winner,
    candidates: sorted,
    relevance,
    coverage: {
      profile: plan.profile,
      classes: plan.candidates.map((c) => c.class),
      eligibleSpecific,
      coverageFailure: eligibleSpecific.length === 0,
      reasons: plan.eligible.map((e) => `${e.cls}: ${e.reason}`),
    },
  };
}
