# SOCIQ

**SOCIQ is an AI-powered LinkedIn Content Intelligence and Automation Platform built for technical creators and founders who want research-backed, voice-consistent LinkedIn writing with explicit consent-based scheduling.**

---

## Landing Page

<p align="center">
  <img src="docs/screenshots/landing-hero.jpg" alt="SOCIQ landing page hero" width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/landing-dream.jpg" alt="The Dream manifesto section with reaction ribbons" width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/landing-mobile-hero.jpg" alt="SOCIQ landing page on mobile" width="300">
</p>

Full-page capture: [`docs/screenshots/landing-fullpage.jpg`](docs/screenshots/landing-fullpage.jpg)

---

## Project Introduction

### The Problem It Solves
Generic AI writing tools produce interchangeable, ungrounded posts that invent personal anecdotes, fabricate metrics, and ignore a creator's actual engineering voice. Meanwhile, manual content workflows break down when creators must monitor multiple technical feeds, synthesize evidence, draft posts, and publish consistently on schedule.

### Target Users
- Software engineers, technical founders, and developer advocates building an authentic presence on LinkedIn.
- Small product or engineering teams managing workspace-scoped content calendars with role-based review controls.

### How SOCIQ Differs from a Generic AI Content Generator
- **Voice & Story Bank Grounding:** Drafts are conditioned on the creator's configured persona, approved writing samples, and stored Story Bank entries.
- **Deterministic Factual Provenance:** A post-generation provenance analyzer verifies that numbers and first-person experience claims trace back to supplied ideas, research sources, or Story Bank records—moving unbacked claims to `needs-review` and locking publication rather than silently publishing hallucinations.
- **User-Owned LLM Credentials:** Personalized writing runs exclusively on per-user Groq/Gemini keys stored **only in the user's browser** (localStorage — never uploaded to or saved on SOCIQ servers). When a generation starts from the dashboard, the browser sends the key over HTTPS for that single request; the server uses it transiently and does not persist it. Rate-limit cooldowns remain scoped per credential.
- **Explicit Consent & Durable Scheduling:** Automatic publishing is opt-in by default (`autoPublishEnabled: false`, `publishingConsent: false`), re-checked immediately before external transmission, and backed by PostgreSQL job locking (`FOR UPDATE SKIP LOCKED`) and ambiguous-timeout reconciliation.

*Current Scope:* LinkedIn text writing and publishing MVP. Instagram and X remain intentionally disabled behind `PLATFORM_COMING_SOON` policy guards.

---

## Core Features

- **Personalized LinkedIn Writing (Studio):** Generate depth-targeted LinkedIn posts (`quick`, `standard`, `detailed`, `deep_dive`, `custom`) with non-blocking length advisories and explicit `"Try fuller draft"` expansion.
- **Creator Persona & Voice Intelligence:** Configure tone, expertise, writing rules, approved writing samples, and Story Bank entries per workspace.
- **Research-Backed Topic Discovery:** Aggregates and corroborates technical topics from HackerNews, GitHub, arXiv, and engineering RSS feeds, rejecting stale or single-source noise.
- **Configurable Daily Idea Discovery:** Shared public cache warming (`30 18 * * *` UTC) paired with a minute-level timezone-aware workspace sweep (`/api/agent/run?mode=midnight`) that triggers once per local calendar day at each workspace's configured `dailyDiscoveryTime` (`00:00` default) in their `timezone`.
- **Intelligent Autopilot & Independent Publishing Time:** Evaluates qualified topics against the workspace persona, synthesizes research, and generates grounded `IPost` drafts in the background. When automatic publishing and explicit consent are enabled, grounded drafts are scheduled independently at `postingTime` (`09:00` default) without modifying manually scheduled posts.
- **Honest Operational Health & Safe Failed-Job Recovery:** Classifies failures (`retryable`, `requires_user_action`, `terminal`, `ambiguous`) without deleting history or blindly retrying auth/cancelled jobs, and reports live `operationalStatus` (`disabled`, `scheduled`, `running`, `delayed`, `needs_attention`, `scheduler_unavailable`).
- **Consent-Based Automatic LinkedIn Publishing:** When a user explicitly enables both Autopilot publishing and publishing consent, grounded drafts are scheduled for the user's configured daytime posting slot (`postingTime`, `timezone`, `postingFrequency`) and dispatched server-side without an open browser.
- **Manual Scheduling, Content Calendar & Pipeline:** Review `needs-review` drafts, edit variant text, schedule manual or assisted posts, reschedule, cancel, and inspect publication history.
- **Responsive Interface:** Verified across mobile (`320×568`, `390×844`), tablet (`768×1024`), and desktop (`1366×768`, `1920×1080`) viewports in light and dark mode.

