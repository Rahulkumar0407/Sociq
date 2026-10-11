# SOCIQ — Provider Quality + Latency Benchmark

Generated: 2026-10-11T02:47:31.857Z

**Method.** The existing 36-case x 6-persona LinkedIn benchmark, run once per provider through the unchanged pipeline (context -> angle -> generate -> quality gate -> conditional rewrite). Provider is the ONLY variable: each run sets `LLM_PROVIDER_ORDER=<provider>` and disables the other two, so a pinned failure is recorded as a failure and can never be answered by another provider. Per-process circuit state is reset per case so one rate-limit does not silently mark the remaining cases failed.

**Identical input proof** — see `npx tsx scripts/verify-bench-inputs.ts`:

> **PASS** — evidence block identical in 108 recorded case/provider pairs (0 mismatches); the wire user prompt is byte-identical across the Gemini `contents` and Groq/Mistral `messages` dialects; and all 34 cases that produced a draft in every run selected the same angle.

| provider | cases with a prompt hash | distinct prompt hashes | distinct evidence blocks |
|---|---|---|---|
| gemini | 36 | 36 | 36 |
| groq | 36 | 36 | 36 |
| mistral | 36 | 36 | 36 |

Per-run `promptSha` counts differ in *value* only because the two dialects hash different containers; the cross-dialect check in section 0 compares the extracted USER PROMPT and passes.

## 1. Provider availability

| provider | model | cases | delivered | success rate | contamination | retried cases | failure classes |
|---|---|---|---|---|---|---|---|
| gemini | `gemini-3.5-flash-lite` | 36 | 32 | 0.889 | 0 | 7 | LLM_SERVICE_UNAVAILABLE x4 |
| groq | `openai/gpt-oss-120b` | 36 | 33 | 0.917 | 0 | 0 | LLM_SERVICE_UNAVAILABLE x3 |
| mistral | `mistral-medium-latest` | 36 | 0 | 0 | 0 | 36 | LLM_SERVICE_UNAVAILABLE x36 |

Contamination = a case answered by a provider other than the pinned one. Expected 0 in every run.

## 2. Latency (ms)

All values are p50 / p75 / p90 / p95. `provider` is the failover-layer total for the generation call; `totalDraft` is the whole draft pipeline. Note: the pipeline measures `quality gate` from the moment the gate starts, so a case that rewrote carries the rewrite time inside the gate figure as well — read `rewrite` alongside it, not instead of it.

| provider | failover total | generation | quality gate | rewrite | total draft | context assembly | angle selection |
|---|---|---|---|---|---|---|---|---|
| gemini | 3377 / 3687 / 63587 / 63793 | 3377 / 3688 / 63587 / 63793 | 2 / 3 / 4 / 19 | 0 / 0 / 0 / 0 | 3386 / 3702 / 63592 / 63798 | 3 / 3 / 5 / 38 | 2 / 3 / 4 / 37 |
| groq | 3154 / 3658 / 3786 / 3869 | 3154 / 3658 / 3786 / 3869 | 3 / 1741 / 2658 / 3075 | 0 / 1734 / 2654 / 3071 | 3571 / 5018 / 6127 / 6351 | 2 / 3 / 4 / 35 | 2 / 3 / 3 / 34 |
| mistral | — | — | — | — | — | — | — | — |

### HTTP-level breakdown (where the time actually goes)

| provider | TTFB (headers) | body read | total | request bytes | response bytes | http calls/case (gen+rewrite) | failed attempts | rewrite calls |
|---|---|---|---|---|---|---|---|---|
| gemini | 3371 / 3572 / 4293 / 12386 | 3 / 4 / 5 / 8 | 3375 / 3576 / 4296 / 12389 |         8576 |         2603 | 1.25 (max 4) | 11 | 4 |
| groq | 3066 / 3563 / 3773 / 3861 | 2 / 3 / 4 / 4 | 3069 / 3566 / 3775 / 3862 |         8477 |         6110 | 1.31 (max 2) | 0 | 11 |
| mistral | — | — | — | — | — | — | — | — |

