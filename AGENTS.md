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

## 5. VALIDATION CHECKLIST BEFORE COMPLETION

Before considering any frontend task complete:
- [ ] `npx tsc --noEmit` passes with 0 errors.
- [ ] `npm run build` succeeds cleanly.
- [ ] No regression in existing routes (`/`, `/dashboard`, `/create`, `/login`, `/auth/login`).
- [ ] Verified at mobile (390px) and desktop (1120px+) viewports.
- [ ] Verified light mode and dark mode appearance.
- [ ] Validated against `/design/DESIGN.md` and `/design/components.md`.
