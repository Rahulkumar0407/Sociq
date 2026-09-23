/**
 * SOCIQ landing-page copy — canonical source of truth.
 *
 * Rules enforced here:
 * - Plain human words. Universal audience (creators, researchers, founders, professionals).
 * - Locked vocabulary: PERSONA / IDEA / CREATE / CHANNEL / APPROVAL.
 * - ZERO fabricated statistics or narrow meeting/office tropes.
 * - Single continuous storyline across hero and all scenes:
 *   Raw Idea: "AI is changing creative work."
 *   Persona Voice: "Clear, curious, direct. Grounded in practice."
 *   Refined Thought: "AI should give creators more room to think."
 *   Channels: LinkedIn (in-depth), Instagram (visual slides), X (concise hook).
 *   Approval: Ready -> You Approve -> Published.
 */

export const landingMeta = {
  title: "SOCIQ — Your AI persona, always creating",
  description:
    "Finds ideas. Writes in your voice. Helps you publish.",
  themeColor: "#FFF6DE",
  siteName: "SOCIQ",
  locale: "en_US",
} as const;

export const landingNav = {
  links: [
    { href: "#scene-persona", label: "Persona" },
    { href: "#scene-ideas", label: "Ideas" },
    { href: "#scene-create", label: "Create" },
    { href: "#scene-channels", label: "Channels" },
    { href: "#scene-approval", label: "Approval" },
  ],
  signIn: "Sign in",
  cta: "Create your persona",
  loginHref: "/auth/login",
} as const;

export const landingHero = {
  statement: "Your AI persona, always creating.",
  explanation:
    "Finds ideas. Writes in your voice. Helps you publish.",
  primaryCta: "Create your persona",
  secondaryCta: "See it work",
  
  // Real representative narrative flow
  rawIdea: "AI is changing creative work.",
  personaVoice: "Clear · Curious · Direct",
  personaInterests: "AI · Design · Technology",
  refinedThought: "AI should give creators more room to think.",
  
  channels: [
    {
      name: "LinkedIn",
      format: "Contextual discussion",
      text: "Most discussions about AI focus on automation and output volume.\n\nThe real leverage is different: when routine generation is handled, creators spend more time forming taste, directing perspective, and refining what is actually worth saying.",
      meta: "248 / 3000 chars",
    },
    {
      name: "Instagram",
      format: "Visual carousel",
      text: "Slide 1: Output vs Leverage\nSlide 2: Why volume is no longer a moat\nSlide 3: Taste becomes the main differentiator\nSlide 4: Give yourself more room to think.",
      meta: "186 / 2200 chars",
    },
    {
      name: "X",
      format: "Concise hook",
      text: "AI shouldn't just produce more noise. It should give creators more room to think.",
      meta: "81 / 280 chars",
    },
  ],
} as const;

export const landingPersona = {
  eyebrow: "TEACH IT HOW YOU THINK",
  statement: "Teach it your voice.",
  sub: "Show it once how you sound. Every draft follows.",
  
  activeProfile: {
    name: "Alex Rivera",
    voiceTraits: ["Clear", "Curious", "Direct"],
    topics: ["AI", "Design", "Technology", "Future of Work"],
    style: "Useful, concise, human",
    rules: [
      "No generic buzzwords or hollow hype",
      "Always ground opinions in practical experience",
      "End with an engaging open question",
    ],
    sampleOutput: "“AI should give creators more room to think.”",
  },
  
  archetypes: [
    {
      id: "creator",
      role: "Creator & Designer",
      voice: "Aesthetic · Nuanced · Thoughtful",
      topics: ["Design Systems", "Creative Leverage", "Visual Craft"],
      proof: "“When creation becomes fast, curation and taste become the real craft.”",
    },
    {
      id: "expert",
      role: "Domain Specialist & Researcher",
      voice: "Evidence-Based · Precise · Analytical",
      topics: ["Applied AI", "Data Architecture", "Research Notes"],
      proof: "“Models don't substitute for clear domain logic; they accelerate it.”",
    },
    {
      id: "builder",
      role: "Founder & Technologist",
      voice: "Direct · Practical · Field-Tested",
      topics: ["Product Velocity", "Engineering Culture", "Startups"],
      proof: "“Ship the smallest version that proves the point. Iterate from real usage.”",
    },
  ],
} as const;