---

## How SOCIQ Works

1. **Creator Profile:** The user configures their workspace persona, interests, Story Bank, encrypted LLM keys, and LinkedIn OAuth connection.
2. **Research & Discovery:** Public feeds (HackerNews, GitHub, arXiv, RSS) populate the shared `trending_batches` cache. At each enabled workspace's local midnight (or bounded catch-up), `sweepDueMidnightWorkspaces` claims an `autonomous_cycle` job and evaluates fresh topics for that workspace.
3. **Personalized Content Generation:** Studio or Autopilot builds a prompt embedding `SHARED_WRITING_POLICY_RULES`, voice guidance, and verified evidence, calling Groq (`openai/gpt-oss-120b` with strict `json_schema`) and failing over to Gemini (`gemini-3.5-flash-lite`) when rate-limited or unavailable.
4. **Grounding Validation:** `runQualityGate`, `validateFinalPost`, and `analyzeProvenance` check for unverified statistics, fabricated first-person anecdotes, and LinkedIn's `3,000`-character limit. Failing drafts are preserved in `needs-review` with publishing locked.
5. **Scheduling:**
   - **Midnight Discovery vs. Publication Time:** Midnight discovery (`00:00` local) **never** publishes at midnight. Opted-in Autopilot schedules grounded posts for the user's configured daytime `postingTime` (e.g., `09:00` in their `timezone`) via `computeNextPostingSlot`.
   - **Opted-Out Users:** If `autoPublishEnabled` or `publishingConsent` is `false`, Autopilot stops at `IPost` draft creation and never enqueues a publish job.
6. **LinkedIn Publishing:** The minute-level dispatcher (`/api/cron/publish`) claims due `publish` jobs, re-verifies consent, `w_member_social` scope, and eligibility, and posts to `https://api.linkedin.com/rest/posts`.

---

## Technology Stack

| Layer | Technology | Why It Was Chosen |
|---|---|---|
| **Application & API** | Next.js 16 (App Router, Turbopack), React 19, TypeScript | Unified full-stack React UI and serverless API routes with strict server/client boundaries. |
| **Database & Auth** | Supabase (Auth, PostgreSQL, Row Level Security) | Multi-tenant SQL storage with native RLS isolation, atomic `FOR UPDATE SKIP LOCKED` RPCs, and SSR auth. |
| **LLM Providers (BYOK)** | User-supplied Groq (`openai/gpt-oss-120b`) + Google Gemini (`gemini-3.5-flash-lite`) | Workspace users connect their own Groq or Gemini keys in **Settings → AI Provider**; the keys are stored only in the user's browser (localStorage) and sent transiently per generation request — never saved on SOCIQ servers. No platform LLM keys are required to deploy. |
| **Scheduled Triggers** | Cloudflare Workers (`* * * * *` & `30 18 * * *`) | Single scheduler driving both minute-level sweeps and daily trending refresh via `CRON_SECRET`; Vercel hosts only the Next.js app and API endpoints. |
| **Publishing** | LinkedIn OAuth 2.0 + REST Posts API (`/rest/posts`) | Official member-authorized OAuth with `w_member_social` scope and encrypted token refresh. |

---

## System Architecture

### BYOK & Two-Layer Discovery Architecture

SOCIQ separates AI inference from platform deployment using a **Bring-Your-Own-Key (BYOK)** model and a two-layer discovery pipeline:

- **Bring-Your-Own-Key (BYOK):** No platform `GROQ_API_KEY` or `GEMINI_API_KEY` is required. Each workspace user configures at least one Groq or Gemini API key in **Settings → AI Provider**, where it is stored only in that browser's localStorage (never on SOCIQ servers) and attached transiently to generation requests started from the dashboard. All AI-powered topic evaluation, voice profiling, and draft generation execute against the user's configured provider credentials.
- **Layer A — Shared Public Signal Aggregation (No LLM required):** Deterministic ingestion of public developer and industry signals (Hacker News, GitHub, arXiv, RSS) into the shared evidence cache.
- **Layer B — Personalized Relevance & Synthesis (BYOK):** User-scoped topic scoring, angle selection, and grounded LinkedIn draft synthesis using the workspace's configured Groq or Gemini key.

