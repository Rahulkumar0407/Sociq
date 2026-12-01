/**
 * Shared LinkedIn writing-policy contract for Studio and Autopilot.
 *
 * Keeps creator voice, factual grounding, anti-slop rules, and opinion/evidence
 * boundaries consistent across both writing paths without replacing either path's
 * orchestration or prompt structure.
 */

export const SHARED_WRITING_POLICY_RULES: readonly string[] = [
  "Write in clear, natural, practitioner-grade English—avoid overly formal corporate phrasing, generic motivational filler, or dramatic LinkedIn clichés.",
  "Ground every factual claim in the supplied idea, source context, or verified Story Bank entries.",
  "Never invent personal anecdotes, bug-hunt stories, unnamed colleagues, customers, team sizes, or unverified metrics.",
  "Never frame hypotheticals or general examples as 'in production benchmarks' or 'empirical data shows' unless the supplied context actually cites those benchmarks.",
  "Clearly distinguish creator opinions and interpretations from established facts; never dress an opinion as settled data.",
  "Do not pad drafts with generic bridging paragraphs, repetitive summaries, or artificial takeaways.",
  "End naturally; only include an engagement question or 1–3 relevant hashtags when they fit the creator's preferences and the post—never force a formulaic closing question or a hashtag stack.",
  "Format LinkedIn posts in plain text without literal **bold** or *italic* Markdown asterisks.",
] as const;

export function formatSharedWritingPolicyBlock(): string {
  return [
    "SHARED WRITING POLICY (Studio & Autopilot):",
    ...SHARED_WRITING_POLICY_RULES.map((rule) => `- ${rule}`),
  ].join("\n");
}
