/**
 * SOCIQ landing narrative — "THE SIEVE".
 *
 * Every number, threshold, dimension name, category label and platform budget
 * below is read from the shipping implementation. Nothing here is invented
 * telemetry.
 *
 * `landingCandidates` and `landingPersonas` are REPRESENTATIVE EXAMPLE CONTENT,
 * a worked cycle rather than captured telemetry. The page says so, once. An
 * audit that accepts scrupulous real constants while letting invented examples
 * pass as measurements is not scrupulous.
 *
 * Structural sources:
 *   lib/agent/discovery.ts:21        perSource {hn:12, github:10, arxiv:12, rss:14}
 *   lib/agent/pipeline.ts:18         MAX_EVALUATED_PER_CYCLE = 20
 *   lib/agent/judge.ts:14            ACCEPT_THRESHOLD = 75
 *   lib/agent/cadence.ts:3-4         MIN_GAP_MS = 3h, MAX_POSTS_PER_24H = 4
 *   lib/content/angles.ts:23-33      ten angle classes, 2-4 candidates
 *   lib/content/angles.ts:528-534    weights 3/2/3/2/1/2
 *   lib/content/angles.ts:136-147    fixed CLASS_PRIORITY tie-break
 *   lib/content/evidence.ts:73-84    keyFacts 5 / claims 3 / examples 3 / 220 chars
 *   lib/content/provenance.ts:13-19  six epistemic labels
 *   lib/content/qualityGate.ts       29 deterministic checks
 *   lib/content/qualityGate.ts:688   needsRewrite = high > 0 || medium >= 2
 *   supabase/migrations/0010         six Story Bank categories
 *   supabase/migrations/0006         delivery_mode default 'assisted'
 *   lib/publication/platforms.ts     3000 / 280 / 2200 / 5000 / 500 budgets
 *   lib/publishing/registry.ts:11-14 only linkedin, x, instagram have publishers
 */

export const landingMeta = {
  title: "SOCIQ — Your ideas. Everywhere.",
  description:
    "SOCIQ finds what matters, writes it in your voice, and puts it on every platform. Then it waits for you.",
  themeColor: "#FFF6DE",
  siteName: "SOCIQ",
  locale: "en_US",
} as const;

export const landingNav = {
  links: [
    { href: "#sieve", label: "Judgment" },
    { href: "#channels", label: "Channels" },
    { href: "#control", label: "Control" },
  ],
  signIn: "Sign in",
  cta: "Build your SOCIQ",
  loginHref: "/auth/login",
} as const;

/* ──────────────────────────────────────────────────────────────────────
   THE QUEUE.

   Twenty candidates, twenty judged scores. Nineteen sit below
   ACCEPT_THRESHOLD. One sits above it. The hero's volume renders this array
   and the sieve act operates it. One dataset, two expressions, which is the
   point the page is making.

   `source` is one of the four real discovery feeds. `score` is a total out of
   100 on the shipping five-axis judge. `blockedBy` is the axis that sank it.
   ────────────────────────────────────────────────────────────────────── */

export type CandidateSource = "Hacker News" | "GitHub" | "arXiv" | "Research feed";

export interface LandingCandidate {
  title: string;
  source: CandidateSource;
  /** Total judged score, 0-100. Accept threshold is 75. */
  score: number;
  /** The axis that actually sank it. */
  blockedBy: string;
}

