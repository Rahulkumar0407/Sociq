/**
 * Every existing email event through the REAL BrevoProvider with a mocked
 * Brevo HTTP API (fetch capture). Verifies outgoing payload shape, disabled
 * gate, provider-failure handling (never throws), duplicate suppression, and
 * ledger retry recovery. No real network, no real emails.
 *
 *   npx tsx scripts/test-email-brevo-payload.ts
 */
import assert from "node:assert/strict";
import { MemoryBackend } from "@/lib/db/memoryStore";
import { EmailNotificationService } from "@/lib/email/service";
import { BrevoProvider } from "@/lib/email/providers/brevo";

process.env.EMAIL_DELIVERY_ENABLED = "true";
delete process.env.NEXT_PUBLIC_APP_URL;
delete process.env.APP_URL;

const RealFetch = globalThis.fetch;
let fetchMode: "ok" | "401" | "500" | "throw" = "ok";
const captured: Array<{ url: string; headers: Record<string, string>; body: any }> = [];
globalThis.fetch = (async (url: any, init?: any) => {
  const u = String(url);
  if (!u.includes("api.brevo.com")) throw new Error(`unexpected fetch ${u}`);
  captured.push({ url: u, headers: (init?.headers ?? {}) as Record<string, string>, body: JSON.parse(String(init?.body ?? "{}")) });
  if (fetchMode === "throw") throw new Error("network down");
  if (fetchMode === "401") return new Response(JSON.stringify({ message: "bad key for x@example.com" }), { status: 401 });
  if (fetchMode === "500") return new Response("oops", { status: 500 });
  return new Response(JSON.stringify({ messageId: "<brevo-mock-1@smtp>" }), { status: 201, headers: { "content-type": "application/json" } });
}) as typeof fetch;

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra = "") {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.error(`  ✗ FAIL: ${name} ${extra}`); }
}

