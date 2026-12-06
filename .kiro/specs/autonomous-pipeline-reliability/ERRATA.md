# ERRATA — validated against production code at HEAD e2f6269 + Phase-2 fixes

The specification's defect hypotheses were validated item-by-item against the
actual implementation (see final Phase-2 report). Corrections to the spec:

1. **Migration numbers 0033–0036 in tasks.md collide with real migrations.**
   Real 0033 = claim-by-publication filter; real 0034 = publish-now dispatch.
   The only new migration from Phase 2 is `0035_topic_dedupe_unique.sql`.
   Spec proposals for consent (0033), RLS-audit (0035) and advisory-lock
   (0036) migrations must NOT be applied.
2. **Consent (2.14) already exists** as `publishing_consent` +
   `auto_publish_enabled` booleans (migration 0022), gated at prep sweep,
   autopilot bridge, and dispatcher re-check. No timestamp/version columns
   are needed; adding a gate without backfill would lock out existing users.
3. **No `validateOAuthToken`** — token resolution happens in
   `lib/social/linkedin/tokens.ts` before any POST; auth failures are
   terminal. Do not add duplicate pre-flight refresh logic.
4. **No `triggerStuckJobRecovery` / `reconcileJobsWithSchedule` /
   `acquireSchedulerLock` / `grantAutomationConsent` / `detectMissedSlots`.**
   Equivalents: unique indexes + atomic claim RPC, `sync_publishing_schedule_slots`
   RPC (0031), prep/midnight sweeps, recovery sweep in dispatcher.
   Dead-lettered jobs are intentionally NOT resurrected on credential save;
   fresh cycles supersede them (settings PUT clears the durable blocker).
5. **Job status `cancelled` does not exist** in the enum — use `dead_letter`.
6. **RLS model is `auth.uid()` + membership helpers**, not JWT workspace
   claims. Spec 0035 policies would break the system if applied.
7. **Topic dedupe (2.12) was the one confirmed P2 in this category**, fixed
   via migration 0035 (`(workspace_id, url_hash)` unique) + idempotent
   `23505` reuse in `SupabaseBackend.saveTopic`. `title_hash` uniqueness was
   deliberately rejected (distinct URL stories can share a normalized title).
   Ideas/occurrences/publications were already atomic (0026/0028/0029).

Confirmed-open defects actually fixed in Phase 2 (not hypothethical):
- Midnight sweep treated wrapper `status:"failed"` as success → burned a
  local discovery date; non-terminal failures stranded jobs `queued` forever
  instead of dead-lettering at max attempts; thrown AI_PROVIDER_REQUIRED
  never set the blocked flag. (`lib/trending/service.ts`,
  `lib/automation/runAutonomousCycle.ts`)
- `executeAutonomousCycleForWorkspace` success:false path never set
  `aiProviderBlocked`. (same wrapper fix)
- Credential DELETE of the last key never raised the blocker.
  (`app/api/settings/llm-credentials/route.ts`)
- GET/POST credential-status used the user-JWT client on a table that
  migration 0024 intentionally made service-role-only → 403 → 500.
  Now service client after server-side authorization. (same route)
- Shared-batch evidence merge keyed on `providerId` hid HN activity and
  blocked single-source qualification. (`lib/agent/pipeline.ts` mergeEvidence)
- Preparation sweep reserved occurrences with the UTC date instead of the
  workspace-local date. (`lib/automation/runAutonomousCycle.ts`)

One product-policy contradiction remains open (not changed): late
publication recovery ("publish as soon as worker returns") vs the
15-minute missed-past-slot guard in the dispatcher.

## Addendum — Hermes occurrence-stranding defect (post-9749889)

Production controlled acceptance: occurrence `ea0597f0…` stayed `planned`
with no publication while its preparation job `completed`. Root cause chain,
reproduced exactly in the lifecycle E2E (Part C2):

1. `reserve_idea_for_occurrence` (0028) selected by status/score only, so the
   top-scored candidate was an old ACCEPTED topic with `trend_evidence=null`.
   (`scheduled_slot_occurrences.idea_id` FK references **topics** by design
   per 0023 — the column name is legacy; consumers resolve it as a topic.)
2. `publishTopic` generated a post but the autopilot bridge declined to
   publish (evidence not qualified) and still returned the post id.
3. The occurrence-bound branch returned unconditional success → dispatcher
   completed the job → occurrence permanently `planned`.
4. The preparation sweep also treated ANY historical job for the occurrence
   as blocking re-enqueue, so recovery was impossible.

Fixes: migration **0036** (autonomous reservations require
`trend_evidence.qualified = true`; manual/user-selected unchanged) +
MemoryStore parity; reserved branch now releases ineligible reservations
(topic untouched) and verifies a publication actually exists for the
occurrence (or is linked from the slot-occupying publication) before
reporting success — otherwise `INSUFFICIENT_EVIDENCE` /
`OCCURRENCE_PREPARATION_INCOMPLETE` retry→dead-letter; prep sweep only
active jobs block re-enqueue; bridge links occurrence→occupying
publication on `slot_already_occupied`.

Production operator note for the stranded occurrence: after deploying this
fix + applying 0036, the next preparation sweep for a future slot will
reserve the next qualified topic automatically. The historical planned
occurrence itself needs no manual repair unless its slot is still future —
if past, leave it; it will be superseded by the next slot's occurrence.
Do not hand-edit `idea_id` in production.
