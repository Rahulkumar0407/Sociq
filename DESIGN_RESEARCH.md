# DESIGN RESEARCH SUMMARY — SOCIQ landing revamp

Sources consulted: `vercel-labs/web-design-guidelines` (fetched live),
`Leonxlnx/taste-skill` (full SKILL.md, 17 sub-skills),
`VoltAgent/awesome-design-md` (68 brand DESIGN.md analyses, incl. `vercel/`,
`linear.app/`, `stripe/`, `posthog/`, `superhuman/`), Inspo MCP (real capture
archive, `recommend` + `component-playground` exemplars + reference JSX).

---

## 1. Product truth — what the landing page is allowed to claim

Audited against `lib/agent/*`, `lib/content/*`, `lib/publication/*`,
`lib/publishing/*`, `supabase/migrations/*`. This constrains every claim.

### Verified facts, safe to state

| Fact | Source |
|---|---|
| 4 discovery sources: Hacker News, GitHub, arXiv, 8 research RSS feeds | `discovery.ts:21`, `rss.ts:5-14` |
| Per-source caps 12/10/12/14 = 48 | `discovery.ts:21` |
| `MAX_EVALUATED_PER_CYCLE = 20` | `pipeline.ts:18` |
| 5 judge dimensions, 20 pts each, sum 0-100 | `judge.ts:28-37` |
| `ACCEPT_THRESHOLD = 75` (LLM path), 60 heuristic fallback | `judge.ts:14,17` |
| Angle selection is **fully deterministic, zero LLM calls** | `angles.ts:1-11` |
| 10 angle classes; 8 specific, 2 universal fallbacks | `angles.ts:23-33` |
| 2-4 candidates max (`.slice(0,4)`), fixed `CLASS_PRIORITY` tie-break | `angles.ts:380,136-147` |
| 6 weighted dimensions in angle score: 3/2/3/2/1/2 | `angles.ts:528-534` |
| Evidence caps: keyFacts 5, claims 3, examples 3, uncertainty 3, caveats 3, 220 chars each | `evidence.ts:73-80` |
| 6 provenance labels, classified with **no model call** | `provenance.ts:13-19,269-343` |
| 29 deterministic quality-gate defect codes | `qualityGate.ts` |
| Rewrite rule: one high **or** two mediums → exactly one rewrite attempt | `qualityGate.ts:688-691` |
| Rewrite accepted only if **strictly better** (fewer highs, or zero highs + fewer mediums) | `generator.ts:558-576` |
| 6 Story Bank categories, hand-entered, workspace-scoped, RLS | `0010_persona_stories.sql:22` |
| Max 2 stories retrieved per draft; rotation excludes last 10 | `stories.ts:139` |
| Platform budgets: LinkedIn 3000/2800, X 280/260, IG 2200/2000, FB 5000, Threads 500 | `platforms.ts:25-106` |
| Only LinkedIn, X, Instagram have network publishers | `registry.ts:11-14` |
| `delivery_mode` default `'assisted'` | `0006_assisted_publishing.sql:23` |
| Hard assertion: assisted publication can never reach a network publisher | `dispatcher.ts:788-807` |
| Cadence: 3h minimum gap, 4 posts / 24h | `cadence.ts:3-4` |
| Cycle interval 30 min | `0007_automation_jobs.sql:57` |
| Persona: name, expertise, audience, tone, style, rules | `types/index.ts:403-417` |
| Two modes: `autonomous` \| `manual` | `types/index.ts:126` |
| 6 engine phases polled live at 2500ms | `lib/dashboard/service.ts:27-37` |
| Blind shadow reranker, no vote, **off by default** | `semanticRerank.ts:20-24` |

### ❌ Claims that are FALSE — must not appear anywhere

1. **"Learns from your feedback / past performance / gets better over time."**
   Definitively false. There is no learning module, **no performance table at
   all** (no impressions/likes/reach/clicks anywhere in the schema), and
   `user_published` is a terminal state that feeds nothing back. Every
   "memory" mechanism is a static avoid-list (recent titles for novelty
   scoring, story rotation, a monotone `duplicatesAvoided` counter). The
   Analytics tab is an explicit truthful empty state.
   *Allowed instead:* "It remembers what it published and will not repeat itself."
2. **"An AI editor picks the best angle."** Angle selection is arithmetic.
   The blind reranker is shadow-only and off unless `SEMANTIC_RERANK_MODE=shadow`.
3. **"Publishes to all six networks."** Only 3 platforms have publishers, and
   LinkedIn is text-only (`MEDIA_NOT_YET_SUPPORTED`).
4. **"Posts automatically on a schedule out of the box."** `vercel.json` has no
   `crons` block; something outside the repo drives the endpoint.
5. **"Enforces structural variety."** `lib/content/structure.ts` is measurement
   only, imported solely by `scripts/`. Measured corpus shows
   `questionEndingRate: 0.92` — homogeneity.
6. **"Learns your stories / auto-onboards."** Every Story Bank row is typed by hand.

### Honesty requirement adopted

The candidate dataset and the three personas are **representative example
content**, not captured telemetry. The page states this once, plainly. An
audit that flags the scrupulous numbers but lets invented examples pass as
measured is not scrupulous.

---

## 2. Design research — composition and interaction principles

### From `taste-skill` (rules applied as written)

