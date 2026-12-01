/**
 * Offline regression tests for publication permission guards.
 *
 * Covers:
 *   1. canManagePublications role matrix (owner/admin/editor allowed,
 *      viewer/undefined/null/unknown denied).
 *   2. Wiring guard: every publication mutation route calls the guard.
 *      There is no HTTP route harness in this repo, so this is a precise
 *      source-level check (read the file text, look inside the mutation
 *      handler) rather than a network test.
 *   3. sanitizePublicationMetadata: server-owned keys are stripped on create
 *      and pinned on update, legitimate client metadata survives.
 *
 * No database, no network. Run: npx tsx scripts/test-publication-permissions.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  MANAGE_PUBLICATION_ROLES,
  SERVER_METADATA_KEYS,
  canManagePublications,
  sanitizePublicationMetadata,
} from "@/lib/publication/permissions";

let checks = 0;
function check(name: string, fn: () => void): void {
  fn();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}

/* ------------------------------------------------------------------ */
/* 1. Role matrix                                                     */
/* ------------------------------------------------------------------ */

check("MANAGE_PUBLICATION_ROLES is owner/admin/editor", () => {
  assert.deepEqual(
    [...MANAGE_PUBLICATION_ROLES].sort(),
    ["admin", "editor", "owner"],
  );
});

check("owner, admin, editor can manage publications", () => {
  assert.equal(canManagePublications("owner"), true);
  assert.equal(canManagePublications("admin"), true);
  assert.equal(canManagePublications("editor"), true);
});

check("viewer, undefined, null and unknown roles cannot manage", () => {
  assert.equal(canManagePublications("viewer"), false);
  assert.equal(canManagePublications(undefined), false);
  assert.equal(canManagePublications(null), false);
  assert.equal(canManagePublications(""), false);
  assert.equal(canManagePublications("superadmin"), false);
  assert.equal(canManagePublications("OWNER"), false);
});

/* ------------------------------------------------------------------ */
/* 2. Route wiring guard                                              */
/* ------------------------------------------------------------------ */

const root = new URL("../", import.meta.url);
const routeFiles: Array<{ file: string; method: string }> = [
  { file: "app/api/publications/route.ts", method: "POST" },
  { file: "app/api/publications/[id]/route.ts", method: "PUT" },
  { file: "app/api/publications/[id]/publish-now/route.ts", method: "POST" },
  { file: "app/api/publications/[id]/confirm-published/route.ts", method: "POST" },
  { file: "app/api/publications/[id]/cancel/route.ts", method: "POST" },
  { file: "app/api/publications/[id]/reschedule/route.ts", method: "POST" },
  { file: "app/api/publications/[id]/open/route.ts", method: "POST" },
];

const sourceCache = new Map<string, string>();
function routeSource(file: string): string {
  const cached = sourceCache.get(file);
  if (cached) return cached;
  const text = readFileSync(fileURLToPath(new URL(file, root)), "utf8");
  sourceCache.set(file, text);
  return text;
}

/** Extract a single exported handler body, stopping at the next top-level export. */
function handlerSource(source: string, method: string): string {
  const marker = `export async function ${method}(`;
  const start = source.indexOf(marker);
  if (start === -1) return "";
  const rest = source.slice(start + 1);
  const next = rest.indexOf("\nexport async function ");
  return next === -1 ? rest : rest.slice(0, next);
}

check("all seven publication mutation routes enforce the role guard", () => {
  for (const { file, method } of routeFiles) {
    const handler = handlerSource(routeSource(file), method);
    assert.ok(
      handler.length > 0,
      `${file} should export a ${method} handler`,
    );
    assert.ok(
      handler.includes("canManagePublications("),
      `${file} ${method} handler must call canManagePublications()`,
    );
    assert.ok(
      handler.includes("membership.role"),
      `${file} ${method} handler must pass membership.role to the guard`,
    );
    assert.ok(
      /forbiddenResponse\(\s*"Editor access is required to manage publications\.",?\s*\)/.test(
        handler,
      ),
      `${file} ${method} handler must return the editor-access forbidden response`,
    );
  }
});

check("publication GET handlers stay readable by viewers", () => {
  const readHandlers: Array<{ file: string; method: string }> = [
    { file: "app/api/publications/route.ts", method: "GET" },
    { file: "app/api/publications/[id]/route.ts", method: "GET" },
  ];
  for (const { file, method } of readHandlers) {
    const handler = handlerSource(routeSource(file), method);
    assert.ok(handler.length > 0, `${file} should export a ${method} handler`);
    assert.ok(
      !handler.includes("canManagePublications("),
      `${file} ${method} must not gate reading behind an editor role`,
    );
  }
});

