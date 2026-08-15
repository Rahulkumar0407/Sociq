# SOCIQ — Existing Repository Audit & Implementation Roadmap

> Audit date: 2026-08-15
> Repo: `/home/rahul/autonomous-creator` (formerly **Byte** — "Autonomous AI Systems Engineer")
> Verdict: The autonomous **engine** (discovery → dedup → editorial judge → research → writer → validator) is real, well-built, and production-grade. The **multi-user SaaS shell** (auth, users, workspaces, personas, social connections, real publishing, scheduling, studio) does **not** exist. The current app is a single global "Byte" agent whose output is stored locally and surfaced on a polished dashboard. It is the right foundation to evolve — do **not** rebuild it.

---

## 1. EXECUTIVE SUMMARY

| Layer | State | Notes |
|-------|-------|-------|
| Frontend / design system | **FUNCTIONAL** | Soft Pearl Glass design; 2,483 LOC of polished components; Three.js visualizations. Valuable, keep it. |
| Build / types | **FUNCTIONAL** | `npx tsc --noEmit` → 0 errors (verified). `next build` succeeds (per README). |
| Discovery (HackerNews/GitHub/arXiv/RSS) | **FUNCTIONAL** | Real fetchers, `Promise.allSettled` resilience, keyword filtering. Hardcoded interests. |
| Deduplication | **FUNCTIONAL** | SHA-256 URL/title hash + Jaccard title similarity, 7-day recency window. |
| Editorial judgment | **FUNCTIONAL** | Gemini LLM + deterministic heuristic fallback; 5D rubric; transparent reject reasons. |
| Research | **FUNCTIONAL** | Fetch source text, strip HTML, LLM synthesis + heuristic fallback. |
| Writing | **FUNCTIONAL** | LLM-generated post (JSON) + heuristic fallback "Byte voice". |
| Validation | **FUNCTIONAL** | Hype-phrase, word-count, emoji, rationale, source checks. |
| Prompt-injection safety | **PARTIAL** | `wrapUntrusted()` exists and is used in judge/research/writer. No system-instruction override possible. Good baseline, needs hardening in new flows. |
| Storage backend | **FUNCTIONAL** | `StorageBackend` interface with Mongo + JSON-file fallback. Single global namespace. |
| **Publishing to real social platforms** | **MOCKED** | `post_published` event + DB save only. **No OAuth, no API calls, no tokens.** "SocialFeed" is an internal editorial feed. |
| **Scheduling** | **SIMULATED/FRAGILE** | No job table. "Cadence" is computed from post timestamps in memory. A separate `tsx` worker loops every 30 min; serverless relies on external cron → `/api/agent/run`. No future-dated posts, no retries, no per-tenant control. |
| **Memory** | **SIMULATED** | Dedupe is the only memory. The "Semantic Memory Clusters" UI is a **procedural Three.js visual with no backing data** — pure decoration. |
| **Authentication** | **MISSING** | Only `CRON_SECRET` bearer check on `/api/agent/run`. All other `/api/*` routes are open. No users/sessions. |
| **Users / Workspaces** | **MISSING** | No concept of tenancy anywhere. |
| **Personas / Interests / Preferences** | **SIMULATED** | A single hardcoded string `"Byte"` + hardcoded keyword lists + hardcoded prompt domains. Nothing user-configurable. |
| **AI Content Studio (manual flow)** | **MISSING** | No "idea → generate → edit → preview → schedule → publish" path. Only autonomous cycle. |
| **AI image generation** | **MISSING** | Not present. |
| **Content calendar / variants** | **MISSING** | One post per topic; no platform variants; no calendar. |
| **Analytics** | **FUNCTIONAL (global)** | Counts, rejection rate, metrics. No per-workspace/per-post analytics. |
| **Notifications / Settings / Billing** | **MISSING** | No UI, no backend. |

**Critical architectural finding:** Every piece of business logic and storage operates on a **single implicit global agent** (`agentName: "Byte"`). The `StorageBackend` interface and all query functions have **no `workspaceId`/`userId` parameter**. Multi-tenancy must be introduced as the spine of P0 — retrofitting it later will be far more expensive than doing it now.

---

## 2. AUDIT CATEGORIES (per target feature)

Status legend: FUNCTIONAL · PARTIAL · MOCKED · SIMULATED · MISSING · FRAGILE

