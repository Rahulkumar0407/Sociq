# LinkedIn writing evaluation

## Pull-request checks

`npm test` runs deterministic writing checks in addition to the existing test
suite:

- `test:linkedin-style-gate` covers advisory structural findings and concise
  writing false positives.
- `test:linkedin-offline-eval` verifies the 36 benchmark inputs and 12
  adversarial drafts against the production quality gate and final validator.
- `test:voice-profile` covers explicit approval, workspace isolation,
  topic/angle retrieval, profile extraction, and prompt-safety rules.

These checks do not call a model. Live provider generation and subjective
judging are deliberately excluded from CI.

## Reproducible subjective review

The 36 static synthetic inputs live in `lib/content/benchCases.ts`. To create
drafts using the real application generation service, run:

```sh
npm run bench:linkedin-v3 -- --live --cases 36
```

This requires the configured Gemini provider key and may incur provider cost.
It only uses the repository's synthetic benchmark personas and cases; never
put production posts or private persona material in these evaluation files.
The benchmark writes `linkedin-bench-v3.json` and
`linkedin-human-review.md`.

The separate subjective judge is pinned to `gemini-3.5-flash` and accepts only
a complete live artifact containing all 36 known synthetic case IDs:

```sh
npm run eval:linkedin-judge
```

The judge produces `linkedin-judge-results.json`. Its subjective scores are
not hard assertions and must not be mixed with the deterministic checks.
Do not treat judge scores alone as proof of improvement; compare repeated
runs and use blinded human review.

## Current baseline status

The committed writer-results artifact has six deterministic fixture cases and
`liveRuns: 0`. The latest v3 benchmark artifact is an offline angle/evidence
run (`live: false`): it covers 36 inputs, with angle diversity 6/36 and weak
winner margins in 19/36 cases. It contains no generated drafts, so it is not a
measured baseline for generated writing quality. No before/after quality gain
or human-review improvement is claimed.

## Promptfoo offline suite

Promptfoo runs as a fully offline, deterministic PR suite. The provider in
`eval/promptfoo/outputs-provider.js` reads `eval/promptfoo/outputs.json` and
returns the precomputed text; there is no model call, network access, database
access, or telemetry. The generator script is the only thing that creates
fixtures:

```bash
PROMPTFOO_DISABLE_TELEMETRY=1 npm run eval:promptfoo
```

That command runs `scripts/eval-promptfoo-generate.ts` and then evaluates the
36 existing benchmark cases in `tests-main.json` with
`promptfooconfig.yaml`. Every main case must pass all hard rules:

- `charLimit.js` — LinkedIn's 1–3000 character bound.
- `noMarkdownLeak.js` — no JSON envelope, markdown heading/link/bold/image,
  code fence, or bracket provenance tag.
- `noBannedPatterns.js` — no stock hype or concluding phrases.
- `urlProvenance.js` — every URL traces to the supplied source URL or the
  user's own material; fake example paths are rejected.
- `readability.js` — at least 60 prose words, 2 paragraphs, 3 sentences,
  average sentence length 6–28 words, and no sentence over 80 words.
- `noUnsupportedNumbers.js` — metric-like numbers (percentages, currency,
  x-multiples, M/K/B units) must appear in `vars.allowedNumbers`.
- `noFabricatedExperience.js` — no first-person achievement without
  `vars.hasStory === true` or supplied story text.
- `noAiTells.js` — no not-X-but-Y contrast, redundant triad, stacked
  qualifiers, 3+ em/en dashes, dramatic one-line closer, bold-label filler,
  mechanical signposting, or generic conclusion.

### Adversarial fixtures

```bash
PROMPTFOO_DISABLE_TELEMETRY=1 npm run eval:promptfoo:adversarial
```

`scripts/eval-promptfoo-generate.ts` also writes 12 crafted defective drafts.
They bypass the deterministic generator, are run through the same production
`runQualityGate` and `validateFinalPost`, and are evaluated by
`tests-adversarial.json`. Each case declares `expectedCodes`; the suite PASSES
only when the gate or final validator actually reports those codes. The
`expectRuleFailure.js` assertion additionally requires the named standalone
hard rule to reject the draft. A passing adversarial run therefore means
"every known defect was detected", not "the defective text is acceptable".

| Case | Expected gate / final code |
| --- | --- |
| `adv-unsupported-number` | `unverified-number` |
| `adv-fabricated-experience` | `possible-fabricated-experience` |
| `adv-fabricated-url` | `fabricated-url` |
| `adv-json-leak` | `json-envelope` |
| `adv-banned-hype` | `ai-style-cluster` |
| `adv-ai-tell` | `generic-conclusion` |
| `adv-forced-triad` | `forced-triad` |
| `adv-excessive-dashes` | `excessive-em-dashes` |
| `adv-stacked-qualifiers` | `stacked-qualifiers` |
| `adv-empty-source` | `vague-generic` |
| `adv-mechanical-openings` | `mechanical-openings` |
| `adv-generic-conclusion` | `generic-conclusion` |

If a production rule regresses, the corresponding adversarial test fails
because the expected code disappears. To prove the failure mode manually,
replace a fixture's draft with a clean draft while keeping its
`expectedCodes`: `expectGateIssue` then fails with "missing <code>".

### Live evaluation is separate

No live provider calls run on PR. The nightly/live writer benchmark and the
subjective judge remain separate manual workflows; any live judge model must
be explicitly pinned (the existing judge is pinned to `gemini-3.5-flash`) and
is never invoked by this offline suite. Do not report live results as part of
the PR check, and do not mix judge scores with these hard assertions.

Voice examples are manually submitted, pending by default, and included only
after an editor explicitly approves them. A profile requires 3–5 approved
examples; changing or deleting an approved source invalidates the extracted
profile. The `0020_persona_voice_profiles.sql` migration is manual-only. Verify
the target Supabase project before applying it; application code never runs
migrations. Until it is applied, the UI reports that the feature is
unavailable, while generation continues without voice personalization and
logs the missing migration.
