<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# SOCIQ Agent Operating Constitution & Frontend Quality Guidelines

This file establishes the canonical engineering, architectural, and frontend design rules for any AI agent working on the SOCIQ codebase.

## PRODUCT CONTEXT

Before proposing, modifying, or creating product or frontend code, read [`product.md`](./product.md). Treat it as the current canonical SOCIQ product brief and landing-page design direction alongside this file.

---

## ABSOLUTE SAFETY RULES

1. **NEVER run database migrations or schema deployment commands.**
   - Never run `npx prisma migrate`, `prisma migrate`, `supabase migration`, `supabase db push`, or any equivalent command.
   - Never reset, apply, deploy, generate, or modify database migrations as part of an autonomous task.
   - If a task requires a migration or schema deployment, stop before executing it and tell me exactly what must be run manually.

2. **NEVER run `git push` in any form.**
   - Never run `git push`, `git push --force`, `git push --force-with-lease`, or any equivalent.
   - Never push through scripts, npm commands, shell aliases, MCP tools, APIs, or any other indirect mechanism.
   - Git read-only commands such as `git status`, `git diff`, `git log`, `git branch`, and `git show` are allowed.
   - Commits are allowed only when explicitly requested, but commits must NEVER be pushed.

3. **These restrictions apply even when Antigravity is running in YOLO / `--dangerously-skip-permissions` mode.**

4. **Do not attempt to bypass or work around these restrictions using equivalent or indirect commands.**

5. **Before executing a potentially destructive or irreversible command, verify that it does not violate these rules.**

6. **When a prohibited operation is required, do everything else that can safely be completed, then clearly report the blocked operation and the exact manual action required.**

---

## 1. MANDATORY AGENT READING & WORKFLOW PROTOCOL

Before proposing, modifying, or creating any code in this repository:

1. **Read `AGENTS.md` first** (this document).
2. **Read [`product.md`](./product.md)** for the current SOCIQ product brief and landing-page design direction.
3. **Read `/design/DESIGN.md` before any frontend or UI work**.
4. **Read `/design/tokens.css`** to inspect the semantic CSS variables.
5. **Read `/design/components.md`** to inspect existing component contracts.
6. **Inspect the actual source files and existing components** before writing new code.
7. **Reuse existing components and primitives** (`GlassButton`, `GlassInput`, `PersonaCommandCard`, `SociqLogo`, `ThemeToggle`, `useModalA11y`, `MetricLine`, `FadeIn`) rather than creating duplicates.
8. **Preserve SOCIQ's existing visual identity**. Never introduce an alien, competing design language.
9. **DESIGN.md is the source of truth for SOCIQ's visual language** unless the user explicitly requests a deliberate redesign.

---

## 2. STRICT ARCHITECTURAL & BACKEND PRESERVATION RULES

- **Never modify database schemas or migrations** unless explicitly asked.
- **Never alter Supabase Row Level Security (RLS) policies**, tenant isolation boundaries, or storage buckets without explicit user direction.
- **Never modify authentication flows** (`@supabase/ssr`, cookie sessions, dev-login, OAuth exchange routes).
- **Never alter social publishing logic, API contracts, or encryption mechanisms** (LinkedIn API `202601`, Meta Graph API `v20.0`, X OAuth, AES-256-GCM token encryption).
- **Never remove working features or routes** to simplify a frontend task.
- **Never invent or fabricate product functionality, metrics, or user telemetry**. If data is pending or mock, explicitly label it as sample or pending.
- If a proposed UI improvement appears to require a breaking backend change: **STOP and preserve the existing backend contract**.

---

## 3. FRONTEND DESIGN & CRAFT DISCIPLINE

All frontend development in SOCIQ must meet the quality standards pioneered by OpenDesign:

- **Understand the Brief**: Ground all work in SOCIQ's specific identity as an autonomous AI digital presence engine.
- **Commit to Visual Hierarchy**: Clear surface layering (background `#F7F7F5`/`#0B0D12`, surfaces, elevated cards), intentional typography scales (Geist Sans + Geist Mono), and restrained accent usage (`#5B5BF7`/`#6B6BFF`).
- **Complete Interaction States**: Every interactive element must define default, hover, focus-visible, active, disabled, and loading states.
- **Complete Application States**: Always implement loading skeletons (`.skeleton`), empty states (`EmptyState.tsx`), error feedback, and success notifications.
- **Responsive at All Standard Breakpoints**: Test at minimum 390px (mobile), 768px (tablet), 1024px (desktop), and 1440px (large screen).
- **Enforce Accessibility (a11y)**:
  - Contrast ratios must meet WCAG 2.1 AA.
  - Visible focus rings (`focus:ring-4 focus:ring-[#5B5BF7]/20`).
  - Accessible dialogs must use focus trapping and Escape-to-close (`useModalA11y`).
  - Semantic HTML landmarks (`<aside>`, `<main>`, `<header>`, `<section>`).
- **Respect Motion Preferences**: All animations must be bounded and respect `prefers-reduced-motion: reduce`.
- **Anti-AI-Slop Policy**:
  - NO arbitrary purple-blue gradients on content containers.
  - NO meaningless glowing blur circles behind regular cards.
  - NO excessive card borders or card nesting.
  - NO fake analytics graphs or decorative code blocks where real UI belongs.

---

## 4. SPECIAL SOCIQ DOMAIN PRIMITIVES

