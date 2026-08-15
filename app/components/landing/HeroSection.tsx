"use client";

import Link from "next/link";
import { ArrowRight, ArrowDown, Sparkles, Clock, CheckCircle2, Zap } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function HeroSection() {
  return (
    <section
      id="product"
      className="relative flex flex-col justify-center items-center pt-28 sm:pt-36 pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-[1280px] mx-auto w-full overflow-visible"
    >
      {/* Dynamic Atmospheric Radial Lighting */}
      <div className="absolute top-20 left-1/2 -translate-x-1/2 w-[720px] h-[380px] bg-[#5B5BF7]/12 dark:bg-[#6B6BFF]/18 blur-[140px] pointer-events-none rounded-full" />

      {/* Editorial Headline & Hero Copy */}
      <div className="text-center max-w-4xl z-10 flex flex-col items-center">
        {/* Eyebrow */}
        <BlurFade delay={0.05} yOffset={10}>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/15 text-[#5B5BF7] dark:text-[#818cf8] border border-[#5B5BF7]/20 dark:border-[#6B6BFF]/30 mb-6 text-xs font-mono font-semibold tracking-wider uppercase shadow-xs">
            <Sparkles className="w-3.5 h-3.5" />
            <span>THE AUTONOMOUS CONTENT &amp; DISTRIBUTION ENGINE</span>
          </div>
        </BlurFade>

        {/* Massive Dominant Headline */}
        <SplitTextReveal
          as="h1"
          lines={["CREATE ONCE.", "STAY RELEVANT.", "EVERYWHERE."]}
          className="text-5xl sm:text-7xl md:text-8xl lg:text-[6.25rem] font-black uppercase tracking-tight text-slate-950 dark:text-white leading-[0.92] mb-6 select-none"
          staggerDelay={0.09}
          initialDelay={0.08}
        />

        {/* Concise Supporting Copy */}
        <BlurFade delay={0.3} yOffset={12}>
          <p className="text-lg sm:text-xl md:text-2xl text-slate-900 dark:text-slate-100 font-semibold leading-snug max-w-2xl mx-auto mb-2">
            Create, adapt, schedule, and automate your social presence from one place.
          </p>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 font-normal leading-relaxed max-w-xl mx-auto mb-8">
            Sociq discovers what matters, turns ideas into platform-ready content, and keeps your publishing cadence moving.
          </p>
        </BlurFade>

        {/* Action CTAs */}
        <BlurFade delay={0.4} yOffset={14}>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 w-full sm:w-auto">
            <Link
              href="/auth/login"
              className="w-full sm:w-auto px-8 py-4 bg-[#111318] dark:bg-white text-white dark:text-[#111318] hover:bg-[#5B5BF7] dark:hover:bg-[#6B6BFF] dark:hover:text-white rounded-2xl text-sm font-bold tracking-wide transition-all duration-200 flex items-center justify-center gap-2.5 shadow-xl shadow-slate-950/10 hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>OPEN SOCIQ</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href="#how-it-works"
              className="w-full sm:w-auto px-7 py-4 bg-white/80 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 text-slate-900 dark:text-white border border-slate-200/90 dark:border-white/15 rounded-2xl text-sm font-semibold tracking-wide transition-all duration-200 flex items-center justify-center gap-2 shadow-xs backdrop-blur-md"
            >
              <span>SEE HOW IT WORKS</span>
              <ArrowDown className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            </a>
          </div>
        </BlurFade>
      </div>

      {/* Hero Visual: Single Sophisticated Glass Composition */}
      <BlurFade delay={0.5} yOffset={24} className="w-full max-w-4xl mt-12 sm:mt-16 relative z-10">
        <div className="w-full bg-white/85 dark:bg-[#121620]/80 backdrop-blur-2xl rounded-3xl shadow-[0_24px_70px_-15px_rgba(91,91,247,0.09)] dark:shadow-[0_24px_70px_-15px_rgba(0,0,0,0.65)] border border-slate-200/90 dark:border-white/15 p-6 sm:p-9 flex flex-col relative transition-all duration-300">
          {/* Header Bar */}
          <div className="flex items-center justify-between gap-2 mb-5 pb-4 border-b border-slate-200/70 dark:border-white/8">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-rose-400/90" />
              <div className="w-3 h-3 rounded-full bg-amber-400/90" />
              <div className="w-3 h-3 rounded-full bg-emerald-400/90" />
              <span className="ml-3 text-xs font-mono font-bold text-slate-500 dark:text-slate-400 tracking-wider uppercase">
                SOCIQ STUDIO &bull; CANONICAL WORKFLOW
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/20 text-[#5B5BF7] dark:text-[#818cf8] text-xs font-mono font-bold">
                <Zap className="w-3.5 h-3.5" />
                <span>AI Ready</span>
              </span>
            </div>
          </div>

          {/* Workflow Canvas */}
          <div className="flex flex-col gap-4">
            {/* Step 1: Topic Discovery */}
            <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
              <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-white/5 font-semibold text-slate-800 dark:text-slate-200">
                Topic: &ldquo;AI agents are changing how software gets built.&rdquo;
              </span>
              <span>&bull;</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">Relevance Score: 9.4/10</span>
            </div>

            {/* Step 2: Canonical Idea */}
            <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 dark:bg-[#161a26]/90 border border-slate-200/80 dark:border-white/8">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#5B5BF7] dark:text-[#818cf8] font-bold block mb-1">
                Canonical Idea
              </span>
              <h3 className="text-lg sm:text-xl font-bold text-slate-950 dark:text-white tracking-tight leading-snug">
                Autonomous agents are moving from experimental novelties to core infrastructure, transforming how teams design, test, and ship applications.
              </h3>
            </div>

            {/* Step 3: Adapted Platform Variants Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {/* LinkedIn Variant */}
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#181d2c] border border-slate-200/80 dark:border-white/8 flex flex-col justify-between gap-2 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded bg-[#0A66C2] text-white flex items-center justify-center text-[10px] font-bold font-mono">in</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">LinkedIn Variant</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">Long-form</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
                  Deep dive into agent workflows &amp; developer productivity metrics...
                </p>
                <div className="flex items-center gap-1 text-[10px] font-mono text-[#5B5BF7] dark:text-[#818cf8] font-semibold">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>Ready</span>
                </div>
              </div>

              {/* X Variant */}
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#181d2c] border border-slate-200/80 dark:border-white/8 flex flex-col justify-between gap-2 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded-full bg-slate-950 dark:bg-white text-white dark:text-black flex items-center justify-center text-[10px] font-bold font-mono">&times;</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">X Thread</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">4 Tweets</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
                  AI agents aren&apos;t just writing code. They&apos;re restructuring architecture 👇
                </p>
                <div className="flex items-center gap-1 text-[10px] font-mono text-[#5B5BF7] dark:text-[#818cf8] font-semibold">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>Ready</span>
                </div>
              </div>

              {/* Instagram Variant */}
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#181d2c] border border-slate-200/80 dark:border-white/8 flex flex-col justify-between gap-2 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded bg-gradient-to-tr from-amber-500 to-purple-600 text-white flex items-center justify-center text-[10px] font-bold font-mono">ig</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">Instagram</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">Carousel</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
                  Visual slides: The 3 phases of autonomous software delivery...
                </p>
                <div className="flex items-center gap-1 text-[10px] font-mono text-[#5B5BF7] dark:text-[#818cf8] font-semibold">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>Ready</span>
                </div>
              </div>
            </div>

            {/* Step 4: Scheduled Publishing Timestamp */}
            <div className="flex items-center justify-between gap-4 pt-3.5 border-t border-slate-200/70 dark:border-white/8 mt-1 text-xs font-mono text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#5B5BF7] dark:text-[#818cf8]" />
                <span>Scheduled for: <strong>Tomorrow · 09:30 AM</strong> (Peak Velocity Slot)</span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-400 font-bold text-[11px]">
                Auto-Sync Queued
              </span>
            </div>
          </div>
        </div>
      </BlurFade>
    </section>
  );
}
