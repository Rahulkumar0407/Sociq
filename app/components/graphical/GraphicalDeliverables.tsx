"use client";

import React from "react";
import { Sliders, Code2, Bot } from "lucide-react";

export default function GraphicalDeliverables() {
  return (
    <section className="relative px-4 sm:px-8 py-16 sm:py-24 text-center overflow-hidden">
      <div className="max-w-[960px] mx-auto">
        {/* Section Heading */}
        <h2 className="graphical-heading text-center text-[#171717] font-medium mb-12 sm:mb-16">
          Your ideas. Your voice. Ready for LinkedIn.
        </h2>

        {/* 3-Column Deliverables Card Container — exact Graphical UI reference */}
        <div className="graphical-deliverables-grid rounded-2xl sm:rounded-3xl border border-black/8 bg-white shadow-xs divide-y md:divide-y-0 md:divide-x divide-black/8 text-left">
          {/* Deliverable 1: Your Writing Style */}
          <article className="p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="mb-5 text-[#171717]">
                <Sliders className="w-8 h-8" strokeWidth={1.6} />
              </div>
              <h3 className="text-xl font-semibold text-[#171717] tracking-tight mb-2.5">
                Your Writing Style
              </h3>
              <p className="text-sm leading-relaxed text-[#737373]">
                Save your preferred tone and phrases so every draft sounds like you wrote it yourself.
              </p>
            </div>
          </article>

          {/* Deliverable 2: Ready-to-Share Posts */}
          <article className="p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="mb-5 text-[#171717]">
                <Code2 className="w-8 h-8" strokeWidth={1.6} />
              </div>
              <h3 className="text-xl font-semibold text-[#171717] tracking-tight mb-2.5">
                Ready-to-Share Posts
              </h3>
              <p className="text-sm leading-relaxed text-[#737373]">
                Posts formatted for LinkedIn, matching how people actually read in the feed—with X and Instagram support coming soon.
              </p>
            </div>
          </article>

          {/* Deliverable 3: Helpful Guides & Tips */}
          <article className="p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="mb-5 text-[#171717]">
                <Bot className="w-8 h-8" strokeWidth={1.6} />
              </div>
              <h3 className="text-xl font-semibold text-[#171717] tracking-tight mb-2.5">
                Helpful Guides & Tips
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