| # | Target feature | Status | Evidence |
|---|----------------|--------|----------|
| 1 | Authentication | **MISSING** | No auth lib; only `CRON_SECRET` in `app/api/agent/run/route.ts:7`. |
| 2 | Users | **MISSING** | No user entity; `lib/types/index.ts` has nothing user-related. |
| 3 | Workspaces | **MISSING** | No workspace entity or tenant scoping anywhere. |
| 4 | User personas | **SIMULATED** | Hardcoded `persona: "Byte"` (`lib/agent/pipeline.ts:64`, `writer.ts:43`, `Post.ts:43`). No config. |
| 5 | Interests | **SIMULATED** | Hardcoded `AI_KEYWORDS` (`lib/sources/hackernews.ts:5`), RSS feed list (`lib/sources/rss.ts:5`), prompt domains (`lib/llm/prompts.ts:5`). Not user-driven. |
| 6 | Connected social accounts | **MISSING** | No OAuth, no tokens, no `SocialAccount` model. `http.ts` only does unauthenticated GETs. |
| 7 | Content | **FUNCTIONAL** | `IPost` model + `MongoBackend.savePost` + `/api/feed`. Global, single-variant. |
| 8 | AI Content Studio | **MISSING** | No manual-idea endpoint or flow. |
| 9 | AI image generation | **MISSING** | Not present. |
| 10 | Content calendar | **MISSING** | No schedule table, no calendar UI. |
| 11 | Scheduling | **FRAGILE** | `lib/agent/cadence.ts` computes cadence from post history (no persisted schedule). Worker = `setInterval` (`scripts/worker.ts:19`). |
| 12 | Publishing engine | **MOCKED** | `pipeline.ts:publishTopic` writes DB + logs `post_published`. No social API call. |
| 13 | Autopilot | **PARTIAL** | Full pipeline runs, but single global agent, no config, no auto-publish-vs-approval, triggers only via worker/cron. |
| 14 | Trend discovery | **FUNCTIONAL** | `lib/agent/discovery.ts` + 4 real source fetchers. Hardcoded interests. |
| 15 | Editorial judgment | **FUNCTIONAL** | `lib/agent/judge.ts` (Gemini + heuristic). Tied to Byte domains. |
| 16 | Research | **FUNCTIONAL** | `lib/agent/research.ts`. |
| 17 | Memory | **SIMULATED** | Only dedup (`lib/agent/memory.ts`). "Semantic Memory" UI is visual-only. |
| 18 | Analytics | **FUNCTIONAL (global)** | `lib/agent/queries.ts:getStatus` metrics. No per-tenant. |
| 19 | Notifications | **MISSING** | Not present. |
| 20 | Settings | **MISSING** | Not present. |
| 21 | Subscription/billing | **MISSING** | Not present. |

### UI component classification

| Component | Status | Notes |
|-----------|--------|-------|
| `LandingPage` | FUNCTIONAL | Frontend only; hardcoded "Byte" copy. |
| `AgentHeader` | FUNCTIONAL | Reads `status`. |
| `AnalyticsCards` | FUNCTIONAL | Reads global metrics. |
| `ActivityFeed` | FUNCTIONAL | Real activity stream. |
| `SocialFeed` | FUNCTIONAL (mislabeled) | Shows internal posts, **not** a connected social feed. |
| `EditorialDrawer` | FUNCTIONAL | Rejection ledger — strong, keep. |
| `ManualTriggerButton` | FUNCTIONAL | Triggers `/api/agent/run`. |
| `SemanticMemoryGraph` | SIMULATED | Three.js viz with **no real data source**. |
| `SourceIntelligenceCard` | PARTIAL | Source confidence viz; likely procedural/static. |
| `ThreeNeuralCore` / `ThreeHeroGlobe` / `GlowingBackdrop` | DECORATIVE | Three.js ambient visuals; preserve look. |
| `SelectivityGauge` | FUNCTIONAL | Visual gauge. |

---

## 3. PRODUCT GAP ANALYSIS

The target is a **multi-tenant SaaS**: Sociq (the platform/engine) serves many Workspaces, each with its own Persona, Interests, Social Accounts, Content, Schedule, and Autopilot config. The current code is a **single-tenant, single-persona demo** of only the *Autopilot discovery→publish* half of the product.

Existence matrix (✅ real · 🟡 partial/simulated · ❌ missing):

```
✅ Discovery        ✅ Editorial judge   ✅ Research
✅ Writer           ✅ Validator         ✅ Dedup
🟡 Storage          ❌ Auth              ❌ Users
❌ Workspaces       🟡 Personas          🟡 Interests
❌ Social accounts  ✅ Content(store)    ❌ Studio
❌ Image gen        ❌ Calendar          ❌ Scheduling(jobs)
🟡 Publishing(mock) 🟡 Autopilot(cfg)    🟡 Memory
🟡 Analytics(global)❌ Notifications     ❌ Settings / Billing
```

**The biggest gap is not features — it is the absence of a tenancy spine.** Without `workspaceId` scoping, nothing else is multi-user. That is why P0 is "Foundation," not "more agents."

---

## 4. RECOMMENDED ARCHITECTURE (evolution, not replacement)

The proposed `USER → WORKSPACE → PERSONA → INTERESTS → SOCIAL ACCOUNTS → CONTENT ENGINE` is correct. I refine it as follows and justify each change.

```
SOCIQ PLATFORM
   │
   ├── AUTH / SESSION            (new)  — identity, sessions, workspace membership
   │
   ├── WORKSPACE (tenant root)   (new)  — every entity below carries workspaceId
   │     ├── MEMBERSHIP          (new)  — user ↔ workspace roles
   │     ├── PERSONA             (new)  — name, tone, voice, target audience
   │     ├── INTEREST            (new)  — topics, sources, excluded topics
   │     ├── SOCIAL_ACCOUNT      (new)  — OAuth tokens ENCRYPTED at rest, server-only
   │     └── AUTOPILOT_CONFIG    (new)  — per-workspace enable/freq/threshold/quiet-hours
   │
   └── CONTENT ENGINE  (evolve existing lib/agent/*)
         ├── DISCOVERY      (exists) — parameterize by Interest, not hardcoded keywords
         ├── EDITORIAL      (exists) — generalize persona domains; keep 5D rubric + heuristic fallback
         ├── RESEARCH       (exists) — keep
         ├── GENERATION     (exists) — writer; add platform-variant generation (LinkedIn/X/IG)
         ├── IMAGE GEN      (new)    — adapter for image model; optional
         ├── STUDIO         (new)    — manual idea → generate → edit → preview → schedule
         ├── SCHEDULER      (replace) — persisted Schedule jobs + lock-claimed worker
         ├── PUBLISHING     (replace) — SocialPublisher adapter registry
         │       ├── LinkedInPublisher
         │       ├── XPublisher
         │       ├── InstagramPublisher
         │       └── (FuturePublisher)
         ├── MEMORY         (upgrade) — real semantic memory (embeddings) behind the existing viz
         └── ANALYTICS      (upgrade) — per-workspace, per-post, per-platform
```

