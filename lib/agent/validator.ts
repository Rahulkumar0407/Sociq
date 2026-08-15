import type { IPost } from "@/lib/types";
import { containsHype, emojiCount, wordCount } from "@/lib/agent/text";

export interface ValidationResult {
  isValid: boolean;
  error?: string;
}

export function validatePost(post: Partial<IPost>): ValidationResult {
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

  const totalEmoji = (post.content ? emojiCount(post.content) : 0) +
    (post.summary ? emojiCount(post.summary) : 0);
  if (totalEmoji > 2) {
    return { isValid: false, error: `Too many emojis (${totalEmoji} > 2).` };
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
