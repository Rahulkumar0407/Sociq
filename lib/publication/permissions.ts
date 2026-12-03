/**
 * Publication write authorization and server-owned metadata pinning.
 *
 * `canManagePublications` mirrors `canManageVoiceProfile` (lib/content/
 * voiceProfile.ts): reading a publication is allowed for every workspace
 * member, but mutating it (create, edit, reschedule, cancel, confirm,
 * publish) is an editor-level action. Without this check a read-only
 * `viewer` could drive a real post through the workspace's connected
 * LinkedIn account.
 *
 * `sanitizePublicationMetadata` is the single definition of the metadata
 * keys the server owns. Provider proof, reconciliation state, scheduling
 * internals and error codes are only ever written by the server/worker;
 * a client-supplied value for them must never survive a write.
 */

export const MANAGE_PUBLICATION_ROLES = new Set(["owner", "admin", "editor"]);

export function canManagePublications(
  role: string | undefined | null,
): boolean {
  return typeof role === "string" && MANAGE_PUBLICATION_ROLES.has(role);
}

/**
 * Metadata keys whose values are produced by the server or the publishing
 * worker. They are pinned to the stored value (or dropped when there is no
 * stored value) rather than trusted from the request body.
 */
export const SERVER_METADATA_KEYS = [
  "operationId",
  "externalPostUrn",
  "externalPostId",
  "permalink",
  "externalUrl",
  "needsReconciliation",
  "reconcileStartedAt",
  "reconciledAt",
  "reconciledPublishedAt",
  "reconciliationCheckedAt",
  "lastErrorCode",
  "lastErrorMessage",
  "publishStartedAt",
  "actualStartedAt",
  "scheduledAtCanonical",
  "scheduleTimezone",
  "scheduleDelayMs",
  "publishLatencyMs",
  "verified",
  "source",
  "automationAuthorized",
  "manualOverride",
  "publishingJobId",
  "publishingClaimToken",
  "externalAttemptId",
  "externalTransmissionStartedAt",
  "origin",
] as const;

export type ServerMetadataKey = (typeof SERVER_METADATA_KEYS)[number];

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * Returns the metadata a client is allowed to persist.
 *
 * - On create (`existing` omitted) every server-owned key is stripped.
 * - On update, server-owned keys are pinned to their stored values; keys
 *   with no stored value are removed instead of being accepted from the
 *   request. All other client metadata passes through unchanged.
 */
export function sanitizePublicationMetadata(
  incoming: unknown,
  existing?: Record<string, unknown> | null,
): Record<string, unknown> {
  const pinned: Record<string, unknown> = isPlainObject(incoming)
    ? { ...incoming }
    : {};
  const stored = isPlainObject(existing) ? existing : {};
  for (const key of SERVER_METADATA_KEYS) {
    if (key in stored) {
      pinned[key] = stored[key];
    } else {
      delete pinned[key];
    }
  }
  return pinned;
}
