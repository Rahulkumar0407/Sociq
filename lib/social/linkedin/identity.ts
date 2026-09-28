/**
 * Canonical LinkedIn author identity helpers.
 *
 * The publisher must never guess a member URN and must never derive identity
 * from client-provided request bodies. The author URN is resolved once during
 * connection setup from the OIDC `sub` and persisted in
 * `social_accounts.metadata.authorUrn`.
 */

const AUTHOR_URN_RE = /^urn:li:(person|organization):[A-Za-z0-9_-]+$/;

export function buildAuthorUrn(memberId: string): string {
  const clean = (memberId || "").trim();
  if (!clean) throw new Error("Cannot build a LinkedIn author URN without a member id.");
  if (AUTHOR_URN_RE.test(clean)) return clean;
  // OIDC `sub` is the member id — the person URN is urn:li:person:<sub>.
  const bare = clean.replace(/^urn:li:person:/, "");
  return `urn:li:person:${bare}`;
}

export function isValidAuthorUrn(value: unknown): value is string {
  return typeof value === "string" && AUTHOR_URN_RE.test(value.trim());
}

/**
 * Resolve the canonical author URN for a stored social account.
 * Priority: persisted metadata.authorUrn -> urn built from accountId.
 */
export function resolveAuthorUrn(account: {
  accountId?: string;
  username?: string;
  metadata?: Record<string, unknown> | null | undefined;
}): string {
  const persisted = (account.metadata as Record<string, unknown> | undefined)?.authorUrn;
  if (isValidAuthorUrn(persisted)) return (persisted as string).trim();
  const fallback = (account.accountId || account.username || "").trim();
  if (!fallback) {
    throw new Error("LinkedIn account has no resolvable author identity. Please reconnect LinkedIn.");
  }
  return buildAuthorUrn(fallback);
}

/**
 * Build the metadata patch to persist at connection time.
 */
export function authorUrnMetadata(
  sub: string,
  existing?: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  return { ...(existing || {}), authorUrn: buildAuthorUrn(sub) };
}