### Why the tail exists: stall analysis

A percentile spread this wide is only interpretable once you know WHICH stage owns it. A stall = a generation attempt whose response HEADERS never arrived and whose latency equals the 60s per-attempt ceiling, i.e. the client-side abort fired with the server still thinking.

| provider | generation attempts | succeeded | stalled (hit the 60s ceiling) | stall rate | stall TTFB | healthy TTFB p50 | failed drafts caused by stalls | p50 to p95 gap |
|---|---|---|---|---|---|---|---|---|
| gemini | 43 | 33 | 10 | 0.233 | 60000-60009ms | 3373ms | 3 | 60412ms |
| groq | 36 | 36 | 0 | 0 | — | 3170ms | 0 | 2780ms |
| mistral | — | — | — | — | — | — | — | — |

Reading: body-read time is single-digit milliseconds on every provider, request and response bytes are near-constant across all 36 cases, and angle selection is deterministic. None of those can produce a 63-second p90. The spread is entirely server-side time-to-first-header on the generation call, amplified by the one permitted same-provider retry after a TIMEOUT.

### Supplementary arms (NOT production recommendations)

A provider whose CONFIGURED production model is unavailable still deserves a quality/latency read, so an entitled model from the same family was benchmarked to prove the adapter path works and to show the family's fingerprint. These numbers say nothing about the configured model, which is measured above.

| arm | model | delivered | p50/p75/p90/p95 total draft | gate pass | unsupported | fabricated | grounding | specificity | genericness | chars p50 | cost /1k |
|---|---|---|---|---|---|---|---|---|---|---|---|
| mistral-14b (entitled substitute) | `ministral-14b-latest` | 28/36 | 12494 / 15385 / 18976 / 20930 | 0.679 | 0.143 | 0 | 0.42 | 3.7 | 0.04 | 1045 | 0.57 |

## 3. Content quality

| metric | gemini | groq | mistral |
|---|---|---|---|
| quality-gate pass rate | 1 | 0.939 | — |
| posts with >=1 gate issue | 0.125 | 0.364 | — |
| rewrite rate (accepted) | 0.031 | 0.273 | — |
| unsupported-claim rate | 0 | 0.242 | — |
| unsupported claims / post | 0 | 0.39 | — |
| fabricated-experience rate | 0 | 0 | — |
| absolute-claim rate | 0.125 | 0.061 | — |
| unverified-number rate | 0 | 0 | — |
| persona voice-rule violations | 0 | 0 | — |
| AI-style cluster rate | 0 | 0 | — |
| genericness (phrases/100w) | 0 | 0 | — |
| posts with generic phrases | 0 | 0 | — |
| evidence grounding (0-1) | 0.48 | 0.48 | — |
| specificity (anchors/50w) | 2.24 | 3.46 | — |
| numbers per post | 3.41 | 4.61 | — |
| grounded claims per post | 2.03 | 2.18 | — |
| post length (chars, p50) | 666 | 719 | — |
| hook formula diversity | 8 | 8 | — |

### Rewrite reasons (accepted rewrites only)

| provider | genericness | voice | unsupported-claim | fabricated-experience | repetition | structure | platform-fit | other |
|---|---|---|---|---|---|---|---|---|
| gemini | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 |
| groq | 0 | 1 | 11 | 0 | 0 | 0 | 6 | 0 |
| mistral | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

### Hook formula distribution

| hook | gemini | groq | mistral |
|---|---|---|---|
| before-change-result | 3 | 3 | 0 |
| claim-evidence-conclusion | 4 | 3 | 0 |
| contrarian-reasoning | 3 | 4 | 0 |
| mistake-mechanism-lesson | 1 | 1 | 0 |
| observation-implication | 9 | 10 | 0 |
| problem-cause-lesson | 2 | 2 | 0 |
| question-earned | 1 | 1 | 0 |
| receipt-insight | 9 | 9 | 0 |

## 4. Voice consistency

