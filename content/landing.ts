/**
 * SOCIQ landing-page copy — single source of truth.
 *
 * Rules enforced here (see product context):
 * - Plain human words. No banned jargon.
 * - Locked terms: persona / idea / post / channel / approve (assisted),
 *   schedule (API path). No synonyms drift.
 * - Headline ≤ 8 words, subhead ≤ 25 words, section title ≤ 6 words,
 *   body ≤ 2 short sentences.
 * - Only VERIFIED claims (see audit). Samples explicitly labeled "Example".
 */

export const landingMeta = {
  title: "SOCIQ — Your AI Social Persona",
  description:
    "SOCIQ is an AI persona that finds ideas worth talking about, writes posts in your voice, and gets them ready for LinkedIn, Instagram, and X.",
  themeColor: "#FFF6DE",
  siteName: "SOCIQ",
  locale: "en_US",
} as const;

export const landingNav = {
  links: [
    { href: "#scene-persona", label: "Persona" },
    { href: "#scene-ideas", label: "Ideas" },
    { href: "#scene-posts", label: "Posts" },
    { href: "#scene-channels", label: "Channels" },
  ],
  signIn: "Sign in",
  cta: "Create your persona",
  loginHref: "/auth/login",
} as const;

export const landingHero = {
  micro: "SOCIQ · AI persona for creators",
  titleA: "Never start",
  titleB1: "from a ",
  titleAccent: "blank",
  titleB2: " page.",
  sub: "SOCIQ finds ideas worth talking about, writes posts in your voice, and gets them ready for LinkedIn, Instagram, and X.",
  define:
    "It's an AI persona: a digital version of your voice, interests, and limits.",
  primaryCta: "Create your persona",
  secondaryCta: "See how it works",
  proof: ["Hacker News", "GitHub", "arXiv", "expert blogs"],
  livingTag: "Example",
  livingCaption: "Sample content. Same steps SOCIQ runs.",
  livingSteps: [
    {
      phase: "Noticing",
      text: "Spotted on Hacker News — I logged every meeting for a year. 40% ended with no decision.",
    },
    {
      phase: "Kept · 84/100",
      text: "Matches team-habits topics. Writing next.",
    },
    {
      phase: "Writing",
      text: "If 40% of meetings end with no decision, end each one with a written decision, an owner, and a date.",
    },
  ],
} as const;

export const landingPersona = {
  eyebrow: "01 — Persona",
  titleA: "Teach it once.",
  titleAccent: "you.",
  titleBeforeAccent: "It sounds like ",
  sub: "Describe your voice, interests, and rules. SOCIQ writes every draft to match.",
  voice: ["Curious", "Clear", "Direct"],
  listeningLabel: "Listening to",
  listening: ["Startups", "Team habits", "Productivity tools"],
  style: "Short paragraphs. Plain words.",
  rules: [
    "No hype words — never 'game-changer'",
    "Grounded in the source",
  ],
  status: "You stay in charge.",
  sampleNote: "Example persona",
} as const;

export const landingDiscovery = {
  eyebrow: "02 — Ideas",
  titleLine1a: "It reads ",
  titleAccent: "everything.",
  titleLine2: "Keeps what fits you.",
  sub: "Hacker News, GitHub, arXiv, and expert blogs. SOCIQ keeps only ideas that fit you.",
  listCaption: "Example ideas",
  scoreCaption: "Editorial score 84/100 · Kept — writing next",
  signals: [
    {
      id: "signal-1",
      source: "Hacker News",
      text: "I logged every meeting for a year. 40% ended with no decision.",
      status: "Kept",
      score: 84,
      reason:
        "Year-long record with a clear decision-rate finding; strong fit for team-habits topics.",
      selected: true,
    },
    {
      id: "signal-2",
      source: "blog",
      text: "Written decisions cut repeat meetings at a 30-person startup",
      status: "Kept",
      score: 79,
      reason:
        "Specific practice with a visible before/after; matches startup-operations voice.",
    },
    {
      id: "signal-3",
      source: "GitHub",
      text: "Meeting-notes template with a decision log",
      status: "Kept",
      score: 77,
      reason: "Usable template with practical carry-over for readers.",
    },
    {
      id: "signal-4",
      source: "blog",
      text: "50 productivity quotes for managers",
      status: "Skipped",
      score: 58,
      reason: "Quote roundup with no mechanism or evidence; below the 75 bar.",
    },
  ],
} as const;

export const landingCreation = {
  eyebrow: "03 — Posts",
  titleA: "Watch an idea",
  titleAccent: "yours.",
  titleBeforeAccent: "become ",
  rawLabel: "Raw idea · Spotted on Hacker News",
  rawText: "I logged every meeting for a year. 40% ended with no decision.",
  lensLabel: "Through your lens",
  lensVoice: "Curious · Clear · Direct",
  finishedLabel: "SOCIQ's voice · Finished thought",
  finishedMeta: "Ready to post · 100 / 3000",
  finishedText:
    "If 40% of meetings end with no decision, end each one with a written decision, an owner, and a date.",
} as const;

