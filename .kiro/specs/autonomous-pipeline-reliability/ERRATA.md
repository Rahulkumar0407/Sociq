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

Fixes: migration **0036** (autonomous reservations require qualified
evidence — restored byte-exact; expiry-at-slot half moved to **0037**,
which fails closed on missing/malformed evidenceExpiresAt via a
guarded-cast helper; user_selected/manual unchanged) + MemoryStore parity; reserved branch now releases ineligible reservations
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

## Addendum 2 — Empty qualified discovery inventory (post-e585796)

Designated workspace: 103 topics, 0 qualified. Confirmed defects fixed:

1. **Stamp lockout:** unavailable/stale/building batch cycles returned
   `success:true` and both orchestrators stamped `lastDiscoveryAt`,
   burning that local date with zero candidates considered. Pipeline now
   returns `batchState`; pipeline + both orchestrators stamp only on
   fresh/direct batches; previous-date batch reuse is labelled `stale`.
2. **HN popularity ordering:** `assessTrendCandidate` read only
   `freshEvidence[0].activity`; now searches all fresh evidence for a
   qualifying HN points record. Batch primary selection now ranks by
   evidence signal first (HN no longer always loses to RSS/arXiv).
3. **RSS double-count:** pipeline rebuild invented bare `RSS` key distinct
   from shared `RSS:<publisher>` — same item counted as corroboration.
   Independence keys now normalize RSS publisher keys case-insensitively.
   Freshness map keyed by `sourceKey|url` (was raw URL, cross-source
   overwrite). Relevance now searches all group members' text (matcher
   semantics/thresholds unchanged — plural forms like `LLMs` vs `LLM`
   remain strict by design; prefer singular interest keywords).
4. **No reassessment:** REJECTED topics were hash-duplicate-blocked
   forever. A REJECTED topic whose fresh assessment is qualified is now
   revived (evidence + snippet refreshed, status DISCOVERED) and falls
   through to the judge in the same cycle. DISMISSED never revives.
5. **Prep churn:** dead-lettered occurrences re-enqueued fresh jobs every
   sweep/day. Prep sweep now skips enqueue when no qualified, unreserved,
   evidence-valid-at-slot topic exists (recovery automatic when discovery
   replenishes). Reservation (RPC 0036 qualified-evidence + 0037 fail-closed
   evidenceExpiresAt > scheduled_at, with memory parity) also requires
   `evidenceExpiresAt > scheduled_at`, preventing TREND_EVIDENCE_STALE
   terminal failures from FIFO-oldest picks expiring before late slots.

### Operator procedure — force discovery refresh for ONE workspace

Preconditions: workspace autonomous + publishing consent + valid AI
credential saved (Settings). Then exactly one call (bypasses due-date and
daily-discovery gates, creates no job):

```
POST https://www.sociq.live/api/agent/run?workspaceId=<uuid>
Authorization: Bearer <CRON_SECRET>   (or header x-cron-secret)
```

Observe the response `batchState`: `fresh` = discovery consumed today's
batch (rejected topics with refreshed qualified evidence are revived
automatically in the same cycle); `stale`/`unavailable`/`building` = no
stamp taken, simply re-run the same call after the shared batch builds
(usually minutes) — do not touch other workspaces/endpoints. Do NOT use
`/api/cron/trending` as a scoped refresh: it has no workspace parameter
and cycles all due workspaces by default (`?workspaces=0` = batch-only).

## Addendum 3 — Published occurrence status synchronization (post-903c6bb)

Production: publication `46c73cf4…` reached `api_published` (external
`urn:li:share:7536419112579801088`, attempt 1, job completed) while its
occurrence `7e395a38…` stayed `scheduled` despite correct forward+reverse
links. Root cause: the successful-publish path (and the reconciliation
finalizer) updated the publication and activity but never wrote
`scheduled_slot_occurrences.status`.

