/**
 * Signal characterization for candidate construction (Angle Engine v2, §2).
 *
 * Why this exists: v1 decided candidate eligibility from flat keyword lists
 * matched against the signal string. That failed the 5 human-reviewed coverage
 * cases for two reasons the keyword lists could not fix:
 *
 *   1. Eligibility ignored the EVIDENCE actually on hand. `experience` fired
 *      on a story category alone; `trend-interpretation` fired on phrasing
 *      regardless of whether any bounded fact existed to interpret.
 *   2. Eligibility ignored the PERSONA. A mechanism-dense signal and a
 *      directive signal are different problems, and which specific angle is
 *      defensible depends on the user's expertise and audience — data the
 *      generator already had and never used.
 *
 * So instead of "does the signal contain the word X", candidate eligibility
 * asks four questions, in order:
 *
 *   - what KIND of signal is this?        -> traits
 *   - what evidence is actually attached? -> evidenceLevel
 *   - does the persona have standing here?-> expertiseMatch
 *   - who is the reader?                  -> audienceKind
 *
 * Fully deterministic: fixed cue lexicons + arithmetic, zero LLM calls, and
 * every derivation is a pure function of data the caller already supplied.
 * Traits are computed over signal AND bounded evidence facts, because a fact
 * ("measured 18% faster") is often the only place the mechanism or metric
 * character of a signal is visible.
 */
import type { IPersonaStory } from "@/lib/types";
import { expandTopics } from "@/lib/content/personaProfile";

/* ------------------------------------------------------------------ */
/* Generic topic thesaurus (fixed vocabulary relations, not user data)  */
/* ------------------------------------------------------------------ */

function baseTokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of (text || "").toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length >= 3) out.add(w);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Signal traits                                                       */
/* ------------------------------------------------------------------ */

export type SignalTrait =
  /** How something works: internals, components, the moving parts. */
  | "mechanism"
  /** Numbers, benchmarks, before/after, rates. */
  | "metric"
  /** A release, announcement, deprecation, new capability, new mandate. */
  | "change"
  /** Something broke, cost time, was regretted. */
  | "failure"
  /** A real tension between two options. */
  | "tension"
  /** A repeatable method, steps, framework, checklist. */
  | "procedure"
  /** A repeatable practice or habit that works, or does not. */
  | "practice"
  /** An instruction: what to do, adopt, change. */
  | "directive"
  /** Advice or a practice worth adopting. */
  | "guidance"
  /** A stated belief that reality contradicts. */
  | "contradiction"
  /** A first-hand account of work that happened. */
  | "account";

/**
 * Cues are matched at WORD boundaries, not as substrings. Plain `includes`
 * produced false traits that the v1 keyword lists also suffered from: the cue
 * "types" fired on "page types", "index" on "indexed", "scope" on "scope
 * creep". Multi-word cues and cues that begin with a symbol ("%") are still
 * substring matches, because a word boundary around "% faster" is meaningless.
 */