### Component Overview

```mermaid
flowchart LR
  Browser["Creator Browser (Next.js UI)"] -->|HTTPS + Session| NextApp["Next.js App Router API"]
  NextApp --> Studio["Studio & Voice Intelligence"]
  NextApp --> Autopilot["Autopilot & Discovery Pipeline"]
  NextApp --> Dispatcher["Publication Dispatcher"]
  CF["Cloudflare Worker (* * * * * / 30 18 * * *)"] -->|x-cron-secret| NextApp
  Studio --> LLM["Groq -> Gemini (User Keys)"]
  Autopilot --> Sources["HN, GitHub, arXiv, RSS"]
  Autopilot --> DB["Supabase PostgreSQL + RLS"]
  Dispatcher --> DB
  Dispatcher -->|POST /rest/posts| LinkedIn["LinkedIn REST API"]
```

### Daily Discovery & Automatic Publishing Sequence

```mermaid
sequenceDiagram
  participant CF as Cloudflare Worker
  participant API as Next.js Cron APIs
  participant DB as Supabase Postgres
  participant LLM as User LLM (Groq/Gemini)
  participant LI as LinkedIn API

  CF->>API: 30 18 * * * GET /api/cron/trending
  API->>DB: Claim & refresh shared trending_batches
  loop Every Minute (* * * * *)
    CF->>API: GET /api/agent/run?mode=midnight
    API->>DB: Check local timezone & claim autonomous_cycle job
    API->>LLM: Generate grounded LinkedIn draft
    alt autoPublishEnabled && publishingConsent
      API->>DB: Schedule IPublication at user postingTime
    else Opted out
      API->>DB: Save IPost draft only
    end
    CF->>API: GET /api/cron/publish
    API->>DB: Claim due publish job & re-check consent/scope
    API->>LI: POST /rest/posts
    LI-->>API: 201 Created (URN) / 429 / Timeout (reconciling)
    API->>DB: Update publication history
  end
```

---

## Engineering Highlights

- **Multi-Tenancy & Workspace Isolation:** Every domain record (`topics`, `posts`, `content_ideas`, `contents`, `content_variants`, `publications`, `social_accounts`, `automation_jobs`, `agent_state`) is scoped by `workspace_id`, enforced in both PostgreSQL RLS policies and `StorageBackend` query guards.
- **User-Owned LLM Credentials & Scoped Cooldowns:** User API keys live only in the user's browser (localStorage) and are sent to the server transiently, per request started from the dashboard — they are never stored server-side and never mixed with platform discovery keys. (Legacy server-stored credentials, if any still exist from before this change, are only read as a fallback and can be purged from Settings → AI Provider.) Rate-limit cooldowns in `lib/llm/scopedGeneration.ts` are keyed by `sha256(provider + ":" + apiKey)` so one user's 429 never affects another.
- **Timezone-Aware Scheduling & Atomic Job Claiming:** `sweepDueMidnightWorkspaces` checks `dateKeyForTimezone` (DST-safe via `Intl.DateTimeFormat`) and claims an `autonomous_cycle` job via `claim_automation_jobs` (`FOR UPDATE SKIP LOCKED`) before any LLM work, bounding work to `maxWorkspaces = 3` per minute tick.
- **Concurrency Control, Idempotency & Reconciliation:** `handlePublishJob` uses CAS `expectedStatus` transitions, `operationId` / `publishNowBodySha256` deduplication, and `AMBIGUOUS_PUBLISH` reconciliation (timeouts park in `status: "reconciling"` instead of blindly resending).
- **Terminal Failure Handling & Rate-Limit Backoff:** Non-retryable errors (`401`, `403`, missing `w_member_social` scope) throw `TerminalJobError` to dead-letter immediately without futile retries; `429` responses propagate `Retry-After` into job scheduling.
- **Consent & Server-Owned Metadata:** `POST /api/automation/status` enforces `canManagePublications(membership.role)` (`owner`/`admin`/`editor` only), `SERVER_METADATA_KEYS` strips client-supplied `source` and `automationAuthorized`, and `handlePublishJob` re-checks consent immediately before external dispatch.
- **Factual Grounding & Structured Outputs:** `analyzeProvenance` blocks fabricated anecdotes and unverified statistics while recognizing structural list markers (`(1)...(4)`) and technical constants (`HTTP 200`, `log2(n)`). Groq requests use strict `json_schema` for `openai/gpt-oss-120b`.

