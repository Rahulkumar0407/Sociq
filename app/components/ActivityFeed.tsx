"use client";

import { motion } from "motion/react";
import type { ActivityItem } from "@/app/types";
import { timeAgo } from "@/app/components/format";
import { Terminal, ShieldAlert, Sparkles, Filter, CheckCircle2, Search, type LucideIcon } from "lucide-react";

const EVENT_META: Record<
  string,
  { color: string; bg: string; border: string; label: string; icon: LucideIcon }
> = {
  discovery_started: {
    color: "#0284c7",
    bg: "rgba(2, 132, 199, 0.08)",
    border: "rgba(2, 132, 199, 0.25)",
    label: "DISCOVERY",
    icon: Search,
  },
  topic_discovered: {
    color: "#0284c7",
    bg: "rgba(2, 132, 199, 0.08)",
    border: "rgba(2, 132, 199, 0.25)",
    label: "DISCOVERED",
    icon: Search,
  },
  duplicate_detected: {
    color: "#475569",
    bg: "rgba(71, 85, 105, 0.08)",
    border: "rgba(71, 85, 105, 0.2)",
    label: "DEDUPLICATED",
    icon: Filter,
  },
  topic_evaluated: {
    color: "#4f46e5",
    bg: "rgba(79, 70, 229, 0.08)",
    border: "rgba(79, 70, 229, 0.25)",
    label: "EVALUATED",
    icon: Terminal,
  },
  topic_rejected: {
    color: "#e11d48",
    bg: "rgba(225, 29, 72, 0.08)",
    border: "rgba(225, 29, 72, 0.25)",
    label: "REJECTED",
    icon: ShieldAlert,
  },
  topic_accepted: {
    color: "#059669",
    bg: "rgba(5, 150, 105, 0.08)",
    border: "rgba(5, 150, 105, 0.25)",
    label: "ACCEPTED",
    icon: Sparkles,
  },
  research_completed: {
    color: "#0284c7",
    bg: "rgba(2, 132, 199, 0.08)",
    border: "rgba(2, 132, 199, 0.25)",
    label: "RESEARCHED",
    icon: Terminal,
  },
  post_generated: {
    color: "#0284c7",
    bg: "rgba(2, 132, 199, 0.08)",
    border: "rgba(2, 132, 199, 0.25)",
    label: "DRAFTED",
    icon: Sparkles,
  },
  validation_failed: {
    color: "#d97706",
    bg: "rgba(217, 119, 6, 0.08)",
    border: "rgba(217, 119, 6, 0.25)",
    label: "INVALID",
    icon: ShieldAlert,
  },
  post_published: {
    color: "#059669",
    bg: "rgba(5, 150, 105, 0.12)",
    border: "rgba(5, 150, 105, 0.35)",
    label: "PUBLISHED",
    icon: CheckCircle2,
  },
  cadence_deferred: {
    color: "#d97706",
    bg: "rgba(217, 119, 6, 0.08)",
    border: "rgba(217, 119, 6, 0.25)",
    label: "QUEUED",
    icon: Terminal,
  },
  cycle_completed: {
    color: "#059669",
    bg: "rgba(5, 150, 105, 0.08)",
    border: "rgba(5, 150, 105, 0.25)",
    label: "CYCLE END",
    icon: CheckCircle2,
  },
  error: {
    color: "#e11d48",
    bg: "rgba(225, 29, 72, 0.08)",
    border: "rgba(225, 29, 72, 0.25)",
    label: "ERROR",
    icon: ShieldAlert,
  },
};

export default function ActivityFeed({
  activities,
}: {
  activities: ActivityItem[];
}) {
  return (
    <div className="relative rounded-3xl border border-slate-200 bg-white/90 p-5 backdrop-blur-xl flex flex-col h-full overflow-hidden shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-sky-600" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 font-mono">
            Autonomous Telemetry
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-mono text-slate-600 font-semibold">
            {activities.length} Events
          </span>
        </div>
      </div>

      {/* Terminal Stream */}
      <div className="flex-1 overflow-y-auto max-h-[580px] pr-1 flex flex-col gap-2 scrollbar-thin">
        {activities.length === 0 ? (
          <div className="p-8 text-center text-slate-400 font-mono text-xs">
            Awaiting autonomous cycle telemetry...
          </div>
        ) : (
          activities.map((a, idx) => {
            const meta = EVENT_META[a.event] ?? {
              color: "#475569",
              bg: "rgba(71, 85, 105, 0.08)",
              border: "rgba(71, 85, 105, 0.2)",
              label: a.event.toUpperCase(),
              icon: Terminal,
            };
            const Icon = meta.icon;

            return (
              <motion.div
                key={a._id || idx}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2 }}
                className="rounded-2xl border border-slate-200/70 bg-slate-50/60 p-3 hover:bg-white hover:shadow-2xs transition-all"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[0.65rem] font-mono font-bold border"
                    style={{
                      color: meta.color,
                      backgroundColor: meta.bg,
                      borderColor: meta.border,
                    }}
                  >
                    <Icon className="w-2.5 h-2.5" />
                    {meta.label}
                  </span>

                  <span className="text-[0.68rem] text-slate-400 font-mono ml-auto">
                    {timeAgo(a.timestamp)}
                  </span>
                </div>

                {a.topicTitle && (
                  <p className="mt-1.5 text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                    {a.topicTitle}
                  </p>
                )}

                {a.reason && (
                  <p className="mt-1 text-[0.72rem] text-slate-600 leading-snug line-clamp-2 italic">
                    {a.reason}
                  </p>
                )}

                {a.score !== undefined && (
                  <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[0.7rem]">
                    <span className="text-slate-500">Editorial Score:</span>
                    <span
                      className="font-bold"
                      style={{ color: meta.color }}
                    >
                      {a.score} / 100
                    </span>
                  </div>
                )}
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
}
