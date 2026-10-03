# Angle Engine v2 — audit report

Generated 2026-09-26T03:41:29.855Z · matrix 36 cases x 6 personas · engine `angle-engine-v2`

> **Live metrics absent.** Live metrics are ABSENT and are reported as `null`, never estimated. A live probe FAILED (http-429): { "error": { "code": 429, "message": "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/ra To produce them: `npx tsx scripts/bench-linkedin-writer-v3.ts --live` then `npx tsx scripts/angle-rerank.ts --live`.

## §11 counts

| metric | value |
| --- | --- |
| total cases | 36 |
| triggered cases (AMBIGUOUS) | 20 (55.6%) |
| high-confidence controls (HIGH) | 16 |
| semantic flips | n/a |
| reviewer-preferred flips (semantic / deterministic / tie) | n/a — no reviewer labels yet |
| false flips (flips on HIGH controls) | n/a |
| deterministic wrong selections | n/a of 0 labelled |
| candidate coverage failures | 0 |
| generic fallback winners | 0 |
| v1 reviewer "wrong" cases now resolved by v2 | 3 of 4 |

### v1 reviewer labels, re-evaluated against the v2 winner

The v1 label means "the winner at the time was worse than class X". Resolved means the v2 engine now picks X. This reuses the v1 reviewer's labels and re-checks them mechanically against the v2 winner; it is **not** a fresh review, and a "no" means the engine now prefers a DIFFERENT specific class than the reviewer did — which may or may not be an improvement.

| case | v1 reviewer preferred | v2 winner | resolved | v2 confidence |
| --- | --- | --- | --- | --- |
| ai-spec-decoding | technical-breakdown | technical-breakdown | yes | HIGH |
| se-review-latency | technical-breakdown | technical-breakdown | yes | AMBIGUOUS |
| st-infra-bill | technical-breakdown | technical-breakdown | yes | HIGH |
| rs-benchmark-leak | trend-interpretation | technical-breakdown | no | HIGH |

## Persona relevance (§1)

One value per case. `zeroCases` are signals where the persona has no standing on the topic — zero is the honest score there, not a miss.

| value | cases |
| --- | --- |
| 0 | 4 |
| 0.5 | 5 |
| 1 | 4 |
| 1.5 | 3 |
| 2.5 | 1 |
| 3 | 7 |
| 3.5 | 6 |
| 4 | 5 |
| 4.5 | 1 |

mean 2.22 · zero-relevance cases 4 (ai-context-rot, se-incident-review, pr-empty-states, ed-mentorship)

## Confidence (§4)

HIGH 16 · AMBIGUOUS 20

Most common reasons a case is AMBIGUOUS (numbers normalized):

- `margin N < N` × 19
- `winner persona relevance N < N` × 9
- `winner quality thin (evidence N, persona N)` × 4
- `winner evidence N < N` × 4

## Candidate coverage (§2)

- distinct winner classes: 6
- distinct candidate sets: 30 of 36 cases
- expertise match fired on: 8 cases

| winner class | cases |
| --- | --- |
| practical | 14 |
| experience | 8 |
| technical-breakdown | 6 |
| trend-interpretation | 4 |
| lesson | 2 |
| contrarian | 2 |

| dominant signal trait | cases |
| --- | --- |
| metric | 17 |
| practice | 6 |
| failure | 4 |
| mechanism | 4 |
| change | 2 |
| none | 2 |
| directive | 1 |

## Structure telemetry (§3)

- eval/linkedin-bench-v3.json predates the current engine (generated 2026-09-26T03:27:43.500Z); its numbers describe the previous prompt and are EXCLUDED.
- no live generation run recorded, so the question-ending rate is **not** yet re-measured with the new prompt.

## Reranker reliability (§6, §9)

- no live shadow trial recorded (eval/angle-rerank.json predates the current engine (generated 2026-09-25T16:40:00.000Z); EXCLUDED. Re-run scripts/angle-rerank.ts --live.).

## Latency (§10)

| stage | n | p50 (ms) | p95 (ms) |
| --- | --- | --- | --- |
| deterministic angle selection (cold, 1st call per case) | 36 | 2.38 | 18.3 |
| deterministic angle selection (warm, steady state) | 180 | 2.15 | 2.96 |


## Shadow flips (§7)

- no flips recorded (no fresh live shadow trial).

## Per-case detail

| case | persona | winner | conf | margin | persona | evidence | quality | coverage | trait |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ai-spec-decoding | maya | technical-breakdown | HIGH | 3 | 4 | 5 | strong | ok | metric |
| ai-eval-harness | priya | trend-interpretation | AMBIGUOUS | 6 | 0.5 | 2 | adequate | ok | metric |
| ai-agent-permissions | dev | lesson | HIGH | 6 | 4 | 4 | strong | ok | failure |
| ai-context-rot | sam | technical-breakdown | AMBIGUOUS | 1 | 0 | 2 | adequate | ok | mechanism |
| se-rollback | maya | lesson | HIGH | 4 | 3.5 | 5 | strong | ok | failure |
| se-review-latency | sam | technical-breakdown | AMBIGUOUS | 1 | 3.5 | 4 | strong | ok | metric |
| se-incident-review | lena | practical | AMBIGUOUS | 2 | 0 | 3 | adequate | ok | metric |
| se-bisect | arjun | experience | HIGH | 3.5 | 1.5 | 4 | strong | ok | failure |
| dx-cli-startup | dev | practical | HIGH | 4 | 3.5 | 5 | strong | ok | directive |
| dx-typesafe-api | sam | technical-breakdown | AMBIGUOUS | 1 | 1 | 0 | thin | ok | mechanism |
| dx-flag-cleanup | maya | experience | HIGH | 3 | 3 | 4 | strong | ok | failure |
| dx-notebooks | priya | trend-interpretation | HIGH | 6 | 3 | 3 | strong | ok | change |
| st-pricing-test | dev | practical | HIGH | 7 | 3 | 5 | strong | ok | metric |
| st-user-interviews | lena | experience | AMBIGUOUS | 1 | 1.5 | 4 | strong | ok | mechanism |
| st-first-intern | arjun | experience | AMBIGUOUS | 2 | 3 | 4 | strong | ok | practice |
| st-infra-bill | maya | technical-breakdown | HIGH | 3 | 4 | 5 | strong | ok | metric |
| pr-onboarding | lena | practical | HIGH | 5 | 3.5 | 4 | strong | ok | metric |
| pr-empty-states | sam | practical | AMBIGUOUS | 0 | 0 | 2 | adequate | ok | metric |
| pr-metric-move | priya | trend-interpretation | HIGH | 6 | 3 | 3 | strong | ok | metric |
| pr-kill-feature | dev | experience | AMBIGUOUS | 2 | 1.5 | 4 | strong | ok | metric |
| rs-replication | priya | experience | AMBIGUOUS | 0 | 4 | 4 | strong | ok | metric |
| rs-benchmark-leak | maya | technical-breakdown | HIGH | 3 | 1 | 2 | adequate | ok | mechanism |
| rs-study-habit | arjun | practical | HIGH | 4 | 3 | 4 | strong | ok | practice |
| rs-survey-bias | lena | practical | AMBIGUOUS | 2 | 0.5 | 2 | adequate | ok | metric |
| ed-debug-teaching | arjun | experience | AMBIGUOUS | 2 | 4.5 | 4 | strong | ok | metric |
| ed-docs-metric | sam | practical | AMBIGUOUS | 2 | 4 | 3 | strong | ok | metric |
| ed-mentorship | lena | practical | AMBIGUOUS | 0 | 0 | 1 | thin | ok | practice |
| ed-grade-calibration | priya | contrarian | HIGH | 3 | 3.5 | 5 | strong | ok | — |
| pd-deep-work | sam | experience | HIGH | 3 | 3.5 | 4 | strong | ok | — |
| pd-meeting-audit | dev | practical | HIGH | 4 | 3 | 3 | strong | ok | practice |
| pd-note-system | arjun | practical | AMBIGUOUS | 1 | 0.5 | 1 | thin | ok | practice |
| pd-oncall-sleep | maya | practical | AMBIGUOUS | 2 | 2.5 | 5 | strong | ok | practice |
| in-regulation | lena | practical | AMBIGUOUS | 0 | 0.5 | 2 | adequate | ok | change |
| in-license-fork | dev | contrarian | AMBIGUOUS | 2 | 1 | 4 | adequate | ok | metric |
| in-hiring-data | priya | trend-interpretation | AMBIGUOUS | 2 | 0.5 | 1 | thin | ok | metric |
| in-browser-release | sam | practical | AMBIGUOUS | 2 | 1 | 2 | adequate | ok | metric |
