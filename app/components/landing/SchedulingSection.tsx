"use client";

import { motion } from "motion/react";
import { Clock, Calendar, CheckCircle2, ChevronRight, Zap } from "lucide-react";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";
import ScrollReveal from "@/app/components/ui/ScrollReveal";

export default function SchedulingSection() {
  const scheduleItems = [
    {
      day: "MON",
      time: "09:30 AM",
      platform: "LinkedIn",
      icon: "in",
      color: "bg-[#0A66C2]",
      title: "Speculative Decoding AI Kernel Architecture Breakdown",
      format: "Longform Article",
      status: "Scheduled",
      timingRationale: "Peak morning engagement window for engineers & founders",
    },
    {
      day: "WED",
      time: "06:00 PM",
      platform: "X (Twitter)",
      icon: "×",
      color: "bg-slate-950 dark:bg-white dark:text-black",
      title: "Thread: 4 Insights on Self-Hosted LLM Latency Drops",
      format: "4-Tweet Thread",
      status: "Scheduled",
      timingRationale: "High evening discussion volume in tech circles",
    },
    {
      day: "FRI",
      time: "12:30 PM",
      platform: "Instagram",
      icon: "ig",
      color: "bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600",
      title: "Visual Carousel: 3x Throughput Architecture Diagrams",
      format: "4 Slides + Caption",
      status: "Scheduled",
      timingRationale: "Midday mobile browse spike for visual content",
    },
    {
      day: "SAT",
      time: "10:15 AM",
      platform: "Facebook",
      icon: "f",
      color: "bg-[#1877F2]",
      title: "Weekend Community Discussion: Are you running local AI agents?",
      format: "Discussion Post",
      status: "Queued",
      timingRationale: "Weekend open-ended conversation window",
    },
  ];

  return (
    <section
      id="scheduling"
      className="py-24 sm:py-32 px-6 sm:px-8 lg:px-12 bg-[#FAF9F6] dark:bg-[#0B0D12] border-b border-slate-200/80 dark:border-white/10 relative transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        {/* Left Column: Scheduling Value Proposition */}
        <div className="lg:col-span-5 flex flex-col gap-5 lg:sticky lg:top-32">
          <ScrollReveal direction="up" distance={16} duration={0.5}>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
                04 &mdash; SCHEDULING
              </span>
            </div>
          </ScrollReveal>

          <SplitTextReveal
            as="h2"
            lines={["NEVER WONDER", "WHEN TO POST."]}
            className="text-3xl sm:text-4xl md:text-5xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[1.05]"
          />

          <ScrollReveal delay={0.2} duration={0.6}>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Sociq calculates optimal posting windows for every channel, manages cadence automatically, and queues your omnichannel content without messy spreadsheet planning.
            </p>
          </ScrollReveal>

          {/* Key Advantages */}
          <ScrollReveal delay={0.3} duration={0.65}>
            <div className="flex flex-col gap-3 pt-2 text-xs font-mono text-slate-700 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-[#5B5BF7] dark:text-[#818cf8]" />
                <span>Audience Velocity &amp; Peak Time Optimization</span>
              </div>
              <div className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-[#5B5BF7] dark:text-[#818cf8]" />
                <span>Omnichannel Cross-Posting Collision Prevention</span>
              </div>
              <div className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-[#5B5BF7] dark:text-[#818cf8]" />
                <span>Automated Cadence Guardrails (No Spam, No Droughts)</span>
              </div>
            </div>
          </ScrollReveal>
        </div>

        {/* Right Column: Visual Vertical Schedule Queue Mockup */}
        <div className="lg:col-span-7 flex flex-col gap-4 relative">
          {/* Header of Queue */}
          <ScrollReveal direction="down" distance={12} duration={0.5}>
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#5B5BF7] dark:text-[#818cf8]" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  Autonomous Distribution Queue
                </span>
              </div>

              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Next publish: <strong className="text-slate-900 dark:text-white">Monday 09:30 AM</strong>
              </span>
            </div>
          </ScrollReveal>

          {/* Schedule Item Cards */}
          <div className="flex flex-col gap-3.5 relative">
            {scheduleItems.map((item, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-20px" }}
                transition={{
                  duration: 0.55,
                  delay: 0.15 + idx * 0.1,
                  ease: [0.215, 0.61, 0.355, 1],
                }}
                className="bg-white dark:bg-[#121620] rounded-2xl p-5 border border-slate-200/90 dark:border-white/10 shadow-xs hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 transition-all flex flex-col gap-3"
              >
                {/* Top Row: Timing & Platform */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-white/5 font-mono text-xs font-bold text-slate-900 dark:text-white">
                      {item.day} &bull; {item.time}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span className={`w-5 h-5 rounded-md ${item.color} flex items-center justify-center text-white text-[10px] font-bold font-mono`}>
                        {item.icon}
                      </span>
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {item.platform}
                      </span>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-200/60 dark:border-emerald-500/20">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{item.status}</span>
                  </span>
                </div>

                {/* Content Summary */}
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm sm:text-base font-bold text-slate-950 dark:text-white leading-snug">
                    {item.title}
                  </h3>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    Format: {item.format}
                  </span>
                </div>

                {/* AI Rationale Footnote */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-white/8 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#5B5BF7] dark:text-[#818cf8]" />
                    <span>{item.timingRationale}</span>
                  </span>

                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