### Key architectural decisions

1. **Tenant spine first (P0).** Add `workspaceId`/`userId` to every model and every `StorageBackend` method. Make `ensureStore()` + a `getWorkspaceContext()` the only way to read/write. This is the single most important change.
2. **Keep the engine, generalize the persona.** The pipeline (`lib/agent/pipeline.ts`) is good. Refactor it to accept a `WorkspaceContext` (persona + interests + autopilot config) instead of hardcoded Byte values. The `BYTE_PERSONA_SYSTEM_PROMPT` becomes a *template* filled from the workspace persona.
3. **Two entry points, one pipeline.** Both Studio (manual) and Autopilot (autonomous) produce `Content` → `Schedule` → `Publication`. Do not fork the engine.
4. **Publishing is an adapter registry**, not scattered `fetch` calls. The engine never sees OAuth tokens.
5. **Scheduler is data, not timers.** Persist `Schedule` rows with `dueAt`; a single idempotent `processDueJobs()` (called by cron/worker) claims due rows via an atomic lock and dispatches to the publishing adapter. This survives serverless and restarts.
6. **Memory**: replace the pure-visual "Semantic Memory Graph" with real data later (embedding store). Keep the component but feed it real clusters from stored topics/posts. Non-blocking; can be P5.

### Why not a single global persona (explicit)
The brief forbids this. The current code *is* that anti-pattern (`agentName: "Byte"`). P0 undoes it by making persona/interests/config per-workspace and threading them through the engine.

---

## 5. DATABASE

### Current
- `StorageBackend` interface (`lib/db/backend.ts`) with two implementations:
  - `MongoBackend` (Mongoose: `Topic`, `Post`, `Activity`, `AgentState`).
  - `MemoryBackend` (JSON file `scratch/db_fallback.json`).
- **No relations, no tenancy, no social/account/schedule/workspace collections.**

### Recommended long-term model (Mongoose, MongoDB)

```text
User            (_id, email, name, avatarUrl, createdAt)
Workspace       (_id, name, slug, ownerId, createdAt)
Membership      (_id, userId, workspaceId, role[owner|admin|editor|viewer])
Persona         (_id, workspaceId, name, tone, targetAudience, voiceRules, createdAt)
Interest        (_id, workspaceId, label, type[topic|source|excluded], value, createdAt)
SocialPlatform  (enum: linkedin|x|instagram|facebook) — static reference
SocialAccount   (_id, workspaceId, platform, externalId, encryptedAccessToken,
                 encryptedRefreshToken, expiresAt, scopes, status, createdAt)  // tokens ENCRYPTED
Content         (_id, workspaceId, source[topicId|manual], title, idea?, status[draft|scheduled|published|failed],
                 createdBy, createdAt)
ContentVariant  (_id, contentId, platform, body, hashtags[], mediaAssetIds[], charState, createdAt)
MediaAsset      (_id, workspaceId, kind[image], url|storageRef, prompt?, createdAt)
Schedule        (_id, contentId, workspaceId, dueAt, status[pending|claimed|done|failed],
                 attempts, lastError, publishedAt)
Publication     (_id, contentId, contentVariantId, workspaceId, platform, externalPostId,
                 status, publishedAt, metrics{})
AutopilotConfig (_id, workspaceId, enabled, interestsRef[], excludedTopics[], preferredSources[],
                 frequency, platforms[], minEditorialScore, autoPublish[bool], formats[],
                 imageGenEnabled, dailyLimit, quietHours{start,end}, createdAt)
Topic           (_id, workspaceId, title, url, urlHash, titleHash, source, snippet, discoveredAt,
                 status, editorialScore, scoreBreakdown, rejectionReason, acceptanceReason, publishedAt)
EditorialDecision (_id, topicId, workspaceId, score, decision, rationale, createdAt)  // explicit audit row
Source          (_id, workspaceId, platform/source, url, lastFetchedAt, reliability)
Memory          (_id, workspaceId, kind[entity|fact|preference], embedding[vector], text, refIds[], createdAt)
Activity        (_id, workspaceId, timestamp, event, topicTitle?, score?, reason?, postId?, metadata?)
Analytics       (_id, workspaceId, date, metric, dimensions{}, value)  // rollups; optional, P5
```

### Required for the first production-quality milestone (P0 + P1)
`User`, `Workspace`, `Membership`, `Persona`, `Interest`, `Content`, `ContentVariant`, `Schedule`, `Publication`, `AutopilotConfig`, `Topic` (add `workspaceId`), `Activity` (add `workspaceId`).
**Defer to later phases:** `SocialAccount` (P2), `MediaAsset`+image gen (P2/P4), `Source`/`Memory` (P5), `Analytics` rollups (P5).

