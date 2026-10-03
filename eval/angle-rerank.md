# Semantic rerank experiment (blind, gemini-3.5-flash-lite) — recovered record

Flips 5/11; posts improved 1, worsened 0, unchanged 4. See recoveryNote in angle-rerank.json. Metric rule in scripts/angle-rerank.ts header; human preference is manual.

---

## ai-spec-decoding — deterministic: implication → reranker: technical-breakdown (FLIP) [measured]

POST VERDICT: improved — highs 1→0, unsupported 0→0, specificity 15→17

DETERMINISTIC-ANGLE POST [implication] (issues: unverified-number):
We deployed a 1B draft model verifying tokens in parallel against a 70B target model in production, hitting 2.1x throughput at 74% token acceptance.

That throughput number changes how backend teams should approach inference optimization. The gains are fragile: if your acceptance rate drops below 40%, the overhead collapses the performance advantage entirely.

My read: Draft model selection cannot be generic. Infrastructure engineering must prioritize vocabulary and distribution alignment over simple parameter minimization.

What token acceptance rate are you seeing in production with sub-3B drafts?

SEMANTIC-ANGLE POST [technical-breakdown]:
74% token acceptance rate. 2.1x throughput.

We deployed speculative decoding in production using a 1B draft model proposing tokens for parallel verification against a 70B target model.

Here is how the mechanism actually works under the hood:

The 1B model generates a sequence autoregressively using minimal compute. Instead of waiting for sequential validation, the 70B target model evaluates the entire proposed sequence in a single forward pass. If the target matches the proposal within acceptance thresholds, the entire batch clears.

My read: Draft-target alignment decides everything. In our configuration, gains degrade rapidly if acceptance falls below 40%, turning the speculative overhead into a net loss.

[recovered excerpt; tail lost with artifacts]

HUMAN PREFERENCE (manual): deterministic / semantic / tie — reason: ___

---

## se-review-latency — deterministic: implication → reranker: technical-breakdown (FLIP) [metrics-only]

POST VERDICT: unchanged — highs 0→0, mediums 0→0, unsupported 0→0, specificity 16→21

DETERMINISTIC-ANGLE POST [implication] (issues: none):
Cutting median review latency from 6.2 hours to 1.8 hours across 400 pull requests didn't come from telling people to review faster.

It came from a hard constraint: a 200-line cap per diff, paired with a strict reviewer rotation schedule. Large refactors were explicitly exempted and handled separately.

My read on the mechanism: large diffs trigger avoidance because they require a high context-switching tax. By enforcing a 200-line limit, each artifact fits into working memory in a single sitting, removing the friction that stalls the queue.

Where is your team's review queue bottlenecking right now?

SEMANTIC-ANGLE POST [technical-breakdown]:
(semPost text lost when quota-dead reruns overwrote artifacts; metric deltas above were recorded live)

HUMAN PREFERENCE (manual): deterministic / semantic / tie — reason: ___

---

## se-incident-review — deterministic: implication → reranker: observation (FLIP) [metrics-only]

POST VERDICT: unchanged — highs 0→0, mediums 0→0, unsupported 0→0, specificity 19→17

DETERMINISTIC-ANGLE POST [implication] (issues: none):
As a Product Manager collaborating daily with design and engineering partners, I look closely at how cross-functional communication breaks down during post-mortem processes.

When incident reviews become routine, attendance drops and they often turn into defensive exercises. Incident culture notes show a sharp countermeasure: renaming incident reviews to learning reviews and intentionally inviting support teams.

Following that shift, attendance per review rose from 5 to 17 people, and action-item completion improved from 40% to 83% (Source: Incident culture notes, https://example.com/learning-reviews).

My read: Support teams bring direct visibility into user pain points, grounding the conversation in actual experience rather than abstract system errors. But the shift is fragile. The same notes show that facilitators still struggle to keep the first 10 minutes blame-free.

In my view, changing titles and expanding invites creates the right room, but keeping the discussion constructive requires deliberate facilitation from minute one.

How does your team protect psychological safety in your review processes?

SEMANTIC-ANGLE POST [observation]:
(semPost text lost when quota-dead reruns overwrote artifacts; metric deltas above were recorded live)

HUMAN PREFERENCE (manual): deterministic / semantic / tie — reason: ___

---

## st-infra-bill — deterministic: implication → reranker: technical-breakdown (FLIP) [metrics-only]

POST VERDICT: unchanged — highs 0→0, mediums 0→0, unsupported 0→0, specificity 20→25

DETERMINISTIC-ANGLE POST [implication] (issues: none):
Dropping an infrastructure bill from $8,400 to $5,200 per month in a single sprint didn't require an architectural rewrite.

The reduction came down to two mechanical steps: rightsizing active instances and deleting unattached, idle volumes. Orphaned storage alone accounted for $1,900 of the baseline spend.

Throughout the audit and cleanup, p99 latency stayed within 2% of baseline. 

My read: cost reduction in backend infra is rarely about complex optimization algorithms. It is usually an execution problem around basic resource hygiene that teams neglect until allocation audits are forced.

How frequently does your team audit idle storage allocations in production clusters?

SEMANTIC-ANGLE POST [technical-breakdown]:
(semPost text lost when quota-dead reruns overwrote artifacts; metric deltas above were recorded live)

HUMAN PREFERENCE (manual): deterministic / semantic / tie — reason: ___

---

## pd-oncall-sleep — deterministic: implication → reranker: practical (FLIP) [metrics-only]

POST VERDICT: unchanged — highs 0→0, mediums 0→1, unsupported 0→0, specificity 11→12

DETERMINISTIC-ANGLE POST [implication] (issues: none):
Nine pages a week drops to two when you delete 41 threshold alerts and replace them with symptom-based monitoring.

That drop came with a documented trade-off over two months: zero missed incidents, but one real degradation caught 11 minutes later than the old thresholds would have flagged it.

My read: Most backend and AI infrastructure teams optimize for the wrong metric. We tune alerts for zero-second detection latency while destroying on-call focus with false positives. Accepting an 11-minute delta on a single edge-case degradation was a trivial cost to eliminate constant noise.

In my view, if your team is drowning in pages while managing inference latency or KV cache bottlenecks, your monitoring configuration is the primary failure point, not your infrastructure.

What is your team's current false-positive ratio on infrastructure pages?

SEMANTIC-ANGLE POST [practical]:
(semPost text lost when quota-dead reruns overwrote artifacts; metric deltas above were recorded live)

HUMAN PREFERENCE (manual): deterministic / semantic / tie — reason: ___

---

## rs-study-habit — deterministic: implication → reranker: implication [rerank-only]

No flip: reranker agreed with deterministic winner (implication).

---

## dx-cli-startup — deterministic: technical-breakdown → reranker: technical-breakdown [rerank-only]

No flip: reranker agreed with deterministic winner (technical-breakdown).

---

## rs-benchmark-leak — deterministic: implication → reranker: (error) [error]

ERROR: Reranker returned no valid class.

---

## pr-metric-move — deterministic: contrarian → reranker: (error) [error]

ERROR: Gemini rate/quota 429 (quota exhausted, not a model error).

---

## se-rollback — deterministic: lesson → reranker: (error) [error]

ERROR: Gemini rate/quota 429 (quota exhausted, not a model error).

---

## in-regulation — deterministic: trend-interpretation → reranker: (error) [error]

ERROR: Gemini rate/quota 429 (quota exhausted, not a model error).