---

## Repository Structure

```text
.
├── app/                          # Next.js App Router pages, UI components, and API routes
│   ├── api/                      # REST endpoints (auth, content, publications, cron, agent, settings)
│   ├── components/               # Landing page and shared UI components
│   └── dashboard/                # Creator dashboard (Home, Ideas, Create, Content, Calendar, Settings)
├── components/                   # Reusable Radix / shadcn-style UI primitives
├── eval/                         # Promptfoo evaluation configuration (eval/promptfoo/)
├── infra/
│   └── cloudflare-scheduler/     # Cloudflare Worker cron trigger + unit tests
├── lib/
│   ├── agent/                    # Autonomous discovery, evaluation, research, and pipeline orchestration
│   ├── auth/                     # Supabase auth context and workspace provisioning
│   ├── automation/               # Job queue, retry calculation, and publication dispatcher
│   ├── content/                  # Generator, prompts, provenance, quality gate, schemas, voice profile
│   ├── db/                       # StorageBackend interface, SupabaseBackend, MemoryBackend
│   ├── email/                    # Transactional email service (Brevo / mock)
│   ├── llm/                      # Scoped Groq/Gemini providers, failover, and budget guards
│   ├── publication/              # Eligibility checks, permissions, timezone resolution, reconciliation
│   ├── publishing/               # LinkedIn REST publisher and platform registry
│   ├── security/                 # AES-256-GCM encryption and user credential loaders
│   ├── social/                   # LinkedIn OAuth 2.0 flow and token lifecycle
│   ├── sources/                  # HackerNews, GitHub, arXiv, and RSS fetchers
│   └── trending/                 # Shared trending batch cache, ranking, and midnight sweep
├── public/                       # Static assets
├── scripts/                      # Automated unit, integration, and regression test suites
├── supabase/
│   └── migrations/               # PostgreSQL schema, RLS policies, and RPC migrations (0001–0021)
├── vercel.json                   # Vercel project configuration (no Vercel Cron required)
└── package.json                  # Dependencies and npm scripts
```

---

## Getting Started

### 1. Clone and Install Dependencies

```bash
git clone https://github.com/Rahulkumar0407/Sociq.git
cd Sociq
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and populate your credentials (never commit `.env.local`):

```bash
cp .env.example .env.local
```

### 3. Database Setup

Apply the SQL migrations in `supabase/migrations/` (`0001_init_schema.sql` through `0021_welcome_email_claims.sql`) to your Supabase project, then verify schema connectivity:

```bash
npm run db:verify
```

### 4. Start Local Development & Build

```bash
npm run dev       # Start Next.js dev server on http://localhost:3000
npm run typecheck # Run TypeScript compiler check (tsc --noEmit)
npm run build     # Build optimized production bundle
```

---

## Environment Variables

| Variable | Purpose | Example Placeholder |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public Supabase client key (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) | `<supabase-publishable-key>` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only privileged Supabase key for background cron jobs | `<supabase-service-role-key>` |
| `SOCIQ_ENCRYPTION_KEY` | 32-byte key for encrypting OAuth tokens and user LLM keys | `<32-byte-hex-or-base64-key>` |
| `CRON_SECRET` | Shared secret authenticating Cloudflare Worker cron calls | `<random-cron-secret>` |
| `LINKEDIN_CLIENT_ID` | LinkedIn OAuth 2.0 application client ID | `<linkedin-client-id>` |
| `LINKEDIN_CLIENT_SECRET` | LinkedIn OAuth 2.0 application client secret | `<linkedin-client-secret>` |
| `LINKEDIN_REDIRECT_URI` | Registered LinkedIn OAuth callback URL | `http://localhost:3000/api/social-accounts/callback` |
| `ALLOW_DEV_LOGIN` | Enables `/api/auth/dev-login` in `NODE_ENV=development` only (ignored in production) | `false` |

