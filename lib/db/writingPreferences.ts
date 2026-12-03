import type { WritingMode, WritingPreferences } from "@/lib/types";

export const DEFAULT_WRITING_PREFERENCES: WritingPreferences = {
  writingMode: "simple",
  useEmojis: false,
  highlightImportantText: false,
  includeHashtags: true,
};

export type RawWritingPreferencesInput = {
  writingMode?: unknown;
  englishComplexity?: unknown;
  useEmojis?: unknown;
  highlightImportantText?: unknown;
  highlightImportant?: unknown;
  includeHashtags?: unknown;
};

/**
 * Normalizes a partial or legacy writing preferences payload into canonical
 * `WritingPreferences` (with defaults applied) or a partial patch.
 */
export function normalizeWritingPreferences(
  raw: unknown,
  existing?: Partial<WritingPreferences> | null,
): WritingPreferences {
  const obj = (raw && typeof raw === "object" ? raw : {}) as RawWritingPreferencesInput;
  const base = existing ?? DEFAULT_WRITING_PREFERENCES;

  const rawMode = obj.writingMode ?? obj.englishComplexity;
  const writingMode: WritingMode =
    rawMode === "advanced" || rawMode === "simple"
      ? rawMode
      : base.writingMode === "advanced"
        ? "advanced"
        : DEFAULT_WRITING_PREFERENCES.writingMode;

  const useEmojis =
    typeof obj.useEmojis === "boolean"
      ? obj.useEmojis
      : typeof base.useEmojis === "boolean"
        ? base.useEmojis
        : DEFAULT_WRITING_PREFERENCES.useEmojis;

  const rawHighlight = obj.highlightImportantText ?? obj.highlightImportant;
  const highlightImportantText =
    typeof rawHighlight === "boolean"
      ? rawHighlight
      : typeof base.highlightImportantText === "boolean"
        ? base.highlightImportantText
        : DEFAULT_WRITING_PREFERENCES.highlightImportantText;

  const includeHashtags =
    typeof obj.includeHashtags === "boolean"
      ? obj.includeHashtags
      : typeof base.includeHashtags === "boolean"
        ? base.includeHashtags
        : DEFAULT_WRITING_PREFERENCES.includeHashtags;

  return {
    writingMode,
    useEmojis,
    highlightImportantText,
    includeHashtags,
  };
}

export function parseWritingPreferencesPatch(
  raw: unknown,
): { valid: true; patch: Partial<WritingPreferences> } | { valid: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { valid: false, error: "writingPreferences must be an object." };
  }
  const obj = raw as RawWritingPreferencesInput;
  const patch: Partial<WritingPreferences> = {};

  const rawMode = obj.writingMode ?? obj.englishComplexity;
  if (rawMode !== undefined) {
    if (rawMode !== "simple" && rawMode !== "advanced") {
      return { valid: false, error: "writingMode must be 'simple' or 'advanced'." };
    }
    patch.writingMode = rawMode;
  }

  if (obj.useEmojis !== undefined) {
    if (typeof obj.useEmojis !== "boolean") {
      return { valid: false, error: "useEmojis must be a boolean." };
    }
    patch.useEmojis = obj.useEmojis;
  }

  const rawHighlight = obj.highlightImportantText ?? obj.highlightImportant;
  if (rawHighlight !== undefined) {
    if (typeof rawHighlight !== "boolean") {
      return { valid: false, error: "highlightImportantText must be a boolean." };
    }
    patch.highlightImportantText = rawHighlight;
  }

  if (obj.includeHashtags !== undefined) {
    if (typeof obj.includeHashtags !== "boolean") {
      return { valid: false, error: "includeHashtags must be a boolean." };
    }
    patch.includeHashtags = obj.includeHashtags;
  }

  return { valid: true, patch };
}
