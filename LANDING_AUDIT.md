# LANDING_AUDIT.md

Scope: `/` (the SOCIQ landing page) as implemented in
`app/components/LandingPage.tsx` + `app/components/landing/**` +
`content/landing.ts`.

Audited against: the shipped product code in `lib/agent/*`, `lib/content/*`,
`lib/publication/*`; `design/DESIGN.md`; `product.md`; and the review rules
installed for this pass (`vercel-labs/web-design-guidelines`,
`Leonxlnx/taste-skill`).

---

## A. What currently works

These are real assets. They are preserved.

1. **The Solar Flare is genuinely good.** `SolarFlareCanvas.tsx` is a single
   fullscreen WebGL quad, one program, no recompiles, half-resolution, ~30fps,
   theme-eased, grain on top. It is a proper piece of engineering and it is
   SOCIQ's most distinctive asset.
2. **Every number on the page is true.** `MAX_EVALUATED_PER_CYCLE = 20`,
   `ACCEPT_THRESHOLD = 75`, `perSource = {hn:12, github:10, arxiv:12, rss:14}`,
   `MIN_GAP_MS = 3h`, `MAX_POSTS_PER_24H = 4`, platform budgets 3000/280/2200,
   the six Story Bank categories, the six provenance labels, the two quality
   gate defect codes. There are no fabricated metrics anywhere. This is rare
   and it is the page's credibility.
3. **One interactive spine.** `LandingFlowContext` carries a single variable
   (whose voice) that re-derives the argument, the candidates, the correction,
   the receipt, the revision and the gate. Changing it is felt all the way
   down. That is a real idea and it survives.
4. **The retraction animation** (Act V) is genuinely good: word-by-word
   withdrawal, then a replacement arriving into the space the deletion left.
5. **Depth of field is baked, not faked.** The two-band atlas with a sharp
   half and a heavily-blurred half, crossfaded by the shader, is the correct
   approach for a one-pass scene. Keeping it.
6. **Reduced-motion is handled everywhere**, not bolted on.
7. **The hero's 3D now carries real product objects.** After this session's
   first pass the volume renders the actual 20 judged candidate cards rather
   than typographic debris, and the DOM readout and the shader are welded to
   the same index.

---

## B. What currently fails

### B1. It still reads as a book, structurally

The page is 8 sections. 7 of them are: small mono label, large serif heading,
one sentence of body copy, then a block. `ActShell` made this grammar explicit
with a `stack | split | center` switch — and all three modes produce the same
shape. That is the single biggest structural failure. A visitor scrolling gets
eight chapters, each beginning the same way.

### B2. Section-number eyebrows on every section (hard rule violation)

```
01 —— SUBTRACTION
02 —— COMMITMENT
03 —— RESTRAINT
04 —— MATERIAL
05 —— REVISION
06 —— CONSENT
```

`taste-skill` names this as the most-violated production tell: *"NO
section-number eyebrows… banned."* It is worse than decorative — it is the
page insisting on being a numbered document. Eight sections, eight eyebrows.
The installed rule allows roughly 3.

### B3. Em-dashes as a design and stylistic crutch

