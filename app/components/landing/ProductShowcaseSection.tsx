"use client";

import { useState } from "react";
import {
  LayoutDashboard,
  Sparkles,
  Send,
  Calendar as CalendarIcon,
  Zap,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";
import BlurFade from "@/app/components/ui/BlurFade";
import SplitTextReveal from "@/app/components/ui/SplitTextReveal";

type ProductTab = "command" | "studio" | "assisted" | "schedule";

export default function ProductShowcaseSection() {
  const [activeTab, setActiveTab] = useState<ProductTab>("command");

  return (
    <section
      id="product-preview"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-8 bg-transparent dark:bg-[#0B0D12] text-[#2B0F20] dark:text-white border-b border-[#8A2E5E]/15 dark:border-white/10 transition-colors duration-200"
    >
      <div className="max-w-[1280px] mx-auto flex flex-col gap-12 sm:gap-16">
        {/* Section Header */}
        <div className="max-w-3xl flex flex-col gap-3">
          <BlurFade delay={0.05}>
            <span className="font-accent text-sm font-semibold tracking-wider text-[#8A2E5E] dark:text-[#FFC24B]">
              Real Product Proof
            </span>
          </BlurFade>

          <SplitTextReveal
            as="h2"
            lines={[
              { text: "INSIDE THE", font: "display", className: "font-black uppercase tracking-tight leading-[0.96]" },
              { text: "SOCIQ DASHBOARD.", font: "display", className: "font-black uppercase tracking-tight leading-[0.96]" },
            ]}
            className="text-3xl sm:text-5xl lg:text-6xl font-display font-black text-[#2B0F20] dark:text-white tracking-tight uppercase leading-[0.96]"
          />

          <BlurFade delay={0.2}>
            <p className="text-base sm:text-lg text-[#522541] dark:text-slate-300 leading-relaxed">
              No fake analytics or fabricated graphs. Here is the actual interface you command.
            </p>
          </BlurFade>
        </div>

        {/* Feature Selector Tabs */}
        <div className="flex flex-wrap items-center gap-2.5">
          {[
            { id: "command" as const, label: "01. Persona Command Card", icon: LayoutDashboard },
            { id: "studio" as const, label: "02. Content Studio", icon: Sparkles },
            { id: "assisted" as const, label: "03. Assisted Publishing", icon: Send },
            { id: "schedule" as const, label: "04. Peak Velocity Schedule", icon: CalendarIcon },
          ].map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 sm:px-5 py-2.5 rounded-2xl text-xs font-mono font-bold uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A2E5E]/50 ${
                  isSelected
                    ? "bg-[#8A2E5E] dark:bg-white text-white dark:text-[#111318] shadow-md scale-[1.01]"
                    : "bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/15 dark:border-white/8 text-[#6E3855] dark:text-slate-300 hover:text-[#2B0F20] dark:hover:text-white"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isSelected ? "text-[#FFC24B]" : "text-[#F4664D]"}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Product Frame Wrapper */}
        <BlurFade delay={0.3} yOffset={20} className="w-full">
          <div className="w-full rounded-3xl bg-[#FFFDF7] dark:bg-[#0F121B] border border-[#8A2E5E]/20 dark:border-white/12 shadow-2xl shadow-[#8A2E5E]/10 dark:shadow-black/60 overflow-hidden">
            {/* Window Header */}
            <div className="px-5 py-3 border-b border-[#8A2E5E]/10 dark:border-white/8 bg-[#FFF6DE]/90 dark:bg-white/[0.02] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[#F4664D]" />
                <span className="w-3 h-3 rounded-full bg-[#FFC24B]" />
                <span className="w-3 h-3 rounded-full bg-[#8A2E5E]" />
                <span className="ml-3 text-[11px] font-mono text-[#6E3855] dark:text-slate-400 hidden sm:inline">
                  https://app.sociq.ai/dashboard
                </span>
              </div>
              <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[#FFC24B]/20 text-[#2B0F20] dark:text-emerald-400 font-bold">
                ENGINE ONLINE · AUTONOMOUS
              </span>
            </div>

            {/* Product Canvas Content */}
            <div className="p-6 sm:p-10 min-h-[400px] flex flex-col justify-center">
              {/* TAB 1: PERSONA COMMAND CARD */}
              {activeTab === "command" && (
                <div className="flex flex-col gap-6 max-w-4xl mx-auto w-full">
                  <div className="p-6 sm:p-8 rounded-3xl bg-[#FFF6DE]/80 dark:bg-[#141824] border border-[#8A2E5E]/15 dark:border-white/10 shadow-xs flex flex-col gap-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#8A2E5E]/10 dark:border-white/8">
                      <div className="flex items-center gap-4">
                        <div className="w-13 h-13 rounded-2xl bg-[#FFC24B] text-[#2B0F20] font-mono font-bold text-lg flex items-center justify-center shadow-xs border border-[#FFC24B]/40">
                          RK
                        </div>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-bold text-[#2B0F20] dark:text-white">
                              Rahul Kumar
                            </h3>
                            <span className="px-2.5 py-0.5 rounded-full bg-[#FFC24B]/20 text-[#2B0F20] dark:text-emerald-400 text-[10px] font-mono font-bold">
                              AUTONOMOUS MODE
                            </span>
                          </div>
                          <span className="text-xs font-mono text-[#6E3855]">
                            Persona: Tech &amp; Software Architecture Creator
                          </span>
                        </div>
                      </div>

                      {/* Mode Switcher Pill */}
                      <div className="flex items-center p-1 rounded-full bg-[#FFFDF7] dark:bg-white/8 border border-[#8A2E5E]/15 self-start sm:self-auto">
                        <span className="px-4 py-1.5 rounded-full bg-[#8A2E5E] text-white text-xs font-mono font-bold shadow-xs">
                          AUTONOMOUS
                        </span>
                        <span className="px-4 py-1.5 rounded-full text-[#6E3855] text-xs font-mono font-bold">
                          MANUAL
                        </span>
                      </div>
                    </div>

                    {/* Telemetry Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="p-4 rounded-2xl bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/10 dark:border-white/8">
                        <span className="text-[10px] font-mono text-[#8A2E5E] uppercase font-bold block mb-1">
                          Current Phase
                        </span>
                        <span className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#F4664D] animate-pulse" />
                          <span>EVALUATING TOPICS</span>
                        </span>
                      </div>

                      <div className="p-4 rounded-2xl bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/10 dark:border-white/8">
                        <span className="text-[10px] font-mono text-[#8A2E5E] uppercase font-bold block mb-1">
                          Next Cycle
                        </span>
                        <span className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#F4664D]" />
                          <span>In 38 minutes</span>
                        </span>
                      </div>

                      <div className="p-4 rounded-2xl bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/10 dark:border-white/8 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-mono text-[#8A2E5E] uppercase font-bold block mb-1">
                            Manual Trigger
                          </span>
                          <span className="text-xs font-mono text-[#6E3855] dark:text-slate-400">
                            Run engine on demand
                          </span>
                        </div>
                        <span className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FFC24B] to-[#F4664D] text-[#2B0F20] text-xs font-mono font-bold flex items-center gap-1 border border-[#FFC24B]/30">
                          <Zap className="w-3.5 h-3.5 text-[#2B0F20]" />
                          <span>Run Now</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: CONTENT STUDIO */}
              {activeTab === "studio" && (
                <div className="flex flex-col gap-6 max-w-4xl mx-auto w-full">
                  <div className="p-6 sm:p-8 rounded-3xl bg-[#FFF6DE]/80 dark:bg-[#141824] border border-[#8A2E5E]/15 dark:border-white/10 shadow-xs flex flex-col gap-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white uppercase tracking-wider flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#F4664D]" />
                        <span>Core Post Idea</span>
                      </span>
                      <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#FFC24B]/20 text-[#2B0F20] dark:text-emerald-400 font-bold">
                        Persona Verified
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl bg-[#FFFDF7] dark:bg-[#1a2030] border border-[#8A2E5E]/15 dark:border-white/8 text-xs sm:text-sm font-sans text-[#2B0F20] dark:text-slate-200 leading-relaxed">
                      &ldquo;Autonomous AI agents are shifting from experimental curiosities to core software infrastructure. Engineering teams adopting agentic workflows build faster with continuous background test runs.&rdquo;
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3.5 rounded-xl bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/10 dark:border-white/8 flex flex-col gap-1">
                        <span className="text-xs font-mono font-bold text-[#0A66C2]">LinkedIn Article</span>
                        <span className="text-[10px] font-mono text-[#6E3855]">420 / 3,000 chars</span>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/10 dark:border-white/8 flex flex-col gap-1">
                        <span className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white">X Thread</span>
                        <span className="text-[10px] font-mono text-[#6E3855]">165 / 280 chars</span>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/10 dark:border-white/8 flex flex-col gap-1">
                        <span className="text-xs font-mono font-bold text-[#F4664D]">Instagram Carousel</span>
                        <span className="text-[10px] font-mono text-[#6E3855]">220 / 2,200 chars</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: ASSISTED PUBLISHING */}
              {activeTab === "assisted" && (
                <div className="flex flex-col gap-6 max-w-4xl mx-auto w-full">
                  <div className="p-6 sm:p-8 rounded-3xl bg-[#FFF6DE]/80 dark:bg-[#141824] border border-[#8A2E5E]/15 dark:border-white/10 shadow-xs flex flex-col gap-5">
                    <div className="p-4 rounded-2xl bg-[#FFC24B]/20 border border-[#FFC24B]/40 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5 text-xs font-mono text-[#2B0F20] font-bold">
                        <span className="w-2 h-2 rounded-full bg-[#F4664D] animate-pulse" />
                        <span>ACTION REQUIRED: LinkedIn post is ready for your review</span>
                      </div>
                      <span className="px-3 py-1 rounded-xl bg-[#FFC24B] text-[#2B0F20] font-mono font-bold text-xs border border-[#FFC24B]/40">
                        Review &amp; Publish
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl bg-[#FFFDF7] dark:bg-[#1a2030] border border-[#8A2E5E]/15 dark:border-white/8 flex flex-col gap-4">
                      <div className="flex items-center justify-between text-xs font-mono text-[#6E3855]">
                        <span>Destination: <strong>LinkedIn Profile</strong></span>
                        <span>Mode: <strong>Human Sign-Off</strong></span>
                      </div>

                      <div className="p-3 rounded-xl bg-[#FFF6DE]/90 dark:bg-white/5 text-xs text-[#2B0F20] dark:text-slate-300">
                        Autonomous AI agents are shifting from experimental curiosities to core software infrastructure...
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2">
                          <button className="px-3.5 py-2 rounded-xl bg-[#F9EED4] dark:bg-white/10 text-xs font-mono font-bold text-[#2B0F20] flex items-center gap-1.5 border border-[#8A2E5E]/15">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#F4664D]" />
                            <span>1-Click Copy Post</span>
                          </button>
                          <button className="px-3.5 py-2 rounded-xl bg-[#0A66C2] text-white text-xs font-mono font-bold flex items-center gap-1.5">
                            <span>Open LinkedIn</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="px-3 py-1.5 rounded-xl bg-[#8A2E5E]/10 text-[#8A2E5E] dark:text-emerald-400 text-xs font-mono font-bold">
                          &check; Mark as Published
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: PEAK VELOCITY SCHEDULE */}
              {activeTab === "schedule" && (
                <div className="flex flex-col gap-6 max-w-4xl mx-auto w-full">
                  <div className="p-6 sm:p-8 rounded-3xl bg-[#FFF6DE]/80 dark:bg-[#141824] border border-[#8A2E5E]/15 dark:border-white/10 shadow-xs flex flex-col gap-4">
                    <div className="flex items-center justify-between pb-3 border-b border-[#8A2E5E]/10 dark:border-white/8">
                      <span className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white uppercase tracking-wider">
                        Upcoming Omnichannel Queue
                      </span>
                      <span className="text-[11px] font-mono text-[#8A2E5E] dark:text-[#818cf8] font-bold">
                        Optimized Engagement Timing
                      </span>
                    </div>

                    <div className="flex flex-col gap-2.5">
                      {[
                        { time: "Tomorrow · 09:30 AM", channel: "LinkedIn", title: "Why AI agents are transforming software delivery in 2026", status: "Auto-Sync Queued" },
                        { time: "Tomorrow · 12:15 PM", channel: "X (Twitter)", title: "AI agents aren't just writing code. They're restructuring software delivery", status: "Assisted Sign-Off" },
                        { time: "Wednesday · 18:30 PM", channel: "Instagram", title: "Visual breakdown: The 3 phases of autonomous software delivery", status: "Auto-Sync Queued" },
                      ].map((slot, i) => (
                        <div
                          key={i}
                          className="p-3 rounded-xl bg-[#FFFDF7] dark:bg-white/5 border border-[#8A2E5E]/10 dark:border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                            <span className="text-xs font-mono font-bold text-[#8A2E5E] dark:text-[#818cf8] min-w-[140px]">
                              {slot.time}
                            </span>
                            <span className="text-xs font-mono font-bold text-[#2B0F20] dark:text-white px-2 py-0.5 rounded bg-[#FFF6DE] dark:bg-white/10 border border-[#8A2E5E]/10 self-start">
                              {slot.channel}
                            </span>
                            <span className="text-xs text-[#522541] dark:text-slate-300 font-sans line-clamp-1">
                              {slot.title}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-[#8A2E5E] dark:text-emerald-400 font-bold self-end sm:self-auto">
                            {slot.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Bar */}
            <div className="px-6 py-3.5 bg-[#FFF6DE]/90 dark:bg-white/[0.03] border-t border-[#8A2E5E]/10 dark:border-white/8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-mono text-[#6E3855]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#F4664D]" />
                <span>Verified SOCIQ Interface Proof</span>
              </span>
              <span>100% Persona &amp; Security Guardrails</span>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
