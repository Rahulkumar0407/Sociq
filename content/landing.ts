/**
 * SOCIQ landing-page copy — concise orientation for the product story.
 *
 * The rendered page carries the explanation through the living objects:
 * idea → discover → shape in your voice → distribute → remember.
 */

export const landingMeta = {
  title: "SOCIQ — Your ideas. Always moving.",
  description:
    "SOCIQ turns what you know into a consistent digital presence.",
  themeColor: "#FFF6DE",
  siteName: "SOCIQ",
  locale: "en_US",
} as const;

export const landingNav = {
  links: [
    { href: "#product", label: "Product" },
    { href: "#how-it-works", label: "Flow" },
  ],
  signIn: "Sign in",
  cta: "Build your SOCIQ",
  loginHref: "/auth/login",
  watchHref: "#how-it-works",
} as const;

export const landingHero = {
  eyebrow: "SOCIQ",
  statement: "Your ideas. Always moving.",
  explanation:
    "SOCIQ turns what you know into a consistent digital presence.",
  primaryCta: "Build your SOCIQ",
  secondaryCta: "Watch it work",
  rawIdea: "I keep seeing developers spend more time choosing tools than actually building.",
  personaVoice: "Clear · Curious · Direct",
  personaInterests: "Builder · Systems · People",
  refinedThought: "The tool is not the work. The decision is.",
  channels: [
    {
      name: "LinkedIn",
      format: "Contextual discussion",
      text: "The tool is not the work. The decision is.\n\nWhen the path is clear, building gets easier. That is the part worth carrying forward.",
      meta: "Long form",
    },
    {
      name: "Instagram",
      format: "Visual carousel",
      text: "01 / Less choosing\n02 / More building\n03 / Keep the decision",
      meta: "3 frames",
    },
    {
      name: "X",
      format: "Concise hook",
      text: "The tool is not the work. The decision is.",
      meta: "81 / 280 chars",
    },
  ],
} as const;

export const landingPersona = {
  eyebrow: "VOICE",
  statement: "Your voice.",
  sub: "Different people. One system.",
  activeProfile: {
    name: "Alex Rivera",
    voiceTraits: ["Clear", "Curious", "Direct"],
    topics: ["Builders", "Systems", "People"],
    style: "Useful, concise, human",
    rules: [
      "Keep the useful part",
      "Make it specific",
      "Leave room for a decision",
    ],
    sampleOutput: "The tool is not the work. The decision is.",
  },
  archetypes: [
    {
      id: "creator",
      role: "Creator",
      voice: "Clear · Curious · Direct",
      topics: ["Ideas", "Craft", "Culture"],
      proof: "The tool is not the work. The decision is.",
    },
    {
      id: "expert",
      role: "Engineer",
      voice: "Precise · Practical · Grounded",
      topics: ["Systems", "Research", "Reliability"],
      proof: "Make the mechanism visible. Then make the choice easier.",
    },
    {
      id: "builder",
      role: "Founder",
      voice: "Direct · Useful · Human",
      topics: ["Products", "Teams", "Momentum"],
      proof: "Build the smallest thing that teaches you something real.",
    },
  ],
  audiences: [
    { label: "Founder", archetypeId: "builder" },
    { label: "Creator", archetypeId: "creator" },
    { label: "Student", archetypeId: "expert" },
    { label: "Operator", archetypeId: "builder" },
    { label: "Engineer", archetypeId: "expert" },
  ],
} as const;

export const landingDiscovery = {
  statement: "Find what matters.",
  sub: "100 signals → 1 useful signal",
  floatingTopics: [
    "GitHub",
    "Research",
    "Industry",
    "Product",
    "Open source",
    "Design",
    "Culture",
    "Builders",
  ],
  signals: [
    {
      id: "sig-decision",
      topic: "Build vs choose",
      source: "Research",
      headline: "What changes when tool choice stops being the bottleneck",
      isMatched: true,
      reason: "Matches your focus on building and decisions.",
    },
    {
      id: "sig-tools",
      topic: "Tech trends",
      source: "Public wire",
      headline: "Ten new tools you should try before lunch",
      isMatched: false,
      reason: "Noise: no useful point to carry forward.",
    },
    {
      id: "sig-runtime",
      topic: "Open source",
      source: "GitHub",
      headline: "A smaller runtime for faster feedback loops",
      isMatched: true,
      reason: "Matches your systems lens.",
    },
    {
      id: "sig-hype",
      topic: "Trend stream",
      source: "Industry",
      headline: "The next viral shortcut for every team",
      isMatched: false,
      reason: "Noise: trend without a durable idea.",
    },
  ],
} as const;

