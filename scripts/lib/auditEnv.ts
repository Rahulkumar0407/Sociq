/**
 * Side-effect-only module. MUST be the first import of every audit test.
 *
 * Points every production module (ensureStore, getServiceSupabaseClient,
 * loadUserLLMCredentials, ...) at the disposable LOCAL audit database started
 * by `scripts/audit-db.sh up`, and strips every real provider credential from
 * the process environment. It refuses to run against anything that is not
 * localhost + the `sociq_audit` database.
 *
 *   eval "$(scripts/audit-db.sh env)"   # exports AUDIT_REST_URL / AUDIT_SERVICE_ROLE_KEY / AUDIT_PG_URL
 *   npx tsx scripts/test-....ts
 *
 * `.env` / `.env.local` are deliberately NOT loaded (they point at the real
 * Supabase project).
 */
const REST = process.env.AUDIT_REST_URL;
const KEY = process.env.AUDIT_SERVICE_ROLE_KEY;
const PG = process.env.AUDIT_PG_URL;

function blocked(msg: string): never {
  console.error(`BLOCKED: ${msg}`);
  console.error('Run: scripts/audit-db.sh up && eval "$(scripts/audit-db.sh env)"');
  process.exit(2);
}

if (!REST || !KEY || !PG) blocked("AUDIT_REST_URL / AUDIT_SERVICE_ROLE_KEY / AUDIT_PG_URL are not set.");
const restHost = new URL(REST).hostname;
const pgUrl = new URL(PG);
if (!["127.0.0.1", "localhost"].includes(restHost)) blocked(`AUDIT_REST_URL host '${restHost}' is not local.`);
if (!["127.0.0.1", "localhost"].includes(pgUrl.hostname)) blocked(`AUDIT_PG_URL host '${pgUrl.hostname}' is not local.`);
if (pgUrl.pathname !== "/sociq_audit") blocked(`AUDIT_PG_URL database '${pgUrl.pathname}' is not sociq_audit.`);

process.env.NEXT_PUBLIC_SUPABASE_URL = REST;
process.env.SUPABASE_SERVICE_ROLE_KEY = KEY;
// NOTE: never copy the service-role key into NEXT_PUBLIC_* vars — those are
// inlined into browser bundles at build time. Server-only name above suffices.
process.env.SOCIQ_STORAGE = "supabase";
process.env.SOCIQ_ENCRYPTION_KEY = process.env.SOCIQ_ENCRYPTION_KEY || "0123456789abcdef0123456789abcdef";
process.env.EMAIL_DELIVERY_ENABLED = "false";
for (const k of [
  "BREVO_API_KEY",
  "GROQ_API_KEY",
  "GEMINI_API_KEY",
  "MISTRAL_API_KEY",
  "LINKEDIN_CLIENT_ID",
  "LINKEDIN_CLIENT_SECRET",
  "GA4_PRIVATE_KEY",
  "SECRET_KEY",
  "SUPABASE_SECRET_KEY",
]) {
  delete process.env[k];
}

export {};
