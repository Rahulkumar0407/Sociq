"use client";

import React, { useState } from "react";
import { Check, Sparkles, UserCheck, Share2, Layers } from "lucide-react";
import {
  COMING_SOON_COPY,
  COMING_SOON_PLATFORMS,
} from "@/lib/platformAvailability";

export default function StudioScene() {
  const [toneMode, setToneMode] = useState<"pragmatic" | "analytical" | "provocative">("pragmatic");
  // LinkedIn is the only selectable channel. Planned channels are shown as
  // non-interactive Coming Soon labels, never as working draft tabs.
  const [platform, setPlatform] = useState<"linkedin">("linkedin");

  const tones = {
    pragmatic: {
      name: "Pragmatic Builder",
      desc: "Direct, grounded in real engineering numbers and execution lessons.",
      linkedin: `We spent two weeks migrating our internal developer workflows to autonomous agents.

Here is what surprised us:

1. Autocomplete saves seconds. Orchestrated task loops save whole afternoons.
2. The primary failure mode was never token generation speed — it was lack of verifiable test checkpoints.
3. Once we required agents to run local unit tests before presenting a diff, error rates dropped by 42%.

The takeaway: Don't give an AI agent more context. Give it a stricter feedback loop.

How is your engineering team structuring your internal agent harnesses?`,
      x: `AI agents don't fail from lack of intelligence. They fail from lack of verification gates.

We tested 20 autonomous execution cycles this week. Requiring a unit test check before generation dropped failure rates by 42%.

More parameters won't save a broken loop.`,
      instagram: `Why autonomous task loops beat simple code completion. 💡

A lot of founders think consistency requires prompt grinding every single morning.

True leverage is building a personal engine that captures the conversations happening in your space, applies your perspective, and prepares the draft for you to review.

Show up with depth, not noise.`,
      budget: {
        linkedin: "412 / 3,000 chars",
        x: "244 / 280 chars",
        instagram: "320 / 2,200 chars",
      },
    },
    analytical: {
      name: "Systems Architect",
      desc: "Rigorous deduction, framework-level thinking, and architectural precision.",
      linkedin: `A fundamental distinction is emerging between probabilistic code generators and deterministic execution loops.

Generative completion operates on next-token likelihood. But software reliability requires invariants.

When an autonomous system pairs an LLM with:
• Deterministic linting and typecheck passes
• AST-level diff verification
• Sandboxed regression execution

...the resulting task completion rate jumps from 41% to 89%.

The competitive advantage in 2026 isn't which foundation model you query; it's the rigor of your agent's evaluation runtime.`,
      x: `The generative paradigm is shifting:

Prompt autocomplete: probabilistic, high hallucinations.
Autonomous task loops: deterministic linting + AST diff checks + sandboxed tests.

Reliability isn't a bigger model. It's an evaluation runtime.`,
      instagram: `Architecture note: Deterministic harnesses vs generative autocomplete.

When agents are constrained by verification gates, completion rates double. 

Reliability belongs to the evaluation runtime, not the model weights.`,
      budget: {
        linkedin: "530 / 3,000 chars",
        x: "238 / 280 chars",
        instagram: "290 / 2,200 chars",
      },
    },
    provocative: {
      name: "Thesis-Driven Essayist",
      desc: "Contrarian, energetic, and challenges industry assumptions.",
      linkedin: `Most companies bragging about "AI productivity" are measuring the wrong metric entirely.

Generating 500 lines of uninspected boilerplate in 30 seconds isn't productivity. It's technical debt on fast-forward.

High-agency engineers don't need faster typing. They need autonomous assistants that read pull requests, spot subtle race conditions, and verify migrations before touching production.

Stop measuring code output. Start measuring verification velocity.`,
      x: `Generating 500 lines of uninspected code in 30 seconds isn't productivity.

It's technical debt on fast-forward.

Stop measuring code output. Start measuring verification velocity.`,
      instagram: `Unpopular opinion: Measuring AI code output is a trap.

More uninspected code just means more debugging hours next week. 

High-agency teams measure verification velocity, not raw word count.`,
      budget: {
        linkedin: "460 / 3,000 chars",
        x: "210 / 280 chars",
        instagram: "270 / 2,200 chars",
      },
    },
  };

  const currentTone = tones[toneMode];
  const activeDraft = currentTone[platform];
  const activeBudget = currentTone.budget[platform];

  return (
    <section
      id="studio"
      className="relative bg-[#FFF6DE] text-[#2B0F20] px-4 py-24 sm:px-6 sm:py-28 lg:px-8 border-y border-[#8A2E5E]/15"
    >
      <div className="mx-auto max-w-[1200px]">
        {/* Contrast Section Header */}
        <div className="max-w-[760px]">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#8A2E5E]/20 bg-[#F9EED4] px-3.5 py-1 font-mono text-[11px] font-semibold text-[#8A2E5E] uppercase">
            <Sparkles className="h-3.5 w-3.5 text-[#F4664D]" />
            <span>THE CREATION STUDIO · VOICE & CHANNELS</span>
          </div>

          <h2 className="mt-4 font-sans text-3xl font-extrabold tracking-[-0.035em] text-[#2B0F20] sm:text-4xl lg:text-5xl">
            AI-assisted.{" "}
            <span className="font-serif italic font-normal text-[#8A2E5E]">
              Still unmistakably you.
            </span>
          </h2>

          <p className="mt-4 text-base leading-relaxed text-[#6E3855] sm:text-lg">
            Generic AI sounds like everyone else. SOCIQ calibrates its synthesis
            to your personal story bank and communication principles — then sizes the
            thought for LinkedIn. X and Instagram are Coming Soon.
          </p>
        </div>

        {/* Studio Workspace Canvas */}
        <div className="mt-12 rounded-2xl border border-[#8A2E5E]/20 bg-[#FFFDF7] p-6 sm:p-8 shadow-xl">
          <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
            {/* Left Column: Voice Persona Calibrator */}
            <div className="space-y-6">
              <div>
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="text-[#8A2E5E] uppercase font-bold">
                    VOICE CALIBRATION
                  </span>
                  <span className="text-emerald-700 flex items-center gap-1 font-semibold">
                    <UserCheck className="h-3.5 w-3.5" />
                    Story Bank Active
                  </span>
                </div>
                <p className="mt-1 text-sm font-bold text-[#2B0F20]">
                  Alex Vance · Systems Engineer & Founder
                </p>
                <p className="text-xs text-[#6E3855]">
                  Tuned to 14 verified essays and real engineering case studies
                </p>
              </div>

              {/* Tone Switcher */}
              <div className="space-y-2.5">
                <span className="font-mono text-xs font-bold text-[#6E3855] uppercase block">
                  SELECT PERSONA TONE
                </span>

                {(
                  [
                    ["pragmatic", tones.pragmatic.name, tones.pragmatic.desc],
                    ["analytical", tones.analytical.name, tones.analytical.desc],
                    ["provocative", tones.provocative.name, tones.provocative.desc],
                  ] as const
                ).map(([key, name, desc]) => {
                  const active = toneMode === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setToneMode(key)}
                      className={`w-full text-left rounded-xl border p-3.5 transition-all ${
                        active
                          ? "border-[#8A2E5E]/40 bg-[#F9EED4] text-[#2B0F20] shadow-sm"
                          : "border-[#8A2E5E]/10 bg-white/60 text-[#6E3855] hover:bg-[#F9EED4]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>{name}</span>
                        {active && <Check className="h-3.5 w-3.5 text-[#8A2E5E]" />}
                      </div>
                      <p className="mt-1 text-[11px] text-[#6E3855]/80">{desc}</p>
                    </button>
                  );
                })}
              </div>

              {/* Quality Standards Checklist */}
              <div className="rounded-xl border border-[#8A2E5E]/15 bg-[#F9EED4]/60 p-4 font-mono text-xs space-y-2">
                <span className="text-[#8A2E5E] font-bold block uppercase text-[11px]">
                  EDITORIAL STANDARDS
                </span>
                <div className="flex justify-between text-[#6E3855]">
                  <span>Zero Corporate Buzzwords</span>
                  <span className="text-emerald-700 font-bold">ENFORCED</span>
                </div>
                <div className="flex justify-between text-[#6E3855]">
                  <span>Paragraph Breathing Room</span>
                  <span className="text-emerald-700 font-bold">ENFORCED</span>
                </div>
                <div className="flex justify-between text-[#6E3855]">
                  <span>Experience Grounding</span>
                  <span className="text-emerald-700 font-bold">VERIFIED</span>
                </div>
              </div>
            </div>

            {/* Right Column: Platform-Specific Output */}
            <div className="flex flex-col justify-between rounded-xl border border-[#8A2E5E]/15 bg-white p-5 sm:p-6 shadow-sm">
              <div>
                {/* Platform Tabs */}
                <div className="flex items-center justify-between border-b border-[#8A2E5E]/10 pb-4">
                  <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#8A2E5E]/15 bg-[#F9EED4]/60 p-1">
                    <button
                      type="button"
                      aria-pressed={platform === "linkedin"}
                      onClick={() => setPlatform("linkedin")}
                      className="rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-[#2B0F20] shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A2E5E]/40"
                    >
                      LinkedIn
                    </button>
                    {COMING_SOON_PLATFORMS.map((key) => {
                      const copy = COMING_SOON_COPY[key];
                      return (
                        <span
                          key={key}
                          role="note"
                          title={copy.description}
                          aria-label={`${copy.title}: ${copy.label}. ${copy.description}`}
                          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-[#6E3855]"
                        >
                          {copy.title}
                          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#966981]">
                            {copy.label}
                          </span>
                        </span>
                      );
                    })}
                  </div>

                  <span className="font-mono text-xs font-bold text-[#8A2E5E]">
                    {activeBudget}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {COMING_SOON_PLATFORMS.map((key) => (
                    <span
                      key={key}
                      role="note"
                      className="font-mono text-[10px] text-[#966981]"
                    >
                      {COMING_SOON_COPY[key].title}: {COMING_SOON_COPY[key].description}
                    </span>
                  ))}
                </div>

                {/* Draft Content */}
                <div className="mt-5 rounded-xl border border-[#8A2E5E]/10 bg-[#FFFDF7] p-5 font-sans text-xs sm:text-[13px] leading-relaxed text-[#2B0F20] whitespace-pre-line selection:bg-[#FFBD59]/40 min-h-[240px]">
                  {activeDraft}
                </div>
              </div>

              {/* Bottom Publishing Capability Footnote */}
              <div className="mt-5 pt-3.5 border-t border-[#8A2E5E]/10 flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                <span className="text-[#6E3855]">
                  LinkedIn OAuth · schedule or publish with your approval
                </span>
                <span className="text-[#8A2E5E] font-bold">LinkedIn active</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