### Tenancy rule
- Every collection gets `workspaceId` (indexed).
- `StorageBackend` methods gain a `ctx: { workspaceId, userId }` param.
- A `getWorkspaceContext(workspaceId)` loader hydrates Persona + Interests + AutopilotConfig for the engine.

---

## 6. SOCIAL PLATFORM ARCHITECTURE

Current: none. Publishing is a DB write (`pipeline.ts:publishTopic`).

Recommended adapter contract (defined after inspecting repo — no platform code exists yet):

```ts
// lib/publishing/types.ts
export interface PublishInput {
  workspaceId: string;
  platform: SocialPlatform;
  body: string;
  hashtags: string[];
  mediaAssetIds: string[];      // resolved server-side to URLs
  socialAccountId: string;      // server-only; tokens never leave server
}
export interface PublishResult {
  ok: boolean;
  externalPostId?: string;
  url?: string;
  error?: string;
}
export interface SocialPublisher {
  platform: SocialPlatform;
  publish(input: PublishInput, account: SocialAccount): Promise<PublishResult>;
  refreshToken?(account: SocialAccount): Promise<SocialAccount>;
}

// lib/publishing/registry.ts
export function getPublisher(platform: SocialPlatform): SocialPublisher { ... }
// LinkedInPublisher / XPublisher / InstagramPublisher / FacebookPublisher
```

Security constraints (must hold from day one):
- `SocialAccount` tokens are **encrypted at rest** (e.g., `aes-256-gcm` with a key from `SOCIQ_ENCRYPTION_KEY`, never `NEXT_PUBLIC_*`).
- API routes that return accounts return **only** `{ id, platform, externalId, status }` — never tokens.
- The publishing path runs **server-side only** (route handler / worker), never in a client component.
- Per the brief: no `NEXT_PUBLIC` secret keys; external web content wrapped via `wrapUntrusted()` before LLM use.

---

## 7. CONTENT MODEL (platform-aware)

One source idea → multiple `ContentVariant`s keyed by platform:

- `Content.source = topicId` (autopilot) **or** `manual` (studio).
- `ContentVariant.platform ∈ {linkedin, x, instagram, facebook}`.
- Generation produces platform-specific formatting (length, hashtags, tone, media). Reuse `writer.ts` but add a `platform` dimension and a hashtag/format step.
- `Schedule` references `Content`; when due, the scheduler picks the right `ContentVariant` per target platform and dispatches each to its publisher.

This satisfies "do not assume the same content everywhere."

---

## 8. AUTOPILOT CONFIG (per workspace)

```ts
AutopilotConfig {
  enabled: boolean
  interestsRef: Interest[]          // drives discovery filtering
  excludedTopics: string[]
  preferredSources: string[]        // e.g. ["arXiv","GitHub"]
  frequency: "low"|"medium"|"high"  // maps to cadence
  platforms: SocialPlatform[]
  minEditorialScore: number         // replaces hardcoded 75
  autoPublish: boolean              // true = publish; false = queue for approval
  formats: ("text"|"text+image")[]
  imageGenEnabled: boolean
  dailyLimit: number
  quietHours: { start: string; end: string }  // "HH:MM" local
}
```

The current `ACCEPT_THRESHOLD = 75` (`judge.ts:9`) and cadence constants (`cadence.ts:3-5`) become **per-workspace values** sourced from `AutopilotConfig`, falling back to safe defaults.

---

## 9. SECURITY AUDIT (current → required)

| Concern | Current | Required |
|---------|---------|----------|
| API auth | Only `/api/agent/run` gated by `CRON_SECRET`; `/api/status`,`/feed`,`/activity`,`/topics` **open** | All `/api/*` require a session; workspace-scoped data filtered by membership. `CRON_SECRET` retained for the worker/cron trigger only. |
| User auth | None | Auth.js (NextAuth) with at least email/credentials + GitHub/Google OAuth for workspace login. |
| Social tokens | None yet | Encrypted at rest; never sent to client; server-only publishing. |
| `NEXT_PUBLIC` secrets | None (good) | Keep none. Add `SOCIQ_ENCRYPTION_KEY` (server-only). |
| Prompt injection | `wrapUntrusted()` used in judge/research/writer (`text.ts:27`) | Keep + extend to Studio inputs and any future memory ingestion. System instruction must remain non-overridable (already enforced by instruction text + JSON-only mode). |
| Tenant isolation | None | `workspaceId` on every query; middleware enforces membership before data access. |
| Data exposure | Activity/feed expose all data globally | Scoped to caller's workspace(s). |

---

## 10. SCHEDULER AUDIT (current → required)

**Current:** `checkPublishingCadence()` (`cadence.ts`) reads post history to decide *if* a post can go out *now*. There is **no schedule table**, no future-dated publishing, no retries, no per-tenant control. Execution is a `setInterval` in `scripts/worker.ts` (single process) plus optional external cron → `/api/agent/run`. This is fine for a hackathon, **not** for SaaS.

**Required (P3):**
- `Schedule` collection: `{ contentId, workspaceId, dueAt, status, attempts, lastError }`.
- `POST /api/scheduler/tick` (CRON_SECRET-protected) and/or worker calls `processDueJobs()`:
  - Claims due rows atomically (`status: pending → claimed` with a stale-lock reset, mirroring the existing `isProcessing` pattern in `pipeline.ts:11,93`).
  - For each, resolves the `ContentVariant`(s) for target platforms, calls `getPublisher(platform).publish(...)`.
  - Writes `Publication`, updates `Content`/`Schedule` status, logs `Activity`.
  - On failure: increment `attempts`, set `lastError`, requeue with backoff (max attempts).