export const landingCandidates: readonly LandingCandidate[] = [
  { title: "AI is changing how small teams build", source: "Hacker News", score: 87, blockedBy: "carried forward" },
  { title: "New open-weights model beats last year on long-context recall", source: "arXiv", score: 71, blockedBy: "Novelty" },
  { title: "Postmortem: a $4M outage caused by a config typo", source: "Research feed", score: 64, blockedBy: "Practical impact" },
  { title: "TypeScript 6.2 released with a smaller toolchain", source: "GitHub", score: 58, blockedBy: "Practical impact" },
  { title: "Longer context made retrieval worse, not better", source: "arXiv", score: 68, blockedBy: "Evidence available" },
  { title: "Postmortem: 40 minutes of database downtime", source: "Research feed", score: 52, blockedBy: "Novelty" },
  { title: "Two-factor bypass patched across major clients", source: "Research feed", score: 49, blockedBy: "Novelty" },
  { title: "Framework ships a plugin system after three rewrites", source: "GitHub", score: 55, blockedBy: "Voice compatibility" },
  { title: "Latency dropped 40% after moving inference on-device", source: "arXiv", score: 61, blockedBy: "Practical impact" },
  { title: "Vector store hits 1.0 after three years", source: "GitHub", score: 47, blockedBy: "Novelty" },
  { title: "The maintainer of a top library disabled its issue tracker", source: "Hacker News", score: 42, blockedBy: "Voice compatibility" },
  { title: "Everyone is rewriting their agent framework in Rust", source: "Hacker News", score: 44, blockedBy: "Voice compatibility" },
  { title: "Benchmarks for small models now include retrieval tasks", source: "arXiv", score: 53, blockedBy: "Signal strength" },
  { title: "Startup raises $40M at a higher multiple than last year", source: "Hacker News", score: 38, blockedBy: "Persona relevance" },
  { title: "Compiler team publishes a 40-year-old bug fix", source: "GitHub", score: 33, blockedBy: "Novelty" },
  { title: "Half of engineering job posts now list AI tooling", source: "Hacker News", score: 46, blockedBy: "Persona relevance" },
  { title: "Conference recap: fourteen announcements, two worth reading", source: "Research feed", score: 31, blockedBy: "Signal strength" },
  { title: "CLI tool hits 40k stars with no marketing spend", source: "GitHub", score: 29, blockedBy: "Signal strength" },
  { title: "Acquisition closed, team joins the acquirer's platform team", source: "Hacker News", score: 36, blockedBy: "Persona relevance" },
  { title: "Study finds most AI productivity gains came from headcount", source: "arXiv", score: 74, blockedBy: "just under threshold" },
];

/** Real: lib/agent/judge.ts ACCEPT_THRESHOLD. */
export const ACCEPT_THRESHOLD = 75;

/* ──────────────────────────────────────────────────────────────────────
   THE SPINE. One variable, whose voice, re-derives everything below it.
   ────────────────────────────────────────────────────────────────────── */

export interface LandingAngle {
  class: string;
  label: string;
  thesis: string;
  /** Real weighted axes, 0-4 each. */
  scores: readonly { label: string; weight: number; value: number }[];
  total: number;
  outcome: "kept" | "struck";
  /** One line. */
  why: string;
}

export interface LandingCorrection {
  draft: string;
  flagged: { text: string; issue: string; detail: string };
  final: string;
  provenance: readonly { text: string; status: ProvenanceStatus }[];
}

export type ProvenanceStatus =
  | "RESEARCH_BACKED"
  | "USER_PROVIDED"
  | "STORY_BANK"
  | "INTERPRETATION"
  | "OPINION"
  | "UNSUPPORTED";

export interface LandingStory {
  category: string;
  title: string;
  detail: string;
  metrics: string;
  usedIn: string;
}

export interface LandingPersona {
  id: string;
  label: string;
  name: string;
  voice: string;
  held: string;
  angles: readonly LandingAngle[];
  correction: LandingCorrection;
  story: LandingStory;
  revision: { before: string; after: string };
  gate: {
    review: { label: string; line: string };
    autopilot: { label: string; line: string };
  };
}

