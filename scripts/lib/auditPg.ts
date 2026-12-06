import "./auditEnv";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Client } = require("pg");
import { SupabaseBackend } from "@/lib/db/supabaseBackend";
import { encryptUserLLMApiKey } from "@/lib/security/userLlmCredentials";
import { encryptSecret } from "@/lib/security/encryption";
import type { StorageBackend } from "@/lib/db/backend";

/**
 * Shared bootstrap for the PostgreSQL-backed reliability audit tests.
 * Everything runs against the disposable local database (see auditEnv.ts).
 */
export const admin = createClient(process.env.AUDIT_REST_URL!, process.env.AUDIT_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
export const store: StorageBackend = new SupabaseBackend(admin);

// Production helpers (isDuplicateTopic, saveDiscoveredTopic, checkPublishingCadence)
// call ensureStore() instead of receiving the store. Pin the process-wide store
// to the same disposable backend so no production module can reach another DB.
(globalThis as Record<string, unknown>).__sociqDbBackend = store;

export const pg = new Client({ connectionString: process.env.AUDIT_PG_URL });
let pgConnected = false;
export async function connectPg(): Promise<void> {
  if (!pgConnected) {
    await pg.connect();
    pgConnected = true;
  }
  await store.init();
}
export async function closePg(): Promise<void> {
  if (pgConnected) await pg.end();
  pgConnected = false;
}
export async function sql<T = Record<string, unknown>>(q: string, params: unknown[] = []): Promise<T[]> {
  const r = await pg.query(q, params);
  return r.rows as T[];
}

/**
 * Raw Node http(s) sockets bypass the mocked fetch (rss-parser uses them for the
 * RSS feeds). Treat them as an external provider outage: throw for anything that
 * is not localhost and record the attempt so tests can report it.
 */
export const blockedRawRequests: string[] = [];
export function blockRawNetwork(): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const http = require("node:http");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const https = require("node:https");
  for (const mod of [http, https]) {
    for (const fn of ["request", "get"] as const) {
      const orig = mod[fn];
      mod[fn] = (...args: unknown[]) => {
        const a = args[0] as { hostname?: string; host?: string; href?: string } | string | URL;
        let host = "";
        if (typeof a === "string") host = new URL(a).hostname;
        else if (a instanceof URL) host = a.hostname;
        else host = (a?.hostname ?? a?.host ?? "").toString();
        if (host === "127.0.0.1" || host === "localhost") return orig.apply(mod, args);
        blockedRawRequests.push(host || "unknown-host");
        throw Object.assign(new Error(`BLOCKED raw ${fn} to ${host || "unknown-host"} (mock provider outage)`), { code: "ECONNREFUSED" });
      };
    }
  }
}

/** The audit DB is disposable: drop shared trending batches so runs never see each other's cache. */
export async function resetSharedCaches(): Promise<void> {
  await sql(`delete from public.trending_batches`);
}

/**
 * Remove every tenant left behind by earlier runs (E2E_KEEP=1, crashes). The
 * schedulers under test iterate over ALL workspaces, so stale ones would be processed too.
 */
export async function purgeAuditTenants(): Promise<void> {
  await sql(`delete from public.workspaces`);
  await sql(`delete from auth.users where email like '%@audit.local'`);
  await sql(`delete from public.trending_batches`);
}

export interface Tenant {
  userId: string;
  workspaceId: string;
  email: string;
}

/**
 * Creates a user the way a real signup does: a row in auth.users. The
 * on_auth_user_created trigger (migration 0003) provisions the profile, the
 * default workspace, the owner membership and the agent_state row.
 */
export async function createTenant(label: string): Promise<Tenant> {
  const userId = randomUUID();
  const email = `${label}-${userId.slice(0, 8)}@audit.local`;
  await sql(
    `insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at, email_confirmed_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3::jsonb, '{}'::jsonb, now(), now(), now())`,
    [userId, email, JSON.stringify({ name: label })],
  );
  const rows = await sql<{ id: string }>(`select id from public.workspaces where owner_id = $1 order by created_at limit 1`, [userId]);
  if (!rows[0]) throw new Error(`Provisioning trigger did not create a workspace for ${label}`);
  return { userId, workspaceId: rows[0].id, email };
}

export async function saveLLMCredential(t: Tenant, provider: "groq" | "gemini", apiKey: string): Promise<void> {
  const { error } = await admin.from("user_llm_credentials").upsert(
    {
      user_id: t.userId,
      workspace_id: t.workspaceId,
      provider,
      encrypted_api_key: encryptUserLLMApiKey(apiKey),
    },
    { onConflict: "user_id,workspace_id,provider" },
  );
  if (error) throw new Error(`saveLLMCredential failed: ${error.message}`);
}

export async function connectLinkedIn(t: Tenant, tag: string): Promise<{ _id: string }> {
  const acc = await store.createSocialAccount(t.workspaceId, {
    workspaceId: t.workspaceId,
    platform: "linkedin",
    accountId: `li_${tag}`,
    accountName: `LI ${tag}`,
    displayName: `LI ${tag}`,
    accountHandle: `li_${tag}`,
    status: "connected",
    isActive: true,
    scopes: ["w_member_social"],
    publishingSupported: true,
    encryptedAccessToken: encryptSecret(`tok-${tag}`),
    tokenExpiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
    metadata: { authorUrn: `urn:li:person:${tag}` },
  } as never);
  return { _id: acc._id! };
}

/** idea -> content -> variant: the minimum a publication row needs. */
export async function createVariantFixture(
  t: Tenant,
  text: string,
  extra: { metadata?: Record<string, unknown>; occurrenceId?: string; title?: string } = {},
): Promise<{ ideaId: string; contentId: string; variantId: string }> {
  const title = extra.title ?? text.slice(0, 40);
  const idea = await store.createContentIdea(t.workspaceId, { workspaceId: t.workspaceId, title, sourceType: "autopilot" } as never);
  const content = await store.createContent(t.workspaceId, {
    workspaceId: t.workspaceId, ideaId: idea._id!, title, canonicalText: text, status: "ready",
    occurrenceId: extra.occurrenceId, metadata: extra.metadata ?? {},
  } as never);
  const variant = await store.createContentVariant(t.workspaceId, {
    workspaceId: t.workspaceId, contentId: content._id!, platform: "linkedin", format: "linkedin_post",
    title, text, characterCount: text.length, metadata: extra.metadata ?? {},
  } as never);
  return { ideaId: idea._id!, contentId: content._id!, variantId: variant._id! };
}

export async function cleanupTenants(tenants: Tenant[]): Promise<void> {
  for (const t of tenants) {
    await sql(`delete from public.workspaces where id = $1`, [t.workspaceId]).catch(() => undefined);
    await sql(`delete from auth.users where id = $1`, [t.userId]).catch(() => undefined);
  }
}

/* -------------------------------- assertions -------------------------------- */
let passed = 0;
let failed = 0;
export async function check(name: string, fn: () => Promise<void> | void): Promise<boolean> {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
    return true;
  } catch (err) {
    failed++;
    const msg = (err as Error).message; console.log(`  FAIL  ${name}\n        ${(msg.length > 1500 ? msg.slice(0, 1500) + " …[truncated]" : msg).split("\n").join("\n        ")}`);
    return false;
  }
}
export function summary(): { passed: number; failed: number } {
  return { passed, failed };
}
