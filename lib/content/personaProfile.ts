/**
 * Deterministic persona grounding (Angle Engine v2, §1).
 *
 * Problem it fixes: personaRelevance is weighted ×3 but literal keyword
 * overlap between expertise terms ("LLM inference optimization") and the
 * signal is ~zero in most cases, so the most important dimension never
 * discriminates between candidates.
 *
 * Approach, all from existing data (never invents user interests):
 *  - Collect the user's own vocabulary: expertise + target audience + rules
 *    + story titles/details/tags. Nothing else.
 *  - Expand through a generic, hand-curated topic thesaurus (the same KIND
 *    of thing as a stopword list: general language knowledge, fixed, shared
 *    by all users). "backend / infrastructure" relates to latency,
 *    reliability, databases, … without requiring literal equality.
 *  - Match with prefix tolerance (5 chars) so "tokens"/"token" and
 *    "models"/"model" meet without a stemming dictionary.
 *
 * Scoring is count-based (1 point per matched topic token, capped at 5),
 * not a ratio over an inflated denominator — ratios quantize to zero and
 * recreate the original bug.
 */
import type { IPersonaStory } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Generic topic thesaurus (fixed vocabulary relations, not user data)  */
/* ------------------------------------------------------------------ */

const TOPIC_CLUSTERS: Record<string, string[]> = {
  backend: ["backend", "infrastructure", "infra", "server", "distributed", "systems", "database", "databases", "sql", "api", "apis", "latency", "reliability", "observability", "scaling", "deployment", "deploy", "microservices", "caching", "cache", "queue", "throughput", "mechanism", "protocol"],
  aiml: ["llm", "llms", "model", "models", "inference", "training", "eval", "evaluation", "benchmark", "benchmarks", "token", "tokens", "prompt", "prompts", "rag", "agent", "agents", "machine", "learning", "alignment", "context", "memory", "attention", "embedding", "weights"],
  frontend: ["frontend", "react", "browser", "browsers", "css", "layout", "render", "rendering", "performance", "web", "client", "component", "components", "typescript", "javascript", "paint"],
  data: ["data", "metrics", "measurement", "experiment", "experiments", "analytics", "pipeline", "telemetry", "dashboard", "measure", "measured"],
  product: ["product", "users", "user", "onboarding", "discovery", "roadmap", "retention", "activation", "funnel", "managers", "behavior", "jobs"],
  startups: ["startup", "startups", "founder", "founders", "pricing", "hiring", "fundraising", "growth", "customers", "launch", "mvp"],
  practice: ["review", "reviews", "testing", "tests", "incident", "incidents", "outage", "debugging", "refactor", "documentation", "docs", "rotation", "rollback", "deploy", "ci", "lint"],
  learning: ["career", "learning", "students", "student", "junior", "juniors", "mentoring", "mentorship", "teaching", "fundamentals", "interview", "interviews", "study", "practice"],
  research: ["research", "study", "studies", "paper", "papers", "replication", "survey", "bias", "randomized", "trial", "hypothesis"],
};

function baseTokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of (text || "").toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length >= 3 && !FUNCTION_WORDS.has(w)) out.add(w);
  }
  return out;
}

/** Function words carry no topical signal; matching them lets template
 *  boilerplate ("and why it matters") harvest persona hits. */
const FUNCTION_WORDS = new Set(
  "and,or,but,the,for,with,from,that,this,these,those,are,was,were,been,being,have,has,had,will,would,can,could,should,shall,may,might,must,not,no,all,any,each,more,most,other,some,such,only,own,same,than,too,very,just,about,into,over,after,before,between,how,what,when,where,why,which,who,whom,whose,because,while,though,although,its,your,yours,their,theirs,our,ours,them,they,him,her,his,she,you,we,are,is,was,were,be,do,does,did,done,not".split(","),
);

