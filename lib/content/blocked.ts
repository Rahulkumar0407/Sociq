import type { IContent } from "@/lib/types";

/**
 * Blocked-content guard (Provider Resilience V2.1 P0).
 *
 * A generation blocked by the final publishability gate is persisted with
 * `contents.status = 'needs-review'` and `metadata.finalValidation.blocked`
 * / `metadata.blockedReason`. Such content must never become publishable:
 * no variants exist for it, no publication may reference it, and no worker
 * may send it.
 *
 * This module is the single definition of "blocked" so the publication API,
 * the confirm-published API, and the automation dispatcher agree. It reads
 * only stored state — it never re-runs the validator and never weakens it.
 */

export const BLOCKED_CONTENT_CODE = "BLOCKED_CONTENT";

type BlockedCandidate = Pick<IContent, "status" | "metadata"> | null | undefined;

function blockingCodesFromMetadata(metadata: unknown): string[] {
  if (!metadata || typeof metadata !== "object") return [];
  const meta = metadata as Record<string, unknown>;
  const fv = meta.finalValidation as { blockingCodes?: unknown } | undefined;
  if (Array.isArray(fv?.blockingCodes)) {
    return fv.blockingCodes.filter((c): c is string => typeof c === "string");
  }
  return [];
}

/** True when this content row is a blocked generation. */
export function isContentBlocked(content: BlockedCandidate): boolean {
  if (!content) return false;
  if (content.status === "needs-review") return true;
  const meta = (content.metadata || {}) as Record<string, unknown>;
  if ((meta.finalValidation as { blocked?: unknown } | undefined)?.blocked === true) return true;
  if (typeof meta.blockedReason === "string" && meta.blockedReason.trim().length > 0) return true;
  return false;
}

/** Blocking issue codes for error messages and activity records. */
export function blockingCodesOf(content: BlockedCandidate): string[] {
  if (!content) return [];
  const fromMeta = blockingCodesFromMetadata(content.metadata);
  if (fromMeta.length > 0) return fromMeta;
  const meta = (content.metadata || {}) as Record<string, unknown>;
  if (typeof meta.blockedReason === "string" && meta.blockedReason.trim()) {
    return [meta.blockedReason.slice(0, 120)];
  }
  return content.status === "needs-review" ? ["needs-review"] : [];
}

/** Human-safe rejection message (no draft text, no secrets). */
export function blockedContentMessage(content: BlockedCandidate): string {
  const codes = blockingCodesOf(content);
  return (
    `This content was blocked by final validation${codes.length ? ` (${codes.join(", ")})` : ""} ` +
    `and requires review before it can be published. Edit the idea and regenerate; ` +
    `blocked drafts are never published directly.`
  );
}
