"use client";

import Link from "next/link";
import { ArrowRight, Sparkles, ShieldCheck, Zap, HeartHandshake } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function FinalCtaSection() {
  return (
    <section
      id="pricing"
      className="py-24 sm:py-32 px-4 sm:px-6 lg:px-8 bg-white dark:bg-[#090a10] text-slate-950 dark:text-white relative overflow-hidden border-t border-slate-200/80 dark:border-slate-800 transition-colors duration-200"
    >
      {/* Dynamic Atmospheric Lighting */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[350px] bg-[#5B5BF7]/12 dark:bg-[#5B5BF7]/22 blur-[170px] pointer-events-none rounded-full" />

      <div className="max-w-[1280px] mx-auto text-center flex flex-col items-center gap-7 relative z-10">
        {/* Eyebrow */}
        <BlurFade delay={0.05}>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#5B5BF7]/10 dark:bg-white/10 border border-[#5B5BF7]/20 dark:border-white/20 text-[#5B5BF7] dark:text-[#818cf8] text-xs font-mono font-semibold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>START YOUR AUTONOMOUS PRESENCE TODAY</span>
          </div>
        </BlurFade>

        {/* Headline */}
        <SplitTextReveal
          as="h2"
          lines={["CREATE ONCE.", "STAY RELEVANT.", "EVERYWHERE."]}
          className="text-4xl sm:text-6xl md:text-7xl font-black uppercase tracking-tight text-slate-950 dark:text-white leading-[0.96]"
        />

        {/* Supporting Copy */}
        <BlurFade delay={0.25}>
          <p className="text-base sm:text-xl text-slate-600 dark:text-slate-300 font-normal leading-relaxed max-w-lg mx-auto">
            Let Sociq handle the repetition. Turn your ideas into a consistent, multi-platform presence.
          </p>
        </BlurFade>

        {/* Action Buttons */}
        <BlurFade delay={0.35}>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2 w-full sm:w-auto">
            <Link
              href="/auth/login"
              className="group w-full sm:w-auto px-9 py-4 bg-[#111318] dark:bg-white text-white dark:text-[#111318] hover:bg-[#5B5BF7] dark:hover:bg-[#6B6BFF] dark:hover:text-white rounded-2xl text-sm font-bold tracking-wide transition-all duration-200 flex items-center justify-center gap-2.5 shadow-xl hover:scale-[1.02] active:scale-[0.98]"
            >
              <span>OPEN SOCIQ</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>

            <a
              href="#autopilot"
              className="w-full sm:w-auto px-8 py-4 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-900 dark:text-white border border-slate-200 dark:border-white/15 rounded-2xl text-sm font-semibold tracking-wide transition-all duration-200 flex items-center justify-center gap-2"
            >
              <span>EXPLORE AUTOPILOT</span>
            </a>
          </div>
        </BlurFade>

        {/* Guarantee Badges */}
        <BlurFade delay={0.45}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-10 border-t border-slate-200/80 dark:border-white/10 max-w-2xl w-full text-xs font-mono text-slate-600 dark:text-slate-400">
            <div className="flex items-center justify-center gap-2">
              <Zap className="w-4 h-4 text-[#5B5BF7] dark:text-[#818cf8]" />
              <span>Instant 2-Minute Setup</span>
            </div>

            <div className="flex items-center justify-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>100% Brand Guardrails</span>
            </div>

            <div className="flex items-center justify-center gap-2">
              <HeartHandshake className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>No Credit Card Required</span>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
