# Angle review set (19 targeted cases: zero-margin, generic fallback, weak margin)

Labels are deterministic pre-labels (STRONG/GOOD/GENERIC/MISALIGNED/WEAK_EVIDENCE/LOW_NOVELTY/WRONG_FOR_PERSONA), not ground truth — disagree where wrong.

---

## pr-empty-states — product / sam (verdict: QUESTIONABLE)

SIGNAL: Empty states are onboarding in disguise Rewriting empty states as first-task guides lifted feature activation more than the tutorial video ever did.

PERSONA: React performance, design systems, web platform and browser APIs → AUDIENCE: frontend engineers and product engineers

EVIDENCE: 2 bounded facts (no story)

WINNER: practical (29.5, margin 0) — Weak margin (0); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 29.5 — labels: GOOD
  Thesis: What to actually do about "Empty states are onboarding in disguise" in your own stack this week.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=0 audience=1 evidence=2 novelty=5 voice=5 signal=3
Candidate B [question] — deterministic 29.5 — labels: GOOD
  Thesis: The real trade-off inside "Empty states are onboarding in disguise" — and where practitioners land.
  Why it fits: signal contains a real trade-off with evidence on both sides
  Scores: persona=0 audience=1 evidence=2 novelty=5 voice=5 signal=3
Candidate C [implication] — deterministic 27.5 — labels: GENERIC
  Thesis: What the numbers behind "Empty states are onboarding in disguise" mean for the next decision.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=0 audience=0 evidence=2 novelty=5 voice=5 signal=3
Candidate D [framework] — deterministic 27.5 — labels: GOOD
  Thesis: A compact decision framework distilled from "Empty states are onboarding in disguise".
  Why it fits: repeatable method present with evidence
  Scores: persona=0 audience=0 evidence=2 novelty=5 voice=5 signal=3

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## rs-replication — research / priya (verdict: QUESTIONABLE)

SIGNAL: Reproducing 5 papers, confirming 2 Reproducing five benchmark claims took six weeks and confirmed two; the rest failed on unreported hyperparameters.

PERSONA: experiment design, offline evaluation, metrics and measurement → AUDIENCE: data scientists and ML practitioners

EVIDENCE: 2 bounded facts + story [SHIPPED]

WINNER: experience (48, margin 0) — Weak margin (0); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [experience] — deterministic 48 — labels: GOOD
  Thesis: What "Reproducing 5 papers, confirming 2" looked like from inside real work — and what it proves.
  Why it fits: verified narrative story available
  Scores: persona=4 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate B [trend-interpretation] — deterministic 48 — labels: GOOD
  Thesis: What "Reproducing 5 papers, confirming 2" means for practitioners — beyond the announcement.
  Why it fits: sourced finding for an audience that reads findings
  Scores: persona=4 audience=1.5 evidence=2 novelty=5 voice=5 signal=4
Candidate C [framework] — deterministic 48 — labels: GOOD
  Thesis: A compact decision framework distilled from "Reproducing 5 papers, confirming 2".
  Why it fits: repeatable method present with evidence
  Scores: persona=4 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate D [lesson] — deterministic 42 — labels: GOOD
  Thesis: The painful, specific problem behind "Reproducing 5 papers, confirming 2" and the lesson it taught.
  Why it fits: signal carries failure material with evidence attached
  Scores: persona=4 audience=0 evidence=2 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## ed-mentorship — education / lena (verdict: QUESTIONABLE)

SIGNAL: Mentorship that survives busy quarters Mentorship pairs with a shared 30-minute artifact survive busy quarters; calendar-only pairs quietly die.

PERSONA: user discovery, onboarding flows, cross-functional communication → AUDIENCE: product managers, designers, and engineering partners

EVIDENCE: 1 bounded facts (no story)

WINNER: practical (26.5, margin 0) — Weak margin (0); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 26.5 — labels: WEAK_EVIDENCE
  Thesis: What to actually do about "Mentorship that survives busy quarters" on your team this quarter.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=0 audience=1 evidence=1 novelty=5 voice=5 signal=3
Candidate B [question] — deterministic 26.5 — labels: WEAK_EVIDENCE
  Thesis: The real trade-off inside "Mentorship that survives busy quarters" — and where leadership actually lands.
  Why it fits: signal contains a real trade-off with evidence on both sides
  Scores: persona=0 audience=1 evidence=1 novelty=5 voice=5 signal=3
