"use client";

import { AlertCircle, CheckCircle2, Layers } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function ProblemSection() {
  const manualProblems = [
    { title: "Scattered Ideas", text: "Saved bookmarks, notes, and links sitting in unread tabs.", icon: "🔖" },
    { title: "Generic AI Copy", text: "Pasting ideas into ChatGPT and getting bland, hollow text.", icon: "🤖" },
    { title: "Manual Rewriting", text: "Rewriting the same idea 3 times for LinkedIn, X, and Instagram.", icon: "✍️" },
    { title: "Inconsistent Cadence", text: "Missing posting schedules because manual management takes hours.", icon: "📅" },
  ];

  const sociqBenefits = [
    { step: "01", title: "Automatic Idea Discovery", desc: "Finds relevant topics in your industry 24/7." },
    { step: "02", title: "Authentic Persona Voice", desc: "Transforms ideas into posts matching your exact style." },
    { step: "03", title: "Omnichannel Adaptation", desc: "Formats native posts for LinkedIn, X, and Instagram." },
    { step: "04", title: "Automated & Assisted Publishing", desc: "Schedules and publishes at peak audience engagement times." },
  ];

  return (
    <section
      id="problem"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-transparent dark:bg-[#0A0C11] border-t border-b border-[#8A2E5E]/15 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-12 sm:gap-16">
        {/* Section Header */}
        <div className="max-w-3xl flex flex-col gap-3">
          <BlurFade delay={0.05}>
            <span className="font-accent text-sm font-semibold tracking-wider text-[#8A2E5E] dark:text-[#FFC24B]">
              Why SOCIQ
            </span>
          </BlurFade>

          <SplitTextReveal
            as="h2"
            lines={[
              { text: "MANUAL CLUTTER VS.", font: "display", className: "font-black uppercase tracking-tight leading-[0.96]" },
              { text: "ONE AI PERSONA.", font: "display", className: "font-black uppercase tracking-tight leading-[0.96]" },
            ]}
            className="text-3xl sm:text-5xl lg:text-6xl font-display font-black text-[#2B0F20] dark:text-white tracking-tight uppercase leading-[0.96]"
          />

          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-[#522541] dark:text-slate-300 leading-relaxed">
              Stop juggling notes, ChatGPT prompts, and spreadsheets. SOCIQ replaces manual social media clutter with a single AI persona that works for you continuously.
            </p>
          </BlurFade>
        </div>

        {/* Side by Side Visual Comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
          {/* Left: Manual Effort */}
          <BlurFade delay={0.25} yOffset={15} className="lg:col-span-6 h-full">
            <div className="h-full p-6 sm:p-8 rounded-3xl bg-[#F9EED4]/60 dark:bg-white/[0.02] border border-dashed border-[#8A2E5E]/25 dark:border-white/10 flex flex-col justify-between gap-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#6E3855] dark:text-slate-400 uppercase tracking-wider">
                  <AlertCircle className="w-4 h-4 text-[#F4664D]" />
                  <span>The Manual Way</span>
                </div>
                <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[#F4664D]/15 text-[#8A2E5E] dark:text-rose-400 font-bold">
                  Time-Consuming
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {manualProblems.map((item) => (
                  <div
                    key={item.title}
                    className="p-3.5 rounded-2xl bg-[#FFFDF7] dark:bg-white/[0.03] border border-[#8A2E5E]/10 dark:border-white/5 flex items-center gap-3.5"
                  >
                    <span className="text-xl select-none">{item.icon}</span>
                    <div className="flex flex-col">
                      <h3 className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white uppercase tracking-wider">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#6E3855] dark:text-slate-400">
                        {item.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-[#8A2E5E]/10 dark:border-white/5 flex items-center justify-between text-xs font-mono text-[#6E3855]">
                <span>Result: Exhausting &amp; Inconsistent</span>
                <span className="text-[#F4664D] dark:text-rose-400 font-bold">Hours Wasted</span>
              </div>
            </div>
          </BlurFade>

          {/* Right: SOCIQ Way */}
          <BlurFade delay={0.35} yOffset={15} className="lg:col-span-6 h-full">
            <div className="h-full p-6 sm:p-8 rounded-3xl bg-[#FFFDF7] dark:bg-[#10141F] border border-[#8A2E5E]/20 dark:border-white/12 shadow-xl shadow-[#8A2E5E]/5 dark:shadow-black/50 flex flex-col justify-between gap-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#8A2E5E] dark:text-[#FFC24B] uppercase tracking-wider">
                  <Layers className="w-4 h-4 text-[#F4664D]" />
                  <span>The SOCIQ Way</span>
                </div>
                <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[#FFC24B]/20 text-[#2B0F20] dark:text-emerald-400 font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F4664D]" />
                  <span>Autonomous Engine</span>
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {sociqBenefits.map((item) => (
                  <div
                    key={item.step}
                    className="p-3.5 rounded-2xl bg-[#FFF6DE]/90 dark:bg-white/5 border border-[#8A2E5E]/15 dark:border-white/8 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-bold text-[#8A2E5E] dark:text-[#FFC24B]">
                        {item.step}
                      </span>
                      <div>
                        <h3 className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white uppercase tracking-wider">
                          {item.title}
                        </h3>
                        <p className="text-xs text-[#6E3855] dark:text-slate-400">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-[#8A2E5E] dark:text-emerald-400 flex-shrink-0" />
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-[#8A2E5E]/10 dark:border-white/10 flex items-center justify-between text-xs font-mono text-[#6E3855]">
                <span>Result: Consistent &amp; Hands-Free</span>
                <span className="text-[#8A2E5E] dark:text-emerald-400 font-bold">Always Active</span>
              </div>
            </div>
          </BlurFade>
        </div>
      </div>
    </section>
  );
}
