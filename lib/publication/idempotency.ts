/**
 * Publication idempotency + reconciliation (P0 §6, §11, §16).
 *
 * Guarantees SOCIQ never publishes the same logical post twice when a request
 * times out, a worker retries, a user double-clicks, or a process restarts.
 *
 * Strategy:
 * - every publication carries a stable operation id
 *   (`metadata.operationId`, defaulting to `pub_<publicationId>`)
 * - before sending, callers check `isAlreadyConfirmed` (provider proof present)
 * - provider ids are persisted immediately after creation
 * - ambiguous transport failures return NEEDS_RECONCILIATION instead of FAILED
 *
 * RECONCILIATION — THE PART THAT WAS MISSING
 * -----------------------------------------
 * The dispatcher has always written `status: "reconciling"` on an ambiguous
 * publish, with a comment saying "the next worker pass re-checks". It did not.
 * `handlePublishJob` re-checked only `isAlreadyConfirmed`, so a retried job
 * re-sent the post immediately — the reconciling state was write-only, and the
 * retry did exactly the double-post the state was introduced to prevent.
 *
 * `reconcileAmbiguousPublication` is that missing pass. It is deliberately
 * CONSERVATIVE: it only ever finalises a publication on positive evidence
 * that the provider already has the post. When no such evidence exists it
 * keeps the publication in `reconciling` and resolves it through the existing
 * human path (`user_published` via the assisted-publishing confirm endpoint)
 * rather than guessing. A duplicate public post is worse than a post that
 * needs a human to confirm it.
 */
import type { IPublication } from "@/lib/types";
import { randomUUID } from "crypto";

export type PublishOutcome = "CONFIRMED_SUCCESS" | "CONFIRMED_FAILURE" | "NEEDS_RECONCILIATION";

/** How long a publication may sit in `reconciling` before we escalate. */
export const RECONCILIATION_DEADLINE_MS = 6 * 60 * 60 * 1000; // 6 hours

export function getOperationId(pub: {
  _id?: string;
  metadata?: Record<string, unknown> | null | undefined;
}): string {
  const fromMeta = (pub.metadata as Record<string, unknown> | undefined)?.operationId;
  if (typeof fromMeta === "string" && fromMeta.trim()) return fromMeta.trim();
  if (pub._id) return `pub_${pub._id}`;
  return `op_${randomUUID()}`;
}

export function ensureOperationId(pub: IPublication): string {
  const existing = (pub.metadata as Record<string, unknown> | undefined)?.operationId;
  if (typeof existing === "string" && existing.trim()) return existing;
  const id = pub._id ? `pub_${pub._id}` : `op_${randomUUID()}`;
  pub.metadata = { ...(pub.metadata || {}), operationId: id };
  return id;
}

/** True when this publication already has provider proof — never re-send. */
export function isAlreadyConfirmed(pub: IPublication | null | undefined): boolean {
  if (!pub) return false;
  if (pub.externalPostId) return true;
  const meta = (pub.metadata as Record<string, unknown> | undefined) || {};
  if (typeof meta.externalPostUrn === "string" && meta.externalPostUrn) return true;
  if (pub.status === "api_published") return true;
  return false;
}

export function classifyTransportOutcome(error: unknown): PublishOutcome {
  const msg = ((error as Error)?.message || String(error || "")).toLowerCase();
  // Transport died without an HTTP status: LinkedIn may already have accepted.
  if (
    msg.includes("fetch failed") ||
    msg.includes("network") ||
    msg.includes("timeout") ||
    msg.includes("aborted") ||
    msg.includes("econnreset") ||
    msg.includes("socket")
  ) {
    return "NEEDS_RECONCILIATION";
  }
  return "CONFIRMED_FAILURE";
}

/* ------------------------------------------------------------------ */
/* Reconciliation                                                        */
/* ------------------------------------------------------------------ */

export type ReconciliationVerdict =
  /** Provider proof found: the post exists, finalise it. */
  | "resolved_published"
  /** Already terminal (cancelled or published): nothing to do, and do not send. */
  | "resolved_terminal"
  /** No proof. Do NOT send. Needs a human to confirm. */
  | "needs_human"
  /** Reconciling for longer than the deadline: surface as failed, still do not send. */
  | "expired";

