"use client";

import { Lightbulb, FileText, Layers, Send, Image as ImageIcon } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function ContentArchitectureSection() {
  return (
    <section
      id="architecture"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-[#faf9f6] dark:bg-[#0B0D12] border-b border-slate-200/80 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-12 sm:gap-16">
        {/* Section Header */}
        <div className="flex flex-col gap-3 max-w-2xl">
          <BlurFade delay={0.05}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              UNIFIED ENGINE
            </span>
          </BlurFade>
          <SplitTextReveal
            as="h2"
            lines={["ONE CORE ARCHITECTURE.", "UNLIMITED OUTPUT."]}
            className="text-4xl sm:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[0.98]"
          />
          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 font-normal leading-relaxed">
              One central content model powers both Studio and Autopilot workflows, ensuring zero repetitive data entry.
            </p>
          </BlurFade>
        </div>

        {/* Visual Architecture Node Flow */}
        <BlurFade delay={0.3} yOffset={20}>
          <div className="bg-white/90 dark:bg-[#121620]/90 backdrop-blur-2xl rounded-3xl p-6 sm:p-10 border border-slate-200/90 dark:border-white/10 shadow-sm">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 relative">
              {/* Node 1: Content Idea */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/8 flex flex-col gap-3 relative">
                <div className="flex items-center gap-2 text-xs font-mono text-[#5B5BF7] dark:text-[#818cf8] font-bold">
                  <Lightbulb className="w-4 h-4" />
                  <span>CONTENT IDEA</span>
                </div>
                <h4 className="text-sm font-bold text-slate-950 dark:text-white">Discovered Topic / Seed</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Scanned research signals, trends, or user prompts.
                </p>
              </div>

              {/* Node 2: Canonical Content + Media */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/8 flex flex-col gap-3 relative">
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                  <FileText className="w-4 h-4" />
                  <span>CANONICAL CONTENT</span>
                </div>
                <h4 className="text-sm font-bold text-slate-950 dark:text-white">Core Master Thesis</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  5D Quality verified single source of truth.
                </p>
                <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-center gap-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  <ImageIcon className="w-3.5 h-3.5 text-sky-500" />
                  <span>+ Linked Media Asset</span>
                </div>
              </div>

              {/* Node 3: Content Variant */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/8 flex flex-col gap-3 relative">
                <div className="flex items-center gap-2 text-xs font-mono text-violet-600 dark:text-violet-400 font-bold">
                  <Layers className="w-4 h-4" />
                  <span>CONTENT VARIANT</span>
                </div>
                <h4 className="text-sm font-bold text-slate-950 dark:text-white">Native Formats</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  LinkedIn articles, X threads, Instagram carousels.
                </p>
              </div>

              {/* Node 4: Publication */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200/80 dark:border-white/8 flex flex-col gap-3 relative">
                <div className="flex items-center gap-2 text-xs font-mono text-sky-600 dark:text-sky-400 font-bold">
                  <Send className="w-4 h-4" />
                  <span>PUBLICATION</span>
                </div>
                <h4 className="text-sm font-bold text-slate-950 dark:text-white">Scheduled Sync</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Queued for optimal velocity delivery across channels.
                </p>
              </div>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