export const landingPublishing = {
  eyebrow: "04 — Channels",
  titleA: "One idea.",
  titleAccent: "Every",
  titleAfterAccent: "channel.",
  sub: "One idea becomes three native posts — each shaped for its channel, each inside its character limit.",
  originLabel: "The origin",
  originText:
    "I logged every meeting for a year. 40% ended with no decision.",
  exampleTag: "Example",
  channels: [
    {
      platform: "LinkedIn",
      color: "#0A66C2",
      voice: "The full argument",
      limit: "276 / 3000",
      meter: "9%",
      limitNote: "Uses 9% of LinkedIn's 3,000-character limit",
      body: "One person logged every meeting for a year. 40% ended with no decision.\n\nA meeting with no decision has nothing to act on.\n\nThe fix is small: end each meeting with one sentence. What was decided, who owns it, by when.\n\nWhich of your recurring meetings ends with that sentence?",
    },
    {
      platform: "X",
      color: "#0F1115",
      voice: "The punchline",
      limit: "92 / 280",
      meter: "33%",
      limitNote: "Uses 33% of X's 280-character limit",
      body: "40% of a year's meetings ended with no decision. End each one with a named owner and a date.",
    },
    {
      platform: "Instagram",
      color: "#E1306C",
      voice: "The carousel",
      limit: "127 / 2200",
      meter: "6%",
      limitNote: "Caption uses 6% of Instagram's 2,200-character limit",
      slides: [
        "Slide 1: A year of meetings, logged.",
        "Slide 2: 40% ended with no decision.",
        "Slide 3: No decision, nothing to act on.",
        "Slide 4: End with one written sentence.",
        "Slide 5: Decision, owner, date.",
        "Slide 6: Try it on your next meeting.",
      ],
      body: "One person logged every meeting for a year. 40% ended with no decision. Try ending yours with a decision, an owner, and a date.",
    },
  ],
  approvalEyebrow: "You decide what goes out.",
  approvalSub:
    "Ready posts wait for your approval. Connected channels only ever post what you scheduled.",
  approvalSteps: ["Ready", "SOCIQ asks", "You approve", "Ready to publish"],
  approveCta: "Approve this post",
  approvingCta: "Publishing…",
  approvedLabel: "Published to your workspace",
  approvedCaption: "Logged with a timestamp — just like the real flow.",
  approveHint: "Try it — this is exactly how SOCIQ asks, every cycle.",
  apiNote:
    "Or connect LinkedIn or Instagram and let SOCIQ post what you schedule.",
} as const;

export const landingLoop = {
  eyebrow: "05 — The Loop",
  titleA: "Skips ideas",
  titleLine2a: "it already ",
  titleAccent: "used.",
  sub: "SOCIQ filters out repeats, re-checks your voice, and enforces your rules — every cycle.",
  nodes: ["Persona", "Notice", "Create", "Publish"],
  nextSteps: [
    "Describe your persona — name, bio, topics.",
    "Pick a channel — connect where posts go.",
    "Get your first posts. Approve them, or schedule them.",
  ],
  modeLine: "Run it on its own, or only when you ask.",
  closingTitleA: "Give your ideas",
  closingLine2a: "a ",
  closingAccent: "louder",
  closingLine2b: " voice.",
  closingSub:
    "Describe yourself in minutes. Your first post can be ready the same day.",
  closingCta: "Create your persona",
  closingSecondary: "Sign in to existing account →",
  closingMicro: "Set up in minutes · You stay in charge",
} as const;

export const landingFaq = {
  eyebrow: "Questions",
  titleA: "Asked often,",
  titleBeforeAccent: "answered ",
  titleAccent: "plainly.",
  items: [
    {
      q: "What is an AI persona?",
      a: "A digital version of your voice, interests, and limits. You describe yourself once; SOCIQ writes everything to match.",
    },
    {
      q: "Does SOCIQ post without asking me?",
      a: "Ready posts wait for your approval. On connected channels, SOCIQ only ever posts what you scheduled — nothing else.",
    },
    {
      q: "Which channels work?",
      a: "LinkedIn and Instagram post through their official APIs. For X, SOCIQ prepares the post, you publish it. Instagram posts need an image.",
    },
    {
      q: "Where do ideas come from?",
      a: "Hacker News, GitHub, arXiv, and eight expert blogs. Every idea scores 0–100 on five editorial checks; only fitting ones become posts.",
    },
    {
      q: "Can I edit before anything posts?",
      a: "Yes. Every draft is editable, with live character counts for LinkedIn, X, and Instagram.",
    },
    {
      q: "Can I run it only when I want?",
      a: "Yes. In manual mode nothing runs until you tap “Check for topics now”. No discovery, no drafts, no schedules — until you ask.",
    },
  ],
} as const;

export const landingFooter = {
  tagline:
    "An AI persona that finds ideas, writes in your voice, and prepares posts for your channels.",
  productTitle: "Product",
  productLinks: [
    { href: "#scene-persona", label: "Persona" },
    { href: "#scene-ideas", label: "Ideas" },
    { href: "#scene-posts", label: "Posts" },
    { href: "#scene-channels", label: "Channels" },
    { href: "#scene-loop", label: "Loop" },
    { href: "#faq", label: "FAQ" },
  ],
  platformsTitle: "Channels",
  platforms: ["LinkedIn", "X (assisted)", "Instagram"],
  openCta: "Open SOCIQ →",
  rights: "© 2026 SOCIQ AI. All rights reserved.",
  sampleNote: "Preview pages show sample content. Your AI social persona.",
} as const;