export const landingPersonas: readonly LandingPersona[] = [
  {
    id: "founder",
    label: "Founder",
    name: "Alex Rivera",
    voice: "Direct, useful, human",
    held: "AI is changing how small teams build. The advantage is not another tool. It is a clearer decision about where judgment belongs.",
    angles: [
      {
        class: "contrarian",
        label: "Contrarian",
        thesis: "Faster output is not the same thing as a better company, and treating it as one is the expensive mistake.",
        scores: [
          { label: "Persona", weight: 3, value: 4 },
          { label: "Evidence", weight: 3, value: 4 },
          { label: "Usefulness", weight: 2, value: 4 },
          { label: "Novelty", weight: 2, value: 4 },
          { label: "Signal", weight: 2, value: 4 },
          { label: "Voice", weight: 1, value: 4 },
        ],
        total: 100,
        outcome: "kept",
        why: "The source carries numbers, and the thesis names the thing at stake.",
      },
      {
        class: "practical",
        label: "Practical",
        thesis: "A weekly review of what only a human decided is the smallest useful ritual for a team that just doubled its output.",
        scores: [
          { label: "Persona", weight: 3, value: 3 },
          { label: "Evidence", weight: 3, value: 2 },
          { label: "Usefulness", weight: 2, value: 4 },
          { label: "Novelty", weight: 2, value: 3 },
          { label: "Signal", weight: 2, value: 1 },
          { label: "Voice", weight: 1, value: 3 },
        ],
        total: 70,
        outcome: "struck",
        why: "It reports the change without making an argument about it.",
      },
      {
        class: "implication",
        label: "Implication",
        thesis: "Small teams are changing how they build.",
        scores: [
          { label: "Persona", weight: 3, value: 2 },
          { label: "Evidence", weight: 3, value: 1 },
          { label: "Usefulness", weight: 2, value: 1 },
          { label: "Novelty", weight: 2, value: 0 },
          { label: "Signal", weight: 2, value: 1 },
          { label: "Voice", weight: 1, value: 2 },
        ],
        total: 34,
        outcome: "struck",
        why: "A universal fallback class. It cannot outrank a specific one.",
      },
    ],
    correction: {
      draft:
        "Teams that post daily see a 3x pipeline lift in ninety days, and the ones that win are the ones who automate first.",
      flagged: {
        text: "3x pipeline lift in ninety days",
        issue: "unverified-number",
        detail:
          "The figure appears in no evidence, no persona and no story. High severity, so the draft goes back for exactly one rewrite.",
      },
      final:
        "Teams that post every day report faster iteration. The gain is real; the size of it is not something the evidence can carry.",
      provenance: [
        { text: "Teams that post every day", status: "INTERPRETATION" },
        { text: "report faster iteration", status: "RESEARCH_BACKED" },
        { text: "The size of it is not something the evidence can carry", status: "OPINION" },
      ],
    },
    story: {
      category: "RECEIPT",
      title: "Cut the standup from 25 minutes to 9",
      detail:
        "Replaced status reporting with a written board. Same quarter, one fewer meeting.",
      metrics: "25 min to 9 min",
      usedIn: "This is what the argument cites instead of a borrowed statistic.",
    },
    revision: {
      before: "AI makes small teams faster and the ones who adapt will win the decade ahead of everyone else.",
      after: "AI makes small teams faster. Winning is a decision about what you refuse to hand over.",
    },
    gate: {
      review: {
        label: "Review first",
        line: "SOCIQ prepares it. You press the button, or you do not.",
      },
      autopilot: {
        label: "Autopilot",
        line: "SOCIQ goes out on its own and tells you afterwards.",
      },
    },
  },
  {
    id: "operator",
    label: "Operator",
    name: "Priya Nair",
    voice: "Practical, calm, decisive",
    held: "The cost of AI is not the tool. It is the seam between the tools you already had.",
    angles: [
      {
        class: "technical-breakdown",
        label: "Mechanism",
        thesis: "The failures live in the handoffs, not the models, which is why buying one more model has not fixed the week.",
        scores: [
          { label: "Persona", weight: 3, value: 4 },
          { label: "Evidence", weight: 3, value: 4 },
          { label: "Usefulness", weight: 2, value: 4 },
          { label: "Novelty", weight: 2, value: 4 },
          { label: "Signal", weight: 2, value: 3 },
          { label: "Voice", weight: 1, value: 3 },
        ],
        total: 94,
        outcome: "kept",
        why: "Specific class, source attached, and it names the thing that is broken.",
      },
      {
        class: "trend-interpretation",
        label: "Trend",
        thesis: "The market is consolidating around fewer, larger tools.",
        scores: [
          { label: "Persona", weight: 3, value: 2 },
          { label: "Evidence", weight: 3, value: 3 },
          { label: "Usefulness", weight: 2, value: 1 },
          { label: "Novelty", weight: 2, value: 1 },
          { label: "Signal", weight: 2, value: 2 },
          { label: "Voice", weight: 1, value: 2 },
        ],
        total: 50,
        outcome: "struck",
        why: "True, adjacent, and about everyone else.",
      },
      {
        class: "framework",
        label: "Framework",
        thesis: "A three-layer model for tool adoption maturity.",
        scores: [
          { label: "Persona", weight: 3, value: 1 },
          { label: "Evidence", weight: 3, value: 2 },
          { label: "Usefulness", weight: 2, value: 2 },
          { label: "Novelty", weight: 2, value: 2 },
          { label: "Signal", weight: 2, value: 0 },
          { label: "Voice", weight: 1, value: 1 },
        ],
        total: 35,
        outcome: "struck",
        why: "The persona rules ask for the mechanism, not a taxonomy.",
      },
    ],
    correction: {
      draft:
        "Companies that consolidated their stack cut 40% of handoff overhead in the first quarter and never looked back.",
      flagged: {
        text: "40% of handoff overhead in the first quarter",
        issue: "unverified-number",
        detail:
          "A precise figure and a precise window, sourced to nothing. The gate treats an unsourced percentage as worse than no claim at all.",
      },
      final:
        "Companies that consolidated their stack report less time lost between tools. The mechanism is the seam, and it is where the quarter went.",
      provenance: [
        { text: "Companies that consolidated their stack", status: "RESEARCH_BACKED" },
        { text: "report less time lost between tools", status: "RESEARCH_BACKED" },
        { text: "The mechanism is the seam", status: "OPINION" },
      ],
    },
    story: {
      category: "SCAR",
      title: "The migration we ran twice",
      detail:
        "Nothing about it was technical. We had never written down who owned the handoff.",
      metrics: "2 rebuilds, 1 cause",
      usedIn: "This is what gave the mechanism a name and a cost instead of an adjective.",
    },
    revision: {
      before: "Tool sprawl is destroying team productivity across the industry and no one is talking about it seriously.",
      after: "Tool sprawl is not the problem. The undocumented seam between tools is.",
    },
    gate: {
      review: {
        label: "Review first",
        line: "It sits in Needs Attention until you open it and decide.",
      },
      autopilot: {
        label: "Autopilot",
        line: "It goes out when SOCIQ is confident. You find out afterwards.",
      },
    },
  },
  {
    id: "engineer",
    label: "Engineer",
    name: "Sam Okafor",
    voice: "Precise, practical, grounded",
    held: "Longer context did not fix memory. It moved the failure from forgetting to saying the wrong thing with total confidence.",
    angles: [
      {
        class: "technical-breakdown",
        label: "Mechanism",
        thesis: "The new failure is not truncation, it is irrelevance. A bigger window just means more confident noise.",
        scores: [
          { label: "Persona", weight: 3, value: 4 },
          { label: "Evidence", weight: 3, value: 4 },
          { label: "Usefulness", weight: 2, value: 4 },
          { label: "Novelty", weight: 2, value: 3 },
          { label: "Signal", weight: 2, value: 4 },
          { label: "Voice", weight: 1, value: 4 },
        ],
        total: 96,
        outcome: "kept",
        why: "Backed by a source, and it explains the mechanism rather than the trend.",
      },
      {
        class: "lesson",
        label: "Lesson",
        thesis: "Measure retrieval quality before you buy more context.",
        scores: [
          { label: "Persona", weight: 3, value: 3 },
          { label: "Evidence", weight: 3, value: 3 },
          { label: "Usefulness", weight: 2, value: 3 },
          { label: "Novelty", weight: 2, value: 2 },
          { label: "Signal", weight: 2, value: 2 },
          { label: "Voice", weight: 1, value: 4 },
        ],
        total: 72,
        outcome: "struck",
        why: "Honest and correct. It loses to the mechanism class on evidence available.",
      },
      {
        class: "observation",
        label: "Observation",
        thesis: "Context windows keep getting bigger.",
        scores: [
          { label: "Persona", weight: 3, value: 2 },
          { label: "Evidence", weight: 3, value: 1 },
          { label: "Usefulness", weight: 2, value: 0 },
          { label: "Novelty", weight: 2, value: 0 },
          { label: "Signal", weight: 2, value: 1 },
          { label: "Voice", weight: 1, value: 2 },
        ],
        total: 29,
        outcome: "struck",
        why: "A universal fallback class. It cannot outrank a specific class.",
      },
    ],
    correction: {
      draft:
        "Teams using 1M-token windows shipped 2.4x faster because the model finally stops forgetting the schema.",
      flagged: {
        text: "1M-token windows shipped 2.4x faster",
        issue: "unverified-number",
        detail:
          "Two invented figures and a causal claim built on them. The stated cause is the part the source actually contradicts.",
      },
      final:
        "Longer windows removed truncation. What replaced it is irrelevance: more context, and the same confident mistakes about what matters.",
      provenance: [
        { text: "Longer windows removed truncation", status: "RESEARCH_BACKED" },
        { text: "What replaced it is irrelevance", status: "RESEARCH_BACKED" },
        { text: "the same confident mistakes about what matters", status: "INTERPRETATION" },
      ],
    },
    story: {
      category: "TURNING_POINT",
      title: "The week the index stopped helping",
      detail:
        "We had retrieval, ranking and citations in place, and a one-line fix moved recall further than the whole pipeline did.",
      metrics: "1 line beat 1 pipeline",
      usedIn: "This replaced a borrowed benchmark with the boundary that actually mattered.",
    },
    revision: {
      before: "Longer context windows are a game changer that will eliminate the need for retrieval systems entirely.",
      after: "Longer context windows changed which failures you have. Retrieval still does the part that matters.",
    },
    gate: {
      review: {
        label: "Review first",
        line: "Prepared, held, and waiting for you to open the composer.",
      },
      autopilot: {
        label: "Autopilot",
        line: "Posted on the schedule, at the moment SOCIQ chose.",
      },
    },
  },
] as const;