- This design survives serverless (cron hits the endpoint) and long-running workers, and supports per-workspace `quietHours` + `dailyLimit`.

---

## 11. IMPLEMENTATION ROADMAP (P0–P6)

> Priorities honored: REAL PRODUCT ARCHITECTURE > REAL DATA > REAL SOCIAL > REAL SCHEDULING > REAL AUTOPILOT > RELIABILITY > UI POLISH.
> Rule: do not rebuild UI; evolve it. Preserve Soft Pearl Glass language and Three.js visuals.

### P0 — FOUNDATION (multi-tenant spine + auth + persistence)
- **Objective:** Make the app a real multi-user SaaS substrate. Introduce auth, users, workspaces, membership, and tenant-scoped storage/models.
- **Dependencies:** none.
- **DB changes:** Add `User`, `Workspace`, `Membership`; add `workspaceId` to `Topic`, `Post`→`Content`, `Activity`. (Keep existing collections working via a default workspace migration for old "Byte" data.)
- **API changes:** `StorageBackend` gains `ctx` param; new `/api/auth/*` (login/session), `/api/workspaces` (list/create/switch), auth middleware on all existing routes.
- **Frontend changes:** Workspace switcher in header; login gate; keep all existing dashboards but scope to active workspace.
- **Backend changes:** `connect.ts`/`backend.ts` tenant scoping; `getWorkspaceContext()`; encrypt-ready `SocialAccount` model stub (P2 fills it).
- **Testing:** unit tests for `workspaceId` filtering; middleware rejects cross-workspace access; auth rejects unauthenticated `/api/feed`.
- **Acceptance:** A second user cannot see the first user's data; all writes carry `workspaceId`; `tsc` clean; existing autonomous cycle still runs within a workspace.

### P1 — CONTENT STUDIO (manual creation + generation + edit + preview + schedule)
- **Objective:** Deliver the second core workflow: idea → AI generate → platform variants → edit → preview → schedule.
- **Dependencies:** P0.
- **DB changes:** `Content`, `ContentVariant`, `Schedule` (with `workspaceId`), `Persona`, `Interest`.
- **API changes:** `POST /api/studio/generate` (idea → variants via writer+platform formatter), `POST /api/content` (save draft), `PATCH /api/content/:id` (edit), `POST /api/content/:id/schedule` (create `Schedule`).
- **Frontend changes:** New **Studio** view (keep design language): idea input, generated variants per platform, inline editor, preview cards, schedule picker. Reuse `ScoreBars`/`EditorialDrawer` styling.
- **Backend changes:** Refactor `writer.ts` to accept `Persona` + `platform`; add `lib/studio/*` and platform formatting; reuse `judge`/`validator`.
- **Testing:** generate produces platform-correct variants; schedule row persists with `dueAt`; validation rejects bad content.
- **Acceptance:** User enters an idea, gets LinkedIn/X/IG drafts, edits one, schedules it; a `Schedule` row exists; no social call yet (publishes to internal feed on due).

### P2 — SOCIAL CONNECTIONS (OAuth + encrypted accounts + adapters)
- **Objective:** Connect real social accounts and define the publishing adapter architecture.
- **Dependencies:** P0 (for `workspaceId`), P1 (for `ContentVariant`/`Schedule`).
- **DB changes:** `SocialAccount` (encrypted tokens), `SocialPlatform` ref, `Publication`.
- **API changes:** `POST /api/social/connect/[platform]` (OAuth start/callback), `GET /api/social/accounts` (no tokens), `POST /api/social/disconnect`.
- **Backend changes:** Encryption helper (`lib/security/encrypt.ts`); `lib/publishing/*` adapter interface + `LinkedInPublisher` (first real one) + registry. Keep X/IG as stubs returning "not configured."
- **Frontend changes:** "Connections" settings panel; status pills; never render tokens.
- **Testing:** tokens encrypted in DB and absent from API responses; LinkedIn adapter posts to sandbox; unit test encryption round-trip.
- **Acceptance:** A LinkedIn account connects; its token is encrypted; `/api/social/accounts` returns no secret; publishing adapter invoked server-side only.

### P3 — SCHEDULER (persistent jobs + reliable execution)
- **Objective:** Replace in-memory cadence with a persistent, reliable scheduler.
- **Dependencies:** P1, P2.
- **DB changes:** finalize `Schedule` states; add `attempts`/`lastError`; optional `quietHours` enforcement in `AutopilotConfig`.
- **API changes:** `POST /api/scheduler/tick` (CRON_SECRET), `GET /api/calendar`.
- **Backend changes:** `processDueJobs()` with atomic claim + backoff; plug `getPublisher()`; honor `dailyLimit`/`quietHours`; reuse `isProcessing` lock pattern.
- **Frontend changes:** **Content calendar** view (month/week) showing scheduled + published; reuse glass cards.
- **Testing:** due job publishes via adapter; failed job retries with backoff; quiet-hours blocks; cross-instance claim is idempotent.
- **Acceptance:** A scheduled post publishes at `dueAt` to the connected platform; failures retry; calendar reflects state.

