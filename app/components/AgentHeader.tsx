"use client";

import { useEffect, useState } from "react";
import type { StatusView } from "@/app/types";
import { timeAgo } from "@/app/components/format";
import ThreeNeuralCore from "./ui/ThreeNeuralCore";
import { Activity, Radio, Cpu, Clock, Terminal, CheckCircle2 } from "lucide-react";

function useCountdown(target?: string) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!target || now === null) return "—";
  const diff = new Date(target).getTime() - now;
  if (diff <= 0) return "due now";
  const m = Math.floor(diff / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

export default function AgentHeader({ status }: { status: StatusView | null }) {
  const countdown = useCountdown(status?.nextScheduledRun);
  const isProcessing = Boolean(status?.isProcessing);

  return (
    <header className="relative rounded-3xl border border-slate-200/90 bg-white/80 p-5 md:p-6 backdrop-blur-2xl overflow-hidden shadow-sm">
      {/* Subtle Top Accent */}
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-sky-500 to-transparent" />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        {/* Left Side: 3D Core + Identity */}
        <div className="flex items-center gap-5">
          {/* 3D WebGL Neural Avatar */}
          <div className="relative w-20 h-20 md:w-22 md:h-22 rounded-2xl border border-sky-200 bg-sky-50/50 p-1 flex-shrink-0 shadow-sm overflow-hidden">
            <ThreeNeuralCore
              status={status?.status}
              isProcessing={isProcessing}
              className="w-full h-full"
            />
            {/* Live Indicator */}
            <div className="absolute bottom-1.5 right-1.5 flex items-center justify-center">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping absolute" />
              <span className="w-2 h-2 rounded-full bg-emerald-500 relative" />
            </div>
          </div>

          {/* Identity & Core Creed */}
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
                Sociq
                <span className="text-sky-700 text-xs font-mono font-medium px-2.5 py-0.5 rounded-full bg-sky-100 border border-sky-200">
                  v2.0 Autopilot Engine
                </span>
              </h1>
              <div
                className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[0.72rem] font-mono tracking-wide border ${
                  isProcessing
                    ? "bg-amber-50 border-amber-200 text-amber-700 animate-pulse"
                    : "bg-emerald-50 border-emerald-200 text-emerald-700 font-medium"
                }`}
              >
                <Radio className="w-3 h-3 animate-spin" />
                {isProcessing ? "PIPELINE ACTIVE" : "AUTONOMOUS AGENT ONLINE"}
              </div>
            </div>

            <p className="text-sm text-slate-600 font-medium">
              “Ignore the hype. Explain what actually changed.”
            </p>

            <div className="flex items-center gap-3 text-xs text-slate-500 font-mono pt-0.5 flex-wrap">
              <span className="flex items-center gap-1 text-slate-600">
                <Cpu className="w-3.5 h-3.5 text-sky-600" />
                Autonomous AI Systems Engineer
              </span>
              <span>&bull;</span>
              <span className="flex items-center gap-1 text-slate-600">
                <Terminal className="w-3.5 h-3.5 text-slate-400" />
                Continuous 48-Hour Loop
              </span>
            </div>
          </div>
        </div>

        {/* Right Side: Telemetry Stats */}
        <div className="grid grid-cols-3 gap-3 lg:border-l lg:border-slate-200 lg:pl-6">
          <div className="flex flex-col p-3 rounded-2xl bg-slate-50/80 border border-slate-200/60">
            <div className="flex items-center gap-1.5 text-[0.68rem] text-slate-500 uppercase font-mono font-medium">
              <Activity className="w-3 h-3 text-sky-600" />
              Last Discovery
            </div>
            <span className="text-sm font-semibold text-slate-900 mt-1">
              {status ? timeAgo(status.lastRunAt) : "—"}
            </span>
          </div>

          <div className="flex flex-col p-3 rounded-2xl bg-slate-50/80 border border-slate-200/60">
            <div className="flex items-center gap-1.5 text-[0.68rem] text-slate-500 uppercase font-mono font-medium">
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              Last Publication
            </div>
            <span className="text-sm font-semibold text-slate-900 mt-1">
              {status ? timeAgo(status.lastPublicationAt) : "—"}
            </span>
          </div>

          <div className="flex flex-col p-3 rounded-2xl bg-slate-50/80 border border-slate-200/60">
            <div className="flex items-center gap-1.5 text-[0.68rem] text-slate-500 uppercase font-mono font-medium">
              <Clock className="w-3 h-3 text-amber-600" />
              Next Pass
            </div>
            <span className="text-sm font-semibold text-sky-700 font-mono mt-1">
              {countdown}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
