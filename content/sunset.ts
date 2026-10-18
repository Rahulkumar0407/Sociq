/**
 * Content for the SOCIQ Sunset Bands landing page.
 *
 * Everything here is illustrative demo data for the landing page only: sample
 * conversations, sample takes and sample drafts. Copy is grounded in the real
 * product (Hacker News / GitHub / arXiv / RSS ingestion, the deterministic
 * quality gate, review-mode vs autopilot delivery) — no fabricated metrics,
 * testimonials, verified badges or publishing history.
 */

export const sunsetMeta = {
  title: "SOCIQ — Find your next take. Make it yours.",
  description:
    "Find conversations worth joining, turn them into posts that sound like you, and shape them for LinkedIn, X and Instagram.",
} as const;

/* -------------------------------------------------------------------------- */
/* Navigation                                                                  */
/* -------------------------------------------------------------------------- */

export const sunsetNav = {
  kicker: "Sunset Bands synthesis studio",
  links: [
    { href: "#hero", label: "Studio" },
    { href: "#discovery", label: "Topic Radar" },
    { href: "#redline", label: "Redline Diff" },
    { href: "#formats", label: "Native Adaptations" },
    { href: "#voice", label: "Voice Engine" },
    { href: "#dispatch", label: "Dispatch" },
    { href: "#ledger", label: "Memory Ledger" },
  ],
  signIn: { label: "Sign in", href: "/auth/login" },
  cta: { label: "Start creating", href: "/auth/login" },
} as const;

export type SunsetNavLink = (typeof sunsetNav.links)[number];

/* -------------------------------------------------------------------------- */
/* Hero                                                                        */
/* -------------------------------------------------------------------------- */

export type ToneKey = "sharp" | "essayist" | "aphorist";