> **Note:** `GROQ_API_KEY` and `GEMINI_API_KEY` are **not** required deployment environment variables. Users add their own Groq or Gemini keys in **Settings → AI Provider**.

---

## Testing

SOCIQ separates verification into distinct layers:
- **Unit & Offline Integration Tests (`MemoryBackend` + Fake Clocks):** Validate schema parsing, factual provenance, length resilience, midnight timezone sweeps, and role/permission guards without external APIs.
- **Mocked Provider Transport Tests:** Exercise the real `LinkedInPublisher` and `processAutomationBatch` pipeline while intercepting outbound `fetch` calls to `api.linkedin.com/rest/posts` and LLM endpoints.
- **Browser Tests (Playwright):** Verify authenticated dashboard navigation, mobile drawers, Studio editing, and Settings persistence against a running Next.js server.
- **Live Integration Verification:** Reserved for explicitly authorized smoke checks against live Groq/Gemini and LinkedIn OAuth.

Verified commands (all exiting `0` in pre-release verification):

```bash
npm run typecheck
npm run build
npm run test:content
npm run test:content-schemas
npm run test:autopilot-validation
npm run test:publication-permissions
npm run test:platform-availability
npm run test:linkedin
npx tsx scripts/test-scheduler-regression.ts
npx tsx scripts/test-phase4-publisher.ts
npx tsx scripts/test-sprint3-midnight-and-autopublish.ts
npx tsx scripts/test-sprint4-scheduler-and-consent.ts
npx tsx scripts/test-configurable-scheduling.ts
node --test infra/cloudflare-scheduler/test/index.test.js
```

---

## Deployment

1. **Supabase:** Ensure migrations `0001`–`0021` are applied and RLS policies are active.
2. **Vercel (Next.js App):** Set all production environment variables (`CRON_SECRET`, Supabase keys, `SOCIQ_ENCRYPTION_KEY`, `LINKEDIN_*` with production callback `https://<domain>/api/social-accounts/callback`, and `EMAIL_DELIVERY_ENABLED=true` once QA completes). No Vercel Cron Jobs are required. Note that `/api/cron/trending` declares `maxDuration = 300`, which requires Vercel Pro or Fluid Compute if invoked on Vercel (Hobby caps at 60s).
3. **Cloudflare Worker (`infra/cloudflare-scheduler/` — Single Scheduler):** Deploy with `npx wrangler deploy` and set `npx wrangler secret put CRON_SECRET`. The Worker triggers `/api/cron/publish`, `/api/cron/notifications`, and `/api/agent/run?mode=midnight` every minute (`* * * * *`), `/api/publications/reminders/process` on publish-sweep failure, and `/api/cron/trending` daily (`30 18 * * *`). Supports `QA_DISCOVERY_ONLY=true` + `QA_WORKSPACE_ID` for isolated QA verification.

---

## Known Limitations

- **LinkedIn Text Only:** Media attachments, LinkedIn organization/company pages, Instagram, and X are not supported in this release.
- **Mocked External Publishing in Automated Suites:** End-to-end automated publishing tests use mocked `fetch` transports; live LinkedIn OAuth and external `POST /rest/posts` execution require an authorized member account in the deployed environment.
- **Pending Live Cron Verification:** Configurable scheduling, failure classification, and `/api/cron/trending` are verified locally and in offline/Playwright suites, while live Cloudflare Worker → deployed Vercel end-to-end scheduled execution remains pending deployment of the latest release.
- **Best-Effort Scheduling Precision:** Minute-level sweeps process up to `3` due workspaces per tick.
- **Deterministic Grounding Scope:** `analyzeProvenance` catches common unverified numbers and fabricated first-person anecdotes, but deterministic rules cannot guarantee zero hallucinations across all phrasing.
- **External Provider Rate Limits:** Free-tier LLM rate limits (e.g., Groq 8,000 TPM) can trigger failover to Gemini.

---

## Future Scope

- LinkedIn image/document media attachments and organization page support.
- Re-enabling X and Instagram adapters behind the existing `SocialPublisher` registry.
- Dedicated analytics and post-performance feedback loops into editorial ranking.
