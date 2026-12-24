"use client";

import React from "react";
import { Sliders, Code2, Bot } from "lucide-react";

export default function GraphicalDeliverables() {
  return (
    <section className="relative px-4 sm:px-8 py-16 sm:py-24 text-center overflow-hidden">
      <div className="max-w-[960px] mx-auto">
        {/* Section Heading — magenta marker swoosh under "LinkedIn." */}
        <h2 className="graphical-heading text-center text-[#171717] font-medium mb-12 sm:mb-16">
          Your ideas. Your voice. Ready for{" "}
          <span className="relative inline-block whitespace-nowrap">
            LinkedIn.
            <svg
              className="absolute -bottom-2 left-0 h-[0.32em] w-full"
              viewBox="0 0 120 12"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M3 9 Q 45 3, 80 7 T 117 6"
                stroke="#E91E8C"
                strokeWidth="4"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </span>
        </h2>

        {/* 3-Column Deliverables Card Container — exact Graphical UI reference */}
        <div className="graphical-deliverables-grid rounded-2xl sm:rounded-3xl border border-black/8 bg-white shadow-xs divide-y md:divide-y-0 md:divide-x divide-black/8 text-left">
          {/* Deliverable 1: Your Writing Style — magenta (voice / hearts ribbon) */}
          <article className="group p-6 sm:p-8 flex flex-col justify-between transition-colors duration-300 hover:bg-[#FDF2F8]">
            <div>
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FCE7F3] transition-transform duration-300 motion-safe:group-hover:scale-105">
                <Sliders className="w-6 h-6 text-[#BE185D]" strokeWidth={1.8} />
              </div>
              <h3 className="text-xl font-semibold text-[#171717] tracking-tight mb-2.5">
                Your Writing Style
              </h3>
              <p className="text-sm leading-relaxed text-[#737373]">
                Save your preferred tone and phrases so every draft sounds like you wrote it yourself.
              </p>
            </div>
          </article>

          {/* Deliverable 2: Ready-to-Share Posts — emerald (ribbon origin / go) */}
          <article className="group p-6 sm:p-8 flex flex-col justify-between transition-colors duration-300 hover:bg-[#F0FDF4]">
            <div>
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCFCE7] transition-transform duration-300 motion-safe:group-hover:scale-105">
                <Code2 className="w-6 h-6 text-[#15803D]" strokeWidth={1.8} />
              </div>
              <h3 className="text-xl font-semibold text-[#171717] tracking-tight mb-2.5">
                Ready-to-Share Posts
              </h3>
              <p className="text-sm leading-relaxed text-[#737373]">
                Posts formatted for LinkedIn, matching how people actually read in the feed—with X and Instagram support coming soon.
              </p>
            </div>
          </article>

          {/* Deliverable 3: Helpful Guides & Tips — amber (selection / highlight) */}
          <article className="group p-6 sm:p-8 flex flex-col justify-between transition-colors duration-300 hover:bg-[#FFFBEB]">
            <div>
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FEF3C7] transition-transform duration-300 motion-safe:group-hover:scale-105">
                <Bot className="w-6 h-6 text-[#B45309]" strokeWidth={1.8} />
              </div>
              <h3 className="text-xl font-semibold text-[#171717] tracking-tight mb-2.5">
                Helpful Guides &amp; Tips
              </h3>
              <p className="text-sm leading-relaxed text-[#737373]">
                Practical guidelines that help you turn daily work and lessons into posts people enjoy reading.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
