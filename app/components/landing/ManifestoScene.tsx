"use client";

import React from "react";
import { ArrowRight, Clock, AlertCircle, RefreshCw, PenTool } from "lucide-react";

export default function ManifestoScene() {
  return (
    <section
      id="problem"
      className="relative border-t border-white/8 bg-[#0E070D] px-4 py-24 sm:px-6 sm:py-32 lg:px-8"
    >
      <div className="mx-auto max-w-[1100px]">
        {/* Eyebrow */}
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1 font-mono text-[11px] font-semibold text-[#D4B8C7] uppercase">
          <span>THE CREATOR'S DILEMMA</span>
        </div>

        {/* Massive Editorial Headline */}
        <h2 className="mt-6 font-sans text-3xl font-black tracking-[-0.04em] text-white sm:text-5xl lg:text-6xl lg:leading-[1.05] max-w-[20ch]">
          Showing up online shouldn't feel like another{" "}
          <span className="font-serif italic font-normal text-[#FFBD59]">
            full-time job.
          </span>
        </h2>

        {/* Narrative Contrast Spread */}
        <div className="mt-14 grid gap-10 md:grid-cols-2 border-t border-white/8 pt-10">
          {/* Left Column: The Manual Grind */}
          <div className="space-y-4">
            <h3 className="font-mono text-xs uppercase tracking-wider text-rose-400 font-bold flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              <span>THE MANUAL REALITY</span>
            </h3>
            <p className="text-sm sm:text-base text-[#D4B8C7] leading-relaxed">
              You know you should post, but scouring newsletters, repos, and feeds eats your entire morning. When you finally have an idea, turning raw thoughts into structured paragraphs stalls in drafts.
            </p>
            <p className="text-sm sm:text-base text-[#D4B8C7] leading-relaxed">
              Worse, rewriting the exact same thesis for LinkedIn, X, and Instagram drains your stamina. And because publishing requires manual pasting and juggling tabs, weeks slip by in silence.
            </p>
          </div>

          {/* Right Column: The Autonomous Engine */}
          <div className="space-y-4">
            <h3 className="font-mono text-xs uppercase tracking-wider text-emerald-400 font-bold flex items-center gap-2">
              <RefreshCw className="h-4 w-4" />
              <span>THE SOCIQ PARADIGM</span>
            </h3>
            <p className="text-sm sm:text-base text-[#F4DDBB] leading-relaxed">
              An autonomous presence engine changes the equation. SOCIQ constantly scans high-signal industry feeds while you sleep, scoring opportunities against your domain interests.
            </p>
            <p className="text-sm sm:text-base text-[#F4DDBB] leading-relaxed">
              It drafts in your authentic voice, remodels the shape for each platform, and queues it for your 1-click review. You remain in total creative control — without the 10-hour weekly grind.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