/** Expand user-vocabulary tokens through the thesaurus. A cluster activates
 *  only on ≥2 distinct seed hits: a single shared word ("systems") must not
 *  drag in an unrelated cluster ("observability", "microservices"). Seeds
 *  themselves are always included. */
export function expandTopics(userTokens: Iterable<string>): Set<string> {
  const seeds = new Set<string>();
  for (const t of userTokens) seeds.add(t);
  const out = new Set<string>(seeds);
  for (const cluster of Object.values(TOPIC_CLUSTERS)) {
    const clusterSet = new Set(cluster);
    let hits = 0;
    for (const s of seeds) {
      if (clusterSet.has(s) && ++hits >= 2) break;
    }
    if (hits >= 2) for (const w of cluster) out.add(w);
  }
  return out;
}

export interface PersonaProfileInput {
  expertise?: string[];
  audience?: string;
  rules?: string[];
  stories?: IPersonaStory[];
}

export interface PersonaProfile {
  /** Expanded topic vocabulary derived ONLY from the user's own data. */
  topics: Set<string>;
  /** Raw user-vocabulary size before expansion (diagnostic). */
  seedSize: number;
}

export function buildPersonaProfile(input: PersonaProfileInput): PersonaProfile {
  const seeds = new Set<string>();
  for (const e of input.expertise || []) for (const t of baseTokens(e)) seeds.add(t);
  for (const t of baseTokens(input.audience || "")) seeds.add(t);
  for (const r of input.rules || []) for (const t of baseTokens(r)) seeds.add(t);
  for (const s of input.stories || []) {
    for (const t of baseTokens(`${s.title || ""} ${s.detail || ""} ${s.metrics || ""} ${(s.tags || []).join(" ")}`)) seeds.add(t);
  }
  return { topics: expandTopics(seeds), seedSize: seeds.size };
}

/** Prefix-tolerant match: "tokens" meets "token", "models" meets "model". */
function topicMatch(hay: string, needle: string): boolean {
  if (hay === needle) return true;
  if (hay.length >= 5 && needle.length >= 5 && hay.slice(0, 5) === needle.slice(0, 5)) return true;
  return false;
}

/**
 * Persona relevance of a SIGNAL against a profile: 1 point per matched topic
 * token, halved to a 0–5 scale. Deliberately signal-level only.
 *
 * Why not score the thesis: candidate theses are headline-slotted templates
 * ("One concrete observation from X…"), so template boilerplate ("observed",
 * "concrete", "changes") harvests coincidental hits and decides ties for
 * the wrong reasons — measured: 10 spurious observation wins. Candidate
 * differentiation belongs to class-level features (story fit, rule and
 * expertise affinity, specificity prior), not template-word bingo.
 */
export function scorePersonaRelevance(signal: string, profile: PersonaProfile): number {
  const signalToks = baseTokens(signal);
  let hits = 0;
  const topics = [...profile.topics];
  for (const h of signalToks) {
    for (const p of topics) {
      if (topicMatch(h, p)) { hits += 1; break; }
    }
  }
  const clamped = Math.max(0, Math.min(5, hits / 2));
  return Math.max(0, Math.min(5, Math.round(clamped * 2) / 2));
}

/* ------------------------------------------------------------------ */
/* Rule → angle-class affinity (existing rules data, tie-break scale)   */
/*                                                                     */
/* Small (+1) bonuses that let stated voice preferences break ties     */
/* toward the angle class they describe. Documented, deterministic,    */
/* deliberately too small to override evidence on their own.           */
/* ------------------------------------------------------------------ */

export type AngleClassName =
  | "observation" | "contrarian" | "practical" | "technical-breakdown"
  | "lesson" | "experience" | "implication" | "framework"
  | "trend-interpretation" | "question";

