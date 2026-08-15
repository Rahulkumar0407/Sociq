"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Eye, CheckCircle2, Zap, Shield } from "lucide-react";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";
import ScrollReveal from "@/app/components/ui/ScrollReveal";

export default function ControlSection() {
  const [selectedMode, setSelectedMode] = useState<"review" | "assist" | "autopilot">("assist");

  const modes = [
    {
      id: "review" as const,
      name: "REVIEW MODE",
      icon: Eye,
      tag: "Maximum Supervision",
      desc: "See everything before it goes live. Full editorial sign-off on every generated draft and scheduled slot.",
      features: [
        "Manual approval required for all posts",
        "Full draft editing before queueing",
        "Topic rejection audit log",
        "Granular timing modifications",
      ],
      idealFor: "Brands and executives with strict compliance & editorial standards",
    },
    {
      id: "assist" as const,
      name: "ASSIST MODE",
      icon: Zap,
      tag: "Balanced Leverage",
      desc: "Let Sociq handle discovery, drafting, and adaptation. You approve or adjust with a single click from the dashboard.",
      features: [
        "1-click batch publishing approval",
        "Instant multi-platform adaptation",
        "Autonomous timing suggestions",
        "Smart tone guardrails",
      ],
      idealFor: "Founders, creators, and marketers wanting high velocity with oversight",
    },
    {
      id: "autopilot" as const,
      name: "AUTOPILOT MODE",
      icon: Shield,
      tag: "Continuous Hands-Free",
      desc: "Let Sociq run continuously. It scans signals, generates native formats, and publishes within your predefined guardrails.",
      features: [
        "Continuous 24/7 background execution",
        "Automated 5D quality bar filtering",
        "Omnichannel cadence maintenance",
        "Real-time safety and brand constraints",
      ],
      idealFor: "Technical builders and teams needing relentless, consistent visibility",
    },
  ];

  return (
    <section
      id="control"
      className="py-24 sm:py-32 px-6 sm:px-8 lg:px-12 bg-white dark:bg-[#0e1118] border-b border-slate-200/80 dark:border-white/10 relative transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-14">
        {/* Section Header */}
        <div className="flex flex-col gap-4 max-w-3xl">
          <ScrollReveal direction="up" distance={16} duration={0.5}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              AUTOMATION, YOUR WAY
            </span>
          </ScrollReveal>

          <SplitTextReveal
            as="h2"
            lines={["AUTOMATION", "WITHOUT LOSING", "CONTROL."]}
            className="text-3xl sm:text-5xl md:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[1.02]"
          />

          <ScrollReveal delay={0.2} duration={0.6}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-normal leading-relaxed max-w-xl">
              You decide how much autonomy Sociq has. Shift seamlessly between manual editorial sign-off and continuous autonomous publishing.
            </p>
          </ScrollReveal>
        </div>

        {/* Mode Selector Switcher Pills */}
        <ScrollReveal delay={0.15} duration={0.5} distance={12}>
          <div className="flex items-center justify-center">
            <div className="p-1.5 rounded-2xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center gap-1 max-w-fit flex-wrap">
              {modes.map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => setSelectedMode(mode.id)}
                  className={`px-5 py-2.5 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${
                    selectedMode === mode.id
                      ? "bg-[#111318] dark:bg-[#6B6BFF] text-white shadow-sm scale-[1.02]"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10"
                  }`}
                >
                  <mode.icon className="w-3.5 h-3.5" />
                  <span>{mode.name}</span>
                </button>
              ))}
            </div>
          </div>
        </ScrollReveal>

        {/* 3 Interactive Mode Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {modes.map((mode, idx) => {
            const isSelected = selectedMode === mode.id;
            const Icon = mode.icon;
            return (
              <motion.div
                key={mode.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-20px" }}
                transition={{
                  duration: 0.6,
                  delay: 0.2 + idx * 0.1,
                  ease: [0.215, 0.61, 0.355, 1],
                }}
                onClick={() => setSelectedMode(mode.id)}
                className={`rounded-3xl p-7 sm:p-8 cursor-pointer transition-all duration-300 flex flex-col justify-between gap-6 ${
                  isSelected
                    ? "bg-[#faf9fc] dark:bg-[#151924] border-2 border-[#5B5BF7] dark:border-[#6B6BFF] shadow-lg shadow-[#5B5BF7]/5 dark:shadow-black/40 scale-[1.02]"
                    : "bg-white dark:bg-[#121620] border border-slate-200/90 dark:border-white/8 hover:border-slate-300 dark:hover:border-white/15"
                }`}
              >
                <div className="flex flex-col gap-4">
                  {/* Top Bar */}
                  <div className="flex items-center justify-between">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      isSelected
                        ? "bg-[#5B5BF7] dark:bg-[#6B6BFF] text-white"
                        : "bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300"
                    }`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300">
                      {mode.tag}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl font-bold text-slate-950 dark:text-white tracking-tight">
                      {mode.name}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                      {mode.desc}
                    </p>
                  </div>

                  {/* Feature Checklist */}
                  <div className="flex flex-col gap-2.5 pt-4 border-t border-slate-200/80 dark:border-white/8">
                    {mode.features.map((feat, featIdx) => (
                      <div key={featIdx} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <CheckCircle2 className={`w-3.5 h-3.5 flex-shrink-0 ${
                          isSelected ? "text-[#5B5BF7] dark:text-[#6B6BFF]" : "text-emerald-600 dark:text-emerald-400"
                        }`} />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200/80 dark:border-white/8 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <strong className="text-slate-800 dark:text-slate-200">Best for:</strong> {mode.idealFor}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