check("publication creation no longer spreads raw client metadata", () => {
  const post = handlerSource(routeSource("app/api/publications/route.ts"), "POST");
  assert.ok(post.length > 0);
  assert.ok(
    !/\.\.\.\s*body\.metadata/.test(post),
    "POST must not spread body.metadata directly into the created publication",
  );
  assert.ok(
    post.includes("sanitizePublicationMetadata(body.metadata)"),
    "POST must sanitize client metadata before persisting it",
  );
});

check("publication PUT reuses the shared metadata sanitizer", () => {
  const put = handlerSource(routeSource("app/api/publications/[id]/route.ts"), "PUT");
  assert.ok(put.includes("sanitizePublicationMetadata("));
  assert.ok(
    !put.includes("const SERVER_METADATA_KEYS"),
    "PUT should use the shared SERVER_METADATA_KEYS, not a local copy",
  );
});

/* ------------------------------------------------------------------ */
/* 3. Metadata pinning                                                */
/* ------------------------------------------------------------------ */

check("server-owned metadata key list covers proof/reconciliation fields", () => {
  for (const key of [
    "verified",
    "permalink",
    "externalPostUrn",
    "externalPostId",
    "needsReconciliation",
    "reconciledAt",
    "reconcileStartedAt",
    "lastErrorCode",
    "operationId",
  ]) {
    assert.ok(
      (SERVER_METADATA_KEYS as readonly string[]).includes(key),
      `SERVER_METADATA_KEYS must include ${key}`,
    );
  }
});

check("create strips server-owned metadata but keeps client metadata", () => {
  const sanitized = sanitizePublicationMetadata({
    title: "Launch note",
    mediaUrl: "https://cdn.example.com/a.png",
    customEditedText: "Final copy.",
    verified: true,
    permalink: "https://evil.example.com/post",
    externalPostUrn: "urn:li:share:1",
    externalPostId: "1",
    needsReconciliation: true,
    lastErrorCode: "FORGED",
    reconcileStartedAt: "2026-01-01T00:00:00.000Z",
    reconciledAt: "2026-01-01T00:00:00.000Z",
  });
  assert.deepEqual(sanitized, {
    title: "Launch note",
    mediaUrl: "https://cdn.example.com/a.png",
    customEditedText: "Final copy.",
  });
  for (const key of SERVER_METADATA_KEYS) {
    assert.ok(!(key in sanitized), `${key} must be stripped on create`);
  }
});

check("update pins stored server-owned values and keeps client edits", () => {
  const sanitized = sanitizePublicationMetadata(
    {
      customEditedText: "Edited copy.",
      verified: false,
      permalink: "https://evil.example.com/post",
      operationId: "forged-operation",
      lastErrorCode: "FORGED",
    },
    {
      verified: true,
      permalink: "https://www.linkedin.com/feed/update/urn:li:share:1",
      operationId: "op-real",
    },
  );
  assert.equal(sanitized.customEditedText, "Edited copy.");
  assert.equal(sanitized.verified, true);
  assert.equal(
    sanitized.permalink,
    "https://www.linkedin.com/feed/update/urn:li:share:1",
  );
  assert.equal(sanitized.operationId, "op-real");
  assert.ok(
    !("lastErrorCode" in sanitized),
    "server keys absent from stored metadata are dropped, not accepted",
  );
});

check("server-owned keys absent from stored metadata are removed", () => {
  assert.deepEqual(
    sanitizePublicationMetadata(
      { needsReconciliation: true, title: "Keep me" },
      {},
    ),
    { title: "Keep me" },
  );
  assert.deepEqual(sanitizePublicationMetadata({ verified: true }), {});
});

check("non-object metadata degrades to an empty object", () => {
  assert.deepEqual(sanitizePublicationMetadata(undefined), {});
  assert.deepEqual(sanitizePublicationMetadata(null), {});
  assert.deepEqual(sanitizePublicationMetadata("not-an-object"), {});
  assert.deepEqual(sanitizePublicationMetadata(["verified"]), {});
});

check("sanitizer does not mutate its inputs", () => {
  const incoming = { title: "Original", verified: true };
  const stored = { verified: true };
  sanitizePublicationMetadata(incoming, stored);
  assert.deepEqual(incoming, { title: "Original", verified: true });
  assert.deepEqual(stored, { verified: true });
});

console.log(`\n${checks} checks passed.`);