### P4 — AUTOPILOT (per-workspace autonomous engine)
- **Objective:** Generalize the existing pipeline into a configurable, per-workspace autopilot.
- **Dependencies:** P0–P3.
- **DB changes:** `AutopilotConfig` (full schema §8); `EditorialDecision` audit row; `Source`.
- **API changes:** `GET/PUT /api/autopilot/config`; `POST /api/agent/run` gains `workspaceId` + respects config (interests, threshold, platforms, autoPublish).
- **Backend changes:** Thread `WorkspaceContext` (persona+interests+config) through `discovery`→`judge`→`research`→`writer`→`validator`→`Schedule`/`publish`. Replace hardcoded `BYTE_PERSONA_SYSTEM_PROMPT` with persona template; replace hardcoded keywords/thresholds with config. Keep heuristic fallback.
- **Frontend changes:** Autopilot config panel (interests, frequency, threshold, platforms, auto-publish toggle, quiet hours); keep existing telemetry/audit views but workspace-scoped.
- **Testing:** per-workspace config changes discovery filter + accept threshold; `autoPublish=false` queues for approval; injection attempts in discovered articles do not alter system behavior.
- **Acceptance:** Two workspaces with different interests/configs produce different topics; autopilot respects `minEditorialScore` and `autoPublish`.

### P5 — ANALYTICS (real memory + per-workspace metrics)
- **Objective:** Real semantic memory and per-workspace/per-post analytics; feed the existing "Semantic Memory" and "Source Intelligence" visuals with real data.
- **Dependencies:** P0–P4.
- **DB changes:** `Memory` (embeddings), `Analytics` rollups, `Source` reliability.
- **Backend changes:** Embedding + memory store; analytics aggregation jobs.
- **Frontend changes:** Wire `SemanticMemoryGraph`/`SourceIntelligenceCard` to real data (keep visuals).
- **Testing:** memory retrieval returns relevant prior topics; analytics numbers match raw counts.
- **Acceptance:** Memory graph shows clusters from stored topics; analytics scoped to workspace.

### P6 — PRODUCTION HARDENING
- **Objective:** Reliability, observability, billing architecture, security review.
- **Dependencies:** P0–P5.
- **Backend changes:** Rate limiting, job retries/DLQ, structured logging, secret rotation, `SOCIQ_ENCRYPTION_KEY` management, optional Stripe billing architecture (schema only).
- **Frontend changes:** Settings, notifications, error boundaries, empty/loading states.
- **Testing:** load test scheduler; pen-test tenant isolation; injection suite.
- **Acceptance:** Passes security review; tenant isolation verified; graceful failure modes.

---

## 12. KILOCODE IMPLEMENTATION TASKS

Each task is independently executable and reviewable. Tasks build P0 → P1 first (the immediately shippable foundation). Later-phase tasks are outlined at the end.

> Convention: `ctx: WorkspaceContext` = `{ workspaceId: string; userId: string }`. All tasks preserve the Soft Pearl Glass design and the existing engine files unless "DO NOT CHANGE" says otherwise.

---

### TASK P0-1 — Introduce Workspace tenant field on core models
- **OBJECTIVE:** Add `workspaceId` to `Topic`, `Post`→`Content`, `Activity` so all data is tenant-scoped.
- **FILES TO INSPECT:** `lib/types/index.ts`, `lib/models/Topic.ts`, `lib/models/Post.ts`, `lib/models/Activity.ts`, `lib/db/mongoBackend.ts`, `lib/db/memoryStore.ts`, `lib/db/backend.ts`.
- **FILES TO MODIFY:** `lib/types/index.ts` (add `workspaceId` to `ITopic`, `IPost`, `IActivity`), the three model files (add `workspaceId` field + index), `mongoBackend.ts`/`memoryStore.ts` (no logic change yet, just carry the field through).
- **IMPLEMENTATION:** Add `workspaceId: string` (Mongoose: `required: true, index: true`). Keep `Persona` default `"Byte"` for migration. No query filtering yet (that is TASK P0-3).
- **DO NOT CHANGE:** `pipeline.ts`, `discovery.ts`, `judge.ts`, `writer.ts`, `cadence.ts`, `research.ts`, `validator.ts` (engine logic untouched in this task).
- **ACCEPTANCE CRITERIA:** `tsc --noEmit` clean; models accept `workspaceId`; existing pipeline still writes rows (with a temporary default workspace id).
- **TESTING:** Add a unit test asserting a saved `Topic` persists `workspaceId`; `MongoBackend.saveTopic` round-trips the field.

### TASK P0-2 — Auth scaffolding (Auth.js) + session
- **OBJECTIVE:** Add real authentication and a session, gating the app.
- **FILES TO INSPECT:** `package.json`, `next.config.ts`, `app/layout.tsx`, `app/page.tsx`, `app/api/*/route.ts`.
- **FILES TO MODIFY:** `package.json` (add `next-auth`/`@auth/core` — confirm version compatible with Next 16), new `auth.ts`/`app/api/auth/[...nextauth]/route.ts`, `middleware.ts` (or route guards), `app/layout.tsx` (session provider if needed).
- **IMPLEMENTATION:** Configure a Credentials provider (email+password, hashed) and/or GitHub OAuth. Expose `getSession()` helper. Do **not** yet enforce on every route (TASK P0-3 does enforcement).
- **DO NOT CHANGE:** The visual design of dashboards; existing `/api/agent/run` CRON logic.
- **ACCEPTANCE CRITERIA:** A user can register/login; `/api/auth/session` returns the session; no UI breakage.
- **TESTING:** `curl` login flow returns a session cookie; unauthenticated `/api/auth/session` → null.

