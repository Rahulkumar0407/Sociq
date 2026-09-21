---
name: sociq-design
description: |
  Create and refine distinctive, production-grade frontend UI for the SOCIQ application.
  Enforces the SOCIQ DESIGN.md visual contract, semantic tokens, reusable component architecture,
  accessibility standards, and anti-AI-slop discipline.
triggers:
  - "sociq design"
  - "sociq ui"
  - "sociq frontend"
  - "dashboard ui"
  - "persona command card"
  - "studio ui"
  - "assisted publishing ui"
  - "sociq component"
---

# sociq-design

This skill guides AI agents and engineers in designing, implementing, and refining user interfaces inside SOCIQ. It translates OpenDesign's frontend-design discipline into SOCIQ-specific engineering workflows.

---

## 1. Mandatory Pre-Flight Checklist

Before writing or modifying any UI code in SOCIQ:
1. **Read `/design/DESIGN.md`** — The canonical source of truth for SOCIQ's visual language.
2. **Read `/design/tokens.css`** — Use semantic tokens (`--sociq-color-*`, `--sociq-radius-*`, `--sociq-space-*`, `--sociq-motion-*`).
3. **Read `/design/components.md`** — Reuse existing primitives (`GlassButton`, `GlassInput`, `PersonaCommandCard`, `SociqLogo`, `ThemeToggle`, `MetricLine`, `FadeIn`).
4. **Inspect Existing Code** — Inspect the current screen and neighboring components to maintain architectural parity.
5. **Preserve Functionality** — Never modify Supabase schemas, RLS policies, auth sessions, background workers, or publishing logic for UI convenience.

---

## 2. Core Design Principles for SOCIQ

- **High-Agency Editorial Aesthetic**: Balance calm off-white paper surfaces (`#F7F7F5`) with galactic obsidian dark mode (`#0B0D12` / `#121620`).
- **Accent Restraint**: Electric indigo (`#5B5BF7` / `#6B6BFF`) is reserved for primary actions, active tabs, and telemetry focus. Never wash cards in purple gradients.
- **Anti-AI-Slop**:
  - No decorative code editors or faux command prompts.
  - No glowing blur circles behind standard cards.
  - No generic over-rounded card bloat.
  - No fabricated telemetry or fake analytics graphs.
- **Dual Operating Modes**:
  - `AUTONOMOUS`: Emerald presence dot, pulse animation, automated run countdowns.
  - `MANUAL`: Amber presence dot, on-demand execution triggers, human-in-the-loop review.
- **Assisted Publishing Protocol**:
  - Ensure the human-in-the-loop steps remain clear: Prepare $\rightarrow$ Needs Attention Banner $\rightarrow$ 1-Click Copy & Open Web Composer $\rightarrow$ Confirm Published.

---

## 3. Workflow Steps for Every UI Task

### Step 1: Understand the Product Context
- Determine whether the task affects the **Dashboard**, **Persona Command Card**, **Studio**, **Discover/Pipeline**, **Settings**, or **Landing Page**.
- Identify required operational states: idle, active, loading (`.skeleton`), empty (`EmptyState`), error, and success.

### Step 2: Assemble Using Existing Primitives
- Check `/design/components.md` before creating any new element.
- If a button is needed, use `GlassButton`.
- If a text input is needed, use `GlassInput`.
- If a modal is needed, wrap it with `useModalA11y` for focus trapping and Escape-key support.
- If a layout reveal is needed, use `FadeIn` or `BlurFade`.

### Step 3: Implement Semantic Styling
- Use semantic variables or existing Tailwind color classes (`text-[var(--dash-text-primary)]`, `bg-[var(--dash-bg)]`, `border-[var(--dash-divider)]`).
- Respect typography scale: Geist Sans for headings/body; Geist Mono for metadata, badges, and counters.

### Step 4: Validate Responsiveness & a11y
- Verify layout at **390px** (mobile drawer), **768px** (tablet), **1024px** (desktop), and **1440px** (large).
- Check contrast against background.
- Verify focus indicators are visible on keyboard navigation.
- Ensure animations respect `prefers-reduced-motion: reduce`.

### Step 5: Self-Review & Verification
- Run `npx tsc --noEmit` — must exit with 0 errors.
- Run `npm run build` — ensures no broken imports or SSR hydration mismatches.
- Cross-reference with `/design/DESIGN.md`.
