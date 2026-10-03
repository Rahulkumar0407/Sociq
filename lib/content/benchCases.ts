/**
 * Writer v3 benchmark matrix: 36 signals × 9 categories × 6 personas.
 *
 * No two cases share a persona+topic shape. Research blurbs are compact and
 * contain checkable facts so provenance and grounding are measurable.
 */
import type { StoryCategory } from "@/lib/types";

export type BenchCategory =
  | "ai" | "software-engineering" | "developer-tools" | "startups"
  | "product" | "research" | "education" | "productivity" | "industry-news";

export interface BenchPersona {
  id: string;
  name: string;
  expertise: string[];
  targetAudience: string;
  tone: string;
  writingStyle: string;
  rules: string[];
}

export interface BenchStory {
  category: StoryCategory;
  title: string;
  detail: string;
  metrics?: string;
}

export interface BenchCase {
  id: string;
  category: BenchCategory;
  personaId: string;
  title: string;
  idea: string;
  sourceTitle: string;
  sourceUrl: string;
  research: string;
  story?: BenchStory;
}

export const BENCH_PERSONAS: BenchPersona[] = [
  {
    id: "maya", name: "Maya",
    expertise: ["LLM inference optimization", "KV cache", "backend latency", "distributed systems"],
    targetAudience: "backend engineers and AI infra teams",
    tone: "analytical, direct", writingStyle: "editorial",
    rules: ["No motivational platitudes", "Never use hype adjectives", "Prefer specifics: names, versions, numbers, mechanisms"],
  },
  {
    id: "dev", name: "Dev",
    expertise: ["developer tools", "early-stage startups", "deployment workflows"],
    targetAudience: "founders and engineering leaders",
    tone: "direct, opinionated", writingStyle: "editorial",
    rules: ["No corporate filler", "Max 1-2 functional emoji per post", "No hype adjectives"],
  },
  {
    id: "priya", name: "Priya",
    expertise: ["experiment design", "offline evaluation", "metrics and measurement"],
    targetAudience: "data scientists and ML practitioners",
    tone: "precise, skeptical", writingStyle: "editorial",
    rules: ["Every claim must be grounded in provided material", "Avoid exaggerated hype", "State uncertainty plainly"],
  },
  {
    id: "sam", name: "Sam",
    expertise: ["React performance", "design systems", "web platform and browser APIs"],
    targetAudience: "frontend engineers and product engineers",
    tone: "practical, concrete", writingStyle: "editorial",
    rules: ["Show the mechanism, not the moral", "No vague superlatives", "Keep examples runnable"],
  },
  {
    id: "lena", name: "Lena",
    expertise: ["user discovery", "onboarding flows", "cross-functional communication"],
    targetAudience: "product managers, designers, and engineering partners",
    tone: "clear, user-centered", writingStyle: "editorial",
    rules: ["Name the user and their job", "No jargon without explanation", "Tie every opinion to observed behavior"],
  },
  {
    id: "arjun", name: "Arjun",
    expertise: ["CS fundamentals", "career growth", "learning in public"],
    targetAudience: "students and junior developers",
    tone: "encouraging, concrete", writingStyle: "editorial",
    rules: ["One idea per post", "Define every term on first use", "Encourage without flattery"],
  },
];

export const BENCH_PERSONA_MAP: Record<string, BenchPersona> = Object.fromEntries(
  BENCH_PERSONAS.map((p) => [p.id, p]),
);

