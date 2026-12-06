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