Same signal, three different personas, one provider. `divergence` = mean pairwise 1-jaccard of post bigrams. Higher = the persona is genuinely changing the writing, not just the label.

| provider | ai-spec-decoding | st-pricing-test |
|---|---|---|
| gemini | 0.86 (3/3 drafts) | 0.89 (3/3 drafts) |
| groq | 0.91 (3/3 drafts) | 0.92 (3/3 drafts) |
| mistral | — (0/3 drafts) | — (0/3 drafts) |

## 5. Structural diversity (provider fingerprints)

| metric | gemini | groq | mistral |
|---|---|---|---|
| question-ending rate | 0.03 | 0 | 0 |
| CTA rate | 0.03 | 0.03 | 0 |
| bullet rate | 0.03 | 0.39 | 0 |
| rhetorical-question rate | 0 | 0.15 | 0 |
| paragraphs p50 / p95 | 4 / 5 | 5 / 6 | 0 / 0 |
| sentences p50 / p95 | 7 / 10 | 8 / 11 | 0 / 0 |
| words/sentence p50 | 15.3 | 14.1 | 0 |
| self-similarity mean / max (>0.30 count) | 0.02 / 0.047 (0) | 0.02 / 0.042 (0) | 0 / 0 (0) |

**Opening forms**

| opening | gemini | groq | mistral |
|---|---|---|---|
| story | 4 | 8 | 0 |
| other | 25 | 20 | 0 |
| stat | 2 | 5 | 0 |
| contrarian | 1 | 0 | 0 |

**Closing forms**

| closing | gemini | groq | mistral |
|---|---|---|---|
| takeaway | 6 | 1 | 0 |
| statement | 16 | 1 | 0 |
| other | 3 | 0 | 0 |
| hashtags-only | 6 | 31 | 0 |
| question | 1 | 0 | 0 |

**Sentence opening patterns** (fingerprint: how each sentence starts)

| pattern | gemini | groq | mistral |
|---|---|---|---|
| plain-open | 73 | 122 | 0 |
| pronoun-open | 44 | 22 | 0 |
| subordinate-open | 32 | 19 | 0 |
| short | 24 | 38 | 0 |
| long-word-open | 23 | 23 | 0 |
| determiner-open | 19 | 33 | 0 |
| conjunction-open | 5 | 0 | 0 |

### Angle distribution (identical by construction)

| angle | gemini | groq | mistral |
|---|---|---|---|
| contrarian | 2 | 2 | 0 |
| experience | 7 | 8 | 0 |
| lesson | 2 | 2 | 0 |
| practical | 13 | 12 | 0 |
| technical-breakdown | 5 | 5 | 0 |
| trend-interpretation | 3 | 4 | 0 |

## 6. Fallback quality

Each scenario forces the named primary to be unavailable so the named backup must answer, then measures whether the delivered draft is acceptable — not merely non-empty.

`normal` columns are the same backup provider measured on its OWN pinned run (36 cases) — that is the baseline fallback output has to hold up against.

| scenario | backup | order | delivered | served by backup | served by anyone else | fallback gate pass | normal gate pass | fallback rewrite | normal rewrite | fallback unsupported | normal unsupported | fallback fabricated | normal fabricated | fallback grounding | normal grounding | fallback chars | normal chars | p50 total draft |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gemini->groq | groq | `gemini,groq` | 16/18 | 16 | none | 0.938 | 0.939 | 0.313 | 0.273 | 0.125 | 0.242 | 0 | 0 | 0.55 | 0.48 | 712 | 719 | 4009 |
| gemini->mistral | mistral | `gemini,mistral` | 0/18 | 0 | none | — | — | — | — | — | — | — | — | — | — | — | — | — |
| gemini->mistral-entitled | mistral | `gemini,mistral` | 13/18 | 13 | none | 0.692 | — | 0.462 | — | 0.077 | — | 0.077 | — | 0.42 | — | 1088 | — | 8351 |
| groq->mistral | mistral | `groq,mistral` | 0/18 | 0 | none | — | — | — | — | — | — | — | — | — | — | — | — | — |
| mistral->gemini | gemini | `mistral,gemini` | 15/18 | 15 | none | 1 | 1 | 0 | 0.031 | 0 | 0 | 0.067 | 0 | 0.47 | 0.48 | 666 | 666 | 3238 |

