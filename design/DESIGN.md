# SOCIQ Design System

> Category: Autonomous AI Content & Digital Presence Engine
> Sourced from SOCIQ production codebase. Canonical visual design contract and design intelligence layer for engineering agents and human creators.

---

## 1. Product Identity & Design Direction

### 1.1 Visual Personality
SOCIQ is not a generic AI SaaS generator or a playful consumer toy. It is an **autonomous digital presence operating system** — a high-agency, executive-grade intelligence instrument that curates research, synthesizes editorial insights, adapts content across multi-platform networks, and automates publishing cadences.

Its visual personality is characterized by:
- **Calm, High-Agency Precision**: High contrast, crisp borders, legible monospace telemetry, and restrained elevation.
- **Obsidian & Light Editorial Surfaces**: Clean off-white paper tones (`#F7F7F5`) in light mode; deep galactic obsidian (`#0B0D12` / `#121620`) in dark mode.
- **Electric Indigo Accent**: Sparing, focused pops of electric indigo (`#5B5BF7` in light mode, `#6B6BFF` in dark mode) indicating active processing, high-confidence selection, and primary action targets.
- **Telemetry-Rich Honesty**: Real status states, exact timestamps, live countdowns, actual rejection rates, and clear differentiation between autonomous and manual actions.
- **Dual Operating Modes**: Clear visual distinction between autonomous mode (emerald pulse, automated cadence) and manual mode (amber state, human approval triggers).

### 1.2 Anti-AI-Slop & Craft Discipline
Every design decision in SOCIQ must reject the prevalent clichés of generic AI products:
- **NO Generic Purple-Blue Gradients**: Do NOT paint arbitrary multi-stop gradient washes across cards or text headings. Backgrounds are clean and structural.
- **NO Meaningless Glowing Blobs**: Accent glow is reserved strictly for atmospheric hero lighting and active engine telemetry. Never position random floating blur circles behind standard dashboard cards.
- **NO Over-Rounded Card Bloat**: Border radii follow an intentional scale (10px for small cards, 16px/20px for content containers, 24px/32px for the Persona Command Card).
- **NO Fake Analytics or Hallucinated Charts**: Only render charts and stats when bound to real telemetry (`topicsDiscovered`, `topicsRejected`, `postsPublished`, `rejectionRate`).
- **NO Decorative Code Snippets**: Do not add fake code blocks or decorative terminals where user-facing content belongs.
- **NO Compromising Backend Contracts**: Never modify Supabase schemas, RLS rules, OAuth tokens, or API boundaries to make UI implementation easier.

---

## 2. Color Palette & Semantic Roles

Colors are declared as semantic variables in `/design/tokens.css` and mapped across light and dark themes.

### 2.1 Backgrounds & Surfaces
| Semantic Role | Light Mode Token | Dark Mode Token | Usage |
| :--- | :--- | :--- | :--- |
| **Page Background** | `#F7F7F5` | `#0B0D12` | Root html/body canvas |
| **Sidebar Background** | `#F5F5F3` | `#0C0E14` | Fixed left navigation rail |
| **Dashboard Background**| `#FAFAFB` | `#08090D` | Main dashboard scroll area |
| **Surface (Default)** | `#FFFFFF` | `rgba(255, 255, 255, 0.055)` | Standard cards, panels, feed items |
| **Surface Raised** | `#FFFFFF` | `#121620` | Modals, dropdowns, floating inspect panels |
| **Surface Muted** | `#EFF0ED` | `#121620` | Secondary wells, code blocks, search inputs |
| **Surface Deep** | `#111318` | `#0B0D12` | Dark button base, high-contrast badges |

### 2.2 Borders & Dividers
| Semantic Role | Light Mode Token | Dark Mode Token | Usage |
| :--- | :--- | :--- | :--- |
| **Border Default** | `rgba(17, 19, 24, 0.12)` | `rgba(255, 255, 255, 0.12)` | Card outlines, input borders |
| **Border Subtle** | `rgba(17, 19, 24, 0.06)` | `rgba(255, 255, 255, 0.06)` | Table dividers, sidebar separation |
| **Border Hover** | `rgba(17, 19, 24, 0.20)` | `rgba(255, 255, 255, 0.22)` | Interactive card hover boundaries |

