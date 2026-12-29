"use client";

import React, { useState } from "react";
import Link from "next/link";
import SociqLogo from "@/app/components/ui/SociqLogo";
import {
  Sparkles,
  TrendingUp,
  Sliders,
  Check,
  Send,
  ArrowRight,
  Database,
  Radio,
} from "lucide-react";

export default function GraphicalFooterRibbon() {
  const [cadence, setCadence] = useState(3);

  return (
    <footer className="relative pt-16 sm:pt-24 pb-12 sm:pb-16 px-4 sm:px-8 text-center overflow-hidden bg-white border-t border-black/8">
      <div className="max-w-[1360px] mx-auto">
        {/* Arched Ribbon Fan Container — exact Graphical UI reference layout */}
        <div className="relative h-[280px] sm:h-[340px] flex items-end justify-center mb-16 sm:mb-20 overflow-x-auto sm:overflow-visible no-scrollbar select-none">
          <div className="flex items-end justify-center min-w-[960px] -space-x-10 sm:-space-x-12 pb-4">
            {/* Card 1: Cream Onboarding (-16deg) */}
            <div
              className="w-48 sm:w-56 h-40 sm:h-48 rounded-2xl bg-[#FFF6DE] border border-[#8A2E5E]/15 p-3.5 sm:p-4 text-left shadow-md shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200"
              style={{ transform: "rotate(-16deg) translateY(24px)" }}
            >
              <span className="text-[10px] font-bold uppercase text-[#8A2E5E] tracking-wider block mb-1">
                Calibration
              </span>
              <div className="text-xs sm:text-[13px] font-bold text-[#2B0F20] leading-snug mb-3">
                Select your primary perspective:
              </div>
              <div className="space-y-1.5 text-[11px] mb-3">
                <div className="p-1.5 rounded-lg bg-white/70 font-semibold text-[#2B0F20] border border-[#8A2E5E]/10">
                  Technical Founder
                </div>
                <div className="p-1.5 rounded-lg bg-black/5 text-[#737373]">
                  High-Agency Operator
                </div>
              </div>
              <div className="w-full py-1 rounded-md bg-[#2B0F20] text-[#FFF6DE] text-[10px] font-bold text-center">
                Continue →
              </div>
            </div>

            {/* Card 2: Charcoal Signal Meter (-11deg) */}
            <div
              className="w-48 sm:w-56 h-40 sm:h-48 rounded-2xl bg-[#1C1C1C] border border-white/10 p-3.5 sm:p-4 text-left text-white shadow-md shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200"
              style={{ transform: "rotate(-11deg) translateY(12px)" }}
            >
              <div className="text-2xl sm:text-3xl font-extrabold text-[#FFC24B] mb-0.5">
                +44%
              </div>
              <div className="text-[11px] text-zinc-400 mb-2">Signal Velocity</div>
              <div className="p-2 rounded-lg bg-white/5 border border-white/8 text-[11px] text-zinc-200 line-clamp-3 mb-2 leading-tight">
                Developer discourse spike on autonomous verification vs prompt autocomplete.
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-[#10B981] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-ping" />
                <span>Tracking in Deoli & SF</span>
              </div>
            </div>

            {/* Card 3: Frosted Channel Pills (-6deg) */}
            <div
              className="w-44 sm:w-52 h-40 sm:h-48 rounded-2xl bg-white/90 backdrop-blur-md border border-black/10 p-3.5 sm:p-4 text-left shadow-md shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200"
              style={{ transform: "rotate(-6deg) translateY(4px)" }}
            >
              <span className="text-[10px] font-bold uppercase text-[#737373] tracking-wider block mb-2">
                Active Channels
              </span>
              <div className="space-y-1.5 text-xs font-semibold">
                <div className="flex items-center justify-between p-1.5 rounded-lg bg-black/4">
                  <span>LinkedIn Longform</span>
                  <span className="text-[10px] font-mono text-[#0077B5]">SYNC</span>
                </div>
                <div className="flex items-center justify-between p-1.5 rounded-lg bg-black/4">
                  <span>X / Twitter Thread</span>
                  <span className="text-[10px] font-mono text-[#171717]">DIFF</span>
                </div>
                <div className="flex items-center justify-between p-1.5 rounded-lg bg-black/4">
                  <span>Instagram Slide</span>
                  <span className="text-[10px] font-mono text-[#E1306C]">READY</span>
                </div>
              </div>
            </div>

            {/* Card 4: Violet Outline Badge (-2deg) */}
            <div
              className="w-44 sm:w-52 h-40 sm:h-48 rounded-2xl bg-[#5B5BF7] text-white p-3.5 sm:p-4 text-left shadow-lg shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200"
              style={{ transform: "rotate(-2deg) translateY(0px)" }}
            >
              <div className="flex items-center justify-between mb-3">
                <Sparkles className="w-5 h-5 text-white" />
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20">
                  94% Match
                </span>
              </div>
              <div className="text-sm font-bold leading-tight mb-2">
                Voice Model: Founder Authority
              </div>
              <p className="text-[11px] text-white/80 line-clamp-3">
                Calibrated to zero buzzwords, high empirical numbers, and deterministic test gates.
              </p>
            </div>

            {/* Card 5: Dark Test & Deploy Table (0deg) */}
            <div
              className="w-52 sm:w-60 h-40 sm:h-48 rounded-2xl bg-[#141414] border border-white/10 p-3.5 sm:p-4 text-left text-white shadow-xl shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200 font-mono text-[11px]"
              style={{ transform: "rotate(0deg) translateY(-4px)" }}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] uppercase text-zinc-400">Gate</span>
                <span className="text-[10px] uppercase text-[#10B981]">Status</span>
              </div>
              <div className="space-y-1 text-zinc-300">
                <div className="flex items-center justify-between py-0.5 border-b border-white/5">
                  <span>1. Signal Score</span>
                  <span className="text-[#10B981]">94% PASS</span>
                </div>
                <div className="flex items-center justify-between py-0.5 border-b border-white/5">
                  <span>2. Redline Diff</span>
                  <span className="text-[#10B981]">CLEAN</span>
                </div>
                <div className="flex items-center justify-between py-0.5">
                  <span>3. Memory Sync</span>
                  <span className="text-[#FFC24B]">0 DUPES</span>
                </div>
              </div>
            </div>

            {/* Card 6: Center Elevated Cadence Slider (+2deg, Highest Elevation) */}
            <div
              className="w-56 sm:w-64 h-44 sm:h-52 rounded-2xl bg-white border border-black/10 p-4 sm:p-5 text-left text-[#171717] shadow-2xl shrink-0 z-20 transition-transform hover:-translate-y-4 duration-200"
              style={{ transform: "rotate(2deg) translateY(-14px)" }}
            >
              <div className="text-center font-bold text-sm mb-3">
                Publishing Cadence
              </div>
              {/* Slider Representation */}
              <div className="p-3 rounded-full bg-black/4 flex items-center justify-between px-4 mb-3">
                {[1, 2, 3, 4, 5].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setCadence(val)}
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      cadence === val
                        ? "bg-[#F4664D] text-white scale-110 shadow-xs"
                        : "text-[#737373] hover:text-[#171717]"
                    }`}
                  >
                    {val}×
                  </button>
                ))}
              </div>
              <div className="text-[11px] text-center text-[#737373]">
                {cadence} high-conviction posts / week
              </div>
            </div>

            {/* Card 7: Activity Spike Chart (+6deg) */}
            <div
              className="w-48 sm:w-56 h-40 sm:h-48 rounded-2xl bg-[#1C1C1C] border border-white/10 p-3.5 sm:p-4 text-left text-white shadow-md shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200"
              style={{ transform: "rotate(6deg) translateY(4px)" }}
            >
              <div className="text-xs text-zinc-400 mb-1">Peak Audience Window</div>
              <div className="text-base sm:text-lg font-bold text-white mb-2">Sun 9:00 AM</div>
              {/* Line Graph Mockup */}
              <svg className="w-full h-16 text-[#F4664D]" viewBox="0 0 100 40" fill="none">
                <path
                  d="M0 35 Q 20 35, 35 25 T 55 5 T 75 30 T 100 35"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx="55" cy="5" r="3.5" fill="#FFC24B" />
              </svg>
            </div>

            {/* Card 8: Reply Comment (+10deg) */}
            <div
              className="w-48 sm:w-56 h-40 sm:h-48 rounded-2xl bg-white border border-black/10 p-3.5 sm:p-4 text-left shadow-md shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200"
              style={{ transform: "rotate(10deg) translateY(12px)" }}
            >
              <div className="text-[11px] text-[#737373] mb-1">Draft Review</div>
              <p className="text-xs font-semibold text-[#171717] leading-snug mb-3">
                “Loved the test harness breakdown. Ready to approve for dispatch.”
              </p>
              <div className="flex items-center justify-between text-[11px] text-[#737373]">
                <span>Sarah (Advisor)</span>
                <span className="w-6 h-6 rounded-full bg-[#171717] text-white flex items-center justify-center">
                  <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </div>

            {/* Card 9: Coral Voice Memo (+14deg) */}
            <div
              className="w-48 sm:w-56 h-40 sm:h-48 rounded-2xl bg-[#F4664D] text-white p-3.5 sm:p-4 text-left shadow-md shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200"
              style={{ transform: "rotate(14deg) translateY(20px)" }}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/80 mb-1">
                Audio Note
              </div>
              <div className="text-xs font-bold leading-tight mb-2">
                Keep the tone contrarian. Emphasize why code generation speed is vanity.
              </div>
              <div className="h-6 flex items-center gap-0.5">
                {[4, 12, 18, 8, 22, 14, 6, 16, 10, 4].map((h, i) => (
                  <span
                    key={i}
                    className="w-1 bg-white rounded-full"
                    style={{ height: `${h}px` }}
                  />
                ))}
              </div>
            </div>

            {/* Card 10: Dark Workspace Menu (+18deg) */}
            <div
              className="w-44 sm:w-52 h-40 sm:h-48 rounded-2xl bg-[#140B12] text-white p-3.5 sm:p-4 text-left shadow-md shrink-0 transition-transform hover:-translate-y-4 hover:z-30 duration-200 font-mono text-xs"
              style={{ transform: "rotate(18deg) translateY(28px)" }}
            >
              <div className="text-[10px] text-zinc-400 mb-2 font-sans font-bold">
                Persona Stack
              </div>
              <div className="space-y-1.5 text-zinc-300 text-[11px]">
                <div className="flex items-center gap-1.5 text-[#FFC24B]">
                  <span>•</span>
                  <span>Autonomy: Active</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span>•</span>
                  <span>Ledger: Synced</span>
                </div>
                <div className="flex items-center gap-1.5 text-[#10B981]">
                  <span>•</span>
                  <span>Dispatch: Ready</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Bottom Line — exact Graphical UI reference footer */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-6 text-sm text-[#737373]">
          <Link href="/analytics" prefetch={false} className="hover:underline font-semibold">
            Analytics
          </Link>
          <p>
            Engineered with care for autonomous digital presence •{" "}
            <Link
              href="/login"
              className="text-[#171717] hover:underline font-semibold"
            >
              SOCIQ
            </Link>{" "}
            © 2026
          </p>
        </div>
      </div>
    </footer>
  );
}