const TRAIT_CUES: Record<SignalTrait, string[]> = {
  mechanism: [
    "under the hood", "how it works", "context window", "type-safe",
    "type safe", "type inference", "type system", "load balanc",
    "least-privilege", "scope creep", "index scan", "prompt template",
    "draft model", "architecture", "mechanism", "internal", "protocol",
    "cache", "inference", "throughput", "latency", "token", "tokenizer",
    "attention", "embedding", "compile", "kernel", "router", "routing",
    "schema", "queue", "distributed", "scaling", "bottleneck", "decay",
    "sandbox", "permission", "constraint", "thread", "concurrency",
    "pretraining", "corpus", "overlap", "n-gram", "contamination", "leakage",
    "retrieval", "fine-tune", "finetune", "quantization", "distillation",
    "window", "recall", "context", "instruction-following", "hallucinat",
  ],
  metric: [
    "%", "x faster", "times faster", "x-fold", "p50", "p95", "p99",
    "percent", "benchmark", "baseline", "measure", "rate", "acceptance",
    "agreement", "sample", "cohort", "median", "average", "multipl",
    "tripl", "doubl", "lift", "drop", "rise", "improve", "reduce",
    "faster", "slower", "headroom", "budget", "quota", "throughput", "latency",
  ],
  change: [
    "release", "launch", "announce", "deprecat", "sunset", "ship",
    "rollout", "introduc", "version", "v2", "v3", "changelog", "regulation",
    "mandate", "compliance", "deadline", "policy", "spec", "standard", "update",
  ],
  failure: [
    "broke", "outage", "incident", "downtime", "postmortem", "delete",
    "wipe", "lose", "leak", "regression", "crash", "fail", "mistake",
    "regret", "rollback", "page", "corrupt", "accidental", "overwrote",
    "clobber", "surprise", "burn", "thrash", "churn", "regress",
  ],
  tension: [
    " vs ", "versus", "tradeoff", "trade-off", "should you", "worth it",
    "but at what cost", "dilemma", "tension", "either way", "when not to",
    "instead of", "rather than", "not the", "or just", "counterintuitive",
  ],
  procedure: [
    "step", "process", "playbook", "framework", "checklist", "principle",
    "method", "approach", "stage", "phase", "workflow", "rubric", "how to",
    "how we", "how i", "pipeline", "cadence", "template", "experiment",
    "a/b", "variant", "holdout", "control group", "pilot", "test",
    "protocol", "reproduc", "hypothes", "interview", "survey",
  ],
  practice: [
    "note", "rewrite", "revisit", "memorize", "flashcard", "rehearsal",
    "practice", "habit", "routine", "ritual", "learn", "study", "student",
    "revision", "annotate", "recap", "summar", "spaced", "interleav",
    "skim", "review", "mentorship", "mentor", "onboarding", "alert",
    "symptom", "threshold", "on-call", "paging", "rotation", "runbook",
    "snooze", "budget", "hiring", "pricing", "positioning", "framing",
    "ordering", "default", "policy", "review process", "meeting",
  ],
  directive: [
    "you should", "we should", "must ", "need to", "stop ", "start ",
    "adopt", "migrate", "standardize", "replace", "do this", "start with",
    "only on", "begin with",
  ],
  guidance: [
    "advice", "tip", "best practice", "recommend", "should", "rule of thumb",
    "worth", "avoid", "teach", "explain", "definition", "understand",
    "mistake to avoid", "worth doing", "worth skipping", "takeaway",
  ],
  contradiction: [
    "myth", "everyone says", "common advice", "contrary", "unpopular",
    "overrated", "wrong about", "consensus", "turns out", "actually not",
    "does not work", "no longer", "skewed", "biased", "misleading",
    "unreliable", "overstated", "cherry-picked", "not worth",
  ],
  // "account" is NOT cue-matched. A bare "i"/"my" cue matches innocuous
  // prose, so first-person character is decided by the explicit
  // `firstPerson` check below, which also requires supporting material.
  account: [],
};

export type EvidenceLevel = "none" | "thin" | "rich";

export type AudienceKind =
  | "practitioner"   // engineers, builders, operators
  | "leader"         // managers, executives, founders
  | "practitioner-research" // scientists, analysts, data people
  | "educator";      // students, juniors, learners

export interface SignalProfile {
  traits: Set<SignalTrait>;
  /** Facts attached, capped for readability. */
  factCount: number;
  /** A bounded fact exists that is checkable (a number, a named thing). */
  hasCheckableFact: boolean;
  hasNumbers: boolean;
  hasSource: boolean;
  hasStory: boolean;
  storyCategories: Set<string>;
  evidenceLevel: EvidenceLevel;
  audienceKind: AudienceKind;
  /** Dominant trait, or null when the signal has no clear character. */
  dominantTrait: SignalTrait | null;
  /** The signal is the persona's own subject matter (expertise overlap). */
  expertiseMatch: boolean;
}

/**
 * Cue matcher. A cue is a phrase (contains a space or starts with a symbol) →
 * substring; otherwise a single word → word-boundary match with light
 * inflection tolerance.
 *
 * Two failure modes this replaces:
 *   - Plain `includes` produced FALSE traits: cue "types" fired on "page
 *     types", "index" on "indexed", "scope" on "scope creep".
 *   - Strict word boundaries lost RECALL: cue "decay" stopped matching
 *     "decayed", "benchmark" stopped matching "benchmarked".
 *
 * So a single-word cue matches a token whose stem is the cue and whose
 * remainder is a recognised English inflection. "decay"+"ed" ✓,
 * "decay"+"ed" from "decayed" ✓, but "type"+"script" ✗ — an unknown
 * remainder is not an inflection, so unrelated longer words do not match.
 */
const SUFFIXES = ["", "s", "es", "ed", "d", "ing", "er", "ers", "ion", "ions", "al", "ly", "ment", "ments", "ance", "ence"];

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const cueCache = new Map<string, RegExp>();
function cueRegex(cue: string): RegExp {
  const cached = cueCache.get(cue);
  if (cached) return cached;
  const isPhrase = cue.includes(" ") || !/^[a-z0-9]/i.test(cue);
  // Longest suffix first so "ed" is not preferred over "ance".
  const alts = [...SUFFIXES].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
  const re = new RegExp(
    isPhrase ? escapeRe(cue) : `\\b${escapeRe(cue)}(?:${alts})\\b`,
    "g",
  );
  cueCache.set(cue, re);
  return re;
}

function hits(text: string, cues: string[]): number {
  let n = 0;
  for (const c of cues) {
    const re = cueRegex(c);
    re.lastIndex = 0;
    if (re.test(text)) n += 1;
  }
  return n;
}

