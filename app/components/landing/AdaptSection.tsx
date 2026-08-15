"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Sparkles, Copy, Check, Clock } from "lucide-react";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";
import ScrollReveal from "@/app/components/ui/ScrollReveal";

export default function AdaptSection() {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const handleCopy = (idx: number) => {
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const platforms = [
    {
      name: "LinkedIn Post",
      format: "Longform & Structure",
      icon: "in",
      color: "bg-[#0A66C2]",
      preview:
        "The economics of local AI models just shifted drastically.\n\nA new speculative decoding kernel reduces inference latency below 10ms on enterprise benchmarks.\n\nKey takeaways for engineering leaders:\n1. 3.2x throughput increase\n2. 65% lower GPU cloud expenditure\n3. Real-time interactivity at the edge",
      tag: "Professional Tone",
      direction: { x: -20, y: -20 },
    },
    {
      name: "X (Twitter) Thread",
      format: "Punchy Hook & 4-Tweet Thread",
      icon: "×",
      color: "bg-slate-950 dark:bg-white dark:text-black",
      preview:
        "Open-source AI inference just dropped below 10ms.\n\nThis isn't a minor patch—it's a 3.2x throughput breakthrough using speculative decoding.\n\nHere is how it works (and why cloud GPU monopolies should worry) 🧵👇",
      tag: "High Engagement",
      direction: { x: 20, y: -20 },
    },
    {
      name: "Instagram Carousel",
      format: "Visual Slides + Caption",
      icon: "ig",
      color: "bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600",
      preview:
        "SLIDE 1: Why AI Inference Just Got 3x Faster\nSLIDE 2: What is Speculative Decoding?\nSLIDE 3: Benchmark Comparison (Old vs New)\nSLIDE 4: How To Run It Locally\n\nCaption: Swipe through for the technical architecture breakdown 📲",
      tag: "Visual Storytelling",
      direction: { x: -20, y: 20 },
    },
    {
      name: "Facebook Post",
      format: "Conversational Story",
      icon: "f",
      color: "bg-[#1877F2]",
      preview:
        "Exciting news for developers building with open-source AI models! A new optimization technique just made self-hosted LLMs run over 3x faster with huge cost savings. Are you experimenting with local AI agents in your stack yet?",
      tag: "Community Discussion",
      direction: { x: 20, y: 20 },
    },
  ];

  return (
    <section
      id="adapt"
      className="py-24 sm:py-32 px-6 sm:px-8 lg:px-12 bg-white dark:bg-[#0e1118] border-b border-slate-200/80 dark:border-white/10 relative transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-14">
        {/* Section Header */}
        <div className="flex flex-col gap-4 max-w-3xl">
          <ScrollReveal direction="up" distance={16} duration={0.5}>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
                03 &mdash; ADAPT
              </span>
            </div>
          </ScrollReveal>

          <SplitTextReveal
            as="h2"
            lines={["ONE IDEA.", "EVERY PLATFORM.", "NATIVELY."]}
            className="text-3xl sm:text-5xl md:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[1.02]"
          />

          <ScrollReveal delay={0.2} duration={0.6}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-normal leading-relaxed max-w-xl">
              Sociq rewrites your core thesis for each platform&apos;s native format, algorithm, and audience without losing the original idea.
            </p>
          </ScrollReveal>
        </div>

        {/* Central Source of Truth Visual Pill */}
        <ScrollReveal delay={0.15} duration={0.6} distance={16}>
          <div className="flex items-center justify-center">
            <div className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
              <Sparkles className="w-3.5 h-3.5 text-[#5B5BF7] dark:text-[#818cf8]" />
              <span>Core Source: &ldquo;Speculative Decoding AI Kernel Breakthrough&rdquo;</span>
            </div>
          </div>
        </ScrollReveal>

        {/* 4-Platform Glass Cards Responsive Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
          {platforms.map((p, idx) => (
            <motion.div
              key={p.name}
              initial={{ opacity: 0, x: p.direction.x, y: p.direction.y }}
              whileInView={{ opacity: 1, x: 0, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{
                duration: 0.7,
                delay: 0.2 + idx * 0.1,
                ease: [0.215, 0.61, 0.355, 1],
              }}
              className="rounded-3xl p-6 sm:p-7 bg-[#faf9fc] dark:bg-[#121620] border border-slate-200/90 dark:border-white/10 shadow-xs flex flex-col justify-between gap-5 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 transition-all group"
            >
              {/* Card Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={`w-8 h-8 rounded-xl ${p.color} flex items-center justify-center text-white text-sm font-bold font-mono shadow-xs`}>
                    {p.icon}
                  </span>
                  <div className="flex flex-col">
                    <h3 className="text-base font-bold text-slate-950 dark:text-white tracking-tight">
                      {p.name}
                    </h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">{p.format}</span>
                  </div>
                </div>

                <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300">
                  {p.tag}
                </span>
              </div>

              {/* Native Post Preview Box */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#161a26] border border-slate-200/80 dark:border-white/8 text-xs sm:text-sm font-sans text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line min-h-[120px]">
                {p.preview}
              </div>

              {/* Card Footer Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-200/80 dark:border-white/8 text-xs font-mono">
                <div className="flex items-center gap-1 text-[#5B5BF7] dark:text-[#818cf8] font-semibold">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Ready for Queue</span>
                </div>

                <button
                  onClick={() => handleCopy(idx)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 font-mono text-xs transition-colors"
                >
                  {copiedIndex === idx ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-400 font-bold">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Variant</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
