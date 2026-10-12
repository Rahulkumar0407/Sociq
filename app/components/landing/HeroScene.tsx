"use client";

import React from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, Sparkles, Zap, Check, GitBranch, ArrowUpRight } from "lucide-react";

export default function HeroScene() {
  return (
    <section
      id="hero"
      className="relative min-h-[92vh] overflow-hidden px-4 pt-32 pb-20 sm:px-6 sm:pt-36 sm:pb-28 lg:px-8 lg:pt-40 lg:pb-32"
    >
      <div className="mx-auto max-w-[1200px]">
        {/* Top Eyebrow Presence Chip */}
        <div className="flex flex-col items-center text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-4 py-1.5 backdrop-blur-md">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FFBD59] opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#FFBD59]" />
            </span>
            <span className="font-mono text-[11px] font-semibold tracking-wider text-[#FFBD59] uppercase">
              SIGNAL INTELLIGENCE ENGINE · ARCHITECTURE HARNESS
            </span>
          </div>

          {/* Commanding Editorial Headline */}
          <h1 className="mt-7 font-sans text-4xl font-black tracking-[-0.04em] text-white sm:text-6xl md:text-7xl lg:text-[80px] lg:leading-[0.98] max-w-[16ch]">
            Never wonder <br />
            <span className="font-serif italic font-normal tracking-tight text-[#FFBD59]">
              what to post
            </span>{" "}
            next.
          </h1>

          {/* High-Contrast Editorial Subtitle */}
          <p className="mt-6 max-w-[48ch] text-base leading-relaxed text-[#F4DDBB] sm:text-lg lg:text-xl">
            SOCIQ finds the conversations worth joining, researches the story,
            and turns it into content that sounds like you.
          </p>

          {/* Dual CTAs */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5 sm:gap-4">
            <Link
              href="/auth/login"
              className="group inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#FFBD59] to-[#F4664D] px-6 py-3.5 text-sm font-bold text-[#140B12] shadow-lg shadow-[#FFBD59]/20 transition-all duration-200 hover:shadow-xl hover:shadow-[#FFBD59]/30 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFBD59]/30"
            >
              <span>Start creating</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>

            <a
              href="#sieve"
              className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-5 py-3.5 text-sm font-semibold text-white/90 backdrop-blur-md transition-colors duration-200 hover:bg-white/10 hover:border-white/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/20"
            >
              <span>Explore the Sieve</span>
              <ArrowDown className="h-4 w-4 text-white/60" />
            </a>
          </div>

          <p className="mt-4 text-xs font-mono text-[#D4B8C7] tracking-wide">
            Ideas become insight. Insight becomes presence.
          </p>
        </div>

        {/* Staged Focal Product Composition */}
        <div className="relative mt-14 sm:mt-16 mx-auto max-w-[960px]">
          {/* Subtle Ambient Radial Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 rounded-3xl bg-gradient-to-tr from-[#FFBD59]/20 via-[#F4664D]/15 to-[#8A2E5E]/20 blur-3xl opacity-50"
          />

          {/* Elevated Slate Console */}
          <div className="relative rounded-2xl border border-white/12 bg-[#1E121B]/95 p-5 sm:p-7 shadow-[0_30px_80px_-20px_rgba(20,11,18,0.95)] backdrop-blur-xl">
            {/* Console Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFBD59]/15 text-[#FFBD59]">
                  <Zap className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#D4B8C7]">
                    SIGNAL INTELLIGENCE · CYCLE 024
                  </p>
                  <p className="text-xs font-bold text-white">
                    Discovered: 48 Signals → Evaluated: 20 → Accepted: 1
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                RESONANCE SCORE 94/100
              </div>
            </div>

            {/* Candidate Showcase */}
            <div className="mt-5 grid gap-5 md:grid-cols-[1.1fr_0.9fr] items-center">
              {/* Left Column: Discovered Signal */}
              <div className="rounded-xl border border-white/8 bg-black/40 p-4">
                <div className="flex items-center justify-between text-[11px] text-[#D4B8C7] font-mono">
                  <span className="flex items-center gap-1 text-[#FFBD59]">
                    <GitBranch className="h-3 w-3" />
                    HACKER NEWS & GITHUB
                  </span>
                  <span>INGESTED 14m AGO</span>
                </div>

                <h2 className="mt-2 text-sm sm:text-base font-bold text-white leading-snug">
                  Why End-to-End Task Verification Beats Simple Code Autocomplete
                </h2>

                <p className="mt-2 text-xs text-[#F4DDBB] leading-relaxed">
                  Engineering discussions shifted sharply toward evaluation harnesses. Models don't need more tokens; they need verification gates.
                </p>

                <div className="mt-3.5 pt-3 border-t border-white/6 flex items-center justify-between text-[11px] font-mono text-[#D4B8C7]">
                  <span>Grounding: 3 benchmarks verified</span>
                  <span className="text-emerald-400">Threshold cleared</span>
                </div>
              </div>

              {/* Right Column: Multi-Channel Ready State */}
              <div className="rounded-xl border border-white/8 bg-white/[0.03] p-4 font-mono text-xs space-y-2.5">
                <div className="flex items-center justify-between text-[#D4B8C7]">
                  <span>CHANNEL ADAPTATIONS</span>
                  <span className="text-emerald-400">3 FORMATS READY</span>
                </div>

                <div className="rounded-lg border border-white/6 bg-black/30 p-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-sky-400" />
                    <span className="font-semibold text-white">LinkedIn</span>
                  </div>
                  <span className="text-[#D4B8C7] text-[11px]">382 / 3,000 chars · Direct</span>
                </div>

                <div className="rounded-lg border border-white/6 bg-black/30 p-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-white" />
                    <span className="font-semibold text-white">X (Twitter)</span>
                  </div>
                  <span className="text-[#D4B8C7] text-[11px]">244 / 280 chars · Direct</span>
                </div>

                <div className="rounded-lg border border-white/6 bg-black/30 p-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-pink-400" />
                    <span className="font-semibold text-white">Instagram</span>
                  </div>
                  <span className="text-[#D4B8C7] text-[11px]">312 / 2,200 chars · Assisted</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
