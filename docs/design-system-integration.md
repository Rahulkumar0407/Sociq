# OpenDesign Integration & SOCIQ Design System Architecture

This document details the architectural integration of the open-source **OpenDesign** project methodology into SOCIQ as a design-intelligence and frontend-quality layer.

---

## 1. Executive Summary & Integration Boundaries

### What OpenDesign Was Integrated For
- **Design System Methodology**: Adopting OpenDesign's standardized structure (`DESIGN.md`, `tokens.css`, `components.md`) to establish a canonical visual design contract.
- **Frontend Craft & Quality Discipline**: Enforcing OpenDesign's anti-AI-slop discipline, hierarchy rules, accessibility standards, and responsive validation.
- **Agent Workflow & Guardrails**: Standardizing the agent operating protocol via root `/AGENTS.md` and project-local skills (`sociq-design`).
- **Antigravity MCP Readiness**: Registering OpenDesign's stdio MCP server in `~/.gemini/antigravity/mcp_config.json` per the official OpenDesign specification (`od mcp install antigravity`).

### What Was Intentionally NOT Integrated
- **No Monorepo Cloning**: SOCIQ was NOT converted into an OpenDesign fork or monorepo package.
- **No UI Replacement**: SOCIQ's existing frontend (Next.js 16, React 19, Tailwind v4, Geist fonts) was preserved completely.
- **No Unrelated Templates**: OpenDesign's external presentation decks, dating templates, or extraneous skills were omitted.
- **Zero Backend/API Changes**: No modifications were made to Supabase schemas, Row Level Security (RLS) policies, authentication flows, LinkedIn/Instagram/X publishing logic, background workers, or API contracts.

---

## 2. File Map & Directory Structure

```
autonomous-creator/
├── AGENTS.md                         # SOCIQ Agent Operating Constitution & frontend guidelines
├── design/
│   ├── DESIGN.md                     # Canonical visual design contract
│   ├── tokens.css                    # Semantic CSS custom properties
│   └── components.md                 # Reusable component specifications
├── skills/
│   └── sociq-design/
│       └── SKILL.md                  # Project-local agent skill
├── .agents/
│   └── skills/
│       └── sociq-design/
│           └── SKILL.md              # Antigravity workspace-discovered skill
├── docs/
│   ├── design-system-integration.md  # This document
│   └── social-publishing.md          # Social publishing API reference
└── app/
    └── globals.css                   # Links design/tokens.css with Tailwind v4
```

---

## 3. Design System Contracts

### 3.1 `DESIGN.md`
- Located at: `/design/DESIGN.md`
- Canonical visual contract defining:
  - Product identity (autonomous digital presence engine with an editorial obsidian-and-light atmosphere).
  - Semantic color palette (backgrounds, surfaces, borders, text tiers, electric indigo `#5B5BF7` / `#6B6BFF`, status feedback, platform branding).
  - Typography scale (Geist Sans + Geist Mono).
  - Geometry (240px sidebar, 1120px dashboard content width, 1280px landing width).
  - Special SOCIQ primitives (Persona Command Card, Content Studio, Assisted Publishing, Platform Selector, Needs Attention alert ranking).
  - Motion principles (purposeful transitions, 150ms micro, 250ms panels, reduced-motion mandate).
  - Strict anti-patterns (no generic purple-blue gradients, no glowing blobs, no over-rounded card bloat, no fake metrics).

### 3.2 `tokens.css`
- Located at: `/design/tokens.css`
- Linked in `app/globals.css` via `@import "../design/tokens.css";`.
- Declares semantic CSS custom properties:
  - `--sociq-color-background`, `--sociq-color-surface`, `--sociq-color-surface-raised`, `--sociq-color-surface-muted`
  - `--sociq-color-border`, `--sociq-color-border-subtle`, `--sociq-color-border-hover`
  - `--sociq-color-text-primary`, `--sociq-color-text-secondary`, `--sociq-color-text-muted`
  - `--sociq-color-accent`, `--sociq-color-accent-soft`, `--sociq-color-accent-glow`
  - `--sociq-color-success`, `--sociq-color-warning`, `--sociq-color-error`
  - `--sociq-platform-linkedin`, `--sociq-platform-x`, `--sociq-platform-instagram`
  - `--sociq-radius-*`, `--sociq-space-*`, `--sociq-motion-*`
- Fully responsive across light mode and `.dark` theme overrides.

### 3.3 `components.md`
- Located at: `/design/components.md`
- Action components: `GlassButton`, segmented mode switch pills.
- Form controls: `GlassInput`, studio prompt textareas.
- Command surfaces: `PersonaCommandCard`, `MetricLine`, content pipeline cards.
- Modals: `SocialAccountsModal`, `OnboardingModal`, scheduling modal.
- Publishing primitives: platform selector tabs, platform badges, assisted publishing 4-step action bar.
- Feedback: `.skeleton`, `EmptyState`, `ThemeToggle`.

---

## 4. OpenDesign CLI & MCP Configuration

OpenDesign connects to coding agents via Model Context Protocol (MCP) as documented in `apps/daemon/src/mcp-agent-install.ts`:
```bash
od mcp install antigravity
```

This registers the `open-design` stdio server entry into `~/.gemini/antigravity/mcp_config.json`:
```json
{
  "mcpServers": {
    "open-design": {
      "command": "node",
      "args": ["apps/daemon/bin/od.mjs", "mcp", "--daemon-url", "http://127.0.0.1:17456"],
      "env": {
        "OD_DATA_DIR": "/home/rahul/.od"
      }
    }
  }
}
```

When the user launches the OpenDesign local daemon (`pnpm tools-dev` or packaged desktop app), Antigravity can interactively query active design contexts and exchange artifacts via standard MCP tools.

