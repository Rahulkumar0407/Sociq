# SOCIQ Component Specifications

> Canonical reference for reusable UI components across the SOCIQ application.
> Designed for consistency, accessibility, and agent-native extension.

---

## 1. Action Components

### 1.1 GlassButton
- **Source**: `app/components/ui/glass-button.tsx`
- **Purpose**: Primary and high-emphasis action triggers across landing and dashboard.
- **Variants**:
  - `primary`: Solid deep surface (`#111318` light / white dark) with electric indigo hover and slight elevation scale (`hover:scale-[1.01] active:scale-[0.98]`). Used for primary calls to action ("OPEN SOCIQ", "Save Changes", "Publish Now").
  - `secondary`: Subtle outline surface (`bg-white dark:bg-white/5` with `border-slate-300 dark:border-white/12`). Used for secondary actions ("Cancel", "Dismiss", "Configure").
  - `glass`: Translucent backdrop-filtered button (`backdrop-blur-xl bg-white/60 dark:bg-white/5`). Used for floating controls and navbar items.
- **Props**:
  - `isLoading?: boolean` — Swaps label with a spinning SVG and disables pointer events.
  - `icon?: React.ReactNode` — Renders icon prefix with standard 10px spacing.
  - Standard `button` HTML attributes.
- **Accessibility**: Focus ring `focus:ring-4 focus:ring-[#5B5BF7]/20`, `disabled:opacity-60 disabled:cursor-not-allowed`.

### 1.2 Segmented Mode Toggle Pill
- **Source**: `app/dashboard/components/PersonaCommandCard.tsx`
- **Purpose**: High-confidence switcher between `AUTONOMOUS` and `MANUAL` workspace operation.
- **Structure**:
  - Pill wrapper: `bg-black/[0.04] dark:bg-white/[0.06] border border-[var(--dash-divider)] p-1 rounded-2xl`.
  - Active segment: `bg-white dark:bg-white/15 text-[var(--dash-text-primary)] shadow-xs font-mono font-semibold text-xs px-4 py-2 rounded-xl`.
  - Inactive segment: `text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)] font-mono text-xs px-4 py-2`.

---

## 2. Input & Form Components

### 2.1 GlassInput
- **Source**: `app/components/ui/glass-input.tsx`
- **Purpose**: Text inputs with built-in monospace labels, optional leading icons, password show/hide toggles, and glass styling.
- **Visual Rules**:
  - Input container: `rounded-2xl bg-white/70 dark:bg-white/5 border border-slate-300/80 dark:border-white/10 px-4 py-3.5 text-sm`.
  - Focus state: `focus:border-[#5B5BF7] dark:focus:border-[#818CF8] focus:ring-4 focus:ring-[#5B5BF7]/10`.
  - Label: Monospace 12px uppercase label `font-mono text-xs font-medium text-slate-700 dark:text-slate-300`.

### 2.2 Studio Textarea & Prompt Input
- **Source**: `app/dashboard/components/StudioTab.tsx`
- **Purpose**: Input for raw ideas, seed prompts, and platform post edits.
- **Visual Rules**:
  - `rounded-2xl border border-[var(--dash-divider)] bg-white dark:bg-white/[0.03] p-4 text-sm font-sans leading-relaxed`.
  - Accompanied by real-time character count and platform limit warning meter.

---

## 3. Surface & Card Primitives

### 3.1 Persona Command Card
- **Source**: `app/dashboard/components/PersonaCommandCard.tsx`
- **Purpose**: The operational heart of the SOCIQ dashboard. Represents the AI persona, its active status, engine run phase, and workspace mode.
- **Visual Rules**:
  - Outer container: `rounded-3xl bg-black/[0.02] dark:bg-white/[0.025] border border-[var(--dash-divider)] p-6 sm:p-8 relative overflow-hidden`.
  - Aura indicator: Radial blur gradient in top right corner.
  - Avatar: 56x56px rounded-2xl monogram with live status dot.
  - Telemetry: Monospace execution phase badge (`discovering`, `evaluating`, `writing`, `scheduling`, `idle`).
  - Next run countdown: Live countdown timer formatted via `formatTimeUntil`.

