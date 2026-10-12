"use client";

import React from "react";
import { Compass, Search, PenTool, Share2, Clock, Brain } from "lucide-react";

export default function CapabilitiesScene() {
  const specs = [
    {
      title: "Signal Ingestion",
      tag: "MULTI-FEED",
      desc: "Continuously tracks technical releases on GitHub, Hacker News spikes, arXiv papers, and curated RSS feeds.",
      icon: <Compass className="h-5 w-5 text-[#FFBD59]" />,
    },
    {
      title: "Deterministic Quality Gate",
      tag: "5-AXIS JUDGE",
      desc: "Scores candidate topics across novelty, technical depth, audience fit, discussion potential, and personal domain alignment.",
      icon: <Search className="h-5 w-5 text-sky-400" />,
    },
    {
      title: "Voice & Story Bank",
      tag: "GROUNDED",
      desc: "Calibrated to your exact vocabulary, sentence pacing, and verified case studies. Replaces generic buzzwords with grounded receipts.",
      icon: <PenTool className="h-5 w-5 text-purple-400" />,
    },
    {
      title: "Platform Remodeling",
      tag: "NATIVE SHAPES",
      desc: "Adapts a single core thought into long-form LinkedIn essays, dense X hooks, and visual Instagram captions.",
      icon: <Share2 className="h-5 w-5 text-emerald-400" />,
    },
    {
      title: "Cadence Spacing Guard",
      tag: "CADENCE",
      desc: "Enforces a minimum 3-hour gap between posts and daily caps (maximum 4/24h) to prevent audience fatigue.",
      icon: <Clock className="h-5 w-5 text-pink-400" />,
    },
    {
      title: "Content Memory Index",
      tag: "CONTINUITY",
      desc: "Maintains an index of published themes to reduce repetitive topics across the 7-day memory window and sequence ideas into multi-week narratives.",
      icon: <Brain className="h-5 w-5 text-[#FFBD59]" />,
    },
  ];

  return (
    <section
      id="capabilities"
      className="relative border-t border-white/8 bg-[#120910] px-4 py-24 sm:px-6 sm:py-28 lg:px-8"
    >
      <div className="mx-auto max-w-[1200px]">
        {/* Section Header */}
        <div className="max-w-[760px]">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1 font-mono text-[11px] font-semibold text-[#D4B8C7] uppercase">
            <span>VERIFIED CAPABILITIES</span>
          </div>

          <h2 className="mt-4 font-sans text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-4xl lg:text-5xl">
            Built for creators who value{" "}
            <span className="font-serif italic font-normal text-[#FFBD59]">
              craft over volume.
            </span>
          </h2>

          <p className="mt-4 text-base leading-relaxed text-[#F4DDBB] sm:text-lg">
            Every layer of SOCIQ serves a concrete purpose: filtering out noise,
            preserving your authentic voice, and maintaining cadence discipline.
          </p>
        </div>

        {/* 6 Architectural Bento Cards */}
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {specs.map((item, index) => (
            <div
              key={index}
              className="rounded-2xl border border-white/8 bg-[#1A0D18]/90 p-6 flex flex-col justify-between transition-all hover:border-white/15"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-black/40 border border-white/8">
                    {item.icon}
                  </div>
                  <span className="font-mono text-[10px] font-bold text-[#D4B8C7] border border-white/8 bg-white/[0.02] rounded px-2 py-0.5">
                    {item.tag}
                  </span>
                </div>

                <h3 className="mt-4 text-base font-bold text-white">
                  {item.title}
                </h3>

                <p className="mt-2 text-xs sm:text-sm text-[#F4DDBB] leading-relaxed">
                  {item.desc}
                </p>
              </div>

              <div className="mt-5 pt-3 border-t border-white/6 font-mono text-[11px] text-[#D4B8C7]">
                <span>Verified Spec</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