export const landingCreation = {
  statement: "Make it yours.",
  sub: "One thought. Three expressions.",
  transformation: {
    rawIdea: "I keep seeing developers spend more time choosing tools than actually building.",
    personaFilter: "Voice: Clear, curious, direct · Focus: Build vs choose",
    refinedThought: "The tool is not the work. The decision is.",
    steps: [
      {
        label: "Raw",
        text: "I keep seeing developers spend more time choosing tools than actually building.",
        desc: "An observation.",
      },
      {
        label: "Voice",
        text: "Keep the useful part. Make the decision clear.",
        desc: "A point of view.",
      },
      {
        label: "Ready",
        text: "The tool is not the work. The decision is.",
        desc: "A thought worth carrying forward.",
      },
    ],
  },
} as const;

export const landingChannels = {
  statement: "Everywhere you belong.",
  sub: "One thought. Three expressions.",
  centralThought: "The tool is not the work. The decision is.",
  branches: [
    {
      id: "linkedin",
      platform: "LinkedIn",
      color: "#0A66C2",
      format: "Contextual discussion",
      headline: "A useful point, with room to think",
      body: "The tool is not the work. The decision is.\n\nWhen the path is clear, building gets easier.",
      meta: "Long form",
      fillPct: 10,
    },
    {
      id: "x",
      platform: "X",
      color: "#0F1115",
      format: "Concise hook",
      headline: "Punchy takeaway",
      body: "The tool is not the work. The decision is.",
      meta: "81 / 280 characters",
      fillPct: 29,
    },
    {
      id: "instagram",
      platform: "Instagram",
      color: "#E1306C",
      format: "Structured slides & visual carousel",
      headline: "Three frames",
      slides: ["01 / Less choosing", "02 / More building", "03 / Keep the decision"],
      body: "A small idea, made visual.",
      meta: "3 frames",
      fillPct: 7,
    },
  ],
} as const;

export const landingCapabilities = [
  { id: "voice", label: "Voice", title: "Write like you.", description: "Your tone, your rhythm.", accent: "plum" },
  { id: "discovery", label: "Discovery", title: "Find what matters.", description: "Signals worth your attention.", accent: "amber" },
  { id: "creation", label: "Creation", title: "Make it yours.", description: "One idea, shaped well.", accent: "coral" },
  { id: "channels", label: "Channels", title: "Adapt everywhere.", description: "Different places, one thought.", accent: "plum" },
  { id: "memory", label: "Memory", title: "Build on it.", description: "What you said matters.", accent: "emerald" },
  { id: "control", label: "Control", title: "You decide.", description: "You decide what goes out.", accent: "amber" },
] as const;

export const landingApproval = {
  statement: "You stay in control.",
  sub: "A human check before anything goes out.",
  steps: [
    { id: "ready", label: "Ready", state: "Draft prepared in your voice" },
    { id: "approve", label: "Approve", state: "You decide what goes out" },
    { id: "published", label: "Published", state: "Sent to your channels safely" },
  ],
} as const;

export const landingMemoryLoop = {
  statement: "It remembers.",
  sub: "Your ideas build on each other.",
  usedIdea: {
    topic: "Build vs choose",
    text: "The tool is not the work. The decision is.",
    status: "Published · Retired from active pool",
  },
  newIdea: {
    topic: "Systems & practice",
    text: "Make the mechanism visible. Then make the choice easier.",
    status: "Fresh spark · Next up for your persona",
  },
  upcoming: [
    {
      topic: "Research & practice",
      text: "Make the mechanism visible. Then make the choice easier.",
    },
    {
      topic: "Teams & tools",
      text: "The best system leaves more room for judgment.",
    },
    {
      topic: "Builders & momentum",
      text: "Build the smallest thing that teaches you something real.",
    },
  ],
  cta: {
    headline: "Ready to be known for what you know?",
    sub: "Build your SOCIQ",
    buttonText: "Build your SOCIQ",
  },
} as const;

export const landingFaq = {
  eyebrow: "QUESTIONS & ANSWERS",
  title: "Asked often, answered plainly.",
  sub: "",
  
  items: [
    {
      q: "What is an AI persona?",
      a: "Your digital voice, perspective, and boundaries. SOCIQ uses them to evaluate incoming ideas and write drafts that genuinely sound like you.",
    },
    {
      q: "Does SOCIQ publish without permission?",
      a: "Never. You have complete editorial control—every post requires your explicit confirmation before publishing.",
    },
    {
      q: "Which channels are supported?",
      a: "LinkedIn, X, and Instagram. Each format adapts automatically to native platform styles and character limits.",
    },
    {
      q: "Where does SOCIQ find ideas?",
      a: "Public research feeds, tech discussions, and publications—filtered strictly against your personal interests and voice.",
    },
    {
      q: "Can I edit posts before they publish?",
      a: "Always. You can edit any word, swap hooks, or reject drafts with one click.",
    },
  ],
} as const;