Fix (`lib/automation/dispatcher.ts`): `syncPublishedOccurrence` resolves the
occurrence from both link directions inside the caller's workspace scope and
advances planned/preparing/scheduled/publishing/awaiting_approval/
needs_reconciliation/needs_attention → `published` (binding
`publication_id` if unset). Already-published is a no-op; cancelled/
skipped/missed/failed occurrences are never resurrected; an occurrence bound
to a different publication is never stolen. It runs after the durable
`api_published` CAS (status + claim-token fenced) on fresh success, in
`finalizeReconciledPublication`, and on every already-confirmed pass
(top-of-handler before the missed-deadline guard, fresh reload, and
pre-dispatch reload) — so legacy stranded occurrences heal on the next job
pass with NO second provider call.

Why E2E missed it: the lifecycle suite asserted publication statuses,
occurrence existence/listing and link integrity, but never asserted
`occurrence.status == "published"` for api_published publications. A global
sync assertion was added; durable regression
`scripts/test-publish-occurrence-sync-pg.ts` reproduces the exact incident
through the actual `/api/cron/publish` route (phase 1 fresh publish →
published; phase 2 reset occurrence to `scheduled` + fresh job → healed,
still exactly one external call).

Operator recovery for the affected production occurrence: deploy the fix,
then either enqueue/invoke the publish job for publication `46c73cf4…` once
(already-confirmed path heals it with no LinkedIn call) or run the guarded
transactional SQL in the release report (locks both rows, asserts workspace,
both links, `api_published`, exact external ID and attempt_count=1, and a
syncable occurrence status; aborts without writing on any mismatch).

## Addendum 4 — LinkedIn serialization + AI editorial quality (post-c514fb6)

Part A root cause: `formatLinkedInLittleText` emitted the malformed
one-pipe hashtag template `{hashtag|\#Tag}`. Official Little Text grammar
requires two pipes — `{hashtag|\#|Tag}` (sign segment, then Text segment).
LinkedIn did not recognize the malformed template, rendered it literally,
and fell back to raw commentary (so correctly single-escaped `\(` also
showed literal backslashes). Stored canonical content was always clean.
Fix at the platform boundary only (`lib/publishing/linkedinLittleText.ts`):
emit `{hashtag|\#|Tag}`; recognize correct + legacy malformed forms as
protected tokens and normalize legacy input to the correct form exactly
once (idempotent; preview round-trips canonical; URLs/mentions untouched;
hashes over canonical text unchanged). Existing tests that encoded the
malformed form were corrected.

Part B (no lifecycle changes): writer/shared/Studio prompts now require a
specific informative opening (clichés incl. “flips the script” banned),
one central insight, short paragraphs, internally consistent numbers,
no unsupported superlatives, visible source attribution (bare original
URL or named source), and 2–4 hashtags on their own final line when
enabled. Deterministic validation tightened accordingly
(`lib/agent/text.ts` cliché hooks + hashtag placement in `detectAiSlop`,
`lib/agent/validator.ts` >4 cap, `lib/content/qualityGate.ts`
generic-opener additions, dense-paragraph, hashtag-placement (high),
hashtag-count, missing-source-attribution via new `GateInput.sourceUrl`
wired in `publishTopic`). Thresholds/evidence gates unchanged — only
placement/consistency strengthened.

Duplicate safeguard: a topic published via the discovery (non-occurrence)
cycle could be reserved again autonomously (reservation only excluded
occurrence-linked topics). **Migration 0038** (manual apply after
0001–0037) extends autonomous reservation exclusivity to topics with a
LIVE publication (workspace-scoped publications→contents→content_ideas→
topics join); `user_selected`/manual exempt; draft/failed/cancelled/
missed do not block. Memory reservation, pipeline reserved-branch
(`DUPLICATE_TOPIC_ALREADY_PUBLISHED`, reservation released, topic
untouched) and prep-sweep guard mirror it.

Pre-existing unrelated failure (not introduced here, left per scope):
`scripts/test-linkedin-integration.ts` Test D drift — it calls
`createOAuthState(workspaceId, "linkedin", redirect…)` against the
committed `(workspaceId, userId, platform, redirectTo…)` signature.
(Resolved test-only in b09b34d; suite now passes A–O.)

## Addendum 5 — Atomic autonomous topic generation claim (post-b09b34d)

Remaining race: discovery-based generation and occurrence preparation for
the same topic targeting different slots could both pass every
pre-generation check (0038 only excludes topics with an already-committed
LIVE publication) and each publish. Reproduced deterministically on
disposable PostgreSQL with a generation barrier: 2 generate calls,
2 live publications (09:00 discovery + 11:00 occurrence).