| Rule | Consequence for SOCIQ |
|---|---|
| Section-number eyebrows are the #1 violated tell | **Remove `01 SUBTRACTION` … entirely.** Cap at ~2-3 plain-language eyebrows page-wide. |
| Em-dash is completely banned | Strip every visible `—` and `–`. |
| Middle-dot rationed to 1 per line | Stop using `·` as the default joiner. |
| Split-header ban | "Big left headline + small right paragraph" is not a section header. Stack, or give the right column a real control. |
| Section-layout-repetition ban | 8 sections ⇒ ≥4 layout families; a family appears at most once. |
| Hero must fit first viewport, ≤4 text elements, `pt-24` cap | Hero is type-light and object-dominant. |
| Motion must be motivated | A scroll-triggered animation must articulate *what product behaviour it shows*. |
| `window.addEventListener("scroll")` is a hard ban | Migrate the two remaining listeners to Motion `useScroll`. |
| No nested card stacks, no giant boxed wrappers | One framing move per section. |
| No div-based fake product UI | Product objects must render **real** SOCIQ data, which is exactly what makes them legitimate here. |
| Copy self-audit | Every visible string re-read before ship. |

**Two overrides applied, documented:** Instrument Serif and the warm
cream/berry palette are named brand decisions in `product.md`, which is the
skill's own stated override path for both bans.

### From `web-design-guidelines` (all applied)

`aria-label` on every icon-only control · `<label>` or `aria-label` on the
range input · `aria-live="polite"` on the survivor count · `aria-hidden` on
decorative canvases and icons · `:focus-visible` rings on every interactive
element · `text-wrap: balance` on headings · `tabular-nums` on every number ·
curly quotes · `prefers-reduced-motion` on all motion · depth-tested shadows
tinted to background, never pure black.

### From Inspo captures (`component-playground` family)

- **Arc/Dia**: headline + CTA stack in the upper third, the real product
  surface in the lower two-thirds. *Text light, visual heavy.* That ratio is
  the hero target.
- **E2B**: three browser windows in depth, bottom-cropped, lower 40%. Stacked
  depth communicates "there is a system behind this."
- **Feather**: the product object is the page; controls are sparse and
  right-aligned; one giant canvas, no card grid.
- **Feedly**: two-tone band sections, each an asymmetric product composition.
  *Rhythm by tonal shift, not by layout repetition.*
- **DesignMaestro**: a real dark UI screenshot as the hero, occupying the
  lower 65%, with the flare-of-colour bleeding from its edge.

Common thread: **none of them use a card grid in the hero, and none put prose
above the fold.** The hero object is the argument.

---

## 3. Visual system reset

**The rule change:** previously the Solar Flare was the only thing with visual
interest, which is precisely why every section looked the same. Now the
product objects carry the interest and the flare is atmosphere. Concretely:

| | Before | After |
|---|---|---|
| Flare | full-bleed, `opacity-100`, behind all 9 viewports | `opacity-0.5` base, **routed per section** via a scroll-driven intensity: loud at hero/CTA, near-flat behind product sections |
| Surfaces | one transparent-on-cream treatment | three tonal zones: **flare field** (hero, CTA) → **calm paper** (product sections, flare pulled to 0.18) → **ink band** (revision) |
| Hierarchy | serif statement = the visual | serif statement is the *caption*; the object is the visual |
| Eyebrows | 8 numbered labels | 2 (hero eyebrow + one CTA label) |
| Radius | 20px surfaces, 12px controls, 8px chips — inconsistent | one scale, documented: 24px object, 12px control, 999px only for genuinely pill shapes |

---

## 4. Hero concept decision

**Rejected:** the previous hero's field-of-fragments + centred serif block. It
was elegant and it read as a title page.

**Chosen: THE SIEVE.** Twenty real candidate cards, laid out in depth on a
turnable queue. The visitor drags the queue; whichever card crosses the
threshold plane is **promoted** — pulled forward, squared up, sharpened, and
its judged score inked. Everything behind it stays defocused and dimmed.

Why this and not something more sculptural:

1. **It is only true for SOCIQ.** The thing that makes an agent different is
   that it discards. There is no way to swap in another logo and keep the hero.
2. **The visitor operates the product, not a metaphor.** Dragging the queue
   *is* the judge. You feel the 19 that fail.
3. **It is legible at a glance and legible when blurred.** One sharp card in a
   receding field reads as "selection" with zero text.
4. **It degrades gracefully.** Static fallback = the same composition rendered
   as a flat CSS stack; reduced-motion = one composed frame.

The 3D does real work: analytic circle-of-confusion (focus *is* judgment),
a baked two-band atlas for true depth of field, per-card yaw so the queue
reads as a held hand rather than a sprite sheet, and depth-recording so the
ranking reads as distance.

---

## 5. Section structure — 8 layout families, no repeats

| # | Family | Communicates |
|---|---|---|
| 1 | **Immersive spatial hero** — full-bleed queue, type overlaid in negative space | 20 in, 1 out |
| 2 | **Giant interactive object** — threshold as a physical rail, full-width, controls in the object not beside it | the sieve |
| 3 | **Split-screen product demo** — 3 large candidate cards, click to inspect, deterministic winner resolves | commitment |
| 4 | **Horizontal transformation band** — one argument fanning into 3 native surfaces on a rail | platform adaptation |
| 5 | **Centred single-sentence object** — the gate working on one draft, provenance as a spine | evidence |
| 6 | **Ink archive band** — pull a card from a 6-deep archive | Story Bank |
| 7 | **Full-bleed dark takeover** — the deletion, visitor-triggered | revision |
| 8 | **Split with a real plate** — dark Needs Attention surface + real buttons, state changes on click | consent |

CTA: typography-led pause.

---

## 6. Copy budget

Target: 40-60% cut from ~2,400 words of visible prose.

Rules applied: a sentence exists only if a visual cannot carry it. No
paragraph explains an interaction the visitor has already performed. Numbers
appear as states, never as a statistics block.