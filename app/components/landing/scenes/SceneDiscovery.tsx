"use client";

import { motion } from "motion/react";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";

export default function SceneDiscovery() {
  const signals = [
    {
      id: "signal-1",
      text: "Developer tools unbundling into autonomous micro-agents",
      category: "Ecosystem",
      primary: false,
    },
    {
      id: "signal-2",
      text: "AI agents are changing software development.",
      category: "Selected Resonance",
      primary: true,
      meta: "Ingested automatically · High domain affinity",
    },
    {
      id: "signal-3",
      text: "Open-source LLM reasoning benchmarks vs frontier APIs",
      category: "Benchmarks",
      primary: false,
    },
    {
      id: "signal-4",
      text: "Creator monetization shifts toward high-signal technical writing",
      category: "Media",
      primary: false,
    },
    {
      id: "signal-5",
      text: "Production deployment patterns for multi-agent workflows",
      category: "Engineering",
      primary: false,
    },
  ];

  return (
    <section
      id="scene-discovery"
      className="py-24 sm:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      {/* ─── Mode B: Ambient Signal Constellation ─── */}
      <div className="flex flex-col items-center text-center max-w-3xl mx-auto mb-16 sm:mb-20">
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
          className="text-[11px] font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-3"
        >
          Scene 02 · Discovery
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display text-3xl sm:text-5xl lg:text-6xl font-semibold tracking-[-0.03em] text-[#2B0F20] dark:text-white leading-[1.12] mb-4"
        >
          SOCIQ notices{" "}
          <span className="text-[#8A2E5E] dark:text-[#FFC24B] font-light">
            what matters.
          </span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.1 }}
          className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-300 font-normal leading-relaxed max-w-xl"
        >
          While the web overflows with noise, your persona tracks high-signal discussions,
          whitepapers, and engineering milestones 24/7.
        </motion.p>
      </div>

      {/* ─── Signal Field: Receding Ambient Background vs Emphasized Center ─── */}
      <div className="max-w-4xl mx-auto relative flex flex-col items-center gap-4 sm:gap-6">
        {/* Emphasized Central Resonant Signal */}
        {signals.filter((s) => s.primary).map((signal) => (
          <motion.div
            key={signal.id}
            initial={{ opacity: 0, scale: 0.94, y: 15 }}
            whileInView={{ opacity: 1, scale: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ ...MOTION_TIERS.medium, delay: 0.15 }}
            className="w-full relative z-20 p-8 sm:p-10 rounded-[32px] bg-gradient-to-r from-[#FFFDF7] via-[#FFF6DE] to-[#FFFDF7] dark:from-white/10 dark:via-white/05 dark:to-white/10 border-2 border-[#FFC24B] dark:border-[#FFC24B]/40 shadow-xl shadow-[#FFC24B]/15 backdrop-blur-xl text-left"
          >
            {/* Status indicator */}
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#8A2E5E]/10 dark:border-white/10 text-xs font-body">
              <span className="inline-flex items-center gap-2 text-[#8A2E5E] dark:text-[#FFC24B] font-bold text-[11px] uppercase tracking-widest">
                <span className="w-2 h-2 rounded-full bg-[#F4664D] animate-ping" />
                Selected Signal
              </span>
              <span className="text-[#522541] dark:text-slate-300 text-xs font-medium">
                {signal.meta}
              </span>
            </div>

            {/* Core Signal Statement */}
            <blockquote className="font-display text-2xl sm:text-4xl font-bold text-[#2B0F20] dark:text-white leading-tight mb-4">
              &ldquo;{signal.text}&rdquo;
            </blockquote>

            <div className="flex items-center gap-3 text-xs font-body text-[#8A2E5E] dark:text-[#FFC24B] font-semibold">
              <span>98% resonance match with Rahul&apos;s Persona</span>
              <span>&bull;</span>
              <span>Routing to Voice Transformation &rarr;</span>
            </div>
          </motion.div>
        ))}

        {/* Ambient Receding Signals (Subtle, partially blurred and dimmed) */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
          {signals.filter((s) => !s.primary).map((signal, idx) => (
            <motion.div
              key={signal.id}
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 0.55, y: 0 }}
              whileHover={{ opacity: 0.95 }}
              viewport={{ once: true }}
              transition={{ ...MOTION_TIERS.medium, delay: 0.2 + idx * 0.08 }}
              className="p-5 rounded-2xl bg-[#FFFDF7]/60 dark:bg-white/03 border border-[#8A2E5E]/10 dark:border-white/06 text-left flex flex-col justify-between transition-all duration-300"
            >
              <span className="text-[10px] font-body uppercase font-bold tracking-widest text-[#8A2E5E]/60 dark:text-slate-400 mb-2">
                {signal.category}
              </span>
              <p className="font-body text-xs sm:text-sm text-[#522541] dark:text-slate-300 font-normal leading-relaxed">
                {signal.text}
              </p>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Connective Flow Thread into Scene 03 */}
      <div className="w-full flex justify-center mt-16 sm:mt-24">
        <div className="w-px h-16 bg-gradient-to-b from-[#FFC24B]/40 via-[#F4664D]/50 to-transparent relative overflow-hidden">
          <motion.div
            animate={{ y: ["-100%", "100%"] }}
            transition={{ repeat: Infinity, duration: 2.5, ease: "easeInOut" }}
            className="w-full h-1/2 bg-[#F4664D]"
          />
        </div>
      </div>
    </section>
  );
}
