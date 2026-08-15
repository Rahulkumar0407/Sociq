"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Compass, ArrowRight, ShieldCheck } from "lucide-react";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";
import ScrollReveal from "@/app/components/ui/ScrollReveal";

export default function DiscoverSection() {
  const [activeCategory, setActiveCategory] = useState("AI & Systems");

  const categories = ["AI & Systems", "Developer Tools", "Product & Startups", "Open Source"];

  const signals = [
    {
      category: "AI & Systems",
      title: "Open-source inference latency drops below 10ms with new speculative decoding kernel",
      summary: "A breakthrough optimization enables 3x throughput for local LLMs, making edge deployment viable for interactive software.",
      relevance: "9.4",
      novelty: "9.1",
      source: "ArXiv & AI Research Lab",
      time: "2h ago",
      tags: ["Inference", "Architecture", "Local LLMs"],
      status: "High Editorial Signal",
    },
    {
      category: "AI & Systems",
      title: "Autonomous agents move from experimental scripts to enterprise deterministic pipelines",
      summary: "Engineering teams are adopting typed state machines and RLS-backed multi-tenant frameworks for reliable agentic systems.",
      relevance: "9.2",
      novelty: "8.9",
      source: "Engineering Systems Blog",
      time: "4h ago",
      tags: ["Agents", "Infrastructure", "Reliability"],
      status: "Trending Insight",
    },
    {
      category: "Developer Tools",
      title: "Next-gen compiler tooling adopts Rust-based bundling for instantaneous monorepo builds",
      summary: "Benchmarking 100k LOC codebases reveals sub-second HMR and 70% lower CI server costs across enterprise teams.",
      relevance: "8.8",
      novelty: "8.6",
      source: "Tech Radar & GitHub Trending",
      time: "5h ago",
      tags: ["DevOps", "Monorepos", "Performance"],
      status: "High Signal",
    },
    {
      category: "Product & Startups",
      title: "The solo founder leverage multiplier: Building $2M ARR with autonomous marketing loops",
      summary: "How modern technical founders use continuous signal discovery and automated omnichannel scheduling to maintain global presence.",
      relevance: "9.5",
      novelty: "9.3",
      source: "Founder Journal",
      time: "6h ago",
      tags: ["Growth", "Bootstrapping", "Automation"],
      status: "Viral Potential",
    },
  ];

  const filteredSignals = signals.filter(
    (s) => activeCategory === "All" || s.category === activeCategory || activeCategory === "AI & Systems"
  );

  return (
    <section
      id="discover"
      className="py-24 sm:py-32 px-6 sm:px-8 lg:px-12 bg-white dark:bg-[#0e1118] border-b border-slate-200/80 dark:border-white/10 relative transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
        {/* Left Column: Editorial Value Pitch */}
        <div className="lg:col-span-5 flex flex-col gap-5 lg:sticky lg:top-32">
          <ScrollReveal direction="up" distance={16} duration={0.5}>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
                01 &mdash; DISCOVER
              </span>
            </div>
          </ScrollReveal>

          <SplitTextReveal
            as="h2"
            lines={["KNOW WHAT'S", "WORTH TALKING", "ABOUT."]}
            className="text-3xl sm:text-4xl md:text-5xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[1.05]"
          />

          <ScrollReveal delay={0.2} duration={0.6}>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Tell Sociq what you care about. It continuously tracks hundreds of technical publications, research papers, and social discussions to uncover high-signal ideas before they become mainstream noise.
            </p>
          </ScrollReveal>

          {/* Key Differentiator Badges */}
          <ScrollReveal delay={0.3} duration={0.65}>
            <div className="flex flex-col gap-3 pt-2">
              <div className="flex items-center gap-2.5 text-xs font-mono text-slate-700 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <span>5D Editorial Scoring (Relevance, Novelty, Depth)</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs font-mono text-slate-700 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <span>Zero Clickbait &bull; Pure Technical &amp; Industry Substance</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs font-mono text-slate-700 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <span>Direct 1-Click Send to Studio for Drafting</span>
              </div>
            </div>
          </ScrollReveal>
        </div>

        {/* Right Column: Live Discovery Radar Interface */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* Filter Pills */}
          <ScrollReveal direction="down" distance={12} duration={0.5}>
            <div className="flex items-center justify-between gap-3 flex-wrap pb-2 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#5B5BF7] dark:text-[#818cf8]" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  Live Signal Radar
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={`px-3 py-1 rounded-full text-xs font-mono transition-all ${
                      activeCategory === cat
                        ? "bg-[#111318] dark:bg-white text-white dark:text-[#111318] font-bold"
                        : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </ScrollReveal>

          {/* Primary Featured Signal Card */}
          <ScrollReveal delay={0.15} duration={0.7} distance={20}>
            <div className="bg-[#faf9fc] dark:bg-[#121620] rounded-2xl border border-slate-200 dark:border-white/10 p-6 sm:p-7 shadow-xs flex flex-col gap-5 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 transition-all">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/20 text-[#5B5BF7] dark:text-[#818cf8] text-xs font-mono font-bold uppercase tracking-wider">
                    AI INFRASTRUCTURE
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">2h ago</span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-400 text-xs font-mono font-bold">
                    RELEVANCE 9.4 / 10
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight leading-snug">
                  Open-source inference is getting faster: new speculative kernel yields 3x throughput.
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Source: Engineering AI Research Labs &bull; Isolated from 4,200 candidate discussions today. Verified for high industry impact and novel technical takeaway.
                </p>
              </div>

              {/* Signal Stats & Action Bar */}
              <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-200/80 dark:border-white/8 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                  <span>Novelty: <strong className="text-slate-800 dark:text-slate-200">9.1</strong></span>
                  <span>&bull;</span>
                  <span>Depth: <strong className="text-slate-800 dark:text-slate-200">9.5</strong></span>
                </div>

                <a
                  href="#studio"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#111318] dark:bg-white hover:bg-[#5B5BF7] dark:hover:bg-[#6B6BFF] text-white dark:text-[#111318] dark:hover:text-white rounded-lg text-xs font-mono font-bold tracking-wider uppercase transition-colors"
                >
                  <span>Draft with Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </ScrollReveal>

          {/* Secondary Signal Stream */}
          <div className="flex flex-col gap-3">
            {filteredSignals.slice(1, 3).map((sig, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: 0.25 + idx * 0.1 }}
                className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200/90 dark:border-white/8 p-4 sm:p-5 hover:border-slate-300 dark:hover:border-white/15 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex flex-col gap-1.5 max-w-lg">
                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{sig.category}</span>
                    <span>&bull;</span>
                    <span>{sig.time}</span>
                    <span>&bull;</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">Rel {sig.relevance}</span>
                  </div>
                  <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {sig.title}
                  </h4>
                </div>

                <a
                  href="#studio"
                  className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-[#5B5BF7] dark:hover:bg-[#6B6BFF] hover:text-white text-slate-700 dark:text-slate-300 text-xs font-mono font-semibold transition-colors"
                >
                  <span>Draft</span>
                  <ArrowRight className="w-3 h-3" />
                </a>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
