"use client";

import { AlertCircle, ArrowRight, CheckCircle2, Layers } from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

export default function OldWaySection() {
  const chaosScraps = [
    { title: "Bookmarks & Feeds", text: "180+ saved tabs across X, newsletters, and Reddit. 0 synthesis.", icon: "🔖" },
    { title: "Scattered Notes", text: "Half-baked bullet points in Apple Notes and Notion pages.", icon: "📝" },
    { title: "Generic AI Prompts", text: "Pasting raw ideas into ChatGPT, getting hollow, generic copy.", icon: "🤖" },
    { title: "Manual Rewrites", text: "Rewriting the same concept manually for LinkedIn, X, and Instagram.", icon: "✍️" },
    { title: "Disconnected Schedulers", text: "Jumping between Buffer, Hootsuite, and spreadsheets. Broken cadence.", icon: "📅" },
  ];

  const sociqPillars = [
    { step: "01", name: "DISCOVER", detail: "Scans 4.2k industry sources for high-conviction signals" },
    { step: "02", name: "THINK", detail: "Filters through your verified persona voice & guardrails" },
    { step: "03", name: "CREATE", detail: "Synthesizes one canonical thesis—zero fluff or AI slop" },
    { step: "04", name: "ADAPT", detail: "Formats native variants with calibrated hooks & character limits" },
    { step: "05", name: "PUBLISH", detail: "Orchestrates peak velocity scheduling or assisted sign-off" },
  ];

  return (
    <section
      id="problem"
      className="py-24 sm:py-32 px-4 sm:px-6 lg:px-8 bg-white dark:bg-[#0A0C11] border-t border-b border-slate-200/80 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-14 sm:gap-20">
        {/* Editorial Section Header */}
        <div className="max-w-3xl flex flex-col gap-4">
          <BlurFade delay={0.05}>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
              THE STRUCTURAL BOTTLENECK
            </span>
          </BlurFade>

          <SplitTextReveal
            as="h2"
            lines={["FRAGMENTED NOISE VS.", "ONE INTELLIGENT SYSTEM."]}
            className="text-4xl sm:text-6xl font-black text-slate-950 dark:text-white tracking-tight uppercase leading-[0.96]"
          />

          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Your ideas are currently scattered across notes, chat windows, tabs, and spreadsheets.
              Context switching kills creative momentum. SOCIQ replaces the fragmented clutter with a single autonomous brain.
            </p>
          </BlurFade>
        </div>

        {/* Asymmetric Side-by-Side Comparison Canvas */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
          {/* Left 6 Columns: The Chaotic Old Way */}
          <BlurFade delay={0.25} yOffset={20} className="lg:col-span-6 h-full">
            <div className="h-full p-6 sm:p-8 rounded-3xl bg-slate-50/90 dark:bg-white/[0.02] border border-dashed border-rose-300/60 dark:border-rose-500/20 flex flex-col justify-between gap-6 relative">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider">
                  <AlertCircle className="w-4 h-4" />
                  <span>The Old Way · Scattered Chaos</span>
                </div>
                <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-400 font-bold">
                  High Friction
                </span>
              </div>

              {/* Scattered Tool Chips */}
              <div className="flex flex-col gap-3">
                {chaosScraps.map((c) => (
                  <div
                    key={c.title}
                    className="p-3.5 rounded-xl bg-white/90 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/5 flex items-start gap-3"
                  >
                    <span className="text-lg select-none">{c.icon}</span>
                    <div className="flex flex-col">
                      <h3 className="text-xs font-mono font-bold text-slate-900 dark:text-white uppercase tracking-wide">
                        {c.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {c.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-white/5 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>Result: Exhaustion &amp; Inconsistent Presence</span>
                <span className="text-rose-600 dark:text-rose-400 font-bold">8+ Hours Lost / Wk</span>
              </div>
            </div>
          </BlurFade>

          {/* Right 6 Columns: The SOCIQ Unified System */}
          <BlurFade delay={0.35} yOffset={20} className="lg:col-span-6 h-full">
            <div className="h-full p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#10141F] border border-slate-200/90 dark:border-white/12 shadow-xl shadow-slate-950/5 dark:shadow-2xl flex flex-col justify-between gap-6 relative">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#5B5BF7] dark:text-[#818cf8] uppercase tracking-wider">
                  <Layers className="w-4 h-4" />
                  <span>The SOCIQ Way · Unified Brain</span>
                </div>
                <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>Zero Context Switching</span>
                </span>
              </div>

              {/* The Coherent System Track */}
              <div className="flex flex-col gap-3">
                {sociqPillars.map((p) => (
                  <div
                    key={p.step}
                    className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-white/5 border border-slate-200/80 dark:border-white/8 flex items-center justify-between gap-3 group hover:border-[#5B5BF7]/50 transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-bold text-[#5B5BF7] dark:text-[#818cf8]">
                        {p.step}
                      </span>
                      <div>
                        <h3 className="text-xs font-mono font-bold text-slate-950 dark:text-white uppercase tracking-wider">
                          {p.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          {p.detail}
                        </p>
                      </div>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>One Sovereign Operating System</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">100% Coherent Rep</span>
              </div>
            </div>
          </BlurFade>
        </div>
      </div>
    </section>
  );
}
