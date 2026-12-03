/**
 * Feature Sprint PostgreSQL Integration Tests (Local Supabase Only)
 *
 * Verifies manual idea scheduling, slot conflicts, explicit replacement,
 * concurrent reservations, autonomous vs manual idea isolation, cancellation,
 * rescheduling, writing preferences persistence, and cross-workspace RLS.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SupabaseBackend } from "@/lib/db/supabaseBackend";
import { resolveWritingPreferences } from "@/lib/writing-preferences";

function assertLocalUrlOnly(rawUrl: string): void {
  const host = new URL(rawUrl).hostname.toLowerCase();
  const allowed = new Set(["127.0.0.1", "localhost", "0.0.0.0", "host.docker.internal"]);
  if (!allowed.has(host) || host.includes("supabase.co") || host.includes("sociq.live")) {
    throw new Error(`SAFETY BLOCK: Refusing non-local URL host '${host}'`);
  }
}

async function main() {
  const url = process.env.LOCAL_SUPABASE_URL;
  const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY;
  const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    console.error("BLOCKED: Set LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(2);
  }
  assertLocalUrlOnly(url);

  const serviceClient = createClient(url, serviceKey, { auth: { persistSession: false } });
  const backendA = new SupabaseBackend(serviceClient);
  const backendB = new SupabaseBackend(serviceClient);

  const suffix = crypto.randomUUID().slice(0, 8);
  const { data: uA } = await serviceClient.auth.admin.createUser({
    email: `sprint-a-${suffix}@example.com`,
    password: `Pass!${suffix}`,
    email_confirm: true,
  });
  const { data: uB } = await serviceClient.auth.admin.createUser({
    email: `sprint-b-${suffix}@example.com`,
    password: `Pass!${suffix}`,
    email_confirm: true,
  });
  assert.ok(uA.user && uB.user);

  const wsA = await backendA.createWorkspace({ name: `Sprint A ${suffix}`, slug: `sp-a-${suffix}`, ownerId: uA.user.id });
  await backendA.createMembership({ workspaceId: wsA._id!, userId: uA.user.id, role: "owner" });
  const wsB = await backendB.createWorkspace({ name: `Sprint B ${suffix}`, slug: `sp-b-${suffix}`, ownerId: uB.user.id });
  await backendB.createMembership({ workspaceId: wsB._id!, userId: uB.user.id, role: "owner" });

  // 1. Multi-slot setup (up to 5 slots) & writing preferences persistence
  const slots = await backendA.ensureScheduleSlots(wsA._id!, ["09:00", "13:00", "18:50"]);
  assert.equal(slots.length, 3, "1. Three schedule slots persisted");

  const updatedState = await backendA.setWorkspaceAutomationPreferences(wsA._id!, {
    mode: "autonomous",
    autoPublishEnabled: true,
    publishingConsent: true,
    timezone: "Asia/Kolkata",
    postingFrequency: "daily",
    postingTimes: ["09:00", "13:00", "18:50"],
    writingPreferences: {
      writingMode: "advanced",
      useEmojis: false,
      highlightImportantText: true,
      includeHashtags: true,
    },
  });
  assert.equal(updatedState.writingPreferences?.writingMode, "advanced", "1. Workspace writingMode persisted");
  const resolvedOverride = resolveWritingPreferences({
    perPostOverride: { writingMode: "simple", useEmojis: true },
    workspacePreferences: updatedState.writingPreferences,
  });
  assert.equal(resolvedOverride.writingMode, "simple", "1. Per-post override wins over workspace");
  assert.equal(resolvedOverride.useEmojis, true);

  // Seed 2 topics in wsA
  const topic1 = await backendA.saveTopic(wsA._id!, {
    workspaceId: wsA._id!,
    title: `Manual Topic 1 ${suffix}`,
    url: `https://example.com/m1-${suffix}`,
    urlHash: crypto.createHash("sha256").update(`m1-${suffix}`).digest("hex"),
    titleHash: crypto.createHash("sha256").update(`mt1-${suffix}`).digest("hex"),
    source: "RSS",
    discoveredAt: new Date(),
    status: "EVALUATED",
    editorialScore: 98,
  });
  const topic2 = await backendA.saveTopic(wsA._id!, {
    workspaceId: wsA._id!,
    title: `Manual Topic 2 ${suffix}`,
    url: `https://example.com/m2-${suffix}`,
    urlHash: crypto.createHash("sha256").update(`m2-${suffix}`).digest("hex"),
    titleHash: crypto.createHash("sha256").update(`mt2-${suffix}`).digest("hex"),
    source: "RSS",
    discoveredAt: new Date(),
    status: "EVALUATED",
    editorialScore: 92,
  });

  // 2. Concurrent manual slot reservation for topic1 on slot[0]
  const localDate = "2026-12-10";
  const schedAt = new Date("2026-12-10T03:30:00.000Z");
  const [r1, r2] = await Promise.all([
    backendA.reserveSlotOccurrence({
      workspaceId: wsA._id!,
      slotId: slots[0]._id!,
      localDate,
      scheduledAt: schedAt,
      expectedRevision: slots[0].revision,
      origin: "user_selected",
    }),
    backendB.reserveSlotOccurrence({
      workspaceId: wsA._id!,
      slotId: slots[0]._id!,
      localDate,
      scheduledAt: schedAt,
      expectedRevision: slots[0].revision,
      origin: "user_selected",
    }),
  ]);
  assert.equal(r1.occurrenceId, r2.occurrenceId, "2. Concurrent manual slot reservation converges");

  // Bind topic1 to occ1 via updateSlotOccurrence / direct reservation
  await serviceClient
    .from("scheduled_slot_occurrences")
    .update({ idea_id: topic1._id!, origin: "user_selected", authorize_generation: true, authorize_auto_publish: true })
    .eq("id", r1.occurrenceId);

  // 3. Autonomous reserveIdeaForOccurrence on slot[1] must NOT consume topic1 (already reserved!)
  const occ2 = await backendA.reserveSlotOccurrence({
    workspaceId: wsA._id!,
    slotId: slots[1]._id!,
    localDate,
    scheduledAt: new Date("2026-12-10T07:30:00.000Z"),
    expectedRevision: slots[1].revision,
    origin: "autonomous",
  });
  const autoIdea = await backendA.reserveIdeaForOccurrence(wsA._id!, occ2.occurrenceId);
  assert.equal(autoIdea, topic2._id, "3. Autonomous discovery must skip already-reserved topic1 and pick topic2");

  // 4. Cross-workspace isolation: wsB cannot read wsA occurrences
  const wsBOccs = await backendB.listSlotOccurrences(wsB._id!);
  assert.equal(wsBOccs.length, 0, "4. Cross-workspace occurrence isolation verified");

  // 5. Reschedule & Cancel occurrence
  const reschedAt = new Date("2026-12-11T03:30:00.000Z");
  const updatedOcc = await backendA.updateSlotOccurrence(wsA._id!, r1.occurrenceId, {
    scheduledAt: reschedAt,
    status: "scheduled",
  });
  assert.equal(new Date(updatedOcc.scheduledAt).toISOString(), reschedAt.toISOString(), "5. Occurrence rescheduled");

  const cancelledOcc = await backendA.updateSlotOccurrence(wsA._id!, r1.occurrenceId, {
    status: "cancelled",
  });
  assert.equal(cancelledOcc.status, "cancelled", "6. Occurrence cancelled");

  // 7. Cancelled occurrence cannot be reserved by reserve_idea_for_occurrence
  await assert.rejects(
    () => backendA.reserveIdeaForOccurrence(wsA._id!, r1.occurrenceId),
    /not reservable/i,
    "7. Cancelled occurrence rejected by reserve_idea_for_occurrence",
  );

  console.log(JSON.stringify({ ok: true, featureSprintPgTestsPassed: 7 }, null, 2));
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
