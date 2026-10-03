/**
 * Deterministic angle-selection confidence (Angle Engine v2, §4).
 *
 * The old trigger (weakMargin OR genericFallback) fired on ~9 in 10 cases —
 * a small numeric margin alone is not a decision theory. This profile names
 * explicit, checkable conditions for trusting the deterministic winner,
 * covering every dimension the trigger has to answer:
 *
 *   - score margin ................ facts.margin
 *   - tie status .................. facts.tie
 *   - is the winner a specific
 *     class, not a fallback ....... facts.winnerSpecific
 *   - did candidate construction
 *     even find a specific angle .. facts.specificCandidateExists
 *   - is that candidate any good .. facts.winnerQuality
 *   - is there evidence to argue
 *     from ....................... facts.winnerEvidence
 *   - does the user have standing
 *     on the topic ................ facts.winnerPersona
 *   - is the winner a generic
 *     fallback .................... facts.genericFallback
 *   - does the thesis just restate
 *     the signal .................. facts.restatesSignal
 *
 *   HIGH confidence (deterministic winner stands) iff ALL hold:
 *     - score margin ≥ 3 (decisive, not a tie-break)
 *     - winner is a specific angle class (not observation/implication)
 *     - a specific candidate existed at construction time
 *     - winner quality is not "thin"
 *     - winner evidenceAvailable ≥ 2 (something to argue from)
 *     - winner personaRelevance ≥ 1 (the user has standing on the topic)
 *     - winner thesis does not restate the signal (Jaccard ≤ 0.6)
 *
 * Anything else is AMBIGUOUS (→ semantic reranker in shadow), with reasons
 * listing every failed condition so the trigger is auditable per case.
 */
import type { AngleCandidate, AngleSelection } from "@/lib/content/angles";
import { jaccardSimilarity } from "@/lib/content/angles";

export type AngleConfidenceLevel = "HIGH" | "AMBIGUOUS";

/** Deterministic read on how good the winning candidate is, independent of
 *  how far ahead it won. A candidate can win by 8 points and still be thin. */
export type CandidateQuality = "strong" | "adequate" | "thin";

export interface AngleConfidenceFacts {
  margin: number;
  tie: boolean;
  winnerSpecific: boolean;
  /** Candidate construction produced at least one specific angle (§2). */
  specificCandidateExists: boolean;
  winnerQuality: CandidateQuality;
  winnerEvidence: number;
  winnerPersona: number;
  restatesSignal: boolean;
  genericFallback: boolean;
}

export interface AngleConfidence {
  level: AngleConfidenceLevel;
  reasons: string[];
  facts: AngleConfidenceFacts;
}

/** Angle classes that are universal fallbacks rather than specific arguments.
 *  Exported so the eval harness scores "genericness" with the same
 *  definition the confidence gate uses. */
export const GENERIC_ANGLE_CLASSES: ReadonlySet<string> = new Set(["observation", "implication"]);
const GENERIC_CLASSES = GENERIC_ANGLE_CLASSES;

/**
 * Quality is about the material, not the score:
 *   strong   — evidence AND persona standing: arguable and worth this user
 *   adequate — arguable from evidence, but thin on grounding
 *   thin     — nothing to argue from
 */
function classifyQuality(c: AngleCandidate): CandidateQuality {
  if (c.scores.evidenceAvailable >= 3 && c.scores.personaRelevance >= 1.5) return "strong";
  if (c.scores.evidenceAvailable >= 2) return "adequate";
  return "thin";
}

export function classifyAngleConfidence(
  selection: AngleSelection,
  signal: string,
): AngleConfidence {
  const sorted = selection.candidates;
  const winner = sorted[0];
  const margin = sorted.length > 1
    ? Math.round((winner.scores.total - sorted[1].scores.total) * 10) / 10
    : 0;
  const specificCandidateExists = selection.coverage
    ? selection.coverage.eligibleSpecific.length > 0
    : sorted.some((c) => !GENERIC_CLASSES.has(c.class));
  const winnerQuality = classifyQuality(winner);
  const facts: AngleConfidenceFacts = {
    margin,
    tie: margin === 0,
    winnerSpecific: !GENERIC_CLASSES.has(winner.class),
    specificCandidateExists,
    winnerQuality,
    winnerEvidence: winner.scores.evidenceAvailable,
    winnerPersona: winner.scores.personaRelevance,
    restatesSignal: jaccardSimilarity(winner.thesis, signal) > 0.6,
    genericFallback:
      GENERIC_CLASSES.has(winner.class) &&
      sorted.some((c) => !GENERIC_CLASSES.has(c.class)),
  };
  const reasons: string[] = [];
  if (!(facts.margin >= 3)) reasons.push(`margin ${facts.margin} < 3`);
  if (!facts.winnerSpecific) reasons.push(`winner is generic (${winner.class})`);
  if (!facts.specificCandidateExists) reasons.push("no specific candidate was constructed");
  if (facts.winnerQuality === "thin") reasons.push(`winner quality thin (evidence ${facts.winnerEvidence}, persona ${facts.winnerPersona})`);
  if (!(facts.winnerEvidence >= 2)) reasons.push(`winner evidence ${facts.winnerEvidence} < 2`);
  if (!(facts.winnerPersona >= 1)) reasons.push(`winner persona relevance ${facts.winnerPersona} < 1`);
  if (facts.restatesSignal) reasons.push("winner thesis restates the signal");
  const level: AngleConfidenceLevel = reasons.length === 0 ? "HIGH" : "AMBIGUOUS";
  if (level === "HIGH") {
    reasons.push(
      `decisive margin ${facts.margin} for specific ${facts.winnerQuality} (${winner.class}), evidenced ${facts.winnerEvidence}, persona-grounded ${facts.winnerPersona}`,
    );
  }
  return { level, reasons, facts };
}

/** Rerank trigger: AMBIGUOUS selections go to the semantic reranker (shadow). */
export function shouldRerank(conf: AngleConfidence): boolean {
  return conf.level === "AMBIGUOUS";
}