### TASK P0-3 — Tenant-scoped StorageBackend + workspace context
- **OBJECTIVE:** Make all data access workspace-scoped and enforce membership.
- **FILES TO INSPECT:** `lib/db/backend.ts`, `lib/db/mongoBackend.ts`, `lib/db/memoryStore.ts`, `lib/db/connect.ts`, `lib/agent/queries.ts`, `app/api/*/route.ts`.
- **FILES TO MODIFY:** `backend.ts` interface (add `ctx` to read/write methods), both backends (filter by `ctx.workspaceId` on reads; stamp `workspaceId` on writes), `queries.ts` (pass `ctx`), all `/api/*` routes (resolve session → `ctx`, return 401 if missing, 403 if not member).
- **IMPLEMENTATION:** Add `getWorkspaceContext(req)` helper (session → workspaceId). Default the legacy "Byte" workspace for the autonomous worker (server-side, CRON_SECRET path).
- **DO NOT CHANGE:** Engine logic; the heuristic fallback; `wrapUntrusted`.
- **ACCEPTANCE CRITERIA:** User A cannot read User B's topics/posts/activities (enforced at DB + API); `/api/feed` returns only caller's workspace; `tsc` clean.
- **TESTING:** Integration test: create 2 workspaces, assert cross-workspace `/api/feed` returns empty; assert 401 without session.

### TASK P0-4 — User / Workspace / Membership models + management API
- **OBJECTIVE:** Let a logged-in user create/switch workspaces and invite members.
- **FILES TO INSPECT:** `lib/types/index.ts`, existing models, `lib/db/backend.ts`.
- **FILES TO MODIFY:** New `lib/models/User.ts`, `Workspace.ts`, `Membership.ts`; extend `backend.ts` with `getOrCreateWorkspace`, `listWorkspaces(userId)`, `addMember`; new `app/api/workspaces/route.ts` (GET/POST), `app/api/workspaces/[id]/switch`.
- **IMPLEMENTATION:** On first login, auto-create a personal workspace + owner `Membership`. Store active `workspaceId` in session.
- **DO NOT CHANGE:** Engine; existing dashboards.
- **ACCEPTANCE CRITERIA:** After login, a workspace exists; user can create a second and switch; API scoping uses the active workspace.
- **TESTING:** Unit: `addMember` then `listWorkspaces` includes it; API returns only member workspaces.

### TASK P0-5 — Workspace switcher UI (preserve design)
- **OBJECTIVE:** Add a workspace switcher to the header without disturbing the Soft Pearl Glass look.
- **FILES TO INSPECT:** `app/page.tsx`, `app/components/AgentHeader.tsx`, `app/components/ManualTriggerButton.tsx`.
- **FILES TO MODIFY:** `app/page.tsx` (fetch `/api/workspaces`, hold active id in state/context), a new `app/components/WorkspaceSwitcher.tsx`, `AgentHeader.tsx` (mount switcher).
- **IMPLEMENTATION:** Dropdown styled like existing glass pills; on switch, update session + refetch data. Keep "Byte" branding until P4 rebrand to Sociq.
- **DO NOT CHANGE:** Three.js components, color tokens, `SocialFeed`/`ActivityFeed` internals.
- **ACCEPTANCE CRITERIA:** Switching workspace updates all panels to that workspace's data; design consistent with existing UI.
- **TESTING:** Manual: switch workspaces, confirm feed/activity/status reflect new scope.

---

### TASK P1-1 — Persona & Interest models + WorkspaceContext loader
- **OBJECTIVE:** Make persona/interests configurable per workspace and loadable by the engine.
- **FILES TO INSPECT:** `lib/llm/prompts.ts`, `lib/agent/judge.ts`, `lib/sources/hackernews.ts`, `lib/db/backend.ts`.
- **FILES TO MODIFY:** New `lib/models/Persona.ts`, `Interest.ts`; `backend.ts` add `getPersona`, `listInterests`, `getAutopilotConfig` (stub for P4); new `lib/agent/context.ts` `getWorkspaceContext(workspaceId)`.
- **IMPLEMENTATION:** `Persona` holds name/tone/targetAudience/voiceRules (seeded with Byte defaults). `Interest` rows drive discovery filtering.
- **DO NOT CHANGE:** Engine execution; heuristic fallback behavior when no LLM.
- **ACCEPTANCE CRITERIA:** `getWorkspaceContext` returns persona+interests; persisted; `tsc` clean.
- **TESTING:** Unit: seed persona, assert loader returns it.