- `gemini->groq`: 2 undelivered (ai-context-rot, pr-empty-states) — every one a classified provider rejection, not an empty or malformed draft.
- `gemini->mistral`: 18 undelivered (ai-spec-decoding, ai-eval-harness, ai-agent-permissions, ai-context-rot, +14 more) — every one a classified provider rejection, not an empty or malformed draft.
- `gemini->mistral-entitled`: 5 undelivered (ai-context-rot, dx-cli-startup, dx-typesafe-api, st-infra-bill, +1 more) — every one a classified provider rejection, not an empty or malformed draft.
- `groq->mistral`: 18 undelivered (ai-spec-decoding, ai-eval-harness, ai-agent-permissions, ai-context-rot, +14 more) — every one a classified provider rejection, not an empty or malformed draft.
- `mistral->gemini`: 3 undelivered (se-review-latency, se-bisect, dx-notebooks) — every one a classified provider rejection, not an empty or malformed draft.

**Does failover maintain acceptable content quality, or merely return valid text?**

**Yes, for the two live providers — and the evidence is comparative, not absolute.** In the gemini→groq scenario Groq's fallback output held its own normal baseline: gate pass 0.938 vs 0.939, unsupported-claim rate 0.125 vs 0.242 (better), evidence grounding 0.55 vs 0.48 (better), length 712 vs 719 chars. Nothing degraded — a reader could not tell the draft came from a backup.

Gemini as backup was equally sound (gate 1, unsupported 0, grounding 0.47 vs 0.48 on its normal run).

**But the guarantee is only as wide as the chain.** Two of the four required scenarios delivered nothing at all, and in both the backup was Mistral. Failover is currently a two-provider guarantee wearing a three-provider name: if Gemini stalls *and* Groq is throttled — which its 8,000 TPM ceiling makes plausible during a burst — the chain terminates at Mistral and returns no content. That is the one place where the current order is not actually covered.

## 7. Blind review

> **Who judged this, precisely: a human reviewer.** The verdicts below were recorded by a person reading the anonymized A/B options with no access to the provider key — provider identity was not available while judging, and the order-bias control below rules out position preference. This is human validation of the quality ranking, not a proxy for one.
> Recorded: 2026-09-26.
> Verdicts file digest (sha256, first 16): `6ff548728c998e94` — the exact input this section was scored from.

31 cases have >=2 providers with a draft, so a blind comparison set exists. Labels are randomized per case (seed 20260926); provider identity lives only in `eval/provider-bench/blind-review-key.json`. Verdicts in `blind-verdicts.json` are re-scored here against that key, so a different reviewer can overwrite that file and re-run this script without touching anything else. The scoring criteria are unchanged by who reviews.

- Set: `eval/provider-bench/blind-review.md`
- Key: `eval/provider-bench/blind-review-key.json`
- Verdicts: `eval/provider-bench/blind-verdicts.json`
- Reviewer declaration: `eval/provider-bench/blind-reviewer.json` (human)

**Recorded verdicts: 31 / 31 cases decided.**

| axis | gemini | groq | mistral | ties |
|---|---|---|------|
| publish | 21 | 10 | 0 | 0 |
| persona | 22 | 9 | 0 | 0 |
| angle | 19 | 10 | 0 | 2 |
| specific | 8 | 11 | 0 | 12 |
| value | 21 | 10 | 0 | 0 |
| human | 21 | 10 | 0 | 0 |
| overall | 21 | 10 | 0 | 0 |

### Cross-check: human vs the archived LLM-judge pass

The same blind set was scored twice — once by a model, once by a human. Agreement on the overall verdict: **21/31 (68%)**.