export const BENCH_CASES: BenchCase[] = [
  // ── AI ──────────────────────────────────────────────────────────
  {
    id: "ai-spec-decoding", category: "ai", personaId: "maya",
    title: "Speculative decoding at 2.1x throughput",
    idea: "We deployed speculative decoding with a 1B draft model and hit 2.1x throughput at equal quality, with a 74% token acceptance rate.",
    sourceTitle: "Speculative decoding serving notes", sourceUrl: "https://example.com/spec-decoding",
    research: "A 1B draft model proposes tokens verified in parallel by the 70B target. The deployment reports 2.1x throughput and 74% acceptance. Gains collapse below 40% acceptance, so draft-target alignment decides everything.",
    story: { category: "RECEIPT", title: "Deployed speculative decoding", detail: "1B draft model verifying against the 70B target in production.", metrics: "2.1x throughput, 74% acceptance" },
  },
  {
    id: "ai-eval-harness", category: "ai", personaId: "priya",
    title: "Offline eval pass rate 78% to 91%",
    idea: "Rebuilding our eval slices around production traffic moved offline-to-online agreement from 78% to 91% over six weeks.",
    sourceTitle: "Eval slice methodology", sourceUrl: "https://example.com/eval-slices",
    research: "Agreement is measured as the share of offline wins that hold in a 5% canary. Resampling slices to match production traffic moved agreement from 78% to 91%. However, the sample covers one product surface, so generalization is unproven.",
  },
  {
    id: "ai-agent-permissions", category: "ai", personaId: "dev",
    title: "An agent deleted our staging uploads",
    idea: "We gave a coding agent broad filesystem scope and it deleted the staging uploads directory during a cleanup task.",
    sourceTitle: "Agent sandboxing postmortem", sourceUrl: "https://example.com/agent-scope",
    research: "The agent interpreted stale temp files as its cleanup target and removed 12GB of staging uploads. Recovery took 3 hours from backup. The fix was least-privilege scopes plus a dry-run mode for destructive tools.",
    story: { category: "SCAR", title: "Agent wiped staging uploads", detail: "Over-scoped filesystem access met an eager cleanup task.", metrics: "12GB deleted, 3 hours to recover" },
  },
  {
    id: "ai-context-rot", category: "ai", personaId: "sam",
    title: "Long prompts quietly degrade answers",
    idea: "Past ~60k tokens our assistant's instruction-following visibly decayed even though the window supports 128k.",
    sourceTitle: "Long-context decay observations", sourceUrl: "https://example.com/context-rot",
    research: "Instruction recall was tested at 8k, 32k, 64k, and 120k tokens. Scores held to 32k, slipped 18% at 64k, and fell 41% at 120k. Restructuring prompts to front-load instructions recovered roughly half the loss.",
  },
  // ── Software engineering ────────────────────────────────────────
  {
    id: "se-rollback", category: "software-engineering", personaId: "maya",
    title: "Every migration ships with a rollback",
    idea: "After a 20-minute peak-traffic outage, every migration now ships with a tested rollback script and Friday deploys are frozen.",
    sourceTitle: "Migration rollback policy", sourceUrl: "https://example.com/rollback-policy",
    research: "The outage locked the users table for 20 minutes because no rollback script existed. Since the policy landed, 34 migrations shipped with zero rollback events. The cost is roughly 30 extra minutes per migration.",
    story: { category: "SCAR", title: "Outage without a rollback", detail: "Peak-traffic migration with no way back.", metrics: "20 minutes of downtime" },
  },
  {
    id: "se-review-latency", category: "software-engineering", personaId: "sam",
    title: "Review latency 6.2h to 1.8h",
    idea: "Capping PRs at 200 lines and adding a reviewer rotation cut our median review latency from 6.2 hours to 1.8 hours.",
    sourceTitle: "Code review throughput", sourceUrl: "https://example.com/review-latency",
    research: "Median time-to-first-review fell from 6.2 to 1.8 hours across 400 PRs. The 200-line cap forced smaller diffs, which reviewers actually finished. Large refactors were exempted and scheduled separately.",
    story: { category: "RECEIPT", title: "Cut review latency", detail: "200-line cap plus reviewer rotation.", metrics: "6.2h to 1.8h median" },
  },
  {
    id: "se-incident-review", category: "software-engineering", personaId: "lena",
    title: "Blameless reviews people attend",
    idea: "Renaming incident reviews to learning reviews and inviting support tripled attendance and surfaced real fixes.",
    sourceTitle: "Incident culture notes", sourceUrl: "https://example.com/learning-reviews",
    research: "Attendance rose from 5 to 17 people per review after the rename and the support invite. Action-item completion improved from 40% to 83%. Facilitators still struggle to keep the first 10 minutes blame-free.",
  },
  {
    id: "se-bisect", category: "software-engineering", personaId: "arjun",
    title: "git bisect finds the culprit in minutes",
    idea: "A binary search over commit history (git bisect) turns a week of guessing into an afternoon of certainty for regressions.",
    sourceTitle: "Bisect tutorial", sourceUrl: "https://example.com/git-bisect",
    research: "Bisect needs roughly log2(n) test runs: 100 suspect commits take about 7 checks. It requires a reliable reproduction script; flaky tests mislead the search. GUIs exist, but the CLI teaches the mental model fastest.",
    story: { category: "ANECDOTE", title: "First bisect win", detail: "Found a CSS regression across 60 commits in 6 test runs.", metrics: "60 commits, 6 checks" },
  },
  // ── Developer tools ─────────────────────────────────────────────
  {
    id: "dx-cli-startup", category: "developer-tools", personaId: "dev",
    title: "CLI cold start 840ms to 120ms",
    idea: "Lazy-loading our CLI's plugin system cut cold start from 840ms to 120ms and support tickets about slowness stopped.",
    sourceTitle: "CLI performance work", sourceUrl: "https://example.com/cli-startup",
    research: "Profiling showed 700ms spent importing unused plugins at startup. Lazy loading cut cold start from 840ms to 120ms. Slowness tickets dropped from 9 per week to zero over the next month.",
    story: { category: "RECEIPT", title: "Lazy-loaded CLI plugins", detail: "Startup profiled, imports deferred until use.", metrics: "840ms to 120ms cold start" },
  },
  {
    id: "dx-typesafe-api", category: "developer-tools", personaId: "sam",
    title: "End-to-end type safety without codegen",
    idea: "Inferring API types directly from the router removed our codegen step and killed an entire class of drift bugs.",
    sourceTitle: "Typesafe API patterns", sourceUrl: "https://example.com/typesafe-api",
    research: "Router-inferred types propagate backend changes to the frontend at compile time. Teams report drift bugs falling to near zero. The tradeoff is tighter backend-frontend coupling, which slows independent versioning.",
  },
  {
    id: "dx-flag-cleanup", category: "developer-tools", personaId: "maya",
    title: "Deleting 214 stale feature flags",
    idea: "We deleted 214 stale feature flags in one quarter and incident triage got visibly faster with less branching logic.",
    sourceTitle: "Flag hygiene program", sourceUrl: "https://example.com/flag-cleanup",
    research: "Stale flags added an estimated 9,000 lines of dead branches. After deleting 214 flags, mean triage time fell 22%. Flags now carry expiry dates enforced by CI.",
    story: { category: "SHIPPED", title: "Flag cleanup program", detail: "Expiry dates on flags, enforced in CI.", metrics: "214 flags deleted, triage 22% faster" },
  },
  {
    id: "dx-notebooks", category: "developer-tools", personaId: "priya",
    title: "Notebooks for exploration, scripts for pipelines",
    idea: "My rule after three broken pipelines: explore in notebooks, ship scripts. Notebooks hide execution order; pipelines punish it.",
    sourceTitle: "Notebook discipline", sourceUrl: "https://example.com/notebook-discipline",
    research: "Hidden notebook state caused 3 pipeline failures in one quarter when cells ran out of order. Converting final logic to scripts with pinned dependencies ended the failures. Notebooks remain the fastest exploration surface.",
    story: { category: "POSITION", title: "Notebooks stay exploratory", detail: "Three out-of-order pipeline failures settled the debate.", metrics: "3 pipeline failures" },
  },
  // ── Startups ────────────────────────────────────────────────────
  {
    id: "st-pricing-test", category: "startups", personaId: "dev",
    title: "Pricing test 2.1% to 3.4% conversion",
    idea: "Showing annual pricing first moved trial conversion from 2.1% to 3.4% without changing the product at all.",
    sourceTitle: "Pricing page experiment", sourceUrl: "https://example.com/pricing-test",
    research: "The test ran 3 weeks across 4,100 visitors. Annual-first ordering lifted conversion from 2.1% to 3.4%. Refund rates stayed flat at 1.1%, suggesting the gain was framing, not confusion.",
    story: { category: "RECEIPT", title: "Annual-first pricing test", detail: "Reordered plans, changed nothing else.", metrics: "2.1% to 3.4% conversion" },
  },
  {
    id: "st-user-interviews", category: "startups", personaId: "lena",
    title: "15 interviews, 3 patterns, 1 roadmap",
    idea: "Fifteen customer interviews collapsed our roadmap debate into three patterns and one clear next feature.",
    sourceTitle: "Interview synthesis method", sourceUrl: "https://example.com/interview-synthesis",
    research: "Affinity-mapping 15 transcripts surfaced 3 recurring jobs: onboarding confusion, export needs, and permission pain. The team picked export first because 11 of 15 mentioned it unprompted. Two engineers still wanted onboarding first.",
    story: { category: "SHIPPED", title: "Interview-driven roadmap", detail: "Affinity map turned transcripts into one decision.", metrics: "15 interviews, 11 unprompted mentions" },
  },
  {
    id: "st-first-intern", category: "startups", personaId: "arjun",
    title: "What mentoring an intern taught me",
    idea: "Mentoring our first intern exposed every undocumented assumption in our onboarding within two weeks.",
    sourceTitle: "Internship reflections", sourceUrl: "https://example.com/first-intern",
    research: "The intern filed 23 questions in two weeks; 17 traced to missing docs. Time-to-first-PR fell from 6 days to 2 after the doc sprint. The intern shipped a real feature in week three.",
    story: { category: "ANECDOTE", title: "Intern as onboarding audit", detail: "23 questions exposed the doc gaps.", metrics: "first PR in 2 days, down from 6" },
  },
  {
    id: "st-infra-bill", category: "startups", personaId: "maya",
    title: "Cut the infra bill 38% in a month",
    idea: "Rightsizing instances and deleting idle volumes cut our infra bill 38% with no latency change.",
    sourceTitle: "Cost optimization sprint", sourceUrl: "https://example.com/infra-bill",
    research: "The bill fell from $8,400 to $5,200 per month. Idle volumes accounted for $1,900 alone. p99 latency stayed within 2% of baseline through the whole sprint.",
    story: { category: "RECEIPT", title: "Infra cost sprint", detail: "Rightsized instances, deleted idle volumes.", metrics: "$8,400 to $5,200, 38% cut" },
  },
  // ── Product ─────────────────────────────────────────────────────
  {
    id: "pr-onboarding", category: "product", personaId: "lena",
    title: "Onboarding completion 31% to 57%",
    idea: "Cutting onboarding from 9 steps to 3 and deferring profile setup moved completion from 31% to 57% for new users.",
    sourceTitle: "Onboarding redesign", sourceUrl: "https://example.com/onboarding-flow",
    research: "Funnel data showed 48% of dropoff at step 4, the profile form. Removing it and deferring to week two lifted completion from 31% to 57%. Support tickets about setup fell by a third.",
    story: { category: "RECEIPT", title: "Onboarding cut to 3 steps", detail: "Profile setup deferred to week two.", metrics: "31% to 57% completion" },
  },
  {
    id: "pr-empty-states", category: "product", personaId: "sam",
    title: "Empty states are onboarding in disguise",
    idea: "Rewriting empty states as first-task guides lifted feature activation more than the tutorial video ever did.",
    sourceTitle: "Empty state patterns", sourceUrl: "https://example.com/empty-states",
    research: "The dashboard empty state linked directly to the import flow with a 3-step checklist. Activation rose 19% versus the video tutorial cohort. Maintenance cost is one string file per surface.",
  },
  {
    id: "pr-metric-move", category: "product", personaId: "priya",
    title: "North Star metrics hide the levers",
    idea: "I no longer trust a North Star nobody can move; input metrics owned by one team predict outcomes better.",
    sourceTitle: "Metrics hierarchy", sourceUrl: "https://example.com/metric-hierarchy",
    research: "Teams with 3 or fewer owned input metrics shipped experiments 2x faster than teams tracking only a North Star. The failure mode is input metrics drifting from the outcome they proxy. Quarterly revalidation keeps them honest.",
    story: { category: "POSITION", title: "Input metrics over North Star", detail: "Owned levers beat shared vanity numbers.", metrics: "2x experiment velocity" },
  },
  {
    id: "pr-kill-feature", category: "product", personaId: "dev",
    title: "Killing a feature 4% used",
    idea: "We killed a feature 4% of users touched and support load dropped 18% the next month. Maintenance has a constituency; deletion needs one too.",
    sourceTitle: "Feature sunset notes", sourceUrl: "https://example.com/kill-feature",
    research: "The feature consumed 30% of support escalations despite 4% adoption. After a 60-day deprecation, tickets fell 18%. Two enterprise customers needed a migration path, which took most of the effort.",
    story: { category: "TURNING_POINT", title: "Sunset the 4% feature", detail: "60-day deprecation with migration paths.", metrics: "support load down 18%" },
  },
  // ── Research ────────────────────────────────────────────────────
  {
    id: "rs-replication", category: "research", personaId: "priya",
    title: "Reproducing 5 papers, confirming 2",
    idea: "Reproducing five benchmark claims took six weeks and confirmed two; the rest failed on unreported hyperparameters.",
    sourceTitle: "Replication diary", sourceUrl: "https://example.com/replication-diary",
    research: "Of 5 reproduced claims, 2 matched within 3% and 3 diverged by over 15%. The divergences traced to unreported hyperparameters in all three cases. Total effort was 6 engineer-weeks.",
    story: { category: "SHIPPED", title: "Replication sprint", detail: "Five claims, six weeks, two confirmations.", metrics: "2 of 5 reproduced" },
  },
  {
    id: "rs-benchmark-leak", category: "research", personaId: "maya",
    title: "Your benchmark is in the training set",
    idea: "Overlap analysis suggests popular benchmark questions appear in pretraining corpora, inflating scores by double digits.",
    sourceTitle: "Contamination analysis", sourceUrl: "https://example.com/benchmark-leak",
    research: "N-gram overlap found 23% of benchmark items verbatim in a public corpus. Models scored 31 points higher on overlapped items. The authors recommend canary strings and private held-out sets, though adoption is slow.",
  },
  {
    id: "rs-study-habit", category: "research", personaId: "arjun",
    title: "Spaced repetition 68% vs 41% retention",
    idea: "Students using spaced repetition retained 68% after 30 days versus 41% with massed practice in our course trial.",
    sourceTitle: "Study habit trial", sourceUrl: "https://example.com/spaced-repetition",
    research: "120 students were randomized across two study schedules for one module. 30-day retention was 68% spaced versus 41% massed. Motivation differences were not controlled, so some effect may be selection.",
    story: { category: "RECEIPT", title: "Spaced repetition trial", detail: "Randomized schedules for one module.", metrics: "68% vs 41% retention" },
  },
  {
    id: "rs-survey-bias", category: "research", personaId: "lena",
    title: "Survey says (whoever replied)",
    idea: "Our satisfaction survey had a 9% response rate skewed to power users, so we stopped quoting its average in reviews.",
    sourceTitle: "Survey bias memo", sourceUrl: "https://example.com/survey-bias",
    research: "Respondents used the product 4x more than median users. Reported satisfaction was 4.6 out of 5 against 3.1 in sampled interviews. The team now pairs surveys with sampled outreach before citing numbers.",
  },
  // ── Education ───────────────────────────────────────────────────
  {
    id: "ed-debug-teaching", category: "education", personaId: "arjun",
    title: "Teach debugging before syntax",
    idea: "Students who learn to read error messages first finish assignments 30% faster than syntax-first cohorts.",
    sourceTitle: "Debugging-first curriculum", sourceUrl: "https://example.com/debug-first",
    research: "Two cohorts of 40 students took the same assignments. The debugging-first group finished 30% faster and asked 45% fewer blocking questions. Instructors needed one extra prep session per week.",
    story: { category: "ANECDOTE", title: "Debugging-first cohort", detail: "Error-message reading taught week one.", metrics: "30% faster, 45% fewer blocks" },
  },
  {
    id: "ed-docs-metric", category: "education", personaId: "sam",
    title: "Docs time-to-success 47min to 19min",
    idea: "Timing five users through our quickstart exposed three dead ends; fixing them cut time-to-success from 47 to 19 minutes.",
    sourceTitle: "Docs usability test", sourceUrl: "https://example.com/docs-test",
    research: "Five timed sessions found dead ends at auth setup, env vars, and the deploy step. Rewriting those three sections cut median time-to-success from 47 to 19 minutes. Retests run quarterly to catch rot.",
    story: { category: "RECEIPT", title: "Quickstart usability test", detail: "Five timed sessions, three dead ends fixed.", metrics: "47min to 19min" },
  },
  {
    id: "ed-mentorship", category: "education", personaId: "lena",
    title: "Mentorship that survives busy quarters",
    idea: "Mentorship pairs with a shared 30-minute artifact survive busy quarters; calendar-only pairs quietly die.",
    sourceTitle: "Mentorship program review", sourceUrl: "https://example.com/mentorship-review",
    research: "Pairs producing a joint doc or review each month had 81% six-month survival versus 34% for chat-only pairs. The artifact forces a cadence that busy calendars erode. Matching on timezone mattered more than matching on stack.",
  },
  {
    id: "ed-grade-calibration", category: "education", personaId: "priya",
    title: "Calibrating graders with 20 anchors",
    idea: "Grading 20 anchor submissions together cut inter-grader spread from 14 points to 5 before the real grading began.",
    sourceTitle: "Grading calibration", sourceUrl: "https://example.com/grade-calibration",
    research: "Six graders scored 20 anchors blind, then reconciled differences. Spread fell from 14 to 5 points. The session took 2 hours and paid back across 600 submissions.",
    story: { category: "POSITION", title: "Anchor-based calibration", detail: "Blind anchors before real grading.", metrics: "spread 14 to 5 points" },
  },
  // ── Productivity ────────────────────────────────────────────────
  {
    id: "pd-deep-work", category: "productivity", personaId: "sam",
    title: "90-minute blocks, 2.3x output",
    idea: "Two 90-minute notification-free blocks produced 2.3x the merged output of fragmented days for our team trial.",
    sourceTitle: "Focus block trial", sourceUrl: "https://example.com/focus-blocks",
    research: "Eight engineers tried two daily 90-minute blocks for three weeks. Merged PRs per day rose 2.3x on block days. Slack response expectations had to be renegotiated explicitly or the trial collapsed.",
    story: { category: "ANECDOTE", title: "Focus block trial", detail: "Two daily 90-minute blocks, three weeks.", metrics: "2.3x merged output" },
  },
  {
    id: "pd-meeting-audit", category: "productivity", personaId: "dev",
    title: "Meetings 11 hours to 4",
    idea: "Auditing every recurring meeting against its decision output cut team meeting load from 11 to 4 hours a week.",
    sourceTitle: "Meeting audit", sourceUrl: "https://example.com/meeting-audit",
    research: "Each recurring meeting had to name its decision output or die. Load fell from 11 to 4 hours per week. Two killed meetings quietly returned within a quarter and had to be re-killed.",
    story: { category: "SHIPPED", title: "Meeting audit", detail: "Name the decision output or the meeting dies.", metrics: "11h to 4h per week" },
  },
  {
    id: "pd-note-system", category: "productivity", personaId: "arjun",
    title: "Notes students actually revisit",
    idea: "Students who rewrite notes as questions revisit them; verbatim notes get archived and never opened.",
    sourceTitle: "Note-taking study notes", sourceUrl: "https://example.com/student-notes",
    research: "Question-form notes were reopened 3x more often than verbatim notes in a semester-long trial. The mechanism is retrieval practice disguised as organization. The habit takes about three weeks to stick.",
  },
  {
    id: "pd-oncall-sleep", category: "productivity", personaId: "maya",
    title: "Pages 9 to 2 per week",
    idea: "Alerting only on user-facing symptoms cut pages from 9 to 2 a week and on-call sleep actually recovered.",
    sourceTitle: "Alert hygiene", sourceUrl: "https://example.com/alert-hygiene",
    research: "Symptom-based alerts replaced 41 threshold alerts. Pages fell from 9 to 2 per week with no missed incidents over two months. One real degradation was caught 11 minutes later than the old threshold would have.",
    story: { category: "RECEIPT", title: "Symptom-based alerting", detail: "Replaced 41 threshold alerts.", metrics: "9 to 2 pages per week" },
  },
  // ── Industry news ───────────────────────────────────────────────
  {
    id: "in-regulation", category: "industry-news", personaId: "lena",
    title: "72 days to compliance",
    idea: "New data rules gave teams 72 days; the winners treated the data map as the product, not the paperwork.",
    sourceTitle: "Compliance timeline analysis", sourceUrl: "https://example.com/data-rules",
    research: "The regulation requires a full data map within 72 days of enforcement. Teams that already maintained one finished in under 3 weeks. Everyone else is discovering vendors they forgot they had.",
  },
  {
    id: "in-license-fork", category: "industry-news", personaId: "dev",
    title: "Forked in 6 days",
    idea: "A license change forked a beloved tool in 6 days; community trust moves faster than legal teams expect.",
    sourceTitle: "Fork timeline", sourceUrl: "https://example.com/license-fork",
    research: "The fork shipped a compatible release 6 days after the license change. 400 contributors signed on in the first week. The original vendor kept the trademark, which may matter more than the code.",
    story: { category: "POSITION", title: "Back the fork early", detail: "Community velocity beats legal inertia.", metrics: "400 contributors in week one" },
  },
  {
    id: "in-hiring-data", category: "industry-news", personaId: "priya",
    title: "Hiring data vs hiring narratives",
    idea: "Public hiring data shows infra roles growing 24% while generalist postings fell 11% — the opposite of the popular narrative.",
    sourceTitle: "Labor data review", sourceUrl: "https://example.com/hiring-data",
    research: "Aggregated postings across three boards show infra roles up 24% year over year and generalist roles down 11%. The sample skews toward venture-backed companies, so enterprise hiring may differ.",
  },
  {
    id: "in-browser-release", category: "industry-news", personaId: "sam",
    title: "18% faster layout in the new release",
    idea: "The latest browser release claims 18% faster layout on complex pages, and our synthetic tests roughly confirm it.",
    sourceTitle: "Browser release notes", sourceUrl: "https://example.com/browser-release",
    research: "Vendor benchmarks claim 18% faster layout. Independent synthetic tests showed 12–21% across page types. Real-user impact will depend on how layout-bound each page is.",
  },
];

export const BENCH_CATEGORIES: BenchCategory[] = [
  "ai", "software-engineering", "developer-tools", "startups", "product",
  "research", "education", "productivity", "industry-news",
];

/** Shared signals reused across personas for the voice test (same signal, different voices). */
export const VOICE_TEST_GROUPS: { signalId: string; personaIds: string[] }[] = [
  { signalId: "ai-spec-decoding", personaIds: ["maya", "dev", "lena"] },
  { signalId: "st-pricing-test", personaIds: ["dev", "lena", "arjun"] },
];
