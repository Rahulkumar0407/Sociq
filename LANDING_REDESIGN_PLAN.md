# LANDING_REDESIGN_PLAN

## Current problems

- Eight acts, but most open with the same grammar: mono label, large serif
  heading, one paragraph, then a block. That grammar repeats, so the page
  reads like chapters of a book.
- Too much prose per section. The object should carry the argument; copy is
  currently doing 40% of the work where 100% is needed visually.
- Solar Flare is rationed well but the product objects are often smaller than
  the calm wash around them. Objects need to be bigger.
- Story Bank, Evidence and Revision are three adjacent, overlapping acts on
  the same theme (trust). They merge better than they stand apart.
- The hero's headline ("Everything else passes.") does not pass the 5-second
  test.

## New structure (6 moments + footer)

1. **Hero `#field`** — the queue, full-bleed. Headline "Twenty in. One out."
   One line of support. One CTA. Drag the queue (Three.js volume stays; it IS
   the product). Calm readout strip below the object.
2. **Sieve `#sieve`** — one giant object: draggable accept-threshold against
   the real 20 judged candidates. Statement below the object, not above. One
   sentence of support, nothing else.
3. **Channels `#channels`** — persona spine (whose voice) + one committed
   argument recomposed into LinkedIn / X / Instagram via tabs. Budget bars
   live inside the surface. Object first, title above it but tight.
4. **Ink `#ink`** — one dark band, two statement moments side by side:
   "It only says what it can back." (draft → flagged → corrected, replayable)
   and "It takes it back." (word retraction, replayable). One shared trigger
   row. Story Bank folds in as a small specimen row.
5. **Control `#control`** — assisted publishing. Dark plate + advancing flow,
   driven by real clicks. Review/Autopilot segmented control.
6. **CTA `#cta`** — "Your ideas. Always moving." Flare unrationed again.

## Interaction map

- Hero: drag / nudge the queue (existing HeldVolume handle).
- Sieve: range slider threshold — candidates fall through it live.
- Channels: persona switch + platform tabs recompose the same argument.
- Ink: replay buttons run correction + retraction.
- Control: Review/Autopilot + Copy + Confirm advances the step list.

## Motion

- Keep the GSAP hero exit.
- Object-first reveals: Motion `whileInView` once, never scrubbing back.
- Crossfade/reflow on tab + persona change; word-level retraction; threshold
  sweeps. No section fades-in of plain paragraphs.

## Copy direction

Cut ~60% of body copy. Keep: "Twenty in. One out.", "Almost nothing gets
through.", "One argument, every channel.", "It only says what it can back.",
"It takes it back.", "And then it waits.", "Your ideas. Always moving."

## Solar Flare

Atmosphere only. Full strength at hero + CTA, quarter strength behind calm
product zones, absent in the ink band.

## 3D

Keep exactly one 3D object: the hero queue (HeldVolume). Everything else is
excellent 2D composition. No additional WebGL.

## Files expected to change

- `app/components/LandingPage.tsx` (new structure, zones)
- `app/components/landing/hero/HeldHero.tsx` (copy + layout)
- `app/components/landing/scenes/ActSieve.tsx` (composition)
- `app/components/landing/scenes/ActDecision.tsx` → becomes channels act
- `app/components/landing/scenes/ActEvidence.tsx`, `ActStoryBank.tsx`,
  `ActRevision.tsx` → merged into one ink act
- `app/components/landing/scenes/ActControl.tsx` (tighten)
- `app/components/landing/scenes/ActCta.tsx` (keep)
- `content/landing.ts` (trimmed copy where needed)
