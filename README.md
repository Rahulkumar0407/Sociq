# Sociq — Autonomous AI Content & Studio Engine

Sociq is a production-grade autonomous content operating system built on **Next.js 16** (App Router, Turbopack, React 19) and **Supabase** (Auth, PostgreSQL, Row Level Security).

It unifies two major workflows on a single underlying content architecture:
1. **Sociq Studio**: Human-directed topic ideation, multi-platform variant adaptation (LinkedIn, X, Instagram, Facebook, Threads), media management, and publication scheduling.
2. **Sociq Autopilot**: Autonomous topic discovery (HackerNews, GitHub, arXiv, RSS), 5-dimensional editorial evaluation, research, post generation, validation, and scheduled publication.

---

## Architectural Highlights

- **Unified Content Architecture**: `ContentIdea` → `Content` (canonical piece) → `ContentVariant` (platform-specific adaptation) → `Publication` (scheduled/published attempt) + `MediaAsset`.
- **Multi-Tenant Workspace Isolation**: Every entity belongs to a `workspace_id`. Cross-workspace reads and writes are blocked at both the PostgreSQL Row Level Security (RLS) layer and the application storage backend.
- **Role-Based Access Control**: `owner`, `admin`, `editor`, and `viewer` roles enforced natively in database policies.
- **Active Workspace Context**: Cookie-based secure tenant switching with server-side membership verification.
- **Fail-Loud Production Storage**: Guaranteed persistence using Supabase PostgreSQL with strict schema constraints.

---

## Quickstart

```bash
# 1. Install dependencies
npm install

# 2. Configure environment (.env.local)
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>

# 3. Verify Database Schema and RLS
npm run db:verify
npm run test:rls

# 4. Start local development server
npm run dev
```

---

## Test Suites

```bash
npm run test:auth      # Supabase Auth provisioning & workspace context tests
npm run test:tenancy   # Multi-tenant isolation test suite
npm run test:storage   # StorageBackend and MemoryBackend unit tests
npm run test:rls       # Live PostgreSQL Row Level Security test suite
npm run db:verify      # Remote Supabase table and column verification
```

---

## Tech Stack

- **Framework**: Next.js 16.3.1 (Turbopack, React 19)
- **Database & Auth**: Supabase PostgreSQL + Supabase SSR Auth + Row Level Security (RLS)
- **Styling**: Tailwind CSS + Framer Motion + Three.js Neural Visualizer
- **LLM / AI**: Google Gemini via the server-side `v1beta/generateContent` REST API
