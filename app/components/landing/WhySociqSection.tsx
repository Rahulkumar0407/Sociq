"use client";

import {
  Compass,
  Layers,
  Cpu,
  Share2,
  Calendar,
  ShieldCheck,
  ArrowDown,
} from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function WhySociqSection() {
  return (
    <section
      id="why-sociq"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-[#F7F8FA] dark:bg-[#090A0D] text-slate-950 dark:text-white border-b border-slate-200/80 dark:border-white/10 transition-colors duration-300"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-12 sm:gap-16">
        {/* Section Header */}
        <div className="flex flex-col gap-3 max-w-2xl">
          <BlurFade delay={0.05} yOffset={15}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              ONE SYSTEM. EVERY CHANNEL.
            </span>
          </BlurFade>
          <SplitTextReveal
            as="h2"
            lines={["THE ENGINE BEHIND", "YOUR SOCIAL PRESENCE."]}
            className="text-4xl sm:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[0.98]"
          />
          <BlurFade delay={0.2} yOffset={15}>
            <p className="text-base sm:text-lg text-[#667085] dark:text-slate-400 font-normal leading-relaxed">
              SOCIQ discovers what matters, turns it into content, adapts it for every platform, and keeps your publishing pipeline moving.
            </p>
          </BlurFade>
        </div>

        {/* Asymmetric 3-Column Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* ========================================================================= */}
          {/* COLUMN 1 (Left 4 cols): Two Stacked Cards (Discovery + Create Once)       */}
          {/* ========================================================================= */}
          <div className="lg:col-span-4 flex flex-col gap-5">
            {/* CARD 1 — DISCOVERY */}
            <BlurFade delay={0.15} yOffset={20} className="h-full">
              <div className="h-full p-6 sm:p-7 rounded-3xl bg-white/85 dark:bg-white/[0.025] backdrop-blur-xl border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between gap-6 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 hover:-translate-y-1 transition-all duration-300 group shadow-xs">
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 rounded-2xl bg-slate-100/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/8 text-[#5B5BF7] dark:text-[#818cf8] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Compass className="w-5 h-5" />
                    </span>
                    <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/15 text-[#5B5BF7] dark:text-[#818cf8] font-bold">
                      Real-time
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold text-slate-950 dark:text-white tracking-tight mb-1.5">
                      Discovery
                    </h3>
                    <p className="text-xs sm:text-sm text-[#667085] dark:text-slate-400 leading-relaxed">
                      Find relevant conversations, trends, and ideas worth turning into content.
                    </p>
                  </div>
                </div>

                {/* Miniature Signals Visual */}
                <div className="flex flex-col gap-2 p-3 rounded-2xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5 font-mono text-[11px]">
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <span className="truncate pr-2">&bull; AI Architecture Shifts</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold flex-shrink-0">9.6 Score</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span className="truncate pr-2">&bull; Developer Latency Trends</span>
                    <span className="text-sky-600 dark:text-sky-400 font-bold flex-shrink-0">8.9 Score</span>
                  </div>
                </div>
              </div>
            </BlurFade>

            {/* CARD 2 — CREATE ONCE */}
            <BlurFade delay={0.25} yOffset={20} className="h-full">
              <div className="h-full p-6 sm:p-7 rounded-3xl bg-white/85 dark:bg-white/[0.025] backdrop-blur-xl border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between gap-6 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 hover:-translate-y-1 transition-all duration-300 group shadow-xs">
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 rounded-2xl bg-slate-100/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/8 text-[#5B5BF7] dark:text-[#818cf8] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Layers className="w-5 h-5" />
                    </span>
                    <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
                      Master Core
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold text-slate-950 dark:text-white tracking-tight mb-1.5">
                      Create Once
                    </h3>
                    <p className="text-xs sm:text-sm text-[#667085] dark:text-slate-400 leading-relaxed">
                      Build one canonical idea inside SOCIQ Studio and use it as the source for everything that follows.
                    </p>
                  </div>
                </div>

                {/* Miniature Studio Canonical Card Visual */}
                <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#5B5BF7] dark:text-[#818cf8] font-bold">
                    <span>SOCIQ STUDIO</span>
                    <span className="text-emerald-600 dark:text-emerald-400">AI READY</span>
                  </div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    &ldquo;AI agents are changing how software gets built.&rdquo;
                  </p>
                </div>
              </div>
            </BlurFade>
          </div>

          {/* ========================================================================= */}
          {/* COLUMN 2 (Center 4 cols): Large Vertically Dominant Card (AUTOPILOT)       */}
          {/* ========================================================================= */}
          <BlurFade delay={0.2} yOffset={25} className="lg:col-span-4 h-full">
            <div className="h-full p-7 sm:p-8 rounded-3xl bg-white/90 dark:bg-white/[0.035] backdrop-blur-2xl border border-slate-200/90 dark:border-white/[0.1] flex flex-col justify-between gap-8 hover:border-[#5B5BF7]/50 dark:hover:border-[#6B6BFF]/50 hover:-translate-y-1 transition-all duration-300 group shadow-md shadow-slate-950/5 relative overflow-hidden">
              {/* Subtle Ambient Radial Glow */}
              <div className="absolute top-0 right-0 w-64 h-64 bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/15 blur-3xl pointer-events-none rounded-full" />

              <div className="flex flex-col gap-5 relative z-10">
                <div className="flex items-center justify-between">
                  <span className="w-12 h-12 rounded-2xl bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/15 border border-[#5B5BF7]/20 dark:border-[#6B6BFF]/25 text-[#5B5BF7] dark:text-[#818cf8] flex items-center justify-center group-hover:scale-105 transition-transform">
                    <Cpu className="w-6 h-6" />
                  </span>
                  <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-mono font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Hero Engine</span>
                  </span>
                </div>

                <div>
                  <h3 className="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight mb-2">
                    Autopilot
                  </h3>
                  <p className="text-xs sm:text-sm text-[#667085] dark:text-slate-400 leading-relaxed">
                    SOCIQ continuously discovers, creates, adapts, schedules, and publishes while you focus on the bigger picture.
                  </p>
                </div>
              </div>

              {/* Central Miniature Autonomous Pipeline Visual */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/8 flex flex-col gap-3 font-mono text-xs relative z-10">
                {/* Node 1: Discovery */}
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200/50 dark:border-white/5">
                  <span className="font-bold text-slate-900 dark:text-white">DISCOVERY</span>
                  <span className="text-[11px] text-[#5B5BF7] dark:text-[#818cf8]">&bull; 12 signals found</span>
                </div>

                {/* Connecting Arrow */}
                <div className="flex justify-center -my-1 text-slate-400 dark:text-slate-600">
                  <ArrowDown className="w-3.5 h-3.5" />
                </div>

                {/* Node 2: Canonical Idea */}
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200/50 dark:border-white/5">
                  <span className="font-bold text-slate-900 dark:text-white">CANONICAL IDEA</span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400">&bull; AI Ready</span>
                </div>

                {/* Connecting Arrow */}
                <div className="flex justify-center -my-1 text-slate-400 dark:text-slate-600">
                  <ArrowDown className="w-3.5 h-3.5" />
                </div>

                {/* Node 3: Omnichannel Distribution List */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2 rounded-lg bg-white dark:bg-white/5 border border-slate-200/50 dark:border-white/5 flex flex-col gap-0.5 text-center">
                    <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300">LINKEDIN</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">&check; Scheduled</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-white/5 border border-slate-200/50 dark:border-white/5 flex flex-col gap-0.5 text-center">
                    <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300">X POST</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">&check; Scheduled</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white dark:bg-white/5 border border-slate-200/50 dark:border-white/5 flex flex-col gap-0.5 text-center">
                    <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300">INSTAGRAM</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">&check; Scheduled</span>
                  </div>
                </div>
              </div>

              {/* Status Pill */}
              <div className="flex items-center justify-between text-xs font-mono text-[#667085] dark:text-slate-400 pt-2 border-t border-slate-200/70 dark:border-white/8 relative z-10">
                <span>Autonomous Engine</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">Continuous Loop Active</span>
              </div>
            </div>
          </BlurFade>

          {/* ========================================================================= */}
          {/* COLUMN 3 (Right 4 cols): Adapt Everywhere + Split Bottom (Publish/Memory) */}
          {/* ========================================================================= */}
          <div className="lg:col-span-4 flex flex-col gap-5">
            {/* CARD 4 — ADAPT EVERYWHERE */}
            <BlurFade delay={0.3} yOffset={20} className="h-full">
              <div className="h-full p-6 sm:p-7 rounded-3xl bg-white/85 dark:bg-white/[0.025] backdrop-blur-xl border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between gap-6 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 hover:-translate-y-1 transition-all duration-300 group shadow-xs">
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="w-10 h-10 rounded-2xl bg-slate-100/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/8 text-[#5B5BF7] dark:text-[#818cf8] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Share2 className="w-5 h-5" />
                    </span>
                    <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 font-bold">
                      Omnichannel
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold text-slate-950 dark:text-white tracking-tight mb-1.5">
                      Adapt Everywhere
                    </h3>
                    <p className="text-xs sm:text-sm text-[#667085] dark:text-slate-400 leading-relaxed">
                      Turn one idea into native content for every platform without rewriting everything manually.
                    </p>
                  </div>
                </div>

                {/* Platform Preview Chips */}
                <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="p-2 rounded-xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5 flex flex-col gap-1">
                    <span className="font-bold text-[#0A66C2]">LinkedIn</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Long-form</span>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5 flex flex-col gap-1">
                    <span className="font-bold text-slate-900 dark:text-white">X Post</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Concise</span>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5 flex flex-col gap-1">
                    <span className="font-bold text-rose-500">Instagram</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Carousel</span>
                  </div>
                </div>
              </div>
            </BlurFade>

            {/* Split Bottom Row: CARD 5 (Publish) & CARD 6 (Brand Memory) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 h-full">
              {/* CARD 5 — PUBLISH */}
              <BlurFade delay={0.35} yOffset={20} className="h-full">
                <div className="h-full p-5 sm:p-6 rounded-3xl bg-white/85 dark:bg-white/[0.025] backdrop-blur-xl border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between gap-4 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 hover:-translate-y-1 transition-all duration-300 group shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="w-8 h-8 rounded-xl bg-slate-100/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/8 text-[#5B5BF7] dark:text-[#818cf8] flex items-center justify-center">
                      <Calendar className="w-4 h-4" />
                    </span>
                  </div>

                  <div>
                    <h4 className="text-base font-bold text-slate-950 dark:text-white tracking-tight mb-1">
                      Publish
                    </h4>
                    <p className="text-[11px] text-[#667085] dark:text-slate-400 leading-relaxed mb-3">
                      Schedule and distribute across your publishing pipeline.
                    </p>
                  </div>

                  {/* Schedule Timestamps */}
                  <div className="flex flex-col gap-1.5 font-mono text-[10px] text-slate-700 dark:text-slate-300 p-2 rounded-xl bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/50 dark:border-white/5">
                    <div className="flex items-center justify-between">
                      <span>09:30</span>
                      <span className="text-[#0A66C2] font-bold">LinkedIn</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>12:00</span>
                      <span className="font-bold">X Post</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>18:30</span>
                      <span className="text-rose-500 font-bold">Instagram</span>
                    </div>
                  </div>
                </div>
              </BlurFade>

              {/* CARD 6 — BRAND MEMORY */}
              <BlurFade delay={0.4} yOffset={20} className="h-full">
                <div className="h-full p-5 sm:p-6 rounded-3xl bg-white/85 dark:bg-white/[0.025] backdrop-blur-xl border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between gap-4 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 hover:-translate-y-1 transition-all duration-300 group shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="w-8 h-8 rounded-xl bg-slate-100/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/8 text-[#5B5BF7] dark:text-[#818cf8] flex items-center justify-center">
                      <ShieldCheck className="w-4 h-4" />
                    </span>
                  </div>

                  <div>
                    <h4 className="text-base font-bold text-slate-950 dark:text-white tracking-tight mb-1">
                      Brand Memory
                    </h4>
                    <p className="text-[11px] text-[#667085] dark:text-slate-400 leading-relaxed mb-3">
                      Keep your voice, positioning, and rules consistent.
                    </p>
                  </div>

                  {/* Chips */}
                  <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px] text-center">
                    <span className="p-1 rounded-lg bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/50 dark:border-white/5 text-slate-800 dark:text-slate-200 font-bold">
                      VOICE
                    </span>
                    <span className="p-1 rounded-lg bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/50 dark:border-white/5 text-slate-800 dark:text-slate-200 font-bold">
                      TOPICS
                    </span>
                    <span className="p-1 rounded-lg bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/50 dark:border-white/5 text-slate-800 dark:text-slate-200 font-bold">
                      TONE
                    </span>
                    <span className="p-1 rounded-lg bg-slate-50/90 dark:bg-white/[0.03] border border-slate-200/50 dark:border-white/5 text-slate-800 dark:text-slate-200 font-bold">
                      GUARDRAILS
                    </span>
                  </div>
                </div>
              </BlurFade>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
