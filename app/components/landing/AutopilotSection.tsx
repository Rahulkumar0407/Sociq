"use client";

import { Radio, ShieldCheck, Cpu, Calendar, Sparkles } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function AutopilotSection() {
  const pipelineSteps = [
    { title: "INTERESTS", subtitle: "Keywords & RSS", status: "Active" },
    { title: "DISCOVER", subtitle: "4.2k Sources Scanned", status: "9.4 Score" },
    { title: "DECIDE", subtitle: "5D Quality Filter", status: "Verified" },
    { title: "CREATE", subtitle: "Canonical Synthesis", status: "Drafted" },
    { title: "SCHEDULE", subtitle: "Peak Velocity Slot", status: "Queued" },
    { title: "PUBLISH", subtitle: "Omnichannel Sync", status: "Live" },
  ];

  return (
    <section
      id="autopilot"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-[#faf9fc] dark:bg-[#090a10] text-slate-950 dark:text-white border-b border-slate-200/80 dark:border-slate-800/80 relative overflow-hidden transition-colors duration-200"
    >
      {/* Subtle Radial Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[320px] bg-[#5B5BF7]/10 dark:bg-[#5B5BF7]/18 blur-[160px] pointer-events-none rounded-full" />

      <div className="max-w-[1280px] mx-auto flex flex-col gap-12 sm:gap-16 relative z-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="flex flex-col gap-3 max-w-2xl">
            <BlurFade delay={0.05}>
              <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
                SOCIQ AUTOPILOT
              </span>
            </BlurFade>
            <SplitTextReveal
              as="h2"
              lines={["OR DON'T START AT ALL.", "SOCIQ RUNS 24/7."]}
              className="text-4xl sm:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[0.98]"
            />
            <BlurFade delay={0.2}>
              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-normal leading-relaxed">
                Set your interests once. Sociq discovers, evaluates, creates, schedules, and publishes for you.
              </p>
            </BlurFade>
          </div>

          <BlurFade delay={0.25}>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/25 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-mono font-bold">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                <span>AUTOPILOT ENGINE ONLINE</span>
              </span>
            </div>
          </BlurFade>
        </div>

        {/* Horizontal Animated Pipeline */}
        <BlurFade delay={0.3} yOffset={20}>
          <div className="rounded-3xl bg-white/90 dark:bg-[#0e1118]/90 backdrop-blur-2xl border border-slate-200/90 dark:border-white/10 p-6 sm:p-9 shadow-xl shadow-slate-900/5 dark:shadow-2xl flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                <Sparkles className="w-4 h-4 text-[#5B5BF7] dark:text-[#818cf8]" />
                <span className="font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  Continuous Autonomous Pipeline
                </span>
              </div>
              <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                Telemetry Active
              </span>
            </div>

            {/* Pipeline Stage Nodes */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 relative">
              {pipelineSteps.map((step, idx) => (
                <div
                  key={step.title}
                  className="p-4 rounded-2xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/70 dark:border-white/8 flex flex-col justify-between gap-3 group hover:border-[#5B5BF7]/50 dark:hover:border-[#6B6BFF]/50 transition-all"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono font-bold text-slate-400 dark:text-slate-500">
                    <span>0{idx + 1}</span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">
                      {step.status}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-xs font-mono font-bold text-slate-950 dark:text-white uppercase tracking-wider mb-0.5">
                      {step.title}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                      {step.subtitle}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom Status Bar */}
            <div className="pt-4 border-t border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs font-mono text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-4 flex-wrap">
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <Cpu className="w-4 h-4 text-[#5B5BF7] dark:text-[#818cf8]" />
                  <span>Continuous 48h Scan Loop</span>
                </span>
                <span>&bull;</span>
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Next Pass in 42m</span>
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                <ShieldCheck className="w-4 h-4" />
                <span>Full Human Sign-Off / Override Available Anytime</span>
              </div>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