async function main() {
  const store = new MemoryBackend();
  await store.init();
  const ownerId = "user-brevo-1";
  await store.createUser({ _id: ownerId, email: "owner@acme.example", name: "Acme Owner" });
  const ws = await store.createWorkspace({ name: "Acme WS", slug: "acme-brevo", ownerId });
  const workspaceId = ws._id!;
  await store.createMembership({ userId: ownerId, workspaceId, role: "owner" });

  const svc = new EmailNotificationService(
    new BrevoProvider({ apiKey: "xkeysib-test-key", fromEmail: "notifications@sociq.live", fromName: "SOCIQ", replyTo: "support@sociq.live" }),
  );

  const base = { workspaceId, platform: "LinkedIn" };
  const events: Array<{ event: any; payload: any; key: string }> = [
    { event: "account_created", payload: { userId: ownerId, email: "owner@acme.example", name: "Acme Owner", workspaceName: "Acme WS", workspaceId }, key: `email_welcome_${ownerId}` },
    { event: "post_scheduled", payload: { ...base, publicationId: "pub-ev-sched", scheduledAt: "2027-03-23T09:00:00.000Z", contentPreview: "Hello world" }, key: "email_scheduled_pub-ev-sched" },
    { event: "post_published_scheduled", payload: { ...base, publicationId: "pub-ev-schedpub", publishedAt: "2027-03-23T09:00:00.000Z", permalink: "https://www.linkedin.com/feed/update/urn:li:share:1", contentPreview: "Hello world" }, key: "email_published_scheduled_pub-ev-schedpub" },
    { event: "post_published_autonomous", payload: { ...base, publicationId: "pub-ev-auto", publishedAt: "2027-03-23T09:00:00.000Z", permalink: "https://www.linkedin.com/feed/update/urn:li:share:2", externalPostId: "urn:li:share:2", contentPreview: "Hello world" }, key: "email_published_autonomous_pub-ev-auto" },
    { event: "post_published", payload: { ...base, publicationId: "pub-ev-pub", publishedAt: "2027-03-23T09:00:00.000Z", permalink: "https://www.linkedin.com/feed/update/urn:li:share:3", externalPostId: "urn:li:share:3", contentPreview: "Hello world" }, key: "email_published_pub-ev-pub" },
    { event: "post_failed", payload: { ...base, publicationId: "pub-ev-fail", reason: "provider down", nextStep: "Retry later" }, key: "email_failed_pub-ev-fail" },
    { event: "post_cancelled", payload: { ...base, publicationId: "pub-ev-cancel", reason: "Cancelled by user" }, key: "email_cancelled_pub-ev-cancel" },
  ];

  for (const { event, payload, key } of events) {
    const before = captured.length;
    const res = await svc.sendNotification(event, payload, { store });
    check(`${event}: sent via Brevo`, res.status === "sent" && res.success === true, JSON.stringify(res));
    check(`${event}: exactly one Brevo HTTP call`, captured.length === before + 1);
    const call = captured[captured.length - 1];
    check(`${event}: POST smtp/email + api-key header`, call.url === "https://api.brevo.com/v3/smtp/email" && call.headers["api-key"] === "xkeysib-test-key");
    check(`${event}: sender/to/replyTo resolved`, call.body.sender?.email === "notifications@sociq.live" && call.body.sender?.name === "SOCIQ" && call.body.to?.[0]?.email === "owner@acme.example" && call.body.replyTo?.email === "support@sociq.live", JSON.stringify(call.body).slice(0, 220));
    check(`${event}: subject/html/text rendered`, typeof call.body.subject === "string" && call.body.subject.length > 0 && typeof call.body.htmlContent === "string" && call.body.htmlContent.length > 20 && typeof call.body.textContent === "string" && call.body.textContent.length > 20);
    check(`${event}: idempotency header`, call.body.headers?.["X-Idempotency-Key"] === key, JSON.stringify(call.body.headers));
  }

  // Occurrence-keyed schedule (Discover/calendar flows have no publication yet)
  {
    const before = captured.length;
    const occPayload: any = { occurrenceId: "occ-ev-1", workspaceId, platform: "LinkedIn", scheduledAt: "2027-03-24T09:00:00.000Z", contentPreview: "Idea title" };
    const r1 = await svc.sendNotification("post_scheduled", occPayload, { store });
    check("occurrence-keyed post_scheduled sends", r1.status === "sent" && captured.length === before + 1, JSON.stringify(r1));
    check("occurrence key includes instant", captured[captured.length - 1].body.headers?.["X-Idempotency-Key"] === "email_scheduled_occ-ev-1_2027-03-24T09:00:00.000Z", JSON.stringify(captured[captured.length - 1].body.headers));
    const r2 = await svc.sendNotification("post_scheduled", occPayload, { store });
    check("occurrence duplicate suppressed", r2.status === "skipped_duplicate" && captured.length === before + 1);
    // Reschedule of an existing publication: new instant -> new key -> sends again
    const r3 = await svc.sendNotification("post_scheduled", { ...base, publicationId: "pub-ev-sched", occurrenceId: "occ-ev-9", scheduledAt: "2027-03-25T09:00:00.000Z", contentPreview: "moved" } as any, { store });
    check("reschedule (new instant) sends once more", r3.status === "sent", JSON.stringify(r3));
    check("reschedule key includes publication+instant", captured[captured.length - 1].body.headers?.["X-Idempotency-Key"] === "email_scheduled_pub-ev-sched_2027-03-25T09:00:00.000Z", JSON.stringify(captured[captured.length - 1].body.headers));
  }

  // Duplicate suppression (durable ledger + in-process)
  const dupBefore = captured.length;
  const dup = await svc.sendNotification("account_created", events[0].payload, { store });
  check("duplicate welcome suppressed without second Brevo call", dup.status === "skipped_duplicate" && captured.length === dupBefore, JSON.stringify(dup));

  // Disabled gate: no fetch, no claim consumed (re-enable then same event sends)
  process.env.EMAIL_DELIVERY_ENABLED = "false";
  const disabledBefore = captured.length;
  const disabled = await svc.sendNotification("post_failed", { ...base, publicationId: "pub-ev-disabled", reason: "x" }, { store });
  check("disabled: skipped_disabled, zero Brevo calls", disabled.status === "skipped_disabled" && captured.length === disabledBefore, JSON.stringify(disabled));
  process.env.EMAIL_DELIVERY_ENABLED = "true";
  const afterEnable = await svc.sendNotification("post_failed", { ...base, publicationId: "pub-ev-disabled", reason: "x" }, { store });
  check("re-enabled: same event now sends", afterEnable.status === "sent" && captured.length === disabledBefore + 1, JSON.stringify(afterEnable));

  // Provider failure: never throws; sanitized error; ledger retry recovers
  fetchMode = "401";
  let failRes: any = null;
  let threw = false;
  try {
    failRes = await svc.sendNotification("post_failed", { ...base, publicationId: "pub-ev-401", reason: "x" }, { store });
  } catch { threw = true; }
  check("provider 401: no throw, failed result, sanitized error", !threw && failRes?.status === "failed" && !String(failRes?.error ?? "").includes("x@example.com") && !String(failRes?.error ?? "").includes("xkeysib"), JSON.stringify(failRes));
  fetchMode = "ok";
  const retry = await svc.retryDueEmailDeliveries(store, { now: new Date(Date.now() + 10 * 60000), limit: 10 });
  check("retry sweep recovers failed delivery", retry.sent >= 1, JSON.stringify(retry));

  fetchMode = "throw";
  let netRes: any = null;
  let netThrew = false;
  try {
    netRes = await svc.sendNotification("post_cancelled", { ...base, publicationId: "pub-ev-net", reason: "x" }, { store });
  } catch { netThrew = true; }
  check("network throw: contained as failed result", !netThrew && netRes?.status === "failed", JSON.stringify(netRes));
  fetchMode = "ok";

  console.log(`\nBREVO PAYLOAD RESULT: ${passed} passed, ${failed} failed`);
  globalThis.fetch = RealFetch;
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error("FATAL", e); globalThis.fetch = RealFetch; process.exit(1); });
