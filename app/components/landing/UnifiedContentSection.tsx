"use client";

import { motion } from "motion/react";
import { Sparkles, ArrowDown, CheckCircle2 } from "lucide-react";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";
import ScrollReveal from "@/app/components/ui/ScrollReveal";

export default function UnifiedContentSection() {
  return (
    <section
      id="unified-system"
      className="py-24 sm:py-32 px-6 sm:px-8 lg:px-12 bg-[#FAF9F6] dark:bg-[#0B0D12] border-b border-slate-200/80 dark:border-white/10 relative transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-14">
        {/* Section Header */}
        <div className="flex flex-col gap-4 max-w-3xl">
          <ScrollReveal direction="up" distance={16} duration={0.5}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              ONE CONTENT SYSTEM
            </span>
          </ScrollReveal>

          <SplitTextReveal
            as="h2"
            lines={["ONE IDEA.", "ONE SOURCE", "OF TRUTH."]}
            className="text-3xl sm:text-5xl md:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[1.02]"
          />

          <ScrollReveal delay={0.2} duration={0.6}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-normal leading-relaxed max-w-xl">
              Your original thought, canonical thesis, platform variants, and scheduled publications stay permanently linked in one cohesive lineage.
            </p>
          </ScrollReveal>
        </div>

        {/* Visual Lineage Architecture Flow */}
        <ScrollReveal delay={0.15} duration={0.8} distance={28}>
          <div className="rounded-3xl bg-white dark:bg-[#121620] border border-slate-200/90 dark:border-white/10 p-6 sm:p-10 lg:p-12 shadow-xs dark:shadow-2xl flex flex-col items-center gap-6">
            {/* Level 1: Content Idea */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="w-full max-w-md p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/90 dark:border-white/8 text-center flex flex-col items-center gap-1 shadow-2xs"
            >
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#5B5BF7] dark:text-[#818cf8]">
                Level 1 &bull; Discovery &amp; Input
              </span>
              <h3 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white">
                Raw Idea / Discovered Signal
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                &ldquo;AI agents are changing software architecture&rdquo;
              </span>
            </motion.div>

            {/* Connector Down */}
            <div className="flex flex-col items-center text-slate-300 dark:text-slate-600">
              <div className="w-[2px] h-6 bg-slate-300 dark:bg-slate-700" />
              <ArrowDown className="w-4 h-4 text-slate-400 dark:text-slate-500 -mt-1" />
            </div>

            {/* Level 2: Canonical Content Core */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="w-full max-w-xl p-6 rounded-2xl bg-[#5B5BF7]/5 dark:bg-[#6B6BFF]/10 border border-[#5B5BF7]/30 dark:border-[#6B6BFF]/30 text-center flex flex-col items-center gap-2 shadow-xs"
            >
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#5B5BF7] dark:text-[#818cf8] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Level 2 &bull; Canonical Content Core</span>
              </span>
              <h3 className="text-lg sm:text-xl font-bold text-slate-950 dark:text-white">
                High-Signal Thesis &amp; Key Takeaways
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md">
                Structured narrative foundation that preserves your unique voice, insights, and evidence before any platform formatting occurs.
              </p>
            </motion.div>

            {/* Connector Down with Branching */}
            <div className="flex flex-col items-center text-slate-300 dark:text-slate-600">
              <div className="w-[2px] h-6 bg-slate-300 dark:bg-slate-700" />
              <ArrowDown className="w-4 h-4 text-slate-400 dark:text-slate-500 -mt-1" />
            </div>

            {/* Level 3: Platform Variants (4 Column Grid) */}
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { name: "LinkedIn Post", format: "Longform & Structure", icon: "in", color: "bg-[#0A66C2]" },
                { name: "X (Twitter) Thread", format: "Punchy Hook & 4 Tweets", icon: "×", color: "bg-slate-950 dark:bg-white dark:text-black" },
                { name: "Instagram Carousel", format: "Visual Slides + Caption", icon: "ig", color: "bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600" },
                { name: "Facebook Post", format: "Conversational Story", icon: "f", color: "bg-[#1877F2]" },
              ].map((v, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5, delay: 0.25 + idx * 0.08 }}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/8 flex flex-col gap-2 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-5 h-5 rounded-md ${v.color} flex items-center justify-center text-white text-[10px] font-bold font-mono`}>
                      {v.icon}
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{v.name}</span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{v.format}</span>
                </motion.div>
              ))}
            </div>

            {/* Connector Down */}
            <div className="flex flex-col items-center text-slate-300 dark:text-slate-600">
              <div className="w-[2px] h-6 bg-slate-300 dark:bg-slate-700" />
              <ArrowDown className="w-4 h-4 text-slate-400 dark:text-slate-500 -mt-1" />
            </div>

            {/* Level 4: Unified Multi-Channel Publications */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.5 }}
              className="w-full max-w-md p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-center flex items-center justify-center gap-2 shadow-2xs"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-mono font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider">
                Level 4 &bull; Omnichannel Publications &amp; Performance Telemetry
              </span>
            </motion.div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