### 3.2 MetricLine
- **Source**: `app/dashboard/components/MetricLine.tsx`
- **Purpose**: Horizontal telemetry bar displaying continuous operating numbers (`topicsDiscovered`, `topicsRejected`, `topicsQueued`, `postsPublished`, `rejectionRate`).
- **Visual Rules**:
  - Monospace uppercase stat labels with bold tabular figures.
  - Separated by subtle vertical dividers (`var(--dash-divider)`).

### 3.3 Content Pipeline & Topic Card
- **Source**: `app/dashboard/components/ContentPipeline.tsx` & `DiscoverTab.tsx`
- **Purpose**: Cards displaying discovered research items, editorial evaluation scores (0–100), source tags (HackerNews, GitHub, arXiv, RSS), and decision status.
- **Decision Chips**:
  - `ACCEPTED`: Emerald badge `bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20`.
  - `REJECTED`: Rose badge `bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20`.
  - `PENDING`: Amber badge `bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20`.

---

## 4. Platform & Publishing Primitives

### 4.1 Platform Selector Tabs
- **Source**: `app/dashboard/components/StudioTab.tsx`
- **Purpose**: Switching between platform-specific adaptations of canonical content.
- **Visual Rules**:
  - Displays platform icon, official name, and character counter badge.
  - Active tab uses platform accent tint and bold label.
  - Inactive tab uses muted text with subtle hover brightening.

### 4.2 Platform Indicator Badge
- **Source**: `lib/publication/platforms.ts`
- **Badges**:
  - LinkedIn: `text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20`
  - X: `text-[var(--dash-text-primary)] bg-black/[0.04] dark:bg-white/[0.06] border-[var(--dash-divider)]`
  - Instagram: `text-pink-600 dark:text-pink-400 bg-pink-500/10 border-pink-500/20`
  - Facebook: `text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20`
  - Threads: `text-[var(--dash-text-primary)] bg-black/[0.04] dark:bg-white/[0.06] border-[var(--dash-divider)]`

### 4.3 Assisted Publishing Action Bar
- **Source**: `app/dashboard/components/StudioTab.tsx` & `NeedsAttentionSection.tsx`
- **Purpose**: Human-in-the-loop publishing execution.
- **Elements**:
  1. `Copy Post Text`: Button with immediate "Copied!" checkmark feedback.
  2. `Open [Platform] Composer ↗`: Direct link to web composer.
  3. `I have published this post`: Confirmation button that commits `user_published` status to Supabase.

---

## 5. Modal & Overlay Primitives

### 5.1 SocialAccountsModal
- **Source**: `app/dashboard/components/SocialAccountsModal.tsx`
- **Purpose**: Connecting, disconnecting, and inspecting LinkedIn, X, and Instagram OAuth credentials.
- **Accessibility**: Controlled via `useModalA11y`, Escape key closes, background click dismisses, focus trapped inside modal.

### 5.2 OnboardingModal
- **Source**: `app/dashboard/components/OnboardingModal.tsx`
- **Purpose**: Guiding new users through persona setup, domain interests, and operating mode selection.

### 5.3 SchedulingModal
- **Source**: `app/dashboard/components/StudioTab.tsx`
- **Purpose**: Setting publication schedule date/time, delivery mode (`assisted` vs `direct_api`), and reminder offset (5, 15, 30, 60 minutes).

---

## 6. Feedback & Utility Primitives

### 6.1 Skeleton Loading Blocks
- **CSS Utility**: `.skeleton` in `app/globals.css`
- **Visual**: Linear gradient shimmer moving across `var(--border-subtle)` at 1.8s loop.
- **Radius**: `rounded-md` or `rounded-lg` matching target content container.

### 6.2 EmptyState
- **Source**: `app/dashboard/components/EmptyState.tsx`
- **Purpose**: Graceful zero-data representation across topics, content variants, scheduled posts, and activity feeds.
- **Structure**: Muted icon, clear heading, concise explanation, and primary action button to seed or trigger the state.

### 6.3 ThemeToggle
- **Source**: `app/components/ui/ThemeToggle.tsx`
- **Purpose**: Seamless switching between Light and Dark mode using `next-themes` and View Transitions API where supported.