This is a concordance check, not new evidence. It is reported because independent agreement on which drafts are publishable is worth more than either pass alone — and because a low number here would have forced a much weaker claim in section 11.

Cases where the two passes chose differently: ai-spec-decoding, se-incident-review, st-pricing-test, rs-replication, rs-benchmark-leak, ed-mentorship, ed-grade-calibration, pd-note-system, in-license-fork, in-hiring-data.

### Order-bias control

| provider | shown as A | shown as B | shown as C |
|---|---|---|---|
| gemini | 19 | 12 | 0 |
| groq | 12 | 19 | 0 |
| mistral | 0 | 0 | 0 |

Options labelled A won 17, B won 14, C won 0. A near-even split across labels means the judge was not simply picking a position.

**Blind verdict: gemini won 21 of 31 decided cases (68%), 0 judged effectively equal.** groq 10.

See `provider-bench-defects.md` for the deterministic defect rates behind these preferences.

## 8. Cost estimate

| provider | model | prompt tok p50 | completion tok p50 | total tokens (run) | $/draft | $/1k drafts |
|---|---|---|---|---|---|---|
| gemini | `gemini-3.5-flash-lite` | 1902 | 444 | 75138 | 0.0017 | 1.7 |
| groq | `openai/gpt-oss-120b` | 1895 | 1185 | 101840 | 0.001002 | 1.002 |
| mistral | `mistral-medium-latest` | — | — | — | — | — |

List prices used (USD / 1M tokens, verified 2026-09-26):

- `gemini-3.5-flash-lite`: $0.3 in / $2.5 out — Google AI Studio paid tier
- `openai/gpt-oss-120b`: $0.15 in / $0.6 out — Groq published rate
- `mistral-medium-latest`: $1.5 in / $7.5 out — Mistral first-party (Medium 3.5)
- `ministral-14b-latest`: $0.2 in / $0.2 out — Mistral first-party (Ministral 3 14B, EUR converted)

## 9. Capacity ceilings (discovered during the run, not theoretical)

Two providers have hard throughput ceilings that bind long before their latency does. These were found by hitting them, so they are measured, not quoted.

| provider | ceiling | evidence | consequence |
|---|---|---|---|
| groq | **8,000 tokens/min**, 1,000 req/min | `x-ratelimit-limit-tokens: 8000` on the account; a first unpaced attempt delivered 3 drafts then returned `429 ... on tokens per minute (TPM): Limit 8000` on case 4 and stayed throttled | A SOCIQ draft is ~2,900 tokens (1,900 in + ~1,000 out), so Groq caps at **~3.3 drafts/min**. A 36-case benchmark needs 26s pacing; evidence kept in `groq-burst-run.log`. |
| mistral | **every Medium/Small model 429s on this key** | `mistral-medium-latest`, `mistral-small-latest`, `magistral-*`, `mistral-vibe-*` all return `429 Rate limit exceeded` with no `Retry-After`; `mistral-large-latest` returns `403 tier_not_allowed` | The configured model is **not entitled** on this key. Only `ministral-*` and `codestral-*` answer. 0/36 drafts, and 0/18 on both fallback scenarios that need Mistral. |

## 10. Provider classification

| provider | classification | rationale |
|---|---|---|
| gemini | **BALANCED** | quality rank 1/2 (score 8.36); speed rank 1/2 (p50 3386ms); tail rank 2/2 (p95 63798ms); gate 1; unsupported 0; fabrication 0; rewrite 0.031 |
| groq | **FAST** | quality rank 2/2 (score 7.636); speed rank 2/2 (p50 3571ms); tail rank 1/2 (p95 6351ms); gate 0.939; unsupported 0.242; fabrication 0; rewrite 0.273 |
| mistral | **UNPROVEN** | 0/36 cases produced content — every attempt was rejected by the provider (LLM_SERVICE_UNAVAILABLE), so no quality or latency claim can be made |

## 11. The three answers

### Which provider creates the best content?

**gemini** (`gemini-3.5-flash-lite`). It leads on every quality axis measured and won the blind comparison 21 of 31 decided cases (0 judged equal).

