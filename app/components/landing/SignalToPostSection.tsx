"use client";

import { Radio, Filter, Sliders, FileText, Share2, Calendar, CheckCircle2 } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function SignalToPostSection() {
  const storySteps = [
    {
      num: "01",
      title: "THE RAW SIGNAL EMERGES",
      icon: Radio,
      badge: "Detected 04:12 AM",
      badgeColor: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
      content:
        "A new paper on distributed KV caching appears on ArXiv, accompanied by an unexpected spike in GitHub discussion threads around local inference latency bottlenecks.",
      telemetry: "Source: ArXiv CS.DC &bull; Velocity: +340% Mentions",
    },
    {
      num: "02",
      title: "5D RELEVANCE & QUALITY PASS",
      icon: Filter,
      badge: "Score: 96 / 100",
      badgeColor: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      content:
        "SOCIQ's evaluation engine measures the signal against strict criteria: Depth, Originality, Authority, and Topic Fit. Low-signal clickbait is discarded; this breakthrough clears the threshold.",
      telemetry: "Relevancy: 96 &bull; Freshness: 94 &bull; Authority: High",
    },
    {
      num: "03",
      title: "PERSONA VOICE ALIGNMENT",
      icon: Sliders,
      badge: "Voice Verified",
      badgeColor: "bg-[#5B5BF7]/10 text-[#5B5BF7] dark:text-[#818cf8]",
      content:
        "The concept is mapped to your verified perspective: 'Inference latency is the true unit economic bottleneck of AI startups.' Jargon is scrubbed and replaced with your signature high-rigor voice.",
      telemetry: "Tone: Analytical &bull; Guardrails: Zero Generic AI Fluff",
    },
    {
      num: "04",
      title: "CANONICAL THESIS SYNTHESIS",
      icon: FileText,
      badge: "Master Core",
      badgeColor: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
      content:
        "One central, structured thesis is generated as the master record. It articulates the exact technical mechanism (speculative decoding) and its real-world consequence (65% cloud GPU savings).",
      telemetry: "Single Source of Truth &bull; Omnichannel Foundation",
    },
    {
      num: "05",
      title: "PLATFORM-NATIVE ADAPTATION",
      icon: Share2,
      badge: "3 Formats Built",
      badgeColor: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
      content:
        "The core thesis branches into calibrated native formats: a deep LinkedIn technical post, a punchy X hook thread, and an Instagram carousel script with visual slide cues.",
      telemetry: "LinkedIn (1,140 ch) &bull; X (248 ch) &bull; Instagram (380 ch)",
    },
    {
      num: "06",
      title: "SCHEDULED AT PEAK VELOCITY",
      icon: Calendar,
      badge: "Tomorrow · 09:30 AM",
      badgeColor: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      content:
        "The publication is queued for your target audience's optimal engagement window. In Autonomous mode, it publishes hands-free; in Assisted mode, a single tap launches it to your profile.",
      telemetry: "Queue: Ready &bull; Velocity Slot: 09:30 AM &bull; Automated Delivery",
    },
  ];

  return (
    <section
      id="story"
      className="py-24 sm:py-32 px-4 sm:px-6 lg:px-8 bg-white dark:bg-[#0A0C12] text-slate-950 dark:text-white border-b border-slate-200/80 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-14 sm:gap-20">
        {/* Section Header */}
        <div className="max-w-3xl flex flex-col gap-4">
          <BlurFade delay={0.05}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              THE TRANSFORMATION ARC
            </span>
          </BlurFade>

          <SplitTextReveal
            as="h2"
            lines={["FROM RAW SIGNAL TO", "PERMANENT AUTHORITY."]}
            className="text-4xl sm:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[0.96]"
          />

          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Watch an unformed industry pulse enter the SOCIQ pipeline and emerge as a calibrated multi-channel publication.
            </p>
          </BlurFade>
        </div>

        {/* Vertical Stepper Timeline Canvas */}
        <div className="relative flex flex-col gap-6 max-w-4xl mx-auto w-full">
          {/* Subtle Vertical Track Line */}
          <div className="absolute top-8 bottom-8 left-6 sm:left-8 w-px bg-slate-200 dark:bg-white/10 hidden sm:block" />

          {storySteps.map((step, idx) => {
            const Icon = step.icon;
            return (
              <BlurFade key={step.num} delay={0.15 + idx * 0.08} yOffset={20}>
                <div className="relative flex flex-col sm:flex-row items-start gap-4 sm:gap-8 p-6 sm:p-7 rounded-3xl bg-slate-50/90 dark:bg-[#11141E] border border-slate-200/80 dark:border-white/8 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 transition-all shadow-xs group">
                  {/* Step Node Avatar */}
                  <div className="w-12 h-12 rounded-2xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white flex items-center justify-center font-mono font-bold text-sm shadow-xs flex-shrink-0 group-hover:scale-105 group-hover:bg-[#5B5BF7] group-hover:text-white transition-all z-10">
                    <Icon className="w-5 h-5" />
                  </div>

                  {/* Content Area */}
                  <div className="flex flex-col gap-3 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#5B5BF7] dark:text-[#818cf8]">
                          {step.num}
                        </span>
                        <h3 className="text-sm sm:text-base font-mono font-bold text-slate-950 dark:text-white uppercase tracking-wider">
                          {step.title}
                        </h3>
                      </div>

                      <span className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full ${step.badgeColor}`}>
                        {step.badge}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-sans leading-relaxed">
                      {step.content}
                    </p>

                    <div className="pt-2 border-t border-slate-200/60 dark:border-white/5 flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span dangerouslySetInnerHTML={{ __html: step.telemetry }} />
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    </div>
                  </div>
                </div>
              </BlurFade>
            );
          })}
        </div>
      </div>
    </section>
  );
}