### 2.3 Typography & Text Tiers
| Semantic Role | Light Mode Token | Dark Mode Token | Purpose |
| :--- | :--- | :--- | :--- |
| **Text Primary** | `#0F1115` | `#F0F2F5` | Page titles, post headlines, primary labels |
| **Text Secondary** | `#64697B` | `#8A91A4` | Body descriptions, metadata, subtitles |
| **Text Muted / Tertiary** | `#9CA3B0` | `#555D72` | Timestamps, character counters, disabled state |

### 2.4 Brand Accent & Engine Indigo
| Token Name | Light Value | Dark Value | Purpose |
| :--- | :--- | :--- | :--- |
| `--sociq-color-accent` | `#5B5BF7` | `#6B6BFF` | Primary buttons, active tabs, focus rings |
| `--sociq-color-accent-hover`| `#413ede` | `#5B5BF7` | Interactive button hover |
| `--sociq-color-accent-soft` | `#E9E9FF` | `rgba(107, 107, 255, 0.14)`| Active badge background, soft pill backdrops |
| `--sociq-color-accent-glow` | `rgba(91,91,247,0.18)`| `rgba(107,107,255,0.25)` | Atmospheric hero glow, engine run halo |

### 2.5 Status Indicators
- **Success / Autonomous Online**: Emerald (`#10B981`, soft background `rgba(16, 185, 129, 0.10)`, border `rgba(16, 185, 129, 0.20)`). Denotes active autonomous execution, accepted topics, published posts.
- **Warning / Attention / Manual Mode**: Amber (`#F59E0B`, soft background `rgba(245, 158, 11, 0.10)`, border `rgba(245, 158, 11, 0.20)`). Denotes manual mode, pending publication approval, missing connected accounts, incomplete persona.
- **Error / Rejected / Overdue**: Rose (`#F43F5E`, soft background `rgba(244, 63, 94, 0.10)`, border `rgba(244, 63, 94, 0.20)`). Denotes failed runs, rejected topics, API errors.
- **Info / Processing**: Sky Blue (`#0284C7`, soft background `rgba(2, 132, 199, 0.10)`, border `rgba(2, 132, 199, 0.20)`).

### 2.6 Social Platform Specific Identity
Platforms maintain their recognizable brand colors while adhering strictly to SOCIQ's border, badge, and card geometry:
- **LinkedIn**: Accent `#0077B5`, badge `text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20`.
- **X (Twitter)**: Accent `#0F1115` (Light) / `#F0F2F5` (Dark), badge `text-[var(--dash-text-primary)] bg-black/[0.04] dark:bg-white/[0.06] border-[var(--dash-divider)]`.
- **Instagram**: Accent `#E1306C`, badge `text-pink-600 dark:text-pink-400 bg-pink-500/10 border-pink-500/20`.
- **Facebook**: Accent `#1877F2`, badge `text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20`.
- **Threads**: Accent `#0F1115` (Light) / `#F0F2F5` (Dark), badge `border-[var(--dash-divider)]`.

---

## 3. Typography Hierarchy

SOCIQ uses **Geist Sans** (`--font-geist-sans`) as the primary UI font and **Geist Mono** (`--font-geist-mono`) for operational metadata, timestamps, character counts, status indicators, and badges.

### 3.1 Type Scale
| Role | Size | Weight | Line Height | Tracking | Font Family |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hero Display** | 4rem – 6.25rem (64px–100px) | 900 (Black) | 0.92 | -0.04em | Geist Sans |
| **Page Title (H1)** | 1.75rem – 2rem (28px–32px) | 700 (Bold) | 1.15 | -0.03em | Geist Sans |
| **Section Title (H2)**| 1.125rem – 1.25rem (18px–20px)| 600 (Semibold)| 1.25 | -0.02em | Geist Sans |
| **Card Header (H3)** | 0.9375rem – 1rem (15px–16px) | 600 (Semibold)| 1.35 | -0.01em | Geist Sans |
| **Body (Default)** | 0.875rem (14px) | 400 (Regular) | 1.55 | 0 | Geist Sans |
| **Body Medium** | 0.875rem (14px) | 500 (Medium) | 1.50 | 0 | Geist Sans |
| **Small / Caption** | 0.8125rem (13px) | 400 (Regular) | 1.45 | 0 | Geist Sans |
| **Micro / Subtext** | 0.75rem (12px) | 400 / 500 | 1.40 | 0 | Geist Sans |
| **Eyebrow / Badge** | 0.6875rem – 0.75rem (11px–12px)| 700 (Bold) | 1.0 | +0.06em (Uppercase) | Geist Mono |
| **Telemetry / Counts**| 0.75rem – 0.8125rem (12px–13px)| 600 (Semibold)| 1.2 | +0.02em | Geist Mono |