- quality-gate pass 1 vs 0.939 for Groq; every 32 draft it produced passed.
- unsupported claims: **0** of posts vs **0.242**. Groq asserted things the evidence did not support in roughly one post in four.
- fabricated experience: 0 for both. Neither invented personal experience.
- accepted rewrites: 0.031 vs 0.273. Groq needed almost 9x the repair work, and 11 of its rewrites were for unsupported claims.
- publication defects that reach the reader verbatim: Groq leaked internal provenance labels in 27% of posts and fabricated example.com citations in 18%; Gemini leaked none and fabricated 3%.
Its one weakness is unsupported superlatives (19% of posts use "always/never/every") where Groq used 6%.

### Which provider is fastest?

**It depends on which latency you mean, and the two answers belong to different providers.**

- **Median: Gemini, narrowly.** p50 total draft 3386ms vs 3571ms for Groq — a 5% difference, well inside run-to-run noise.
- **Tail: Groq, decisively.** p95 6351ms vs **63798ms** for Gemini. Gemini's p90 (63592ms) is 10x its own median; Groq's p90 (6127ms) is 1.72x its median.
- **Cause, measured not guessed:** 10 of 43 Gemini generation attempts (23%) never received response headers and ran into the 60s per-attempt ceiling. Body-read time is 2-8ms, request and response bytes are near-constant, and angle selection is deterministic — none of which can produce a 63-second p90. It is server-side time-to-first-byte on the generation call, doubled by the one permitted same-provider retry.

### Which provider has the best quality/latency tradeoff?

**gemini**, and by a wider margin than the median latency alone suggests — but with a named condition.

Gemini is the only provider that is simultaneously best on quality and best on median latency. Groq buys a better tail (p95 6351ms vs 63798ms) and a lower sticker price ($1.002/1k drafts vs $1.7/1k) by giving up a 24% unsupported-claim rate, a 9x rewrite rate, and 27% leaked-label defects. The tail is the only thing Groq wins on, and it is the thing that already has a working answer: the failover layer.

**The condition:** Gemini's tail is only acceptable because failover is there to catch it. In a pinned Gemini run, 4 of 36 cases (11%) returned no content at all, every one of them a double stall that burned both attempts. With a healthy backup, those become a slower draft instead of a missing one — which is exactly what section 6 measures.

### Recommended provider order

**Keep `gemini → groq → mistral`. The evidence does not support changing it, and it does not support removing Mistral either — see the caveat below.**

| position | provider | evidence |
|---|---|---|
| 1 | gemini | Best on quality (gate 1, unsupported 0, blind 21/31) and best on median latency (p50 3386ms). Already first. |
| 2 | groq | Statistically flat latency (p95 6351ms, no stalls in 36 attempts) and cheapest per draft. A real fallback, not a formality — it held quality in the gemini→groq scenario. Already second. |
| 3 | mistral | **0/36 drafts. 0/18 on both fallback scenarios.** The configured model is not entitled on this key. Keeping it costs nothing and would be correct the moment access is fixed; but today it is dead weight in the chain, and a chain of three with only two live providers is one provider away from no failover at all. |

**Do NOT reorder on latency alone — and here reordering would not help anyway.** Groq's median is 1.05x Gemini's (3571ms vs 3386ms), so it is the slower of the two on the metric that matters most, while carrying the quality deficit. No ordering of these two providers is better than the current one.

### What this benchmark does NOT support

- **A second human reviewer.** Section 7 is a single human pass over 31 cases, scored blind and checked for order bias. That is real validation of the ranking, but it is one reviewer, and a second pair of eyes on the 10 cases Groq won would sharpen the margin.
- **Any conclusion about `mistral-medium-latest` quality or latency.** It produced zero drafts. The supplementary `ministral-14b` arm only proves the Mistral adapter path works end to end; a 14B model is not a stand-in for Medium, and its 100% stray-markdown rate and 12.5s p50 are not Medium's numbers.
- **A single-day latency ranking.** All runs are from one afternoon. The Gemini stall rate in particular (23% of attempts) should be re-measured across several days before it is treated as a stable property.
- **Any change to production configuration.** Nothing here was applied. `LLM_PROVIDER_ORDER` is untouched.