Candidate C [implication] — deterministic 24.5 — labels: WEAK_EVIDENCE, GENERIC
  Thesis: What "Mentorship that survives busy quarters" says about the habits that actually stick.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=0 audience=0 evidence=1 novelty=5 voice=5 signal=3
Candidate D [observation] — deterministic 24.5 — labels: WEAK_EVIDENCE, GENERIC
  Thesis: The habit behind "Mentorship that survives busy quarters" that the numbers were measuring all along.
  Why it fits: Universal fallback grounded in the signal itself.
  Scores: persona=0 audience=0 evidence=1 novelty=5 voice=5 signal=3

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## in-regulation — industry-news / lena (verdict: QUESTIONABLE)

SIGNAL: 72 days to compliance New data rules gave teams 72 days; the winners treated the data map as the product, not the paperwork.

PERSONA: user discovery, onboarding flows, cross-functional communication → AUDIENCE: product managers, designers, and engineering partners

EVIDENCE: 2 bounded facts (no story)

WINNER: practical (33.5, margin 0) — Weak margin (0); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 33.5 — labels: GOOD
  Thesis: What to actually do about "72 days to compliance" on your team this quarter.
  Why it fits: signal ranks options by outcome — the pick is the story
  Scores: persona=0.5 audience=2 evidence=2 novelty=4 voice=5 signal=4
Candidate B [question] — deterministic 33.5 — labels: GOOD
  Thesis: The real trade-off inside "72 days to compliance" — and where leadership actually lands.
  Why it fits: signal contains a real trade-off with evidence on both sides
  Scores: persona=0.5 audience=2 evidence=2 novelty=4 voice=5 signal=4
Candidate C [trend-interpretation] — deterministic 31.5 — labels: GOOD
  Thesis: What "72 days to compliance" means for practitioners — beyond the announcement.
  Why it fits: announced change with a checkable claim attached
  Scores: persona=0.5 audience=1 evidence=2 novelty=4 voice=5 signal=4
Candidate D [implication] — deterministic 31.5 — labels: GENERIC
  Thesis: What "72 days to compliance" changes about what teams should do next.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=0.5 audience=1 evidence=2 novelty=4 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## ai-context-rot — ai / sam (verdict: QUESTIONABLE)

SIGNAL: Long prompts quietly degrade answers Past ~60k tokens our assistant's instruction-following visibly decayed even though the window supports 128k.

PERSONA: React performance, design systems, web platform and browser APIs → AUDIENCE: frontend engineers and product engineers

EVIDENCE: 2 bounded facts (no story)

WINNER: technical-breakdown (32.5, margin 1) — Weak margin (1); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [technical-breakdown] — deterministic 32.5 — labels: GOOD
  Thesis: How "Long prompts quietly degrade answers" actually works under the hood, and why the mechanism matters.
  Why it fits: signal carries mechanism character
  Scores: persona=0 audience=0 evidence=2 novelty=5 voice=5 signal=4
Candidate B [practical] — deterministic 31.5 — labels: GOOD
  Thesis: What to actually do about "Long prompts quietly degrade answers" in your own stack this week.
  Why it fits: repeatable process this audience can act on
  Scores: persona=0 audience=1 evidence=2 novelty=5 voice=5 signal=4
Candidate C [implication] — deterministic 29.5 — labels: GENERIC
  Thesis: Why the mechanism behind "Long prompts quietly degrade answers" decides the outcome.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=0 audience=0 evidence=2 novelty=5 voice=5 signal=4
Candidate D [framework] — deterministic 29.5 — labels: GOOD
  Thesis: A compact decision framework distilled from "Long prompts quietly degrade answers".
  Why it fits: repeatable method present with evidence
  Scores: persona=0 audience=0 evidence=2 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## se-review-latency — software-engineering / sam (verdict: QUESTIONABLE)

SIGNAL: Review latency 6.2h to 1.8h Capping PRs at 200 lines and adding a reviewer rotation cut our median review latency from 6.2 hours to 1.8 hours.

PERSONA: React performance, design systems, web platform and browser APIs → AUDIENCE: frontend engineers and product engineers

EVIDENCE: 2 bounded facts + story [RECEIPT]

