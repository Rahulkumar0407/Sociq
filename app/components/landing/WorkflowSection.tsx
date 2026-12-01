"use client";

import React from "react";
import { Compass, PenTool, Send } from "lucide-react";

/**
 * WorkflowSection — numbered 3-step funnel (Re UI how-it-works pattern,
 * custom-built with SOCIQ tokens; no new dependency).
 *
 * Source: design-intelligence/components/re-ui/how-it-works.md
 * (numbered steps walking a product; 6 variants; MIT).
 * Runner-up rejected: shadcn-studio CTA/section blocks (less step-specific).
 * Condenses Discover → Evaluate → Research → Create → Adapt → Publish →
 * Remember into three scannable beats with real constants from
 * content/landing.ts (20 evaluated, 75/100 gate, 3h gap / 4 per 24h).
 */
const STEPS = [
  {
    n: "01",
    icon: <Compass className="h-5 w-5 text-[#FFBD59]" />,
    title: "Discover what matters",
    body: "SOCIQ scans GitHub, Hacker News, arXiv and curated RSS, then scores up to 20 candidates against a 75/100 quality gate. Only the strongest survive.",
    meta: "20 evaluated · 5-axis judge",
  },
  {
    n: "02",
    icon: <PenTool className="h-5 w-5 text-[#FFBD59]" />,
    title: "Write it like you",
    body: "Your Story Bank calibrates tone and grounding. One idea becomes a LinkedIn draft with a live character budget. X and Instagram are Coming Soon.",
    meta: "3 tones · 3,000 chars",
  },
  {
    n: "03",
    icon: <Send className="h-5 w-5 text-[#FFBD59]" />,
    title: "Publish with control",
    body: "Review-first queue, 1-click copy and composer launch, cadence guardrails. Nothing posts without your approval. Memory dedupes what is next.",
    meta: "3h gap · max 4 / 24h",
  },
];

export default function WorkflowSection() {
  return (
    <section
      id="workflow"
      className="relative border-t border-white/8 bg-[#0E070D] px-4 py-24 sm:px-6 sm:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-[1120px]">
        <div className="mx-auto max-w-[640px] text-center">
          <span className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-3.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-[#D4B8C7] uppercase">
            How it works
          </span>
          <h2 className="mt-4 font-sans text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-4xl lg:text-5xl">
            Three steps.{" "}
            <span className="font-serif font-normal italic text-[#FFBD59]">
              You stay in charge.
            </span>
          </h2>
          <p className="mx-auto mt-4 max-w-[52ch] text-base leading-relaxed text-[#F4DDBB]">
            The full loop — find, write, publish, remember — compressed into a
            single review queue.
          </p>
        </div>

        <ol className="mt-12 grid gap-5 md:grid-cols-3">
          {STEPS.map((s) => (
            <li
              key={s.n}
              className="flex flex-col rounded-2xl border border-white/8 bg-[#1A0D18]/80 p-6"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/8 bg-black/40">
                  {s.icon}
                </span>
                <span className="font-mono text-xs font-bold text-[#D4B8C7]">
                  {s.n}
                </span>
              </div>
              <h3 className="mt-4 text-base font-bold text-white">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#F4DDBB]">
                {s.body}
              </p>
              <p className="mt-4 border-t border-white/6 pt-3 font-mono text-[11px] text-[#D4B8C7]">
                {s.meta}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
