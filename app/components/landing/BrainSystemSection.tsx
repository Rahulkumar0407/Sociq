"use client";

import { useState } from "react";
import {
  Brain,
  Filter,
  Sliders,
  FileCode,
  Radio,
  Check,
  ChevronRight,
} from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

interface SystemStage {
  id: string;
  step: string;
  title: string;
  shortDesc: string;
  icon: typeof Brain;
  telemetry: {
    label: string;
    value: string;
  };
  details: {
    headline: string;
    description: string;
    keyPoints: string[];
    benchmark: string;
  };
}

const SYSTEM_STAGES: SystemStage[] = [
  {
    id: "discover",
    step: "STAGE 01",
    title: "DISCOVERY & SIGNAL INGESTION",
    shortDesc: "Scans 4,200+ developer feeds, research papers, and technical discussions.",
    icon: Radio,
    telemetry: { label: "Ingestion Velocity", value: "4,200+ sources / hr" },
    details: {
      headline: "Filter out 90% of the internet's noise.",
      description:
        "The web is choked with repetitive clickbait. SOCIQ monitors high-signal technical blogs, GitHub releases, ArXiv submissions, and niche community discussions to find genuine tectonic shifts.",
      keyPoints: [
        "Continuous 48-hour scanning cycle",
        "Semantic deduplication of repetitive takes",
        "Instant rejection of unsubstantiated hype",
      ],
      benchmark: "Rejection rate: 91.4%",
    },
  },
  {
    id: "relevance",
    step: "STAGE 02",
    title: "5-DIMENSION RELEVANCE FILTER",
    shortDesc: "Evaluates every signal against strict domain depth and originality criteria.",
    icon: Filter,
    telemetry: { label: "Pass Threshold", value: "85 / 100 Quality" },
    details: {
      headline: "Only high-conviction ideas survive.",
      description:
        "Every candidate topic must pass five rigorous mathematical checkpoints: Authority, Freshness, Depth, Contrarian Stance, and Persona Alignment before entering your pipeline.",
      keyPoints: [
        "Authority: Verified primary source citations",
        "Depth: Real architectural or economic substance",
        "Alignment: Matches your specific technical pillars",
      ],
      benchmark: "Average accepted score: 94.2",
    },
  },
  {
    id: "persona",
    step: "STAGE 03",
    title: "PERSONA VOICE CALIBRATION",
    shortDesc: "Applies your authentic tone, mental models, and strict negative guardrails.",
    icon: Sliders,
    telemetry: { label: "Tone Calibrator", value: "Zero AI Slop" },
    details: {
      headline: "Not generic text. Your signature perspective.",
      description:
        "SOCIQ doesn't generate hollow ChatGPT copy. It writes through your verified persona parameters, enforcing your vocabulary, your background, and your explicit blacklist of banned clichés.",
      keyPoints: [
        "Bans AI filler words ('delve', 'testament to', 'game changer')",
        "Enforces crisp thesis statements and evidence-backed claims",
        "Maintains consistent tone across multi-month campaigns",
      ],
      benchmark: "100% Persona Fidelity",
    },
  },
  {
    id: "create",
    step: "STAGE 04",
    title: "CANONICAL THESIS & ADAPTATION",
    shortDesc: "Builds one master idea, then generates platform-native variants.",
    icon: FileCode,
    telemetry: { label: "Variant Adapter", value: "3 Channels Native" },
    details: {
      headline: "Create once. Speak natively everywhere.",
      description:
        "A single canonical core idea is synthesized, then adapted natively for LinkedIn (long-form structure), X (punchy thread hook), and Instagram (visual slide concepts).",
      keyPoints: [
        "Enforces platform character budgets and warning thresholds",
        "Calibrates spacing, paragraph breaks, and hooks natively",
        "Preserves the core argument across all platforms",
      ],
      benchmark: "Zero manual rewrites",
    },
  },
  {
    id: "publish",
    step: "STAGE 05",
    title: "PEAK VELOCITY CADENCE & LEARN",
    shortDesc: "Schedules delivery at optimal times and feeds performance back into the brain.",
    icon: Brain,
    telemetry: { label: "Delivery Engine", value: "Peak Velocity Slot" },
    details: {
      headline: "Compounding presence that never drops the ball.",
      description:
        "SOCIQ queues your approved posts for peak audience engagement windows. As posts perform, the feedback loop calibrates future topic selection to maximize authority.",
      keyPoints: [
        "Dynamic timezone and peak engagement slot targeting",
        "Assisted Publishing option for full human sign-off",
        "Continuous memory refinement based on audience resonance",
      ],
      benchmark: "100% On-Time Cadence",
    },
  },
];