`—` appears in visible copy across most sections ("Watch the deletion — an
agent willing to unsay something", "…it is never allowed to invent a number,
a client, or a win —"). The installed rule is an absolute ban. The current
rhythm leans on them exactly the way the rule predicts an LLM would.

### B4. Split-header repetition

"Left big serif heading, right small paragraph" recurs in Act II (voice
switcher), Act III (nothing — actually centred, fine), Act IV, Act VI. The
installed rule bans this as a default section header because the right column
is usually filler rather than a real compositional element. In Act II and Act
VI the right column *is* a real control, which is the documented exception. In
Act I and Act IV it is a rail, which is borderline.

### B5. Small type used to preserve content

Body copy at `0.875–1.0625rem`, mono labels at `10px` in 14+ places, support
copy at 12.5px in the newer surfaces. Small type here is not a stylistic
choice; it is the only way the paragraphs fit. The installed rule's diagnosis
is the correct one: reduce copy and the type gets to grow.

### B6. The middle-dot separator is everywhere

`"HACKER NEWS · PASSED · 87 · CARRIED FORWARD"`, `"20 CANDIDATES · 1 SURVIVES
· NEEDS 75"`, `"SOCIQ · A POINT OF VIEW"`. The installed rule rations this to
one per line. The page uses it as its default join.

### B7. Dead space is still structural

Measured at 1440×900 the sections run 900–1160px each, and roughly 25% of the
total document height is padding or empty runway inside sections. The flare
fills it, which is exactly how the flare ends up carrying the design. Specific
holes: the gap between Act I's funnel rail and the sieve object; the right
column of Act II ending ~200px above its neighbour; the runway below Act IV's
trace.

### B8. Interactions that don't communicate product behaviour

The Act I sieve is the good case — dragging the threshold shows 20 candidates
falling through. Act III's gate and Act V's retraction are timed autoplays: the
visitor watches rather than operates. Act II's platform tabs swap a paragraph
for a paragraph. The installed rule is right that motion must be motivated; a
timed autoplay that re-runs on a button is motion, not mechanism.

### B9. The navbar still competes

Now a 56px rail with plain text links, which is a genuine improvement on the
previous 1040px opaque pill. But it is transparent at rest over a luminous
flare, so the SOCIQ wordmark and the three links sit directly on the flare with
no plate. Legibility is carried by weight alone.

### B10. `window.addEventListener("scroll", ...)` in two components

`HeldVolume.tsx` and `ActSelection.tsx` both attach scroll listeners on
`window`. The installed guidelines call this a hard ban (jank-prone, unbatched)
and prescribe `useScroll`, ScrollTrigger, or IntersectionObserver. In both
cases the listener writes to a ref and never to React state, so the actual
performance risk is low — but the pattern is banned and both can be done with
Motion's `useScroll`, which is already a dependency.

### B11. Hero top padding exceeds the cap

`pt-32` at desktop. The installed rule caps hero top padding at `pt-24` and
diagnoses more as "the content floats halfway down and reads as a layout bug."
The current hero also carries more than four text elements: eyebrow,
headline, score readout, `20 CANDIDATES · 1 SURVIVES`, support line, two CTAs,
plus a slot counter and a "drag to inspect" hint.

### B12. Em-dash-free product truth is undermined by one overclaim

`"Faster output is not the same thing as a better company"` and the scored
candidate dataset are illustrative example content, not measured telemetry. The
page is otherwise scrupulous about this; the landing copy should say once that
the candidates are a representative cycle rather than leaving the reader to
assume they are captured.

---

## C. Why it feels like a book

Not one cause. Four compounding ones.

1. **A repeated chapter grammar.** Numbered sections, each opening with a
   label and a serif heading, each containing prose. This is the structure of
   an essay, and the eye learns it in the first two sections and then predicts
   the rest without reading.
2. **Typography is doing the work that visuals should do.** Large serif
   statements carry the meaning. That is legitimate as a *moment* — used eight
   times it becomes the whole page's idea.
3. **The prose is explanatory rather than declarative.** Sentences like "A
   cycle does not start with writing. It starts with throwing almost everything
   away" are *about* the product. A visitor who can watch twenty candidates
   drop through a threshold does not need to be told that cycles begin with
   subtraction.
4. **The Solar Flare is the only thing with visual interest.** Because the
   content is type on a luminous field, the background becomes the subject. Fix
   the content and the flare can return to being atmosphere.

---

## D. What must be preserved

| Asset | Why |
|---|---|
| Solar Flare canvas + palette | Strongest brand asset; `product.md` is explicit. Role changes, implementation does not. |
| Instrument Serif display | Brand-named in `product.md`. Overrides the skill's serif ban by its own documented clause. |
| Warm cream / berry palette | Brand-named. Overrides the skill's premium-beige ban by its own documented clause. |
| Every real number and label | The page's credibility. No invented telemetry. |
| One-variable persona spine | A real interaction idea that works. |
| Baked two-band depth of field | Correct technique, already built. |
| Retraction / deletion event | The single most distinctive product behaviour. |
| `useReducedMotion` coverage throughout | Not negotiable. |
| PersonaCommandCard / NeedsAttention language | Real product vocabulary for the publishing act. |
| Single WebGL context, split out of LCP | Performance contract holds. |

---

## E. What must be replaced

| Replace | With |
|---|---|
| Section-number eyebrows on all 8 sections | At most 2–3 plain-language eyebrows across the page |
| One `ActShell` grammar | At least 5 distinct layout families, no family used twice in a row |
| Em-dashes in copy | Periods, commas, line breaks |
| Middle-dot metadata chains | Columns, hairlines, or single-joiner lines |
| Paragraph-per-section explanations | Product objects the visitor operates |
| Autoplay-only gates (Act III, Act V) | Visitor-triggered, with autoplay only as a first-run courtesy |
| Platform tabs swapping prose | Platform tabs recomposing one committed argument into three native surfaces with live budgets |
| `window` scroll listeners | Motion `useScroll` |
| `pt-32` hero padding and 9 hero text elements | `pt-24` cap, 4 elements max, the rest moved below the fold |
| Supporting copy at 12.5–15px | Larger body, fewer words |
| Nav with no plate at rest | A quiet resting plate that strengthens on scroll |

---

## Compliance note on the installed rules

Two rules were deliberately **not** applied, because `taste-skill` provides an
override that fits SOCIQ exactly and because `product.md` is the
product-specific source of truth:

- **Serif ban.** The skill bans `Instrument Serif` as an LLM favourite. SOCIQ's
  brief names a premium serif direction. Override applied, documented.
- **Warm-beige / berry palette ban.** The skill bans that family for
  premium-consumer briefs. SOCIQ's brief defines the Solar Flare palette as the
  brand's strongest visual asset. Override applied, documented.

Everything else in `web-design-guidelines` and the anti-slop sections is being
applied as written.