WINNER: technical-breakdown (49.5, margin 1) — Weak margin (1); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [technical-breakdown] — deterministic 49.5 — labels: GOOD
  Thesis: How "Review latency 6.2h to 1.8h" actually works under the hood, and why the mechanism matters.
  Why it fits: signal carries mechanism character
  Scores: persona=3.5 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate B [practical] — deterministic 48.5 — labels: GOOD
  Thesis: What to actually do about "Review latency 6.2h to 1.8h" in your own stack this week.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=3.5 audience=1 evidence=4 novelty=5 voice=5 signal=4
Candidate C [experience] — deterministic 46.5 — labels: GOOD
  Thesis: What "Review latency 6.2h to 1.8h" looked like from inside real work — and what it proves.
  Why it fits: first-person signal with attached story
  Scores: persona=3.5 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate D [implication] — deterministic 43.5 — labels: GENERIC
  Thesis: What the numbers behind "Review latency 6.2h to 1.8h" mean for the next decision.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=3.5 audience=0 evidence=4 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## dx-typesafe-api — developer-tools / sam (verdict: QUESTIONABLE)

SIGNAL: End-to-end type safety without codegen Inferring API types directly from the router removed our codegen step and killed an entire class of drift bugs.

PERSONA: React performance, design systems, web platform and browser APIs → AUDIENCE: frontend engineers and product engineers

EVIDENCE: 0 bounded facts (no story)

WINNER: technical-breakdown (23.5, margin 1) — Weak margin (1); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [technical-breakdown] — deterministic 23.5 — labels: WEAK_EVIDENCE
  Thesis: How "End-to-end type safety without codegen" actually works under the hood, and why the mechanism matters.
  Why it fits: signal carries mechanism character
  Scores: persona=1 audience=0 evidence=0 novelty=5 voice=5 signal=1
Candidate B [practical] — deterministic 22.5 — labels: WEAK_EVIDENCE
  Thesis: What to actually do about "End-to-end type safety without codegen" in your own stack this week.
  Why it fits: repeatable process this audience can act on
  Scores: persona=1 audience=1 evidence=0 novelty=5 voice=5 signal=1
Candidate C [implication] — deterministic 20.5 — labels: WEAK_EVIDENCE, GENERIC
  Thesis: Why the mechanism behind "End-to-end type safety without codegen" decides the outcome.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=1 audience=0 evidence=0 novelty=5 voice=5 signal=1
Candidate D [framework] — deterministic 20.5 — labels: WEAK_EVIDENCE
  Thesis: A compact decision framework distilled from "End-to-end type safety without codegen".
  Why it fits: repeatable method present with evidence
  Scores: persona=1 audience=0 evidence=0 novelty=5 voice=5 signal=1

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## st-user-interviews — startups / lena (verdict: QUESTIONABLE)

SIGNAL: 15 interviews, 3 patterns, 1 roadmap Fifteen customer interviews collapsed our roadmap debate into three patterns and one clear next feature.

PERSONA: user discovery, onboarding flows, cross-functional communication → AUDIENCE: product managers, designers, and engineering partners

EVIDENCE: 2 bounded facts + story [SHIPPED]

WINNER: experience (43.5, margin 1) — Weak margin (1); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [experience] — deterministic 43.5 — labels: GOOD
  Thesis: What "15 interviews, 3 patterns, 1 roadmap" looked like from inside real work — and what it proves.
  Why it fits: verified narrative story available
  Scores: persona=1.5 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate B [practical] — deterministic 42.5 — labels: GOOD
  Thesis: What to actually do about "15 interviews, 3 patterns, 1 roadmap" on your team this quarter.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=1.5 audience=1 evidence=4 novelty=5 voice=5 signal=4
Candidate C [technical-breakdown] — deterministic 40.5 — labels: GOOD
  Thesis: How "15 interviews, 3 patterns, 1 roadmap" actually works under the hood, and why the mechanism matters.
  Why it fits: signal carries mechanism character
  Scores: persona=1.5 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate D [framework] — deterministic 40 — labels: GOOD
  Thesis: A compact decision framework distilled from "15 interviews, 3 patterns, 1 roadmap".
  Why it fits: repeatable method present with evidence
  Scores: persona=1.5 audience=0 evidence=4 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## pd-note-system — productivity / arjun (verdict: QUESTIONABLE)

