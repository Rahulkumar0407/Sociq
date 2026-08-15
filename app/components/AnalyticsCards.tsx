"use client";

import type { StatusView } from "@/app/types";
import SelectivityGauge from "./ui/SelectivityGauge";
import { Compass, ShieldX, Sparkles, Filter } from "lucide-react";

export default function AnalyticsCards({ status }: { status: StatusView | null }) {
  const m = status?.metrics;
  const discovered = m?.topicsDiscovered ?? 0;
  const rejected = m?.topicsRejected ?? 0;
  const published = m?.postsPublished ?? 0;
  const avoided = m?.duplicatesAvoided ?? 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Top Gauge + Metrics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left: Circular Selectivity Radial Gauge */}
        <div className="lg:col-span-1">
          <SelectivityGauge
            discovered={discovered}
            rejected={rejected}
            published={published}
            className="h-full"
          />
        </div>

        {/* Right: 4 Metrics Grid */}
        <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* 1. Topics Discovered */}
          <div className="relative flex flex-col justify-between p-4 rounded-2xl border border-slate-200 bg-white/80 backdrop-blur-xl shadow-sm hover:border-sky-300 transition-all duration-200">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[0.68rem] uppercase font-mono font-medium tracking-wider">
                Discovered
              </span>
              <Compass className="w-4 h-4 text-sky-600" />
            </div>
            <div className="mt-3">
              <span className="text-2xl md:text-3xl font-extrabold font-mono text-slate-900 tracking-tight">
                {discovered}
              </span>
              <p className="text-[0.72rem] text-slate-500 mt-0.5 font-medium">
                Multi-source stream
              </p>
            </div>
          </div>

          {/* 2. Topics Rejected */}
          <div className="relative flex flex-col justify-between p-4 rounded-2xl border border-slate-200 bg-white/80 backdrop-blur-xl shadow-sm hover:border-rose-300 transition-all duration-200">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[0.68rem] uppercase font-mono font-medium tracking-wider">
                Rejected
              </span>
              <ShieldX className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-3">
              <span className="text-2xl md:text-3xl font-extrabold font-mono text-rose-600 tracking-tight">
                {rejected}
              </span>
              <p className="text-[0.72rem] text-slate-500 mt-0.5 font-medium">
                {m?.rejectionRate ?? "0%"} filtered
              </p>
            </div>
          </div>

          {/* 3. Posts Published */}
          <div className="relative flex flex-col justify-between p-4 rounded-2xl border border-slate-200 bg-white/80 backdrop-blur-xl shadow-sm hover:border-emerald-300 transition-all duration-200">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[0.68rem] uppercase font-mono font-medium tracking-wider">
                Published
              </span>
              <Sparkles className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-3">
              <span className="text-2xl md:text-3xl font-extrabold font-mono text-emerald-600 tracking-tight">
                {published}
              </span>
              <p className="text-[0.72rem] text-slate-500 mt-0.5 font-medium">
                {m?.topicsQueued ?? 0} in queue
              </p>
            </div>
          </div>

          {/* 4. Duplicates Avoided */}
          <div className="relative flex flex-col justify-between p-4 rounded-2xl border border-slate-200 bg-white/80 backdrop-blur-xl shadow-sm hover:border-indigo-300 transition-all duration-200">
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-[0.68rem] uppercase font-mono font-medium tracking-wider">
                Deduplicated
              </span>
              <Filter className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-3">
              <span className="text-2xl md:text-3xl font-extrabold font-mono text-indigo-600 tracking-tight">
                {avoided}
              </span>
              <p className="text-[0.72rem] text-slate-500 mt-0.5 font-medium">
                Memory fingerprinted
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