export default function BrainSystemSection() {
  const [activeStage, setActiveStage] = useState<SystemStage>(SYSTEM_STAGES[0]);

  return (
    <section
      id="the-brain"
      className="py-24 sm:py-32 px-4 sm:px-6 lg:px-8 bg-[#F7F7F5] dark:bg-[#0B0D12] text-slate-950 dark:text-white border-b border-slate-200/80 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-14 sm:gap-20">
        {/* Section Header */}
        <div className="max-w-3xl flex flex-col gap-4">
          <BlurFade delay={0.05}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              THE LIVING SYSTEM
            </span>
          </BlurFade>

          <SplitTextReveal
            as="h2"
            lines={["FROM SIGNAL TO SYNAPSE.", "HOW THE BRAIN THINKS."]}
            className="text-4xl sm:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[0.96]"
          />

          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              SOCIQ is not a mechanical scheduler. It is an editorial intelligence system that observes, filters, reasons, and adapts.
            </p>
          </BlurFade>
        </div>

        {/* Interactive Living System Pipeline */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 5 Columns: Clickable Stage Navigation List */}
          <div className="lg:col-span-5 flex flex-col gap-2.5">
            {SYSTEM_STAGES.map((stage) => {
              const isSelected = activeStage.id === stage.id;
              const Icon = stage.icon;

              return (
                <button
                  key={stage.id}
                  onClick={() => setActiveStage(stage)}
                  className={`p-4 sm:p-5 rounded-2xl border text-left transition-all flex items-center justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50 ${
                    isSelected
                      ? "bg-white dark:bg-[#121622] border-[#5B5BF7]/50 dark:border-[#6B6BFF]/60 shadow-lg shadow-slate-950/5 dark:shadow-black/40 scale-[1.01]"
                      : "bg-white/60 dark:bg-white/[0.02] border-slate-200/70 dark:border-white/8 hover:bg-white dark:hover:bg-white/[0.05] text-slate-700 dark:text-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors ${
                        isSelected
                          ? "bg-[#5B5BF7] text-white"
                          : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="flex flex-col">
                      <span className="text-[10px] font-mono font-bold text-[#5B5BF7] dark:text-[#818cf8] uppercase tracking-wider">
                        {stage.step}
                      </span>
                      <h3 className="text-xs sm:text-sm font-mono font-bold text-slate-950 dark:text-white uppercase tracking-tight">
                        {stage.title}
                      </h3>
                    </div>
                  </div>

                  <ChevronRight
                    className={`w-4 h-4 transition-transform flex-shrink-0 ${
                      isSelected
                        ? "text-[#5B5BF7] dark:text-[#818cf8] translate-x-1"
                        : "text-slate-400 opacity-40"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Right 7 Columns: Active Stage Living Telemetry Canvas */}
          <BlurFade delay={0.2} yOffset={20} className="lg:col-span-7 w-full">
            <div className="p-6 sm:p-9 rounded-3xl bg-white dark:bg-[#111520] border border-slate-200/90 dark:border-white/12 shadow-xl shadow-slate-950/5 dark:shadow-black/60 flex flex-col justify-between gap-8 min-h-[460px]">
              <div className="flex flex-col gap-6">
                {/* Stage Header & Telemetry Chip */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-slate-100 dark:border-white/8">
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/15 text-[#5B5BF7] dark:text-[#818cf8] text-xs font-mono font-bold uppercase tracking-wider">
                      {activeStage.step} &bull; {activeStage.id.toUpperCase()}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-white/5 px-3 py-1 rounded-full">
                    <span>{activeStage.telemetry.label}:</span>
                    <strong className="text-slate-950 dark:text-white font-bold">
                      {activeStage.telemetry.value}
                    </strong>
                  </div>
                </div>

                {/* Headline & Description */}
                <div className="flex flex-col gap-3">
                  <h3 className="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight leading-snug">
                    {activeStage.details.headline}
                  </h3>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeStage.details.description}
                  </p>
                </div>

                {/* Key Points */}
                <div className="flex flex-col gap-2.5 pt-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500">
                    System Guarantees
                  </span>
                  {activeStage.details.keyPoints.map((pt, i) => (
                    <div key={i} className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      <span>{pt}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bottom Benchmark Pill */}
              <div className="pt-4 border-t border-slate-100 dark:border-white/8 flex items-center justify-between text-xs font-mono">
                <span className="text-slate-500 dark:text-slate-400">SOCIQ Engine Metric:</span>
                <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
                  {activeStage.details.benchmark}
                </span>
              </div>
            </div>
          </BlurFade>
        </div>
      </div>
    </section>
  );
}