---

## 4. Layout & Spacing

### 4.1 Spatial Grid & Structural Shell
- **Dashboard Sidebar Width**: Fixed `240px`. Stays fixed on desktop, folds into an off-canvas drawer with backdrop blur on mobile (`< 768px`).
- **Dashboard Main Content**: Fluid with max-width `1120px` (`--dash-content-max`), horizontally centered, padding `px-4 sm:px-6 md:px-8 py-6 sm:py-8`.
- **Landing Page Container**: Max-width `1280px`, padding `px-4 sm:px-6 lg:px-8`.
- **Modular Base Scale**: 4px base (`4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `40px`, `48px`, `64px`).
- **Card Padding**: Standard `p-5` to `p-6` (20px–24px); Persona Command Card `p-6 sm:p-8` (24px–32px); Compact list items `p-3.5` to `p-4` (14px–16px).

### 4.2 Corner Radii Architecture
- `rounded-xs`: `4px` — micro badges, scrollbar thumbs.
- `rounded-sm`: `6px` — skeleton blocks, status chips.
- `rounded-md`: `10px` — dropdown items, utility buttons, compact inputs.
- `rounded-lg`: `16px` — tab navigation pills, secondary cards.
- `rounded-xl`: `20px` — content preview cards, dialog containers.
- `rounded-2xl`: `24px` — `GlassButton`, `GlassInput`, primary action cards.
- `rounded-3xl`: `32px` — Persona Command Card, hero visual containers.
- `rounded-full`: `9999px` — status indicators, mode switcher pills, avatars.

---

## 5. Core SOCIQ Primitives

### 5.1 Persona Command Card
The **Persona Command Card** is SOCIQ's operational flagship. It anchors the top of the dashboard and represents the active intelligence agent.
- **Identity Monogram**: 56x56px rounded-2xl avatar with initial letter, equipped with a live presence indicator dot (emerald pulse in autonomous, amber in manual).
- **Agent Details**: Name, domain bio snippet, and operational status chip (`ONLINE · AUTONOMOUS` or `ONLINE · MANUAL`).
- **Segmented Mode Switcher**: Pill container (`bg-black/[0.04] dark:bg-white/[0.06]`) housing two distinct buttons: `AUTONOMOUS` and `MANUAL`. The active mode is highlighted with white/translucent card styling and subtle shadow.
- **Engine Telemetry Row**:
  - Live execution phase badge: `idle`, `discovering`, `evaluating`, `writing`, `scheduling`, `completed`, `error`.
  - Next scheduled run countdown / Last run relative time.
  - Manual Trigger button (`Run Engine Now` with Zap icon and loading spinner).
  - Quick action links: `Open Studio`, `Channels`, `Persona Settings`.

### 5.2 Content Studio & Multi-Platform Adaptation
The Studio tab unifies human creative intent with autonomous adaptation:
- **Canonical Idea Field**: Large textarea for raw thought, thesis, or seed prompt.
- **Platform Variant Switcher**: Segmented platform tabs (LinkedIn, X, Instagram, Facebook, Threads) with platform icons and real-time character limit meters.
- **Character Budget Indicator**:
  - LinkedIn: 3,000 char max (warns at 2,800).
  - X: 280 char max (warns at 260).
  - Instagram: 2,200 char max (warns at 2,000). Requires media asset.
- **Actions Bar**: Copy post text, 1-click test, open scheduling modal, regenerate variant.

### 5.3 Assisted Publishing Workflow (Human-in-the-Loop)
SOCIQ enforces an intentional, fail-safe assisted publishing workflow:
1. **SOCIQ Prepares**: The autonomous engine or user schedules a variant. Status is set to `ready`.
2. **Needs Attention Banner**: A high-priority banner surfaces at the top of the dashboard: `[Platform] publication is ready for approval`.
3. **Inspect & Review**: User clicks `Review & Publish` $\rightarrow$ opens the pre-filled publication drawer.
4. **Copy & Launch**:
   - `Copy Post` button: Copies formatted post/caption to clipboard with instant checkmark feedback.
   - `Open [Platform] ↗` button: Launches official platform composer (`linkedin.com/feed/`, `x.com/compose/post`, `instagram.com`).
5. **Confirm Published**: User clicks `I have published this post` $\rightarrow$ marks publication `user_published` in Supabase with timestamp.

### 5.4 Needs Attention & Priority Alert System
Items in `NeedsAttentionSection` are strictly ranked by operational urgency:
1. **Priority 1 (Action)**: Ready publications awaiting human publishing execution.
2. **Priority 2 (Warning)**: Missing social accounts (no channels connected).
3. **Priority 3 (Warning)**: Incomplete persona identity (missing bio or expertise).
4. **Priority 4 (Error)**: Last autonomous cycle failure (with 1-click retry).

---

## 6. Motion & Animation Principles

Motion in SOCIQ communicates state change, hierarchy, and system feedback. It is never purely decorative.
- **Duration Scale**:
  - Micro-interactions (hover, button press): `150ms ease`.
  - Panel transitions, modals, drawers: `250ms cubic-bezier(0.16, 1, 0.3, 1)`.
  - Skeleton shimmer loop: `1.8s ease-in-out infinite`.
  - Autonomous heartbeat pulse: `sociq-pulse` (scale 1.0 to 1.04 over 2s).
- **Entrance Reveals**: Components use `FadeIn` or `BlurFade` with slight vertical offset (`y: 8px`) and staggered delays (`40ms` to `120ms`).
- **Reduced Motion Mandate**: All animations and transitions are nullified when `prefers-reduced-motion: reduce` is active via `@media (prefers-reduced-motion: reduce)` in `tokens.css` and `globals.css`.

---

## 7. Responsive Breakpoints & Viewport Rules

| Breakpoint | Viewport Width | Layout Adaptations |
| :--- | :--- | :--- |
| **Mobile** | `< 768px` (tested at 390px) | Sidebar collapses into drawer; hamburger toggle in header; single-column stacked cards; full-width modal sheets; bottom safe-area padding. |
| **Tablet** | `768px – 1023px` | Sidebar remains visible (condensed padding); 2-column metric cards; studio variant editor stacks below preview. |
| **Desktop**| `1024px – 1439px` | Fixed 240px sidebar; 3-column metric cards; side-by-side studio canonical prompt and variant preview; full inspect drawer. |
| **Large**  | `≥ 1440px` | Maximum 1120px dashboard content width; margins expand gracefully; visual balance maintained. |

---

## 8. Accessibility (a11y) Standards

- **Color Contrast**: All text tiers exceed WCAG 2.1 AA minimums (4.5:1 for body copy, 3:1 for large display).
- **Focus Rings**: Interactive elements feature a high-visibility ring (`focus:outline-none focus:ring-4 focus:ring-[#5B5BF7]/20` in light, `focus:ring-[#818CF8]/25` in dark).
- **Keyboard Navigation**: All modal dialogs utilize `useModalA11y` which traps focus, listens for Escape key dismissal, and returns focus to the triggering element.
- **Semantic Landmark Roles**: `<aside role="navigation">`, `<main>`, `<header>`, `<section>`, `<button type="button">`.
- **Screen Reader Announcements**: State changes such as copied text, loading state, and error toasts provide descriptive aria attributes (`aria-live="polite"`).

---

## 9. Design System Governance for Agents

1. **Canonical Source of Truth**: This document (`/design/DESIGN.md`) is the absolute design authority for SOCIQ.
2. **Tokens First**: Use `--sociq-*` CSS variables from `/design/tokens.css`.
3. **No Breaking Modifications**: Do NOT modify database tables, RLS policies, social token encryption, or publishing API contracts for visual adjustments.
4. **Consistency Over Novelty**: When adding a new view, clone and extend existing components documented in `/design/components.md`.