/** Real weighted axes, lib/content/angles.ts:528-534. */
export const ANGLE_AXES = [
  { label: "Persona relevance", weight: 3 },
  { label: "Evidence available", weight: 3 },
  { label: "Audience usefulness", weight: 2 },
  { label: "Novelty", weight: 2 },
  { label: "Signal strength", weight: 2 },
  { label: "Voice compatibility", weight: 1 },
] as const;

export const landingArcs = {
  sieve: {
    id: "sieve",
    title: "Almost nothing gets through.",
    /** Real: MAX_EVALUATED_PER_CYCLE, angle candidate cap, single winner. */
    funnel: [
      { value: 48, unit: "discovered", note: "12 Hacker News, 10 GitHub, 12 arXiv, 14 research feeds" },
      { value: 20, unit: "evaluated", note: "A hard ceiling. Past twenty, a cycle stops looking." },
      { value: 4, unit: "angles", note: "Two to four theses clear eligibility." },
      { value: 1, unit: "carried", note: "One wins. The writer cannot argue for another." },
    ],
    /** Real: lib/agent/judge.ts, five dimensions, twenty points each. */
    axes: ["Technical significance", "Novelty", "Practical impact", "Persona alignment", "Source quality"],
    cadence: "Three hours minimum between posts. Four a day.",
    axesNote: "Scored out of twenty on",
  },

  decision: {
    id: "decision",
    title: "Arithmetic picks the argument.",
    /** One real note. The model is told which thesis to make. */
    note: "A blind second opinion runs in shadow mode on ambiguous cases. It records what it would have chosen. It has no vote.",
    /** Real platform budgets from lib/publication/platforms.ts. */
    channels: [
      {
        id: "linkedin",
        label: "LinkedIn",
        budget: 3000,
        warnAt: 2800,
        format: "Contextual",
        body: "AI is changing how small teams build. The advantage is not another tool. It is a clearer decision about where judgment belongs, and the team that names it early spends its energy somewhere better than tool choice.",
      },
      {
        id: "x",
        label: "X",
        budget: 280,
        warnAt: 260,
        format: "Direct",
        body: "AI is changing how small teams build. The advantage is not another tool. It is a clearer decision about where judgment belongs.",
      },
      {
        id: "instagram",
        label: "Instagram",
        budget: 2200,
        warnAt: 2000,
        format: "Spaced, visual",
        body: "Small teams ship faster with the same headcount. The bottleneck moved somewhere nobody planned for. Three frames: what changed, where the cost went, what you refuse to hand over.",
      },
    ] as const,
  },

  evidence: {
    id: "evidence",
    title: "It only says what it can back.",
    /** Real caps from lib/content/evidence.ts. */
    caps: [
      { label: "Key facts", value: 5 },
      { label: "Claims", value: 3 },
      { label: "Examples", value: 3 },
      { label: "Uncertainty", value: 3 },
      { label: "Caveats", value: 3 },
      { label: "Chars per item", value: 220 },
    ],
    /** Real codes from lib/content/qualityGate.ts. */
    defects: [
      { code: "unverified-number", note: "A figure that appears in no evidence and derives from none." },
      { code: "possible-fabricated-experience", note: "Writing as though you did something you did not do." },
    ],
    /** Real rule: qualityGate.ts:688. */
    trigger: "One high or two mediums sends it back for exactly one rewrite.",
    checkCount: 29,
    provenanceLabels: [
      "RESEARCH_BACKED",
      "USER_PROVIDED",
      "STORY_BANK",
      "INTERPRETATION",
      "OPINION",
      "UNSUPPORTED",
    ],
  },

  story: {
    id: "story",
    title: "It only knows what you tell it.",
    rule: "User-provided facts only. Generation may never invent.",
    categories: [
      { id: "receipt", label: "RECEIPT", gloss: "A number you can point at", title: "Cut the standup from 25 minutes to 9", detail: "Same quarter, one fewer meeting." },
      { id: "shipped", label: "SHIPPED", gloss: "A thing that went out", title: "Shipped the migration eight weeks early", detail: "By deleting a feature everyone had stopped using." },
      { id: "turning_point", label: "TURNING_POINT", gloss: "The week it changed", title: "The week the index stopped helping", detail: "A one-line fix moved recall further than the pipeline did." },
      { id: "scar", label: "SCAR", gloss: "The one that cost you", title: "The integration we rebuilt twice", detail: "We had never written down who owned the handoff." },
      { id: "position", label: "POSITION", gloss: "What you hold to be true", title: "A rollout is not a decision", detail: "A decision has an owner and a date. A rollout has a Slack thread." },
      { id: "anecdote", label: "ANECDOTE", gloss: "The room, in full", title: "The demo that failed on stage", detail: "Which is how we learned it was a demo and not a product." },
    ],
    /** Real: stories.ts:139 caps retrieval at two per draft. */
    rotation: "Two at most per draft, and anything used in the last ten is excluded.",
  },

  revision: {
    id: "revision",
    title: "It takes it back.",
    badge: "one rewrite attempted, accepted only if strictly better",
  },

  control: {
    id: "control",
    title: "And then it waits.",
    /** The real assisted flow, in order. */
    assisted: [
      { label: "Prepared", detail: "SOCIQ writes it and holds the slot." },
      { label: "Needs attention", detail: "It moves to the top of your queue." },
      { label: "You publish", detail: "Copy the text, open the platform composer." },
      { label: "You confirm", detail: "The one thing it cannot do for you." },
    ],
    /** Real: dispatcher.ts:788-807. */
    guarantee: "An assisted publication cannot resolve to a network publisher. It is an assertion in the dispatcher, not a setting.",
    /** True and specific: registry.ts:11-14. */
    apiNote: "LinkedIn, X and Instagram can publish on their own. The other three are assisted only.",
  },

  cta: {
    id: "cta",
    title: "Your ideas. Always moving.",
    sub: "Find what matters. Say it like you. Put it everywhere.",
  },
} as const;

export const landingFooter = {
  note: "For people with something to say.",
  descriptor: "A point of view that keeps itself",
} as const;