Mechanism: short-lived token-fenced claim columns on `topics`
(`generation_claim_token/claimed_at/expires_at`) via migration **0039**
(after 0038, which is untouched; apply 0038 then 0039 before deploying
app code — mapped topics carry explicit null claim fields, so pre-0039
saves would reference missing columns). `claim_topic_for_autonomous_
generation` locks the workspace-scoped topic row FOR UPDATE, rejects
DISMISSED topics and topics with a LIVE publication (0038 join), and wins
only with no unexpired different-token claim (lease clamped 30–900s,
default 300). `verify_topic_generation_claim` renews on token match
(expired-but-unstolen renews; stolen token fenced). `release_…` clears
only on token match. All service-role-only. No transaction is held during
AI calls — the claim is column state set by short RPCs.

Pipeline: autonomous paths (discovery-accepted, QUEUED drain,
rejected-fallback, occurrence reserved branch) acquire before
`publishTopic` and release in `finally` on every exit (validation reject,
provider failure, cancellation, success). `publishTopic` fences at entry
and at the bridge commit point via verify — a stale owner whose claim was
taken over cannot create a publication. Losers: discovery skips the topic
this cycle; occurrence jobs fail `TOPIC_GENERATION_CLAIMED` (bounded
retry; retry then hits the live-publication guard). `user_selected`/
manual paths never claim, preserving authorized reuse. Crash recovery =
lease expiry takeover. MemoryStore parity included.

Regression `scripts/test-topic-generation-claim-pg.ts` (actual PG paths):
barrier race → exactly 1 generate + 1 live publication; provider failure
releases claim and retry succeeds once; expired claim recoverable, stale
holder fenced, cross-workspace claim rejected; user_selected reuse of an
already-published topic still generates.

## Addendum 6 — Final release hardening (post-13d8017)

A. Claim integrity: ordinary topic saves/updates can no longer overwrite
generation-claim fields (Supabase row builders and MemoryStore save/update
strip them; only claim RPCs write them — also removes the pre-0039
missing-column save hazard). Claim ownership is now enforced ATOMICALLY
at publication persistence: autonomous bridge creations carry
`metadata.generationClaimToken`, and migration **0040** adds a BEFORE
INSERT trigger on `publications` that resolves the topic
(workspace-scoped contents→content_ideas join) and raises unless the
stored claim token matches — closing the verify-then-insert window.
Publications without the token (manual/assisted) are untouched.

B. Timeout alignment (Worker just under app `maxDuration`):
publish 55s<60 unchanged, notifications 15s<30 unchanged,
prepare 25s→**55s** (<60 app), discovery 12s→**270s** (<300 app; overlaps
safe via atomic job claim + due gate + generation claim), trending
55s→**270s** with app route `/api/cron/trending` raised 60→**300s**
(daily cron; batch claim idempotent). QA discovery-only uses the same
270s discovery budget.

C. Operational reliability: discovery sweep no longer mints replacement
job chains — a non-credential discovery job dead-lettered today blocks
new discovery jobs for the rest of that local date (credential-terminal
AI_PROVIDER_REQUIRED dead-letters exempt so saving a valid key resumes
same-day; R2 regression guards this). `completeAutomationJob` (both
backends) clears `last_error`/`failed_at` so completed jobs never
resurface stale errors. Reserved REJECTED topics (validation failures)
release their reservation with `TOPIC_REJECTED` instead of regenerating
on every retry. Provider quota/required failures remain bounded
(terminal flag for AI_PROVIDER_REQUIRED; backoff→dead-letter otherwise).

Remaining migrations for production, in order: 0038 (topic exclusivity),
0039 (generation claim), 0040 (publication claim fence). Apply all three
to production (after backup) BEFORE deploying this app code; deploy
Cloudflare Worker (`wrangler deploy` in infra/cloudflare-scheduler)
after the app is live. Kill switch: remove cron triggers in Cloudflare
dashboard (or set QA_DISCOVERY_ONLY=true and deploy) — publishing stops
within one minute tick; app-side controlled-workspace env remains a
second gate if set.
