import type { IAgentState, IPersona } from "@/lib/types";

export type WritingMode = "simple" | "advanced";

export interface WritingPreferences {
  writingMode: WritingMode;
  useEmojis: boolean;
  highlightImportantText: boolean;
  includeHashtags: boolean;
}

export interface WritingPreferencesInput {
  writingMode?: WritingMode | null;
  /** Database / SettingsTab alias for `writingMode`. */
  englishComplexity?: WritingMode | null;
  useEmojis?: boolean | null;
  highlightImportantText?: boolean | null;
  /** Database / SettingsTab alias for `highlightImportantText`. */
  highlightImportant?: boolean | null;
  includeHashtags?: boolean | null;
}

export interface ResolveWritingPreferencesInput {
  perPostOverride?: WritingPreferencesInput | null;
  workspacePreferences?:
    | WritingPreferencesInput
    | IAgentState["writingPreferences"]
    | null;
  personaPreferences?: WritingPreferencesInput | null;
  persona?: (Pick<IPersona, "writingStyle" | "tone" | "rules"> & {
    writingPreferences?: WritingPreferencesInput | null;
  }) | null;
}

export const DEFAULT_WRITING_PREFERENCES: Readonly<WritingPreferences> = {
  writingMode: "simple",
  useEmojis: false,
  highlightImportantText: false,
  includeHashtags: true,
} as const;

function parseWritingMode(value: unknown): WritingMode | undefined {
  if (value === "simple" || value === "advanced") return value;
  return undefined;
}

function parseBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  return undefined;
}

/**
 * Normalize partial/aliased writing preferences (supporting both canonical
 * `writingMode` / `highlightImportantText` and DB `englishComplexity` /
 * `highlightImportant`) into a clean partial `WritingPreferences` object.
 */
export function normalizeWritingPreferences(
  input?: WritingPreferencesInput | null,
): Partial<WritingPreferences> {
  if (!input || typeof input !== "object") return {};

  const out: Partial<WritingPreferences> = {};
  const mode = parseWritingMode(input.writingMode ?? input.englishComplexity);
  if (mode !== undefined) out.writingMode = mode;

  const useEmojis = parseBoolean(input.useEmojis);
  if (useEmojis !== undefined) out.useEmojis = useEmojis;

  const highlight = parseBoolean(
    input.highlightImportantText ?? input.highlightImportant,
  );
  if (highlight !== undefined) out.highlightImportantText = highlight;

  const includeHashtags = parseBoolean(input.includeHashtags);
  if (includeHashtags !== undefined) out.includeHashtags = includeHashtags;

  return out;
}

/**
 * Resolve effective writing preferences with deterministic precedence:
 *   per-post override > saved workspace preferences > persona preferences > defaults
 */
export function resolveWritingPreferences(
  input: ResolveWritingPreferencesInput = {},
): WritingPreferences {
  const perPost = normalizeWritingPreferences(input.perPostOverride);
  const workspace = normalizeWritingPreferences(input.workspacePreferences);
  const personaLevel = normalizeWritingPreferences(
    input.personaPreferences ?? input.persona?.writingPreferences ?? null,
  );

  return {
    writingMode:
      perPost.writingMode ??
      workspace.writingMode ??
      personaLevel.writingMode ??
      DEFAULT_WRITING_PREFERENCES.writingMode,
    useEmojis:
      perPost.useEmojis ??
      workspace.useEmojis ??
      personaLevel.useEmojis ??
      DEFAULT_WRITING_PREFERENCES.useEmojis,
    highlightImportantText:
      perPost.highlightImportantText ??
      workspace.highlightImportantText ??
      personaLevel.highlightImportantText ??
      DEFAULT_WRITING_PREFERENCES.highlightImportantText,
    includeHashtags:
      perPost.includeHashtags ??
      workspace.includeHashtags ??
      personaLevel.includeHashtags ??
      DEFAULT_WRITING_PREFERENCES.includeHashtags,
  };
}

/**
 * Convert canonical `WritingPreferences` to the `IAgentState["writingPreferences"]`
 * persistence shape used by workspace settings.
 */
export function toAgentStateWritingPreferences(
  prefs: WritingPreferences,
): NonNullable<IAgentState["writingPreferences"]> {
  return {
    englishComplexity: prefs.writingMode,
    useEmojis: prefs.useEmojis,
    highlightImportant: prefs.highlightImportantText,
    includeHashtags: prefs.includeHashtags,
  };
}

/**
 * Render explicit, unambiguous prompt instructions for the resolved writing
 * preferences so LLM writers follow mode, emoji, emphasis, and hashtag toggles.
 */
export function buildWritingPreferencesPromptSection(
  prefs: WritingPreferences,
): string {
  const modeBlock =
    prefs.writingMode === "advanced"
      ? [
          "- Writing Mode: ADVANCED & PROFESSIONAL",
          "  * Write for senior practitioners, architects, and technical decision-makers.",
          "  * Use precise domain terminology, concrete architectural trade-offs, and analytical framing.",
          "  * Keep sentences crisp and authoritative without slipping into academic stiffness or corporate buzzwords.",
        ]
      : [
          "- Writing Mode: SIMPLE & CONVERSATIONAL",
          "  * Write in plain, everyday English that any curious practitioner can follow on a first read.",
          "  * Prefer short, clear sentences and familiar words over dense jargon; explain technical ideas plainly.",
          "  * Sound like a thoughtful colleague sharing a clear takeaway over coffee—direct, warm, and grounded.",
        ];

  const emojiLine = prefs.useEmojis
    ? "- Emojis: ENABLED — use at most 1–2 restrained, functional emojis where they genuinely aid scanning; never use emoji spam or emoji-per-bullet."
    : "- Emojis: DISABLED — use ZERO (0) emojis anywhere in the post or summary.";

  const highlightLine = prefs.highlightImportantText
    ? "- Highlight Important Text: ENABLED — you may wrap 1–2 genuinely key phrases in **phrase** for emphasis (never wrap entire sentences, URLs, hashtags, or technical identifiers)."
    : "- Highlight Important Text: DISABLED — use plain text only; do NOT use **bold**, *italic*, or Unicode stylized characters.";

  const hashtagLine = prefs.includeHashtags
    ? "- Hashtags: ENABLED — end with 2–4 specific, relevant hashtags on their OWN separate final line (blank line before them; e.g. #Engineering #LLMInfra), never attached to the final sentence, never generic spam tags, never more than 4."
    : "- Hashtags: DISABLED — include ZERO (0) hashtags anywhere in the post.";

  return [
    "WRITING PREFERENCES (STRICTLY ENFORCED):",
    ...modeBlock,
    emojiLine,
    highlightLine,
    hashtagLine,
  ].join("\n");
}