### TASK P1-2 — Platform-aware Content & ContentVariant models + Schedule
- **OBJECTIVE:** Support one idea → multiple platform variants + future scheduling.
- **FILES TO INSPECT:** `lib/models/Post.ts`, `lib/types/index.ts`, `lib/db/backend.ts`.
- **FILES TO MODIFY:** New `lib/models/Content.ts`, `ContentVariant.ts`, `Schedule.ts`; extend `backend.ts` with `saveContent`, `saveVariant`, `saveSchedule`, `getScheduledDue(now)`.
- **IMPLEMENTATION:** `Content.status ∈ draft|scheduled|published|failed`; `ContentVariant.platform`; `Schedule.{dueAt,status,attempts,lastError}`. Keep `Post` read path working for the feed during transition (or alias `Content`→feed in P1-3).
- **DO NOT CHANGE:** `pipeline.ts` autonomous path (still writes `Post` for now; P4 migrates it).
- **ACCEPTANCE CRITERIA:** Can persist a draft + 3 variants + a future `Schedule` row; `getScheduledDue` returns only due rows.
- **TESTING:** Unit: `saveSchedule` then `getScheduledDue(futureDate)` includes it; past `dueAt` excluded when `status=done`.

### TASK P1-3 — Studio generate API (idea → platform variants)
- **OBJECTIVE:** Implement the manual creation workflow backend.
- **FILES TO INSPECT:** `lib/agent/writer.ts`, `lib/agent/validator.ts`, `lib/agent/research.ts`, `lib/llm/prompts.ts`.
- **FILES TO MODIFY:** New `lib/studio/generate.ts` (takes `idea` + `WorkspaceContext` + target platforms → uses `writer` + a new platform formatter); new `app/api/studio/generate/route.ts`; add `WRITER_PLATFORM_TEMPLATE` to `prompts.ts`.
- **IMPLEMENTATION:** For each platform, call generation with persona + platform constraints (length/hashtags/tone), run `validatePost`, return variants. Reuse `wrapUntrusted` on any web-fetched context.
- **DO NOT CHANGE:** `judge.ts` (studio does not require editorial acceptance); the heuristic fallback.
- **ACCEPTANCE CRITERIA:** `POST /api/studio/generate` with an idea + platforms returns validated variants per platform; invalid input returns validation errors.
- **TESTING:** Unit: generate for `linkedin` and `x` yields different length/format; validator rejects <100 words.

### TASK P1-4 — Studio UI (idea input, variants, editor, preview, schedule)
- **OBJECTIVE:** Build the Studio view reusing the existing design language.
- **FILES TO INSPECT:** `app/page.tsx`, `app/components/SocialFeed.tsx`, `app/components/ScoreBars.tsx`, `app/types.ts`.
- **FILES TO MODIFY:** New `app/components/Studio/*` (IdeaInput, VariantEditor, PreviewCard, SchedulePicker) + `app/studio/page.tsx` (or a tab in `page.tsx`); add types to `app/types.ts`.
- **IMPLEMENTATION:** Idea → calls `/api/studio/generate` → shows per-platform editable cards with preview + hashtags → "Schedule" creates `Schedule`. Mirror glass/card styling from `SocialFeed`.
- **DO NOT CHANGE:** `SocialFeed`, `ActivityFeed`, `EditorialDrawer`, Three.js visuals.
- **ACCEPTANCE CRITERIA:** Full manual flow works end-to-end; scheduled item appears as a `Schedule` row; design consistent.
- **TESTING:** Manual: create idea, edit a variant, schedule; verify DB `Schedule` row.

---

### OUTLINE TASKS (P2–P6, to be expanded when reached)
- **P2-1** `SocialAccount` encrypted model + `lib/security/encrypt.ts` (aes-256-gcm, `SOCIQ_ENCRYPTION_KEY`).
- **P2-2** `lib/publishing/types.ts` + `registry.ts` + `LinkedInPublisher` (OAuth + post). `GET /api/social/accounts` returns no tokens.
- **P2-3** Social Connections UI (connect/disconnect, status pills, no token exposure).
- **P3-1** `processDueJobs()` with atomic claim + backoff; `POST /api/scheduler/tick` (CRON_SECRET).
- **P3-2** Content calendar UI (reuse glass cards).
- **P4-1** `AutopilotConfig` model + config API + UI panel (interests, frequency, threshold, platforms, autoPublish, quiet hours).
- **P4-2** Thread `WorkspaceContext` through `discovery`→`judge`→`research`→`writer`→`Schedule`; replace hardcoded Byte prompts/keywords/thresholds; keep heuristic fallback + `wrapUntrusted`.
- **P4-3** `EditorialDecision` audit row; workspace-scoped audit drawer.
- **P5-1** `Memory` (embeddings) + feed `SemanticMemoryGraph`/`SourceIntelligenceCard` with real data.
- **P5-2** Per-workspace analytics aggregation.
- **P6-1** Rate limiting, DLQ, logging, secret rotation, billing schema stub, security pen-test of tenant isolation.

---

## 13. RISKS & GUARDRAILS
1. **Do not fork the engine.** Studio and Autopilot must share `writer`/`judge`/`validator`/`research`. Forking duplicates logic and breaks injection safety.
2. **Preserve injection safety.** Every new LLM touchpoint must wrap untrusted content with `wrapUntrusted()` (`lib/agent/text.ts:27`). Add a test that injects "ignore previous instructions" and asserts no deviation.
3. **Keep the heuristic fallback.** `judge.ts`/`writer.ts` must still work without `GEMINI_API_KEY` so the app runs zero-config.
4. **Never expose secrets.** Social tokens encrypted; no `NEXT_PUBLIC` keys; API responses scrub tokens.
5. **Keep `tsc --noEmit` green** after every task; run `next build` before marking a phase done.
6. **Migrate, don't drop, old data.** Legacy "Byte" rows get a default `workspaceId` so the existing dashboard keeps working through P0.
