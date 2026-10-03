# SOCIQ — Publication-defect scan over benchmarked drafts

Generated: 2026-09-26T13:40:08.351Z

Blind reading surfaced failure modes that reach the reader verbatim and that the existing quality gate does not count. Each is a deterministic test over the final published text. Rate = share of that provider's successful drafts that trip the test.

| defect | why it matters | gemini | groq | mistral | mistral-14b |
|---|---|---|---|---|---|
| _(drafts scanned)_ | | 32/36 | 33/36 | 0/36 | 28/36 |
| **leaked internal provenance label** | Internal pipeline vocabulary printed in the post. The reader sees machinery, not writing. | 0 (0%) | 9 (27%) | 0 (0%) | 3 (11%) |
| **placeholder / fabricated URL** | example.com is not a citation. Publishing it is a factual error the reader can check. | 1 (3%) | 6 (18%) | 0 (0%) | 2 (7%) |
| **orphan trailing label** | A dangling topic word on its own line — a template slot the model forgot to fill. | 2 (6%) | 0 (0%) | 0 (0%) | 0 (0%) |
| **persona self-introduction in body** | "I'm Lena, a product manager" is a crutch; the post should already sound like them. | 1 (3%) | 0 (0%) | 0 (0%) | 0 (0%) |
| **stray markdown emphasis** | **bold** or *italic* inside a plain-text social post renders as literal asterisks. | 0 (0%) | 4 (12%) | 0 (0%) | 28 (100%) |
| **lowercase hashtag** | #frontend reads as a typo on LinkedIn; the convention is TitleCase. | 0 (0%) | 5 (15%) | 0 (0%) | 0 (0%) |
| **off-topic domain bleed** | An unrelated specialism dragged into a post on a different subject reads as a hallucination. | 1 (3%) | 4 (12%) | 0 (0%) | 0 (0%) |
| **filler call-to-action** | "try this quick win and you may see X improve" is engagement bait with no information in it. | 0 (0%) | 5 (15%) | 0 (0%) | 0 (0%) |
| **near-duplicate adjacent sentence** | Two consecutive sentences saying the same thing is the clearest machine-writing tell. | 0 (0%) | 0 (0%) | 0 (0%) | 0 (0%) |
| **unsupported superlative** | "always", "never", "every" stated as fact is the classic overclaim. | 6 (19%) | 2 (6%) | 0 (0%) | 1 (4%) |

## Examples

### leaked internal provenance label

- `groq`: Interpretation: Notebooks remain the fastest surface for exploratory analysis, but their implicit ex
- `groq`: - Rightsized each instance to the smallest size that still covered the 95th‑percentile load (STORY_B
- `groq`: Step 4 – the profile form – caused 48% of new‑user drop‑off (RESEARCH_BACKED). By deferring that for
- `mistral-14b`: **Interpretation:** My read: Teams are specializing faster than the market can absorb. The bottlenec

### placeholder / fabricated URL

- `gemini`: (https://example.com/survey-bias),
- `groq`: (example.com/eval-slices)
- `groq`: example.com/notebook-discipline).
- `groq`: example.com).
- `mistral-14b`: example.com/rollback-policy*).
- `mistral-14b`: Review](https://example.com/mentorship-review))

### orphan trailing label

- `gemini`: CS fundamentals
- `gemini`: Mentorship

### persona self-introduction in body

- `gemini`: As Lena, a Product Manager, I've seen how easily teams fall into the tr

## Machine-writing tells, ranked by how often they co-occur

A post can be clean on every single axis and still read as machine-written. The clearest signal is repetition: near-duplicate adjacent sentences plus heavy closing-formula use.

| provider | drafts | any machine tell | near-duplicate sentences | filler CTA | duplicate + filler |
|---|---|---|---|---|---|
| gemini | 32 | 0 (0%) | 0 | 0 | 0 |
| groq | 33 | 5 (15%) | 0 | 5 | 0 |
| mistral | 0 | 0 (0%) | 0 | 0 | 0 |
| mistral-14b | 28 | 0 (0%) | 0 | 0 | 0 |