---

## 5. Future Frontend Engineering Workflow

Every future frontend task in SOCIQ must follow this sequential loop:

```mermaid
graph TD
  A[User Request] --> B[Read AGENTS.md]
  B --> C[Read /design/DESIGN.md]
  C --> D[Read /design/tokens.css]
  D --> E[Read /design/components.md]
  E --> F[Inspect Existing Code]
  F --> G[Reuse Existing Primitives]
  G --> H[Implement UI & States]
  H --> I[Visually Review Mobile & Desktop]
  I --> J[Run TypeScript Check & Build]
  J --> K[Validate Against DESIGN.md]
```

1. **User Request**: Receive prompt or issue.
2. **Read `AGENTS.md`**: Refresh constraints, boundaries, and anti-patterns.
3. **Read `DESIGN.md`**: Consult visual contracts and typography/color roles.
4. **Read `tokens.css`**: Pick `--sociq-*` CSS variables.
5. **Read `components.md`**: Identify existing components to reuse.
6. **Inspect Current Implementation**: Trace live state and props.
7. **Reuse Existing Primitives**: Avoid duplicating buttons, inputs, cards, or modals.
8. **Implement**: Build real interface with complete states (idle, loading, empty, error, success).
9. **Visually Review**: Verify responsive viewports (390px, 768px, 1024px, 1440px) and a11y focus rings.
10. **Run Checks**: `npx tsc --noEmit` and `npm run build`.
11. **Validate Against `DESIGN.md`**: Ensure zero aesthetic or architectural regressions.

---

## 6. How to Safely Modify the Design System

If a new feature requires expanding the design system:
1. **Update `tokens.css`**: Add new semantic `--sociq-*` tokens with both light and `.dark` values.
2. **Update `DESIGN.md`**: Document the new token role, purpose, and visual rules.
3. **Update `components.md`**: If a new primitive is created, document its props, interaction states, and accessibility rules.
4. **Run Verification**: Ensure `npx tsc --noEmit` and `npm run build` pass without error.

---

## 7. First Conformance Audit

### What Was Audited
A full conformance audit was performed in order across the 12 primary SOCIQ functional surfaces:
1. **Dashboard Shell & Layout**: `DashboardHeader.tsx`, `DashboardSidebar.tsx`, `MetricLine.tsx`, `page.tsx`
2. **Persona Command Card**: `PersonaCommandCard.tsx`
3. **Needs Attention Section**: `NeedsAttentionSection.tsx`
4. **Content Studio**: `StudioTab.tsx`
5. **Content Editor**: `ContentInspector.tsx` & prompt inputs
6. **Platform Previews**: Social card adapters (LinkedIn, X, Instagram)
7. **Assisted Publishing**: Copy, Open Platform Composer, and Publish Confirmation controls
8. **Scheduling UI**: `UpcomingSchedule.tsx` & modal controls
9. **Social Account Management**: `SocialAccountsModal.tsx`
10. **Settings**: `SettingsTab.tsx`
11. **Notifications & Activity Stream**: `AIActivityStream.tsx`
12. **Landing Page**: `LandingPage.tsx`, `LandingNavbar.tsx`, `HeroSection.tsx`

### Inconsistencies Found & Categorization
- **Category A (Safe Consistency Issues Found)**:
  - Missing keyboard `focus-visible` accessibility rings across action buttons in `DashboardHeader.tsx`, `SettingsTab.tsx`, `AIActivityStream.tsx`, `ContentInspector.tsx`, `DiscoverTab.tsx`, `ContentTab.tsx`, and `LandingNavbar.tsx`.
  - Inconsistent non-standard focus outline classes (`outline-hidden` in `UpcomingSchedule.tsx` and `ContentInspector.tsx` instead of standard `outline-none`).
  - Badge color drift in `AIActivityStream.tsx` using hardcoded purple (`text-purple-600 dark:text-purple-400 bg-purple-500/10`) for "WRITTEN" events rather than canonical SOCIQ indigo.
- **Category B (Medium-Risk Improvements Identified — Deferred)**:
  - Consolidating modal backdrop blur layers across custom drawer sheets and dialogs into a shared layout wrapper.
- **Category C (Larger Redesign Opportunities — Deferred)**:
  - Interactive calendar Gantt timeline for scheduled publication cadences.

### Category A Fixes Implemented
1. **Focus Ring Normalization**:
   - `DashboardHeader.tsx`: Added `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50` on Setup Guide, Notification indicator, and Channel buttons.
   - `UpcomingSchedule.tsx`: Normalized focus outline to `focus-visible:outline-none`.
   - `AIActivityStream.tsx`: Added focus-visible rings to filter pill buttons and converted "WRITTEN" badge to canonical SOCIQ indigo (`text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20`).
   - `ContentInspector.tsx`: Normalized modal outline to `outline-none` and added focus rings to Close and Copy buttons.
   - `SettingsTab.tsx`: Added focus-visible rings to Save Persona button.
   - `DiscoverTab.tsx` & `ContentTab.tsx`: Added focus rings to primary triggers and item action buttons.
   - `LandingNavbar.tsx`: Added focus rings to CTA button and mobile menu toggle.
2. **Tokens & Theme Consistency**:
   - Replaced ad-hoc purple palette reference with canonical indigo token.

### Improvements Intentionally Deferred
- Shared modal wrapper extraction (deferred to maintain zero regression risk on existing active modals).
- Advanced calendar multi-view modes (deferred as existing list view is tested and functional).

### Remaining Design-System Gaps
- None affecting the core design contract. All 12 primary areas conform to `DESIGN.md` and semantic tokens.