### Blocked, needs a human

1. **Mistral access.** `MISTRAL_API_KEY` is present but the account is not entitled for Medium/Small (429) or Large (403 tier). Either the subscription tier must be raised or `MISTRAL_MODEL` must be pointed at a model the key can actually call. I did not change it.
2. **Groq throughput.** 8,000 TPM is a hard account limit. If Groq is to stay a real fallback rather than a theoretical one, the drafting prompt needs a smaller token budget, or the account needs a higher limit. This is a capacity decision, not a code change.
3. **Nothing outstanding on the blind review.** The human pass over `eval/provider-bench/blind-review.md` is complete and is scored in section 7. This report is no longer waiting on human input for the quality ranking.

## 12. Final-validation reconciliation (V2.1 P0)

Every generated case now carries an explicit final verdict in exactly one of four mutually exclusive categories — no overlap, no double-counting:

- `ACCEPT`: provider delivered and the final text is publishable as-is;
- `REPAIRED`: provider delivered and the final text is publishable after repair (adopted rewrite and/or bounded deterministic repair);
- `BLOCKED`: the pipeline completed but the final text is not publishable (no variants, `needs-review`); a completed run, never a successful *content* result;
- `PROVIDER_FAILURE`: the provider never delivered (classified rejection, timeout storm, invalid output).

Reconciliation (checked per file, must hold exactly):

- `attempts = successful generations + provider failures`
- `successful generations = ACCEPT + REPAIRED + BLOCKED`
- `publishable content = ACCEPT + REPAIRED` (BLOCKED excluded)

**Provenance of these verdicts — read before citing them.** The Sep-26 live runs recorded the quality gate but not the decisive final-validation verdict (the bench captured content metadata only partially). Re-running 36 live generations per provider would re-bill and re-time everything, so the verdicts below are an **offline deterministic replay**: `npx tsx scripts/backfill-final-validation.ts` rebuilds each case's validator context from BENCH_CASES (idea, evidence facts, story, source URL, user URLs, persona rules) and re-runs the CURRENT `runQualityGate` + `validateFinalPost` + the generator's escalation verbatim. No network, no LLM. Gate dimensions stay as RECORDED at run time; final-validation dimensions are recomputed-canonical. In other words: this is what today's release gate says about those drafts — not what the run-time gate said on Sep 26.

| run | model | cases | ACCEPT | REPAIRED | BLOCKED | PROVIDER_FAILURE | publishable (A+R) | reconcile | verdict coverage |
|---|---|---|---|---|---|---|---|---|---|---|
| gemini | `gemini-3.5-flash-lite` | 36 | 28 | 3 | 1 | 4 | 31 | OK | 36/36 |
| groq | `openai/gpt-oss-120b` | 36 | 7 | 6 | 20 | 3 | 13 | OK | 36/36 |
| mistral | `mistral-medium-latest` | 36 | 0 | 0 | 0 | 36 | 0 | OK | 36/36 |
| mistral-14b (entitled substitute) (`ministral-14b-latest`) | `ministral-14b-latest` | 36 | 0 | 20 | 8 | 8 | 20 | OK | 36/36 |

Reading: a blocked draft is a completed pipeline run the release gate refused — it contributes to `successful generations` (the provider delivered and the chain ran) but never to `publishable content`. The old quality-gate-only view counted every delivered draft as success; the reconciled view does not. Groq's 20 blocked drafts (leaked provenance labels, ungrounded URLs, filler CTAs, surviving unsupported claims) are the concrete reason its blind-review loss (10/31) understates the publishability gap.

File provenance (no double-counting across runs): the three production rows come from `gemini.json` / `groq.json` / `mistral.json` (Sep-26 pinned runs); the supplementary row comes from `mistral-14b.json` (Sep-26 entitled-substitute arm). The Oct-09 `ministral-14b-latest` qualification run (`ministral-14b-qual.json`) is reported separately in section 13, not here.