export interface ReconciliationResult {
  verdict: ReconciliationVerdict;
  /** Populated only when verdict is resolved_published. */
  externalPostId?: string;
  externalUrl?: string;
  publishedAt?: Date;
  reason: string;
  /** True when the caller may proceed to send. Always false in this design. */
  maySend: false;
}

/**
 * Decide what to do with a publication whose last publish attempt was
 * ambiguous (transport died, or the request timed out after being sent).
 *
 * Deliberately never returns `maySend: true`. Re-sending is only safe once we
 * have positive evidence the provider does NOT have the post, and no such
 * evidence is obtainable from LinkedIn for a member post — there is no
 * idempotency key on `POST /rest/posts` and no reliable "list my posts" read.
 * Guessing here is how duplicates happen.
 */
export function reconcileAmbiguousPublication(
  pub: IPublication,
  now: Date = new Date(),
): ReconciliationResult {
  // 1. Positive provider proof wins over everything, including cancellation:
  //    if LinkedIn has the post, the record must say so or we will re-post it.
  const meta = (pub.metadata as Record<string, unknown> | undefined) || {};
  const urn =
    (typeof meta.externalPostUrn === "string" && meta.externalPostUrn) ||
    (typeof meta.externalPostId === "string" && meta.externalPostId) ||
    pub.externalPostId ||
    undefined;
  if (urn) {
    const externalUrl =
      (typeof meta.permalink === "string" && meta.permalink) ||
      (typeof meta.externalUrl === "string" && meta.externalUrl) ||
      pub.externalUrl ||
      `https://www.linkedin.com/feed/update/${encodeURIComponent(urn)}`;
    return {
      verdict: "resolved_published",
      externalPostId: urn,
      externalUrl,
      publishedAt: pub.publishedAt || meta.reconciledPublishedAt
        ? new Date((pub.publishedAt || meta.reconciledPublishedAt) as string | Date)
        : now,
      reason: "provider proof present — finalising without re-sending",
      maySend: false,
    };
  }

  // 2. Terminal states need no publish. A cancel that landed while the
  //    request was in flight is honoured: the user said stop.
  if (pub.status === "cancelled") {
    return {
      verdict: "resolved_terminal",
      reason: "publication was cancelled while the request was in flight",
      maySend: false,
    };
  }
  if (pub.status === "user_published" || pub.status === "api_published") {
    return {
      verdict: "resolved_terminal",
      reason: `publication already terminal (${pub.status})`,
      maySend: false,
    };
  }

  // 3. No proof. Escalate only once the deadline has passed, and even then we
  //    do not send — we fail loudly so a human decides.
  const since = meta.reconcileStartedAt ? new Date(meta.reconcileStartedAt as string) : null;
  const ageMs = since && !Number.isNaN(since.getTime()) ? now.getTime() - since.getTime() : 0;
  if (ageMs >= RECONCILIATION_DEADLINE_MS) {
    return {
      verdict: "expired",
      reason:
        `ambiguous publish unresolved for ${Math.round(ageMs / 60000)} minutes with no provider proof; ` +
        "not re-sent automatically because a duplicate public post is worse than a manual decision",
      maySend: false,
    };
  }

  return {
    verdict: "needs_human",
    reason:
      "LinkedIn gave no confirmation and none is retrievable; holding in reconciling " +
      "rather than risking a duplicate. Confirm manually or retry deliberately.",
    maySend: false,
  };
}

/** True when a publication is parked awaiting reconciliation or has an unresolved in-flight transmission. */
export function needsReconciliation(pub: IPublication | null | undefined): boolean {
  if (!pub) return false;
  if (pub.status === "reconciling") return true;
  const meta = (pub.metadata as Record<string, unknown> | undefined) || {};
  if (meta.needsReconciliation === true) return true;
  if (
    pub.status === "publishing" &&
    typeof meta.externalTransmissionStartedAt === "string" &&
    meta.externalTransmissionStartedAt.length > 0
  ) {
    return true;
  }
  return false;
}