1. **Persona Command Card**:
   - Represents the autonomous agent persona.
   - Distinct visual representation for `AUTONOMOUS` mode (emerald pulse, live schedule cadence) vs `MANUAL` mode (amber badge, on-demand execution).
   - Live telemetry indicators for engine execution phases (`idle`, `discovering`, `evaluating`, `writing`, `scheduling`, `completed`, `error`).
2. **Content Studio**:
   - Canonical thought genesis $\rightarrow$ platform-specific variant adapters.
   - Enforce character budget limits and warnings (LinkedIn 3000, X 280, Instagram 2200).
3. **Assisted Publishing (Human-in-the-Loop)**:
   - Flow: SOCIQ prepares $\rightarrow$ high-priority banner in Needs Attention $\rightarrow$ user inspects $\rightarrow$ 1-click copies text and opens platform composer $\rightarrow$ user clicks "I have published this post".
4. **Needs Attention Section**:
   - Urgency ordering: Ready publications $\rightarrow$ Missing accounts $\rightarrow$ Incomplete persona $\rightarrow$ Cycle errors.

---

## 5. MANDATORY ENGINEERING SKILL WORKFLOW & ENFORCEMENT

This repository has three installed, discoverable skill suites in `.agents/skills/`:
1. **Superpowers**: Process, brainstorming, implementation planning, strict TDD, systematic debugging, code review, and completion verification.
2. **Addy Osmani Agent Skills**: Production-grade engineering, specification, source-driven ground truth, browser DevTools QA, security hardening, performance, and launch verification.
3. **Impeccable**: Design director craft, visual hierarchy, reference site matching, typography, layout, critique, and polish.

### A. General Engineering Tasks (Mandatory Protocol)
For every non-trivial software task:
1. **Discover & Select Skills First**: Consult `using-superpowers` and `using-agent-skills` before drafting code or modifying files.
2. **Process Precedes Implementation**:
   - Building new features or workflows: Run `brainstorming` $\rightarrow$ `writing-plans` / `spec-driven-development` $\rightarrow$ `executing-plans` / `incremental-implementation`.
   - Bug fixing or unexpected behavior: Run `systematic-debugging` (4-phase root-cause isolation: reproduce $\rightarrow$ isolate $\rightarrow$ diagnose $\rightarrow$ fix) before patching.
3. **Strict Test-Driven Development (TDD)**:
   - Follow `test-driven-development` for behavioral changes: write a failing test first, verify failure, write minimal code to pass, and refactor cleanly.
   - Use `addy-test-driven-development` for JS/TS testing ecosystem patterns (Vitest, RTL, Supertest, Playwright) and test suite structure.
4. **Regression-Prone Areas**:
   - Pay mandatory attention to SOCIQ's core engine: topic ingestion/sieve, LLM prompt generation, OAuth 2.0 token refresh/AES-256-GCM encryption, social publishing API adapters, background cron workers, and notification dispatch.
5. **Quality, Security, and Performance Verification**:
   - Use `code-review-and-quality` and `requesting-code-review` before finalizing.
   - Run `security-and-hardening` on authentication, authorization, external APIs, and secret handling.
   - Apply `performance-optimization` when latency or bundle size impacts user experience.
6. **Report Evidence**:
   - State which skills were invoked and present concrete evidence (test runs, build output, runtime assertions) supporting completion.

### B. UI and Design Tasks
Whenever creating, modifying, or reviewing a user interface:
1. **Invoke Impeccable**:
   - Use the appropriate Impeccable command or reference playbook: `/critique` for UX evaluation, `/polish` for final visual craft, `/typeset` for typography, `/layout` for spacing/rhythm, `/harden` for edge cases, or `/audit` for a11y & quality.
2. **Reference Site Visual Matching**:
   - When matching an external reference (e.g., Modulify funnel), inspect both sites in the browser at identical viewports (1440×900 desktop, 390×844 mobile).
   - Compare layout, element positions, scales, typography, and negative space side-by-side.
   - Iterate on the largest visual discrepancies first.
   - **Do NOT invent a competing visual direction** when asked to match a specific reference.
3. **Harmonize with SOCIQ Identity**:
   - Enforce `/design/DESIGN.md` and semantic tokens in `/design/tokens.css`. Preserve SOCIQ's WebGL Solar Flare canvas and warm pigment aesthetics.
4. **Interactive & Application States**:
   - Every interface must define default, hover, focus-visible, active, disabled, loading (`.skeleton`), empty (`EmptyState`), and error feedback.

### C. Preventing Superficial Compliance
- **Never claim a skill was used unless its instructions and references were actually read and followed.**
- Do not execute heavyweight skills for trivial single-line changes. Perform skill selection intentionally.
- Reconcile overlaps: When multiple skills apply, process skills (Superpowers) establish the execution approach, and domain skills (Addy Osmani, Impeccable, SOCIQ Design) supply the domain specifications.
- Never weaken tests, skip runtime verification, or add bloated architecture merely to check off a checklist item.

---

## 6. VALIDATION CHECKLIST BEFORE COMPLETION

Before considering any task complete:
- [ ] Relevant skills discovered, loaded, and followed.
- [ ] `npx tsc --noEmit` passes with 0 errors.
- [ ] `npm run build` succeeds cleanly.
- [ ] No regression in existing routes (`/`, `/dashboard`, `/create`, `/login`, `/auth/login`).
- [ ] For UI: Verified at mobile (390px) and desktop (1120px+) viewports; verified light and dark mode; validated against `/design/DESIGN.md`.
- [ ] For backend/logic: Tests prove new behavior and protect against regressions.
- [ ] Final report documents which skills were applied and what evidence validates the solution.
