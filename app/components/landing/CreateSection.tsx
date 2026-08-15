"use client";

import { Sparkles, Copy, Check } from "lucide-react";
import { useState } from "react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function CreateSection() {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const variants = [
    {
      platform: "LinkedIn",
      type: "Long-form Professional",
      icon: "in",
      color: "bg-[#0A66C2]",
      preview:
        "The unit economics of AI startups aren't defined by training runs—they're decided at inference time.\n\n3 key architecture shifts every founder should evaluate:\n1. Speculative decoding for 3.2x lower latency\n2. Kernel fusion on local clusters\n3. Edge caching for instant token streaming",
    },
    {
      platform: "X (Twitter)",
      type: "Concise Post / Thread",
      icon: "×",
      color: "bg-slate-950 dark:bg-white dark:text-black",
      preview:
        "Why AI inference optimization is the only metric that matters for 2026 startups:\n\nCloud GPU spend is eating your margins. Decoupling memory bandwidth from draft verification drops latency below 10ms 🧵👇",
    },
    {
      platform: "Instagram",
      type: "Carousel Concept",
      icon: "ig",
      color: "bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600",
      preview:
        "SLIDE 1: Why GPU bills are killing AI startups\nSLIDE 2: What is Speculative Decoding?\nSLIDE 3: The 3.2x Benchmark Comparison\n\nSwipe for the engineering breakdown 📲",
    },
    {
      platform: "Threads",
      type: "Conversational Post",
      icon: "@",
      color: "bg-slate-900 dark:bg-white dark:text-black",
      preview:
        "Hot take: Startups spending $50k/mo on raw cloud GPUs without kernel optimizations are throwing money away. We tested local inference and cut costs by 65%. Are you optimizing your pipeline?",
    },
  ];

  const handleCopy = (idx: number) => {
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <section
      id="studio"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-white dark:bg-[#0e1118] border-b border-slate-200/80 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-12 sm:gap-16">
        {/* Section Header */}
        <div className="flex flex-col gap-3 max-w-2xl">
          <BlurFade delay={0.05}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              SOCIQ STUDIO
            </span>
          </BlurFade>
          <SplitTextReveal
            as="h2"
            lines={["YOUR IDEA.", "MULTIPLE PLATFORMS."]}
            className="text-4xl sm:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[0.98]"
          />
          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-normal leading-relaxed">
              Give Sociq an idea. It becomes a canonical content unit and adapts into platform-native variants with calibrated tone and formatting.
            </p>
          </BlurFade>
        </div>

        {/* Studio Content Visual Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
          {/* Left 5 Columns: Canonical Content Anchor */}
          <BlurFade delay={0.3} yOffset={20} className="lg:col-span-5 w-full">
            <div className="bg-[#faf9fc] dark:bg-[#121620]/90 backdrop-blur-2xl rounded-3xl border border-slate-200/90 dark:border-white/10 p-6 sm:p-8 flex flex-col gap-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#5B5BF7] dark:text-[#818cf8]" />
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    CANONICAL IDEA
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#5B5BF7]/10 dark:bg-[#6B6BFF]/20 text-[#5B5BF7] dark:text-[#818cf8] text-[11px] font-mono font-bold">
                  Master Core
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#161a26] border border-slate-200/80 dark:border-white/8">
                <h3 className="text-lg font-bold text-slate-950 dark:text-white mb-2 leading-snug">
                  &ldquo;Why inference optimization matters for AI startups.&rdquo;
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Inference latency and hardware efficiency represent the primary operating cost bottleneck for applied AI companies. Optimizing speculative decoding and kernel scheduling unlocks real-time user UX while reducing cluster spend.
                </p>
              </div>

              <div className="pt-2 flex items-center justify-between text-xs font-mono text-slate-500 dark:text-slate-400">
                <span>Single Source of Truth</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓ Ready for Omnichannel</span>
              </div>
            </div>
          </BlurFade>

          {/* Right 7 Columns: 4 Native Platform Variants */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {variants.map((v, idx) => (
              <BlurFade key={v.platform} delay={0.35 + idx * 0.08} yOffset={20}>
                <div className="bg-white/90 dark:bg-[#121620]/90 backdrop-blur-2xl rounded-2xl p-5 border border-slate-200/90 dark:border-white/10 shadow-xs flex flex-col justify-between gap-4 hover:border-[#5B5BF7]/40 dark:hover:border-[#6B6BFF]/40 transition-all group">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className={`w-6 h-6 rounded-lg ${v.color} flex items-center justify-center text-white text-xs font-bold font-mono`}>
                        {v.icon}
                      </span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{v.platform}</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300">
                      {v.type}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line line-clamp-4">
                    {v.preview}
                  </p>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/8 text-[11px] font-mono">
                    <span className="text-[#5B5BF7] dark:text-[#818cf8] font-semibold">Calibrated Tone</span>
                    <button
                      onClick={() => handleCopy(idx)}
                      className="flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600 font-bold">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </BlurFade>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