SIGNAL: Notes students actually revisit Students who rewrite notes as questions revisit them; verbatim notes get archived and never opened.

PERSONA: CS fundamentals, career growth, learning in public → AUDIENCE: students and junior developers

EVIDENCE: 1 bounded facts (no story)

WINNER: practical (31, margin 1) — Weak margin (1); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 31 — labels: WEAK_EVIDENCE
  Thesis: What to actually do about "Notes students actually revisit" in your next study session.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=0.5 audience=2.5 evidence=1 novelty=5 voice=5 signal=2
Candidate B [framework] — deterministic 30 — labels: WEAK_EVIDENCE
  Thesis: A compact decision framework distilled from "Notes students actually revisit".
  Why it fits: a practice the persona teaches as a method
  Scores: persona=0.5 audience=1.5 evidence=1 novelty=5 voice=5 signal=2
Candidate C [implication] — deterministic 27 — labels: WEAK_EVIDENCE, GENERIC
  Thesis: What "Notes students actually revisit" says about the habits that actually stick.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=0.5 audience=1.5 evidence=1 novelty=5 voice=5 signal=2
Candidate D [observation] — deterministic 27 — labels: WEAK_EVIDENCE, GENERIC
  Thesis: The habit behind "Notes students actually revisit" that the numbers were measuring all along.
  Why it fits: Universal fallback grounded in the signal itself.
  Scores: persona=0.5 audience=1.5 evidence=1 novelty=5 voice=5 signal=2

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## se-incident-review — software-engineering / lena (verdict: QUESTIONABLE)

SIGNAL: Blameless reviews people attend Renaming incident reviews to learning reviews and inviting support tripled attendance and surfaced real fixes.

PERSONA: user discovery, onboarding flows, cross-functional communication → AUDIENCE: product managers, designers, and engineering partners

EVIDENCE: 3 bounded facts (no story)

