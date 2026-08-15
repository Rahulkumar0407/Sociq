"use client";

import { Sparkles, Bot, ArrowRight } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function HowItWorksSection() {
  const studioSteps = ["IDEA", "CREATE", "ADAPT", "REVIEW", "SCHEDULE", "PUBLISH"];
  const autopilotSteps = ["INTERESTS", "DISCOVER", "DECIDE", "CREATE", "SCHEDULE", "PUBLISH"];

  return (
    <section
      id="how-it-works"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-[#faf9f6] dark:bg-[#0B0D12] border-b border-slate-200/80 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-12 sm:gap-16">
        {/* Section Header */}
        <div className="flex flex-col gap-3 max-w-2xl">
          <BlurFade delay={0.05}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              HOW SOCIQ WORKS
            </span>
          </BlurFade>
          <SplitTextReveal
            as="h2"
            lines={["FROM IDEA", "TO EVERYWHERE."]}
            className="text-4xl sm:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[0.98]"
          />
          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-normal leading-relaxed">
              Sociq runs two unified creation modes: manual studio orchestration and 24/7 autonomous distribution.
            </p>
          </BlurFade>
        </div>

        {/* Two Visual Flow Tracks */}
        <div className="flex flex-col gap-8">
          {/* Track 1: Studio Workflow */}
          <BlurFade delay={0.3} yOffset={20}>
            <div className="bg-white/90 dark:bg-[#121620]/90 backdrop-blur-xl rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-white/10 shadow-sm flex flex-col gap-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/20 text-[#5B5BF7] dark:text-[#818cf8] flex items-center justify-center text-sm font-bold">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white">SOCIQ STUDIO</h3>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">Direct Creator Co-Pilot Flow</span>
                  </div>
                </div>
                <span className="hidden sm:inline-block text-xs font-mono font-semibold px-3 py-1 rounded-full bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300">
                  Manual Precision
                </span>
              </div>

              {/* Connected Track */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
                {studioSteps.map((step, idx) => (
                  <div
                    key={step}
                    className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/8 flex flex-col justify-between gap-2 group hover:border-[#5B5BF7]/50 transition-all"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold text-slate-400 dark:text-slate-500">
                      <span>0{idx + 1}</span>
                      {idx < studioSteps.length - 1 ? (
                        <ArrowRight className="w-3 h-3 text-slate-400 group-hover:text-[#5B5BF7] group-hover:translate-x-0.5 transition-all" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      )}
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                      {step}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </BlurFade>

          {/* Track 2: Autopilot Workflow */}
          <BlurFade delay={0.4} yOffset={20}>
            <div className="bg-white/90 dark:bg-[#121620]/90 backdrop-blur-xl rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-white/10 shadow-sm flex flex-col gap-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-sm font-bold">
                    <Bot className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white">SOCIQ AUTOPILOT</h3>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">24/7 Autonomous Discovery &amp; Scheduling</span>
                  </div>
                </div>
                <span className="hidden sm:inline-block text-xs font-mono font-semibold px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                  Continuous Loop
                </span>
              </div>

              {/* Connected Track */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
                {autopilotSteps.map((step, idx) => (
                  <div
                    key={step}
                    className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/8 flex flex-col justify-between gap-2 group hover:border-emerald-500/50 transition-all"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold text-slate-400 dark:text-slate-500">
                      <span>0{idx + 1}</span>
                      {idx < autopilotSteps.length - 1 ? (
                        <ArrowRight className="w-3 h-3 text-slate-400 group-hover:text-emerald-500 group-hover:translate-x-0.5 transition-all" />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      )}
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                      {step}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </BlurFade>
        </div>
      </div>
    </section>
  );
}