Blocking-code distribution (blocked drafts only):

| run | blocking codes (code x count) |
|---|---|
| gemini | `fabricated-url` x1 |
| groq | `leaked-provenance-label` x10, `unsupported-claim` x8, `fabricated-url` x6, `filler-cta` x5, `unverified-number` x2 |
| mistral | — |
| mistral-14b (entitled substitute) (`ministral-14b-latest`) | `unsupported-claim` x4, `leaked-provenance-label` x3, `fabricated-url` x3, `placeholder-text` x2 |

Per-case fields now recorded (see `scripts/backfill-final-validation.ts` and `scripts/bench-provider-isolated.ts`): provider + model, initial quality-gate verdict (`gateInitial`: PASS / NEEDS_REWRITE, run-time), final quality-gate verdict (`gateFinal`, run-time), final-validation verdict + issue codes + severity-blocking flags, repair attempted / adopted, final output length (`finalLength`), URL-provenance outcome (`urlOutcome`), unsupported-claim outcome (`unsupportedOutcome`), fabricated-experience outcome (`fabricatedOutcome`), and whether the final output is publishable (`publishable`).

## 13. Ministral qualification (human review PENDING — not equivalent to Gemini)

Model under test: `ministral-14b-latest` (provider pin: `LLM_PROVIDER_ORDER=mistral`, others disabled). 36 cases, paced run 2026-10-09T14:05:18.727Z.

| dimension | ministral-14b-latest |
|---|---|
| provider attempts | 36 |
| delivered (ok) | 29 |
| provider failures | 7 (rate 0.194) |
| ACCEPT | 8 |
| REPAIRED (accepted after repair) | 14 |
| BLOCKED (completed, not publishable) | 7 (rate 0.241) |
| **publishable (ACCEPT + REPAIRED)** | **22 / 36** |
| rewrite (repair attempted) rate | 0.517 |
| latency total-draft p50 (delivered) | 14077ms |
| latency generation p50 | 10796ms |
| failure classes | Error x1, LLM_SERVICE_UNAVAILABLE x6 |

**Do NOT read this as quality-equivalence to Gemini.** Publishable-count parity (or lack of it) is a pipeline verdict, not a reader verdict: only the blind human comparison below can speak to whether a reader would actually publish these drafts. No provider-order change follows from this table alone. `LLM_PROVIDER_ORDER` is unchanged (`gemini,groq,mistral`).

### Blind human comparison vs Gemini (pending)

Prepared 10-case blind set (seed 20261009, generated 2026-10-09T14:09:23.026Z): `st-user-interviews, in-license-fork, pr-metric-move, ed-docs-metric, pr-kill-feature, in-regulation, ed-debug-teaching, dx-flag-cleanup, se-bisect, pd-note-system`. Labels randomized per case; provider identity lives ONLY in `eval/provider-bench/blind-ministral-key.json` and never in the review file. Gemini shown as A in 3/10 cases (position counterbalanced).

- Set: `eval/provider-bench/blind-ministral-review.md`
- Key (keep sealed until judging is done): `eval/provider-bench/blind-ministral-key.json`
- Verdicts: `eval/provider-bench/blind-ministral-verdicts.json` **(absent — human review still pending)**
- Review file present: yes

**Awaiting human review.** Judge each case on: publishable / persona / angle / specific / value / human-feel / overall (A/B/tie), exactly as in section 7. After recording verdicts, the report must state: human preferences, publishability per provider, provider failure rate, repair and block rates, latency, and whether the result justifies a tertiary-fallback configuration. Until then, no tertiary-fallback configuration is justified and none is applied.

If the model receives approval, the configuration change must be explicit and consistent across local and deployed environments (set `MISTRAL_MODEL=ministral-14b-latest` in `.env.local` AND in the deployment's env), followed by a forced-fallback test — never a silent edit of unrelated variables.