WINNER: practical (34.5, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 34.5 — labels: GOOD
  Thesis: What to actually do about "Blameless reviews people attend" on your team this quarter.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=0 audience=1 evidence=3 novelty=5 voice=5 signal=4
Candidate B [lesson] — deterministic 32.5 — labels: GOOD
  Thesis: The painful, specific problem behind "Blameless reviews people attend" and the lesson it taught.
  Why it fits: signal carries failure material with evidence attached
  Scores: persona=0 audience=0 evidence=3 novelty=5 voice=5 signal=4
Candidate C [implication] — deterministic 32.5 — labels: GENERIC
  Thesis: What the numbers behind "Blameless reviews people attend" mean for the next decision.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=0 audience=0 evidence=3 novelty=5 voice=5 signal=4
Candidate D [observation] — deterministic 32.5 — labels: GENERIC
  Thesis: What the figure in "Blameless reviews people attend" does not tell you.
  Why it fits: Universal fallback grounded in the signal itself.
  Scores: persona=0 audience=0 evidence=3 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## st-first-intern — startups / arjun (verdict: QUESTIONABLE)

SIGNAL: What mentoring an intern taught me Mentoring our first intern exposed every undocumented assumption in our onboarding within two weeks.

PERSONA: CS fundamentals, career growth, learning in public → AUDIENCE: students and junior developers

EVIDENCE: 2 bounded facts + story [ANECDOTE]

WINNER: experience (42.5, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [experience] — deterministic 42.5 — labels: GOOD
  Thesis: What "What mentoring an intern taught me" looked like from inside real work — and what it proves.
  Why it fits: verified narrative story available
  Scores: persona=3 audience=0 evidence=4 novelty=5 voice=5 signal=3
Candidate B [practical] — deterministic 40.5 — labels: GOOD
  Thesis: What to actually do about "What mentoring an intern taught me" in your next study session.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=3 audience=1 evidence=2 novelty=5 voice=5 signal=3
Candidate C [framework] — deterministic 39.5 — labels: GOOD
  Thesis: A compact decision framework distilled from "What mentoring an intern taught me".
  Why it fits: a practice the persona teaches as a method
  Scores: persona=3 audience=0 evidence=2 novelty=5 voice=5 signal=3
Candidate D [implication] — deterministic 33.5 — labels: GENERIC
  Thesis: What "What mentoring an intern taught me" says about the habits that actually stick.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=3 audience=0 evidence=2 novelty=5 voice=5 signal=3

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## pr-kill-feature — product / dev (verdict: QUESTIONABLE)

SIGNAL: Killing a feature 4% used We killed a feature 4% of users touched and support load dropped 18% the next month. Maintenance has a constituency; deletion needs one too.

PERSONA: developer tools, early-stage startups, deployment workflows → AUDIENCE: founders and engineering leaders

EVIDENCE: 2 bounded facts + story [TURNING_POINT]

WINNER: experience (40.5, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [experience] — deterministic 40.5 — labels: GOOD
  Thesis: What "Killing a feature 4% used" looked like from inside real work — and what it proves.
  Why it fits: verified narrative story available
  Scores: persona=1.5 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate B [practical] — deterministic 38.5 — labels: GOOD
  Thesis: What to actually do about "Killing a feature 4% used" on your team this quarter.
  Why it fits: signal is directive/guidance — directly actionable
  Scores: persona=1.5 audience=1 evidence=2 novelty=5 voice=5 signal=4
Candidate C [trend-interpretation] — deterministic 34.5 — labels: GOOD
  Thesis: What "Killing a feature 4% used" means for practitioners — beyond the announcement.
  Why it fits: announced change with a checkable claim attached
  Scores: persona=1.5 audience=0 evidence=2 novelty=5 voice=5 signal=4
Candidate D [implication] — deterministic 34.5 — labels: GENERIC
  Thesis: What the numbers behind "Killing a feature 4% used" mean for the next decision.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=1.5 audience=0 evidence=2 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## rs-survey-bias — research / lena (verdict: QUESTIONABLE)

SIGNAL: Survey says (whoever replied) Our satisfaction survey had a 9% response rate skewed to power users, so we stopped quoting its average in reviews.

PERSONA: user discovery, onboarding flows, cross-functional communication → AUDIENCE: product managers, designers, and engineering partners

EVIDENCE: 2 bounded facts (no story)

WINNER: practical (33, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 33 — labels: GOOD
  Thesis: What to actually do about "Survey says (whoever replied)" on your team this quarter.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=0.5 audience=1 evidence=2 novelty=5 voice=5 signal=4
Candidate B [contrarian] — deterministic 31 — labels: GOOD
  Thesis: The common take on "Survey says (whoever replied)" is wrong — here is the corrected view.
  Why it fits: signal states a belief reality contradicts, with evidence
  Scores: persona=0.5 audience=0 evidence=2 novelty=5 voice=5 signal=4
Candidate C [implication] — deterministic 31 — labels: GENERIC
  Thesis: What the numbers behind "Survey says (whoever replied)" mean for the next decision.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=0.5 audience=0 evidence=2 novelty=5 voice=5 signal=4
Candidate D [framework] — deterministic 31 — labels: GOOD
  Thesis: A compact decision framework distilled from "Survey says (whoever replied)".
  Why it fits: repeatable method present with evidence
  Scores: persona=0.5 audience=0 evidence=2 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## ed-debug-teaching — education / arjun (verdict: QUESTIONABLE)

SIGNAL: Teach debugging before syntax Students who learn to read error messages first finish assignments 30% faster than syntax-first cohorts.

PERSONA: CS fundamentals, career growth, learning in public → AUDIENCE: students and junior developers

EVIDENCE: 2 bounded facts + story [ANECDOTE]

WINNER: experience (52, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [experience] — deterministic 52 — labels: GOOD
  Thesis: What "Teach debugging before syntax" looked like from inside real work — and what it proves.
  Why it fits: verified narrative story available
  Scores: persona=4.5 audience=1.5 evidence=4 novelty=5 voice=5 signal=4
Candidate B [practical] — deterministic 50 — labels: GOOD
  Thesis: What to actually do about "Teach debugging before syntax" in your next study session.
  Why it fits: signal is directive/guidance — directly actionable
  Scores: persona=4.5 audience=2.5 evidence=2 novelty=5 voice=5 signal=4
Candidate C [framework] — deterministic 49 — labels: GOOD
  Thesis: A compact decision framework distilled from "Teach debugging before syntax".
  Why it fits: a practice the persona teaches as a method
  Scores: persona=4.5 audience=1.5 evidence=2 novelty=5 voice=5 signal=4
Candidate D [implication] — deterministic 43 — labels: GENERIC
  Thesis: What the numbers behind "Teach debugging before syntax" mean for the next decision.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=4.5 audience=1.5 evidence=2 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## ed-docs-metric — education / sam (verdict: QUESTIONABLE)

SIGNAL: Docs time-to-success 47min to 19min Timing five users through our quickstart exposed three dead ends; fixing them cut time-to-success from 47 to 19 minutes.

PERSONA: React performance, design systems, web platform and browser APIs → AUDIENCE: frontend engineers and product engineers

EVIDENCE: 1 bounded facts + story [RECEIPT]

WINNER: practical (45, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 45 — labels: GOOD
  Thesis: What to actually do about "Docs time-to-success 47min to 19min" in your own stack this week.
  Why it fits: signal is directive/guidance — directly actionable
  Scores: persona=4 audience=1 evidence=3 novelty=5 voice=5 signal=3
Candidate B [experience] — deterministic 43 — labels: GOOD
  Thesis: What "Docs time-to-success 47min to 19min" looked like from inside real work — and what it proves.
  Why it fits: first-person signal with attached story
  Scores: persona=4 audience=0 evidence=3 novelty=5 voice=5 signal=3
Candidate C [implication] — deterministic 43 — labels: GENERIC
  Thesis: What the numbers behind "Docs time-to-success 47min to 19min" mean for the next decision.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=4 audience=0 evidence=3 novelty=5 voice=5 signal=3
Candidate D [observation] — deterministic 37 — labels: WEAK_EVIDENCE, GENERIC
  Thesis: What the figure in "Docs time-to-success 47min to 19min" does not tell you.
  Why it fits: Universal fallback grounded in the signal itself.
  Scores: persona=4 audience=0 evidence=1 novelty=5 voice=5 signal=3

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## pd-oncall-sleep — productivity / maya (verdict: QUESTIONABLE)

SIGNAL: Pages 9 to 2 per week Alerting only on user-facing symptoms cut pages from 9 to 2 a week and on-call sleep actually recovered.

PERSONA: LLM inference optimization, KV cache, backend latency, distributed systems → AUDIENCE: backend engineers and AI infra teams

EVIDENCE: 3 bounded facts + story [RECEIPT]

WINNER: practical (50.5, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 50.5 — labels: GOOD
  Thesis: What to actually do about "Pages 9 to 2 per week" in your own stack this week.
  Why it fits: signal is directive/guidance — directly actionable
  Scores: persona=2.5 audience=1 evidence=5 novelty=5 voice=5 signal=5
Candidate B [implication] — deterministic 48.5 — labels: GENERIC
  Thesis: What "Pages 9 to 2 per week" says about the habits that actually stick.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=2.5 audience=0 evidence=5 novelty=5 voice=5 signal=5
Candidate C [lesson] — deterministic 42.5 — labels: GOOD
  Thesis: The painful, specific problem behind "Pages 9 to 2 per week" and the lesson it taught.
  Why it fits: signal carries failure material with evidence attached
  Scores: persona=2.5 audience=0 evidence=3 novelty=5 voice=5 signal=5
Candidate D [observation] — deterministic 42.5 — labels: GENERIC
  Thesis: The habit behind "Pages 9 to 2 per week" that the numbers were measuring all along.
  Why it fits: Universal fallback grounded in the signal itself.
  Scores: persona=2.5 audience=0 evidence=3 novelty=5 voice=5 signal=5

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## in-license-fork — industry-news / dev (verdict: QUESTIONABLE)

SIGNAL: Forked in 6 days A license change forked a beloved tool in 6 days; community trust moves faster than legal teams expect.

PERSONA: developer tools, early-stage startups, deployment workflows → AUDIENCE: founders and engineering leaders

EVIDENCE: 2 bounded facts + story [POSITION]

WINNER: contrarian (41, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [contrarian] — deterministic 41 — labels: GOOD
  Thesis: The common take on "Forked in 6 days" is wrong — here is the corrected view.
  Why it fits: verified POSITION story with evidence attached
  Scores: persona=1 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate B [trend-interpretation] — deterministic 39 — labels: GOOD
  Thesis: What "Forked in 6 days" means for practitioners — beyond the announcement.
  Why it fits: announced change with a checkable claim attached
  Scores: persona=1 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate C [implication] — deterministic 39 — labels: GENERIC
  Thesis: What the numbers behind "Forked in 6 days" mean for the next decision.
  Why it fits: Every signal has an implication for the audience.
  Scores: persona=1 audience=0 evidence=4 novelty=5 voice=5 signal=4
Candidate D [observation] — deterministic 33 — labels: GENERIC
  Thesis: What the figure in "Forked in 6 days" does not tell you.
  Why it fits: Universal fallback grounded in the signal itself.
  Scores: persona=1 audience=0 evidence=2 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## in-hiring-data — industry-news / priya (verdict: QUESTIONABLE)

SIGNAL: Hiring data vs hiring narratives Public hiring data shows infra roles growing 24% while generalist postings fell 11% — the opposite of the popular narrative.

PERSONA: experiment design, offline evaluation, metrics and measurement → AUDIENCE: data scientists and ML practitioners

EVIDENCE: 1 bounded facts (no story)

WINNER: trend-interpretation (36, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [trend-interpretation] — deterministic 36 — labels: WEAK_EVIDENCE
  Thesis: What "Hiring data vs hiring narratives" means for practitioners — beyond the announcement.
  Why it fits: sourced finding for an audience that reads findings
  Scores: persona=0.5 audience=3.5 evidence=1 novelty=5 voice=5 signal=3
Candidate B [question] — deterministic 34 — labels: WEAK_EVIDENCE
  Thesis: The real trade-off inside "Hiring data vs hiring narratives" — and where the evidence actually lands.
  Why it fits: signal contains a real trade-off with evidence on both sides
  Scores: persona=0.5 audience=2.5 evidence=1 novelty=5 voice=5 signal=3
Candidate C [practical] — deterministic 31 — labels: WEAK_EVIDENCE
  Thesis: What to actually do about "Hiring data vs hiring narratives" in your next experiment.
  Why it fits: signal reports a repeatable practice that works or does not
  Scores: persona=0.5 audience=2.5 evidence=1 novelty=5 voice=5 signal=3
Candidate D [framework] — deterministic 29 — labels: WEAK_EVIDENCE
  Thesis: A compact decision framework distilled from "Hiring data vs hiring narratives".
  Why it fits: repeatable method present with evidence
  Scores: persona=0.5 audience=1.5 evidence=1 novelty=5 voice=5 signal=3

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___

---

## in-browser-release — industry-news / sam (verdict: QUESTIONABLE)

SIGNAL: 18% faster layout in the new release The latest browser release claims 18% faster layout on complex pages, and our synthetic tests roughly confirm it.

PERSONA: React performance, design systems, web platform and browser APIs → AUDIENCE: frontend engineers and product engineers

EVIDENCE: 2 bounded facts (no story)

WINNER: practical (35, margin 2) — Weak margin (2); no dominant alternative, but no decisive win either.

AUDIT: weakMargin=true genericFallback=false restatesSignal=false audienceDecided=false

Candidate A [practical] — deterministic 35 — labels: GOOD
  Thesis: What to actually do about "18% faster layout in the new release" in your own stack this week.
  Why it fits: repeatable process this audience can act on
  Scores: persona=1 audience=1 evidence=2 novelty=5 voice=5 signal=4
Candidate B [lesson] — deterministic 33 — labels: GOOD
  Thesis: The painful, specific problem behind "18% faster layout in the new release" and the lesson it taught.
  Why it fits: signal carries failure material with evidence attached
  Scores: persona=1 audience=0 evidence=2 novelty=5 voice=5 signal=4
Candidate C [trend-interpretation] — deterministic 33 — labels: GOOD
  Thesis: What "18% faster layout in the new release" means for practitioners — beyond the announcement.
  Why it fits: announced change with a checkable claim attached
  Scores: persona=1 audience=0 evidence=2 novelty=5 voice=5 signal=4
Candidate D [framework] — deterministic 32.5 — labels: GOOD
  Thesis: A compact decision framework distilled from "18% faster layout in the new release".
  Why it fits: repeatable method present with evidence
  Scores: persona=1 audience=0 evidence=2 novelty=5 voice=5 signal=4

FINAL POST (deterministic winner):
(no stored post — run bench --live)

REVIEW: Would this user actually have something worth saying here? Differentiated post? Enough evidence? Interesting? Fits audience? Tension/insight, or signal restatement? Verdict agree/disagree + preferred candidate: ___