const AUDIENCE_CUES: { kind: AudienceKind; cues: string[] }[] = [
  { kind: "educator", cues: ["student", "junior", "learner", "career", "mentee", "beginner", "new engineer", "campus"] },
  { kind: "practitioner-research", cues: ["scientist", "researcher", "research", "analyst", "data team", "ml practitioner", "phd", "lab"] },
  { kind: "leader", cues: ["leader", "manager", "executive", "founder", "cto", "vp", "director", "head of", "cto", "decision maker"] },
  { kind: "practitioner", cues: ["engineer", "developer", "builder", "practitioner", "operator", "dev", "sre", "architect", "team"] },
];

/** Audience defaults to practitioner when the string names no known reader. */
export function classifyAudience(audience: string | undefined): AudienceKind {
  const t = (audience || "").toLowerCase();
  if (!t) return "practitioner";
  let best: AudienceKind = "practitioner";
  let bestHits = 0;
  for (const { kind, cues } of AUDIENCE_CUES) {
    const h = hits(t, cues);
    if (h > bestHits) { bestHits = h; best = kind; }
  }
  return best;
}

function evidenceLevelOf(factCount: number, hasStory: boolean, hasSource: boolean): EvidenceLevel {
  if (factCount === 0 && !hasStory && !hasSource) return "none";
  if (factCount <= 1 && !hasStory) return "thin";
  if (factCount >= 3 || (factCount >= 2 && hasStory) || (hasStory && hasSource)) return "rich";
  return "thin";
}

export function characterizeSignal(input: {
  title?: string;
  idea: string;
  description?: string;
  evidenceFacts?: string[];
  hasSource?: boolean;
  stories?: IPersonaStory[];
  expertise?: string[];
  audience?: string;
}): SignalProfile {
  const facts = input.evidenceFacts || [];
  const stories = input.stories || [];
  const signal = `${input.title || ""} ${input.idea} ${input.description || ""}`;
  // Traits read the signal AND the bounded facts: a fact is often the only
  // place the mechanism or metric character of a signal is visible.
  const corpus = `${signal} ${facts.join(" ")}`.toLowerCase();

  const traits = new Set<SignalTrait>();
  // Cue counts computed once and reused for dominant-trait selection; the
  // trait scan is on the always-on path of every draft.
  const cueCounts = new Map<SignalTrait, number>();
  for (const [trait, cues] of Object.entries(TRAIT_CUES) as [SignalTrait, string[]][]) {
    const h = hits(corpus, cues);
    cueCounts.set(trait, h);
    if (h > 0) traits.add(trait);
  }

  const storyCategories = new Set(stories.map((s) => (s.category || "").toUpperCase()));
  // First-person character must be earned: the signal says "we"/"I" AND
  // there is material (a story, a number, or a failure) that makes an
  // account arguable. Phrasing alone is not evidence.
  const firstPerson = /\b(we|i|our|my)\b/i.test(signal);
  if (firstPerson && (stories.length > 0 || traits.has("metric") || traits.has("failure"))) {
    traits.add("account");
  }

  const hasNumbers = /\d/.test(corpus);
  const hasCheckableFact = facts.some((f) => /\d/.test(f)) || stories.some((s) => !!s.metrics);
  const hasSource = !!input.hasSource;
  const hasStory = stories.length > 0;

  // Dominant trait: most cue hits, tie-broken by a fixed order so the
  // result never depends on object key iteration.
  const TRAIT_ORDER: SignalTrait[] = [
    "failure", "mechanism", "metric", "change", "contradiction",
    "tension", "procedure", "practice", "directive", "guidance", "account",
  ];
  let dominantTrait: SignalTrait | null = null;
  let best = 0;
  for (const t of TRAIT_ORDER) {
    if (!traits.has(t)) continue;
    const h = cueCounts.get(t) ?? 0;
    if (h > best) { best = h; dominantTrait = t; }
  }

  // Does the persona have standing on this subject? Tested against the
  // EXPANDED topic vocabulary, not the raw expertise strings. Literal token
  // overlap between "LLM inference optimization" and a signal about
  // speculative decoding is zero — the same failure personaRelevance was
  // built to fix, and it left this signal firing on 0 of 36 cases.
  const standing = expandTopics(
    [...baseTokens((input.expertise || []).join(" ")), ...baseTokens(input.audience || "")],
  );
  let standingHits = 0;
  for (const tok of baseTokens(signal)) {
    if (tok.length < 4) continue;
    for (const topic of standing) {
      if (topic.length < 4) continue;
      if (tok === topic || (tok.length >= 5 && topic.length >= 5 && tok.slice(0, 5) === topic.slice(0, 5))) {
        standingHits++;
        break;
      }
    }
  }
  const expertiseMatch = standingHits >= 2;

  return {
    traits,
    factCount: facts.length,
    hasCheckableFact,
    hasNumbers,
    hasSource,
    hasStory,
    storyCategories,
    evidenceLevel: evidenceLevelOf(facts.length, hasStory, hasSource),
    audienceKind: classifyAudience(input.audience),
    dominantTrait,
    expertiseMatch,
  };
}
