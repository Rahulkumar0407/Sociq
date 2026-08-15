"use client";

import { motion } from "motion/react";

interface SelectivityGaugeProps {
  discovered: number;
  rejected: number;
  published: number;
  className?: string;
}

export default function SelectivityGauge({
  discovered,
  rejected,
  published,
  className = "",
}: SelectivityGaugeProps) {
  const total = Math.max(discovered, 1);
  const acceptanceRate = ((published / total) * 100).toFixed(1);
  const rejectionRate = ((rejected / total) * 100).toFixed(1);

  // SVG Circle calculations
  const size = 115;
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const acceptedStrokeDashoffset =
    circumference - (Math.min(published / total, 1) * circumference);

  return (
    <div
      className={`relative flex items-center gap-4 p-4 rounded-2xl border border-slate-200 bg-white/80 backdrop-blur-xl shadow-sm ${className}`}
    >
      <div className="relative w-[105px] h-[105px] flex-shrink-0 flex items-center justify-center">
        <svg className="w-full h-full -rotate-90" viewBox={`0 0 ${size} ${size}`}>
          {/* Base Track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#f1f5f9"
            strokeWidth={strokeWidth}
            fill="none"
          />
          {/* Rejection Track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#fecdd3"
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={0}
          />
          {/* Accepted Accent */}
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#0284c7"
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: acceptedStrokeDashoffset }}
            transition={{ duration: 1.5, ease: "easeOut" }}
            strokeLinecap="round"
          />
        </svg>

        {/* Center Percentage Display */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[1.1rem] font-extrabold tracking-tight text-slate-900 font-mono">
            {acceptanceRate}%
          </span>
          <span className="text-[0.6rem] uppercase tracking-wider text-sky-700 font-mono font-bold">
            Accepted
          </span>
        </div>
      </div>

      {/* Rationale Stats */}
      <div className="flex flex-col gap-1 flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <span className="text-[0.7rem] text-slate-500 uppercase tracking-wider font-mono font-medium">
            Editorial Gate
          </span>
          <span className="text-[0.68rem] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-mono font-semibold border border-rose-200">
            {rejectionRate}% Filtered
          </span>
        </div>
        <p className="text-xs text-slate-600 leading-snug">
          Sociq filters out 90%+ of AI marketing fluff and wrapper announcements.
        </p>
        <div className="flex items-center gap-3 text-xs text-slate-500 font-mono pt-1">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-600" />
            <span className="font-medium text-slate-700">{published} Published</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500" />
            <span className="font-medium text-slate-700">{rejected} Rejected</span>
          </div>
        </div>
      </div>
    </div>
  );
}
