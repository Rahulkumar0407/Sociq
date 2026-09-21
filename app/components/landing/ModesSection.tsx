"use client";

import { useState } from "react";
import { Bot, ShieldCheck, CheckCircle2, ArrowRight } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function ModesSection() {
  const [activeMode, setActiveMode] = useState<"autonomous" | "assisted">("autonomous");

  const autonomousSteps = [
    { num: "01", step: "DISCOVER", desc: "Monitors news and industry feeds 24/7" },
    { num: "02", step: "CREATE", desc: "Generates native posts matching your persona" },
    { num: "03", step: "SCHEDULE", desc: "Targets peak audience velocity time slots" },
    { num: "04", step: "PUBLISH", desc: "Delivers posts directly to your connected channels" },
  ];

  const assistedSteps = [
    { num: "01", step: "PREPARE", desc: "SOCIQ drafts posts based on trending topics" },
    { num: "02", step: "NOTIFY", desc: "Alerts you in your dashboard when posts are ready" },
    { num: "03", step: "REVIEW", desc: "You inspect and edit in the publication drawer" },
    { num: "04", step: "1-CLICK LAUNCH", desc: "Copies text and opens official platform composer" },
  ];

  return (
    <section
      id="modes"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-transparent dark:bg-[#090B10] text-[#2B0F20] dark:text-white border-b border-[#8A2E5E]/15 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-12 sm:gap-16">
        {/* Section Header */}
        <div className="max-w-3xl flex flex-col gap-3">
          <BlurFade delay={0.05}>
            <span className="font-accent text-sm font-semibold tracking-wider text-[#8A2E5E] dark:text-[#FFC24B]">
              Two Operating Modes
            </span>
          </BlurFade>

          <SplitTextReveal
            as="h2"
            lines={[
              { text: "AUTONOMOUS MODE OR", font: "display", className: "font-black uppercase tracking-tight leading-[0.96]" },
              { text: "ASSISTED CONTROL.", font: "display", className: "font-black uppercase tracking-tight leading-[0.96]" },
            ]}
            className="text-3xl sm:text-5xl lg:text-6xl font-display font-black text-[#2B0F20] dark:text-white tracking-tight uppercase leading-[0.96]"
          />

          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-[#522541] dark:text-slate-300 leading-relaxed">
              Choose hands-free publishing velocity or complete human review. Switch anytime with a single click.
            </p>
          </BlurFade>
        </div>

        {/* Mode Switcher Pill */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2 rounded-2xl bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/15 dark:border-white/8 self-start w-full max-w-lg shadow-sm">
          <button
            onClick={() => setActiveMode("autonomous")}
            className={`px-5 py-3 rounded-xl text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A2E5E]/50 ${
              activeMode === "autonomous"
                ? "bg-[#8A2E5E] dark:bg-[#151926] text-white dark:text-emerald-400 shadow-sm border border-[#8A2E5E]"
                : "text-[#6E3855] dark:text-slate-400 hover:text-[#2B0F20] dark:hover:text-white"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#FFC24B] animate-pulse" />
            <Bot className="w-4 h-4 text-[#FFC24B]" />
            <span>Autonomous Mode</span>
          </button>

          <button
            onClick={() => setActiveMode("assisted")}
            className={`px-5 py-3 rounded-xl text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer flex-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFC24B]/50 ${
              activeMode === "assisted"
                ? "bg-[#FFC24B] dark:bg-[#151926] text-[#2B0F20] dark:text-amber-400 shadow-sm border border-[#FFC24B]/40"
                : "text-[#6E3855] dark:text-slate-400 hover:text-[#2B0F20] dark:hover:text-white"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#F4664D]" />
            <ShieldCheck className="w-4 h-4 text-[#2B0F20]" />
            <span>Assisted Mode</span>
          </button>
        </div>

        {/* Active Mode Presentation */}
        <BlurFade delay={0.3} yOffset={15} className="w-full">
          <div
            className={`p-6 sm:p-9 rounded-3xl border transition-all duration-300 flex flex-col justify-between gap-8 bg-[#FFFDF7] dark:bg-[#0E1513] ${
              activeMode === "autonomous"
                ? "border-[#8A2E5E]/30 shadow-xl shadow-[#8A2E5E]/5"
                : "border-[#FFC24B]/40 shadow-xl shadow-[#FFC24B]/5"
            }`}
          >
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#8A2E5E]/10 dark:border-white/10">
              <div className="flex flex-col gap-1">
                <span
                  className={`text-xs font-mono font-bold uppercase tracking-wider ${
                    activeMode === "autonomous" ? "text-[#8A2E5E] dark:text-emerald-400" : "text-[#F4664D] dark:text-amber-400"
                  }`}
                >
                  {activeMode === "autonomous"
                    ? "Continuous Autonomous Publishing"
                    : "Human-in-the-Loop Review"}
                </span>
                <h3 className="text-xl sm:text-2xl font-black text-[#2B0F20] dark:text-white tracking-tight">
                  {activeMode === "autonomous"
                    ? "SOCIQ discovers, creates, schedules, and publishes automatically."
                    : "SOCIQ prepares everything. You inspect and publish with 1 click."}
                </h3>
              </div>

              <span
                className={`px-3.5 py-1.5 rounded-full text-xs font-mono font-bold self-start sm:self-auto ${
                  activeMode === "autonomous"
                    ? "bg-[#8A2E5E]/15 text-[#8A2E5E] dark:text-emerald-400 border border-[#8A2E5E]/30"
                    : "bg-[#FFC24B]/25 text-[#2B0F20] dark:text-amber-400 border border-[#FFC24B]/40"
                }`}
              >
                {activeMode === "autonomous" ? "Hands-Free Mode" : "Manual Approval"}
              </span>
            </div>

            {/* 4 Steps */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {(activeMode === "autonomous" ? autonomousSteps : assistedSteps).map((step, idx) => (
                <div
                  key={step.step}
                  className="p-4 rounded-2xl bg-[#FFF6DE]/90 dark:bg-white/5 border border-[#8A2E5E]/15 dark:border-white/8 flex flex-col justify-between gap-3 shadow-2xs"
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#8A2E5E] font-bold">{step.num}</span>
                    {idx < 3 ? (
                      <ArrowRight className="w-3.5 h-3.5 text-[#6E3855]" />
                    ) : (
                      <CheckCircle2
                        className={`w-4 h-4 ${
                          activeMode === "autonomous" ? "text-[#8A2E5E]" : "text-[#F4664D]"
                        }`}
                      />
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white uppercase tracking-wider mb-1">
                      {step.step}
                    </h4>
                    <p className="text-xs text-[#522541] dark:text-slate-400 font-sans leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Footer Note */}
            <div className="pt-4 border-t border-[#8A2E5E]/10 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs font-mono text-[#6E3855]">
              <span>
                {activeMode === "autonomous"
                  ? "Continuous social presence without daily manual effort."
                  : "Complete human control with zero unauthorized posts."}
              </span>
              <strong className="text-[#2B0F20] dark:text-white">
                {activeMode === "autonomous" ? "100% Cadence" : "Human Approved"}
              </strong>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