const RULE_AFFINITIES: { pattern: RegExp; classes: AngleClassName[] }[] = [
  { pattern: /mechanism|how it works|concrete|under the hood|runnable|show.*how/i, classes: ["technical-breakdown"] },
  { pattern: /actionable|practical|playbook|tactic|steps|do this|how to/i, classes: ["practical"] },
  { pattern: /stor|anecdote|personal|real work|experience/i, classes: ["experience"] },
  { pattern: /skeptical|rigor|evidence|grounded|uncertainty|plainly|verify|reproduc/i, classes: ["trend-interpretation", "question"] },
  { pattern: /teach|explain|define|beginner|encourag|mentor/i, classes: ["framework", "question"] },
  { pattern: /opinionated|strong (view|opinion|stance)|take.*stand|contrarian|debate/i, classes: ["contrarian"] },
  { pattern: /observed behavior|behavior|user.*job|name the user/i, classes: ["experience"] },
];

/** +1 affinity bonus per matching rule pattern (cap +1 per class). */
export function ruleAffinityBonus(rules: string[] | undefined, angleClass: AngleClassName): number {
  const text = (rules || []).join("\n");
  for (const { pattern, classes } of RULE_AFFINITIES) {
    if (pattern.test(text) && classes.includes(angleClass)) return 1;
  }
  return 0;
}

/* ------------------------------------------------------------------ */
/* Expertise → angle-class affinity (existing expertise data)           */
/*                                                                     */
/* Same tie-break philosophy as rules: a practitioner of inference     */
/* optimization prefers a mechanism angle; an experimentalist prefers  */
/* an interpreted trend. Fixed generic mapping, +2 so it can break     */
/* real ties but never outweigh evidence (×3) or persona (×3).         */
/* ------------------------------------------------------------------ */

const EXPERTISE_AFFINITIES: { pattern: RegExp; classes: AngleClassName[] }[] = [
  { pattern: /inference|latency|distributed|compiler|kernel|performance|optim|cache|systems/i, classes: ["technical-breakdown"] },
  { pattern: /experiment|evaluation|metric|research|study|reproduc|survey|bias/i, classes: ["trend-interpretation", "question"] },
  { pattern: /startup|founder|pricing|growth|hiring|fundrais/i, classes: ["practical", "contrarian"] },
  { pattern: /teach|student|mentor|fundamental|learn in public|career/i, classes: ["framework", "question"] },
  { pattern: /discovery|onboarding|ux|user research|communication/i, classes: ["experience"] },
  { pattern: /tool|workflow|deploy|developer experience/i, classes: ["practical", "technical-breakdown"] },
];

export function expertiseAffinityBonus(expertise: string[] | undefined, angleClass: AngleClassName): number {
  const text = (expertise || []).join("\n");
  let bonus = 0;
  for (const { pattern, classes } of EXPERTISE_AFFINITIES) {
    if (pattern.test(text) && classes.includes(angleClass)) bonus += 2;
  }
  return Math.min(bonus, 2);
}

/* ------------------------------------------------------------------ */
/* Specificity prior: prefer an evidenced specific angle over a       */
/* generic fallback. When a specific candidate has strong evidence    */
/* (≥4) and real persona grounding (≥3), generic observation/         */
/* implication pay −3. Encodes the product judgment that specific     */
/* beats generic when the material exists — the failure mode behind   */
/* the v1 "wrong winner" cases.                                       */
/* ------------------------------------------------------------------ */

export function genericSpecificityPenalty(
  angleClass: AngleClassName,
  candidates: { class: AngleClassName; personaRelevance: number; evidenceAvailable: number }[],
): number {
  if (angleClass !== "observation" && angleClass !== "implication") return 0;
  const SPECIFIC: AngleClassName[] = [
    "experience", "technical-breakdown", "contrarian", "lesson",
    "practical", "trend-interpretation", "framework", "question",
  ];
  const hasEvidencedSpecific = candidates.some(
    (c) => SPECIFIC.includes(c.class) && c.evidenceAvailable >= 4 && c.personaRelevance >= 3,
  );
  return hasEvidencedSpecific ? -3 : 0;
}