export const sunsetHero = {
  pill: "Sample cycle // 48 sparks indexed",
  headlineTop: "Find your next take.",
  headlineBottom: "Make it yours.",
  sub: "Find conversations worth joining. Turn them into posts that sound like you across every platform.",
  primaryCta: { label: "Start creating", href: "/auth/login" },
  secondaryCta: { label: "See how it works", href: "#formats" },
  telemetry: {
    title: "Topic discovery, scored",
    subtitle: "HN · GitHub · arXiv · RSS",
    pill: "48 per cycle",
  },
  demoNote: "Illustrative preview — sample conversations, drafts and adapts.",

  /* Stage A — the discovered conversation. */
  spark: {
    name: "Dan Kruger",
    handle: "@dan_kruger · 2h ago",
    badge: "Discovered spark",
    body: "Most founders spend 40 hours building and 10 minutes thinking about how to frame it. The ones who win treat writing as product engineering.",
    likes: 4200,
    comments: 94,
    reposts: 618,
    saveLabel: "Save to Ledger",
    savedLabel: "Saved to Ledger",
  },

  /* Stage B — the SOCIQ take. */
  take: {
    account: "SOCIQ",
    handle: "@sociqlabs · Synthesized take",
    statusPill: "Stance checked",
    toneLabel: "Brand stance",
    tones: [
      {
        key: "sharp" as const,
        label: "sharp & conviction-led",
        pre: "Consistency isn't about filling a calendar. It's about ",
        highlight: "having something worth someone's time",
        post: ".",
      },
      {
        key: "essayist" as const,
        label: "essayist & reflective",
        pre: "Architectural authority is rarely granted; it is claimed in clear syntax. When you treat writing as ",
        highlight: "compiler verification",
        post: ", engineering rigor becomes your public brand.",
      },
      {
        key: "aphorist" as const,
        label: "aphorist & compressed",
        pre: "Code is the prototype. Writing is the product. If you cannot explain the system boundary in three sentences, ",
        highlight: "you do not own the thesis yet",
        post: ".",
      },
    ] as const,
    likeLabel: "like",
    likeCount: 2841,
    commentCount: 38,
    repostCount: 128,
    copyLabel: "Copy Take",
    copiedLabel: "Copied",
    exportLabel: "Export",
    exportItems: [
      { key: "queue", label: "Send to Drafting Queue" },
      { key: "thread", label: "Dispatch to X Thread" },
      { key: "link", label: "Copy Canonical Link" },
    ],
  },

  /* Stage C — platform adaptations. */
  platforms: {
    tabs: ["LinkedIn", "X", "Instagram"],
    linkedin: {
      note: "Structured longform prose",
      meta: "Whitespace cadence active",
      body: "Most founders spend 40 hours building and 10 minutes thinking about how to explain it.\n\nBut consistency isn't about filling an empty editorial calendar with filler. It's about having something worth someone's time.\n\nWhen you treat writing as product engineering, category leadership becomes automatic.",
      footer: "Formatted for the LinkedIn feed",
      cta: "Ready to review",
    },
    twitter: {
      header: "characters",
      pill: "Single post",
      body: "Consistency isn't about filling a calendar. It's about having something worth someone's time. Stop asking for permission to have an opinion. If you built it, you own the thesis.",
      footer: "Formatted for the X timeline",
      cta: "Ready to review",
    },
    instagram: {
      header: "4:5 typographic carousel",
      meta: "Slide 01 · thesis",
      title: "WORTH SOMEONE'S TIME.",
      sub: "The difference between algorithms and authority.",
      index: "01",
      footer: "Formatted as an Instagram slide",
      cta: "Ready to review",
    },
  },

  comments: [
    { name: "Elena Rostova", time: "18m ago", body: "\u201CHaving something worth someone's time\u201D is the part everyone skips. Saved." },
    { name: "Tariq Khan", time: "42m ago", body: "Treating a public essay like a pull request is what finally made drafting stick for me." },
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Social hero — the platform deck                                             */
/* -------------------------------------------------------------------------- */

/**
 * The three platform-native posts in the hero deck. Every identity, count and
 * post here is illustrative demo content for a fictional creator ("Priya
 * Anand") — not a real account, not captured telemetry. The deck shows one
 * take in three native grammars: LinkedIn long-form, an X single post and an
 * Instagram typographic slide.
 */
export const sunsetSocial = {
  live: {
    label: "Live signal",
    loadedLabel: "Loaded from Topic Radar",
    clear: "Clear",
  },
  creator: {
    name: "Priya Anand",
    initials: "PA",
    handle: "priya_writes",
    igHandle: "priya.builds",
    linkedinHeadline: "Founder-engineer · essays on systems and story",
    time: "2h",
  },
  linkedin: {
    label: "LinkedIn",
    format: "long-form essay, whitespace cadence",
    hashtags: "#ProductEngineering #Writing",
    likes: 128,
    comments: 38,
    reposts: 12,
  },
  twitter: {
    label: "X",
    format: "single post",
    replies: 14,
    reposts: 92,
    likes: 410,
    views: "18.2K",
    limit: 280,
  },
  instagram: {
    label: "Instagram",
    format: "typographic carousel, slide 01 of 04",
    likes: 2041,
    comments: 38,
    caption:
      "The difference between algorithms and authority — on keeping a thesis when the feed asks for noise.",
    saved: "Saved to collection",
    viewComments: "View all",
    follow: "Follow",
  },
  share: {
    title: "Share this preview",
    link: "Copy link",
    text: "Copy post text",
    copied: "Copied",
    copiedLink: "Demo link copied to clipboard",
    copiedText: "Post text copied to clipboard",
    note: "Demo only — nothing is published, and the link points back to this page.",
    url: "https://sociq.app/take/consistency-preview",
  },
  comments: {
    title: "Comments",
    close: "Close panel",
  },
  dock: {
    bringForward: "Bring forward",
  },
} as const;

/* -------------------------------------------------------------------------- */
/* Manifesto — the noise that resolves into a signal                           */
/* -------------------------------------------------------------------------- */

/**
 * The dark band under the hero. Five illustrative noise fragments from the
 * same sample cast the rest of the page uses resolve into the one
 * conversation worth a creator's voice. Demo content, not captured activity.
 */
export const sunsetManifesto = {
  line: "The feed is loud.\nYour take doesn't have to be.",
  noiseLabel: "Back to the noise",
  signalLabel: "Find the signal",
  fieldNote: "Illustrative sample fragments",
  signal: {
    author: "Marcus Chen",
    handle: "@marcus_builds",
    text: "The best systems engineers optimize for reversibility, not elegance. Every irreversible architecture decision is a tax on future courage.",
  },
  noise: [
    "In today's fast-paced digital landscape…",
    "This changes everything 🚀",
    "we need to double down on low-hanging fruit",
    "here's the kicker: circle back to move the needle",
    "Unpopular opinion: threads are dead",
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Discovery — Topic Radar                                                     */
/* -------------------------------------------------------------------------- */

export const sunsetDiscovery = {
  heading: "Good posts start with good conversations.",
  sub: "Emerging sparks across developer, founder and product circles. Load one and it becomes your next take.",
  featuredLabel: "In focus",
  timelineLabel: "Emerging sparks",
  filters: [
    { key: "all", label: "All signals" },
    { key: "architecture", label: "#Architecture" },
    { key: "strategy", label: "#Strategy" },
    { key: "founders", label: "#Founders" },
  ],
  loadTake: "Load Take",
  contextLabel: "Theme",
  cards: [
    {
      key: "architecture",
      name: "Marcus Chen",
      initials: "MC",
      handle: "@marcus_builds · 3h ago",
      tag: "#Architecture",
      quote:
        "The best systems engineers I know don't optimize for elegance. They optimize for reversibility. Every irreversible architecture decision is a tax on future courage.",
      context: "contrarian architecture",
      likes: 820,
      comments: 142,
      inject:
        "The best systems engineers optimize for reversibility, not elegance. Every irreversible architecture decision is a tax on future courage.",
    },
    {
      key: "strategy",
      name: "Sarah Jenkins",
      initials: "SJ",
      handle: "@sarahj_design · 5h ago",
      tag: "#Strategy",
      quote:
        "Most product teams have a discovery process optimized for proving themselves right. They run studies until they find the quote that validates the roadmap they already committed to.",
      context: "design craft debate",
      likes: 1420,
      comments: 88,
      inject:
        "Most discovery processes are optimized for proving the roadmap right. Teams run studies until they find the quote that validates what they already committed to.",
    },
    {
      key: "founders",
      name: "Alex Rivera",
      initials: "AR",
      handle: "@arivera · 1d ago",
      tag: "#Founders",
      quote:
        "The most underrated competitive advantage for solo founders is the ability to create original content that isn't just regurgitated from the same three tech Twitter accounts.",
      context: "creator cadence",
      likes: 612,
      comments: 53,
      inject:
        "The most underrated solo-founder advantage is original content that isn't regurgitated from the same three accounts. If you built it, you own the thesis.",
    },
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Redline — synthesis diff                                                    */
/* -------------------------------------------------------------------------- */

export const sunsetRedline = {
  heading: "Don't just repeat the conversation. Add something to it.",
  sub: "Everyone can repeat the feed. SOCIQ drafts against your banned phrases and evidence rules, so the result reads like an argument — not a summary.",
  left: {
    label: "Raw internet chatter",
    pill: "Cliché flags",
    sample:
      "In today's fast-paced digital landscape, standing out is more important than ever. This game-changing thread is an absolute must-read that will 10x your workflow. Here's the kicker: we need to double down on low-hanging fruit and circle back to move the needle.",
    /** Exact substrings of `sample` the ledger strikes. */
    strikes: [
      "In today's fast-paced digital landscape",
      "game-changing",
      "absolute must-read",
      "10x",
      "double down",
      "low-hanging fruit",
      "circle back",
      "move the needle",
    ],
    bans: ["cliché flags", "buzzwords", "engagement bait"],
    footer: "Struck by the ledger",
    footerValue: "Filtered out",
  },
  center: {
    title: "Negative constraint ledger",
    rows: [
      { key: "filter", label: "Filter", value: "No clichés" },
      { key: "voice", label: "Voice", value: "Direct" },
      { key: "thesis", label: "Thesis", value: "Checked" },
    ],
    footer: "29 deterministic checks",
  },
  right: {
    label: "Your authentic conviction",
    stances: [
      {
        key: "direct",
        label: "Direct",
        headline:
          "\u201CInnovating with conviction means shipping the design you can defend — not the one that tests well with twelve people.\u201D",
        body: "If you have to explain the trade-off to your team, you should publish the explanation. Reversibility is a feature, not a lack of nerve.",
      },
      {
        key: "analytical",
        label: "Analytical",
        headline:
          "\u201CInnovation is a measurement problem. Ship the design whose trade-offs you can quantify — not the one that polls well.\u201D",
        body: "Teams that log the reasoning behind each architectural decision can revisit it in six months without rewriting history.",
      },
      {
        key: "narrative",
        label: "Narrative",
        headline:
          "\u201CThe design you can defend outlives the design that tests well — conviction is just a story you kept telling.\u201D",
        body: "Every irreversible decision deserves a paragraph explaining what it cost and what it bought. Future you will want it.",
      },
    ],
    footer: "Defensible intellectual thesis",
    copyLabel: "Copy take",
    copiedLabel: "Copied",
  },
} as const;

/* -------------------------------------------------------------------------- */
/* Formats — native adaptations                                               */
/* -------------------------------------------------------------------------- */

export const sunsetFormats = {
  heading: "One idea. Three ways to say it.",
  sub: "Crossposting identical text is how you look automated. SOCIQ reshapes one conviction into each surface's native grammar.",
  /** The shared thesis; `mark` is the phrase every adaptation keeps. */
  thesis: {
    line: "If your microservices require 5 meetings to ship one dropdown, you didn't build decoupling — you built latency with payroll.",
    mark: "latency with payroll",
  },
  linkedin: {
    platform: "LinkedIn",
    format: "Long-form Essay",
    body: "Most founders make the same catastrophic mistake: they treat writing like a nice-to-have.\n\nThe microservices model only makes sense when you can independently scale the boundaries between your engineering teams.\n\nIf you require 5 meetings to ship one dropdown, you didn't build decoupling. You built latency with payroll.",
    engagement: "342 reactions · 48 comments",
    action: "Copy post",
    copiedLabel: "Copied",
  },
  twitter: {
    platform: "X",
    format: "Technical Aphorism",
    body: "If your microservices require 5 meetings to ship one dropdown, you didn't build decoupling.\n\nYou built latency with payroll.",
    engagement: "410 likes · 92 reposts",
    action: "Copy post",
    copiedLabel: "Copied",
  },
  instagram: {
    platform: "Instagram",
    format: "Typographic Story",
    slideTitle: "DECOUPLING IS AN ILLUSION.",
    slideSub: "Stop building latency with payroll.",
    index: "01 / 04",
    engagement: "124 likes",
    action: "Copy caption",
    copiedLabel: "Copied",
  },
} as const;

/* -------------------------------------------------------------------------- */
/* Voice — calibration studio                                                 */
/* -------------------------------------------------------------------------- */

export const sunsetVoice = {
  heading: "It should sound like you. Always.",
  sub: "Switch signatures to watch SOCIQ retune the same thesis — structure, vocabulary and directness move; the argument doesn't.",
  badgeLabel: "Profile",
  appliedPill: "Applied to every draft",
  parameters: "Parameters",
  rules: "Never uses",
  beforeLabel: "Neutral draft",
  afterLabel: "In signature",
  meterLabels: {
    directness: "Directness",
    rigor: "Analytical rigor",
    slang: "Slang tolerance",
  },
  profiles: [
    {
      key: "architect",
      tab: "The Thoughtful Architect",
      badge: "Thoughtful Architect",
      /** The anchor sentence is identical in both drafts — the thesis. */
      anchor: "Software architecture is not about the boxes and arrows.",
      neutral:
        "It's about defining the lines your team can work inside without blocking each other.",
      strike: "the lines your team can work inside without blocking each other",
      retuned:
        "It's about defining the cognitive boundaries within which your team can operate autonomously.",
      mark: "the cognitive boundaries within which your team can operate autonomously",
      vocab: ["cognitive boundaries", "autonomous", "abstraction", "constraints", "topology"],
      banned: ["move fast", "growth hacking", "best practices"],
      meters: { directness: 82, rigor: 95, slang: 4 },
      slangNote: "excluded",
    },
    {
      key: "tactical",
      tab: "The Tactical Operator",
      badge: "Tactical Operator",
      anchor: "Stop debating the framework.",
      neutral:
        "The bottleneck is almost never the code — it's the delay before anyone actually starts building.",
      strike: "the delay before anyone actually starts building",
      retuned:
        "The bottleneck is almost never the code — it's the four-day latency between deciding what to build and someone actually opening the editor.",
      mark: "the four-day latency between deciding what to build and someone actually opening the editor",
      vocab: ["throughput", "latency", "constraints", "compounding", "operator"],
      banned: ["circle back", "touch base", "synergy"],
      meters: { directness: 98, rigor: 80, slang: 14 },
      slangNote: "sparse",
    },
    {
      key: "founder",
      tab: "The Indie Founder",
      badge: "Indie Founder",
      anchor: "You don't need a bigger audience. You need a sharper thesis.",
      neutral:
        "A small audience that knows exactly what you build beats a large one that barely remembers you.",
      strike: "A small audience that knows exactly what you build beats a large one that barely remembers you.",
      retuned:
        "Ten thousand people who understand exactly what you build beats a hundred thousand who vaguely recognize your logo.",
      mark: "Ten thousand people who understand exactly what you build beats a hundred thousand who vaguely recognize your logo.",
      vocab: ["leverage", "distribution", "thesis", "compounding", "moat"],
      banned: ["hustle porn", "overnight success", "10x"],
      meters: { directness: 74, rigor: 70, slang: 26 },
      slangNote: "moderate",
    },
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Dispatch — review queue                                                     */
/* -------------------------------------------------------------------------- */

export const sunsetDispatch = {
  heading: "Review it. Edit it. Publish when you're ready.",
  sub: "Drafts wait in your queue until you sign them off. Autopilot publishes only what you've approved — and every run is logged.",
  statusPill: "Dispatcher: review mode",
  editAction: "Edit draft",
  approveAction: "Approve & queue",
  approvedState: "Approved · held for dispatch",
  days: [
    {
      key: "mon",
      day: "MON",
      date: "Oct 14",
      state: "Draft · saved",
      tone: "aubergine" as const,
      preview: "Why we ditched microservices for a modular monolith",
      meta: "LinkedIn longform",
      detail: {
        time: "09:30",
        title: "Why we ditched microservices for a modular monolith",
        body: "Distributed systems are a tax you pay in cognitive overhead. Here's the exact architectural topology we used to reverse the decision without rewriting the entire codebase.",
      },
    },
    {
      key: "tue",
      day: "TUE",
      date: "Oct 15",
      state: "Scheduled · 09:15",
      tone: "vermilion" as const,
      preview: "Tactile friction as a brand moat",
      meta: "X thread",
      detail: {
        time: "09:15",
        title: "Tactile friction as a brand moat",
        body: "When software feels like a physical object — like heavy brass keys or thick paper — users stop treating it like a toy. Here's how to design for cognitive weight.",
      },
    },
    {
      key: "wed",
      day: "WED",
      date: "Oct 16",
      state: "In review",
      tone: "gold" as const,
      preview: "IG typographic carousel · 4:5 deck",
      meta: "Instagram carousel",
      detail: {
        time: "12:00",
        title: "IG typographic carousel · 4:5 deck",
        body: "Slide 01 sets the thesis in Eggshell on Aubergine, slide 02 carries the redline diff, slide 03 states the constraint, slide 04 closes with the canonical link.",
      },
    },
    {
      key: "thu",
      day: "THU",
      date: "Oct 17",
      state: "Open spark slot",
      tone: "subtle" as const,
      preview: "Waiting on the next signal",
      meta: "+ inject a spark",
      detail: {
        time: "—",
        title: "Open spark slot",
        body: "Nothing queued yet. Load a conversation from the topic radar and this slot fills with a draft you can review.",
      },
    },
    {
      key: "fri",
      day: "FRI",
      date: "Oct 18",
      state: "Digest draft",
      tone: "subtle" as const,
      preview: "Weekly roundup synthesis",
      meta: "+ draft newsletter",
      detail: {
        time: "16:00",
        title: "Weekly roundup synthesis",
        body: "Pulls the takes you approved this week into one editorial digest, keeps the ledger citations intact, and leaves the send button in your hands.",
      },
    },
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Ledger — content memory & topic hubs                                        */
/* -------------------------------------------------------------------------- */

export const sunsetLedger = {
  heading: "Content Memory Ledger & Topic Hubs.",
  sub: "Every approved take is filed by hub and topic. Come back to what you've already argued instead of a blank page.",
  exportAction: "Export ledger",
  addHub: "Create hub",
  hubs: [
    {
      key: "modular",
      name: "Modular Systems",
      description:
        "Monolith vs microservices, module boundaries, and the cost of premature distribution.",
      count: "24 filed takes",
    },
    {
      key: "friction",
      name: "Tactile Friction UI",
      description:
        "Essays defending deliberate resistance in interaction design and physical software metaphors.",
      count: "18 filed takes",
    },
    {
      key: "solo",
      name: "Solopreneur Operations",
      description:
        "High-leverage workflows for technical founders juggling a full-time engineering job.",
      count: "32 filed takes",
    },
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Features — engine specifications                                            */
/* -------------------------------------------------------------------------- */

export const sunsetFeatures = {
  heading: "Designed for technical authority.",
  sub: "The social layer wasn't built for deep work. SOCIQ is the tooling that changes that.",
  manualLabel: "By hand",
  sociqLabel: "With SOCIQ",
  items: [
    {
      key: "ingestion",
      icon: "radar" as const,
      accent: "gold" as const,
      title: "Discourse ingestion",
      manual: "Scan five feeds for the one thread worth your time.",
      sociq: "HN, GitHub, arXiv and RSS — scored against your persona before you see them.",
    },
    {
      key: "constraints",
      icon: "quote" as const,
      accent: "vermilion" as const,
      title: "Constraint enforcer",
      manual: "Rewrite the same take for every surface, from scratch.",
      sociq: "Drafts checked against your banned phrases, sent back when they slip.",
    },
    {
      key: "review",
      icon: "send" as const,
      accent: "aubergine" as const,
      title: "Review, then publish",
      manual: "Post it, then wonder whether it sounded like you.",
      sociq: "Nothing leaves the queue until you sign off. Autopilot publishes approved work only.",
    },
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* FAQ                                                                         */
/* -------------------------------------------------------------------------- */

export const sunsetFaq = {
  heading: "Before you start.",
  items: [
    {
      question: "How is SOCIQ different from a generic AI writing tool?",
      answer:
        "A generic tool takes a prompt and writes to a word count. SOCIQ starts from candidate conversations, drafts against your voice profile, and checks every claim against your evidence rules before you see it.",
    },
    {
      question: "Will SOCIQ post to my accounts without my permission?",
      answer:
        "Not in review mode. Every draft waits for your approval. If you turn on autopilot, SOCIQ publishes only what you have approved and scheduled — and every run is logged.",
    },
    {
      question: "Can SOCIQ learn from my past writing?",
      answer:
        "Yes. Give it your newsletters, memos or essays and it calibrates sentence pacing, vocabulary and the phrases it must never use.",
    },
    {
      question: "What is the Sunset Bands design system?",
      answer:
        "Sunset Bands is SOCIQ's editorial palette — Eggshell #FFF1CF, Kerria Gold #F8B500, Vermilion #EB6101 and Aubergine #824880 against sharp ink typography. Warm and literary on purpose, not clinical tech blue.",
    },
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Final CTA + footer                                                          */
/* -------------------------------------------------------------------------- */

export const sunsetFinalCta = {
  pill: "Built for people with something to say",
  heading: "Have something worth saying?",
  serifLine: "Stop whispering into empty algorithmic feeds.",
  sub: "SOCIQ is for founders, engineers and writers who would rather be understood than amplified.",
  note: "Illustrative preview — nothing is published from this page.",
  primaryCta: { label: "Start creating in your voice", href: "/auth/login" },
  secondaryCta: { label: "Explore topic radar", href: "#discovery" },
} as const;

export const sunsetFooter = {
  tagline:
    "A content workspace for founders and technical authors who refuse to sound like robots.",
  status: "Sunset Bands · editorial system",
  columns: [
    {
      title: "Product",
      links: [
        { label: "Studio", href: "#hero" },
        { label: "Topic radar", href: "#discovery" },
        { label: "Redline diff", href: "#redline" },
        { label: "Native formats", href: "#formats" },
      ],
    },
    {
      title: "Engine",
      links: [
        { label: "Voice engine", href: "#voice" },
        { label: "Dispatch", href: "#dispatch" },
        { label: "Memory ledger", href: "#ledger" },
        { label: "FAQ", href: "#faq" },
      ],
    },
    {
      title: "Get started",
      links: [
        { label: "Sign in", href: "/auth/login" },
        { label: "Start creating", href: "/auth/login" },
      ],
    },
  ],
  copyright: "© 2026 SOCIQ. All rights reserved.",
  closing: "Made for people with something to say.",
} as const;
