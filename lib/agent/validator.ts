import type { IPost } from "@/lib/types";
import {
  containsHype,
  detectAiSlop,
  emojiCount,
  hashtagCount,
  wordCount,
} from "@/lib/agent/text";
import {
  resolveWritingPreferences,
  type WritingPreferencesInput,
} from "@/lib/writing-preferences";

export interface ValidationResult {
  isValid: boolean;
  error?: string;
  issues?: string[];
}

export interface ValidatePostOptions {
  writingPreferences?: WritingPreferencesInput | null;
  hasVerifiedStories?: boolean;
}

export function validatePost(
  post: Partial<IPost>,
  options?: ValidatePostOptions,
): ValidationResult {
  if (!post.content || wordCount(post.content) < 100) {
    return { isValid: false, error: "Content too short (<100 words)." };
  }
  if (wordCount(post.content) > 400) {
    return { isValid: false, error: "Content too long (>400 words)." };
  }

  const hype = containsHype(post.content);
  if (hype) {
    return { isValid: false, error: `Contains hype phrase: "${hype}".` };
  }

  const hasExplicitPrefs = options?.writingPreferences !== undefined && options?.writingPreferences !== null;
  const resolvedPrefs = hasExplicitPrefs
    ? resolveWritingPreferences({ workspacePreferences: options?.writingPreferences })
    : null;

  const totalEmoji = (post.content ? emojiCount(post.content) : 0) +
    (post.summary ? emojiCount(post.summary) : 0);
  if (resolvedPrefs && !resolvedPrefs.useEmojis && totalEmoji > 0) {
    return { isValid: false, error: `Emojis disabled by writing preferences (${totalEmoji} > 0).` };
  }
  if (totalEmoji > 2) {
    return { isValid: false, error: `Too many emojis (${totalEmoji} > 2).` };
  }

  const tags = hashtagCount(post.content);
  if (resolvedPrefs && !resolvedPrefs.includeHashtags && tags > 0) {
    return { isValid: false, error: `Hashtags disabled by writing preferences (${tags} > 0).` };
  }
  if (tags > 3) {
    return { isValid: false, error: `Too many hashtags (${tags} > 3).` };
  }

  const slopIssues = detectAiSlop(post.content, {
    useEmojis: resolvedPrefs ? resolvedPrefs.useEmojis : undefined,
    includeHashtags: resolvedPrefs ? resolvedPrefs.includeHashtags : undefined,
    hasVerifiedStories: options?.hasVerifiedStories,
  });
  if (slopIssues.length > 0) {
    return {
      isValid: false,
      error: slopIssues[0],
      issues: slopIssues,
    };
  }

  if (!post.whySelected || post.whySelected.trim().length < 10) {
    return { isValid: false, error: "Missing or thin 'whySelected' rationale." };
  }
  if (!post.whyNow || post.whyNow.trim().length < 10) {
    return { isValid: false, error: "Missing or thin 'whyNow' rationale." };
  }
  if (!post.sources || post.sources.length === 0) {
    return { isValid: false, error: "Missing source attribution." };
  }

  return { isValid: true };
}