export const landingDiscovery = {
  statement: "It finds what matters.",
  sub: "",
  
  floatingTopics: [
    "AI",
    "design",
    "research",
    "culture",
    "business",
    "technology",
    "creators",
    "science",
    "open source",
    "product",
  ],
  
  signals: [
    {
      id: "sig-ai-leverage",
      topic: "AI & Creative Tools",
      source: "Research Paper",
      headline: "How generative interfaces change cognitive load during creative synthesis",
      isMatched: true,
      reason: "Directly intersects with your interest in creative leverage and tools for thought.",
    },
    {
      id: "sig-generic-tools",
      topic: "Tech Trends",
      source: "Public Wire",
      headline: "50 AI tools launched this morning you must try right now",
      isMatched: false,
      reason: "Filtered out: Low-signal listicle without original insight.",
    },
    {
      id: "sig-design-systems",
      topic: "Design Practice",
      source: "Design Community",
      headline: "Why component libraries are evolving from static primitives into intelligent blocks",
      isMatched: true,
      reason: "Matches your focus on modern design craft and interface architecture.",
    },
    {
      id: "sig-crypto-hype",
      topic: "Speculative Markets",
      source: "Trend Stream",
      headline: "New crypto meme coin surges 300% following celebrity post",
      isMatched: false,
      reason: "Filtered out: Irrelevant to your voice, interests, and guidelines.",
    },
  ],
} as const;

export const landingCreation = {
  statement: "Your idea. Your voice.",
  sub: "",
  
  transformation: {
    rawIdea: "AI is changing creative work.",
    personaFilter: "Voice: Clear, curious, direct · Focus: Creative leverage",
    refinedThought: "AI should give creators more room to think.",
    steps: [
      {
        label: "Raw Idea",
        text: "AI is changing creative work.",
        desc: "A common observation you see online.",
      },
      {
        label: "Persona Filter",
        text: "Strip the hype. Focus on human focus and creative agency.",
        desc: "Applying your tone, perspective, and boundaries.",
      },
      {
        label: "Finished Thought",
        text: "AI should give creators more room to think.",
        desc: "A distinct, authored takeaway ready for your channels.",
      },
    ],
  },
} as const;

export const landingChannels = {
  statement: "One thought. Every channel.",
  sub: "",
  
  centralThought: "AI should give creators more room to think.",
  
  branches: [
    {
      id: "linkedin",
      platform: "LinkedIn",
      color: "#0A66C2",
      format: "Contextual discussion",
      headline: "Why creative leverage matters more than raw generation",
      body: "Most discussions about AI focus on automation and output volume.\n\nThe real leverage is different: when routine generation is handled, creators spend more time forming taste, directing perspective, and refining what is actually worth saying.\n\nHow is your creative process adapting this year?",
      meta: "312 / 3000 characters",
      fillPct: 10,
    },
    {
      id: "x",
      platform: "X",
      color: "#0F1115",
      format: "Concise hook",
      headline: "Punchy takeaway",
      body: "AI shouldn't just produce more noise.\n\nIt should give creators more room to think.",
      meta: "81 / 280 characters",
      fillPct: 29,
    },
    {
      id: "instagram",
      platform: "Instagram",
      color: "#E1306C",
      format: "Structured slides & visual carousel",
      headline: "Swipe through the perspective",
      slides: [
        "01 / Output vs Leverage",
        "02 / Why volume is a commodity",
        "03 / Taste as the true moat",
        "04 / More room to think",
      ],
      body: "AI shouldn't just speed up output. It should free up headspace for original perspective. Swipe through 4 principles on creative leverage.",
      meta: "148 / 2200 characters",
      fillPct: 7,
    },
  ],
} as const;

export const landingApproval = {
  statement: "You stay in control.",
  sub: "",
  
  steps: [
    { id: "ready", label: "Ready to Publish", state: "Draft prepared in your voice" },
    { id: "approve", label: "You Approve", state: "One click confirms or edits" },
    { id: "published", label: "Published", state: "Sent to your channels safely" },
  ],
} as const;

export const landingMemoryLoop = {
  statement: "",
  sub: "",
  
  usedIdea: {
    topic: "AI & Creative Tools",
    text: "AI should give creators more room to think.",
    status: "Published · Retired from active pool",
  },
  newIdea: {
    topic: "Design Craft & Modern Tools",
    text: "Why interface design is moving from static pages to living systems.",
    status: "Fresh spark · Next up for your persona",
  },
  // Rotation pool for the interactive "next cycle" demo. Broad,
  // non-office topics only — no meetings, no narrow job roles.
  upcoming: [
    {
      topic: "Research Notes & Practice",
      text: "How researchers turn rough notes into clear explanations.",
    },
    {
      topic: "Creative Process",
      text: "What small teams get right about sharing work early.",
    },
    {
      topic: "Design Craft & Modern Tools",
      text: "Why interface design is moving from static pages to living systems.",
    },
  ],
  
  cta: {
    headline: "Give your ideas a voice.",
    sub: "Create your persona in minutes.",
    buttonText: "Create your persona",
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
