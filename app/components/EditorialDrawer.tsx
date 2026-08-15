"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type { TopicView } from "@/app/types";
import { timeAgo, sourceColor } from "@/app/components/format";
import ScoreBars from "@/app/components/ScoreBars";
import {
  ShieldAlert,
  CheckCircle2,
  X,
  Search,
  Filter,
  ExternalLink,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

const STATUS_META: Record<
  string,
  { color: string; bg: string; border: string; label: string; icon: LucideIcon }
> = {
  REJECTED: {
    color: "#e11d48",
    bg: "rgba(225, 29, 72, 0.08)",
    border: "rgba(225, 29, 72, 0.25)",
    label: "REJECTED",
    icon: ShieldAlert,
  },
  ACCEPTED: {
    color: "#059669",
    bg: "rgba(5, 150, 105, 0.08)",
    border: "rgba(5, 150, 105, 0.25)",
    label: "ACCEPTED",
    icon: CheckCircle2,
  },
  PUBLISHED: {
    color: "#059669",
    bg: "rgba(5, 150, 105, 0.08)",
    border: "rgba(5, 150, 105, 0.25)",
    label: "PUBLISHED",
    icon: Sparkles,
  },
  QUEUED: {
    color: "#d97706",
    bg: "rgba(217, 119, 6, 0.08)",
    border: "rgba(217, 119, 6, 0.25)",
    label: "QUEUED",
    icon: Filter,
  },
  EVALUATED: {
    color: "#4f46e5",
    bg: "rgba(79, 70, 229, 0.08)",
    border: "rgba(79, 70, 229, 0.25)",
    label: "EVALUATED",
    icon: Filter,
  },
  DISCOVERED: {
    color: "#0284c7",
    bg: "rgba(2, 132, 199, 0.08)",
    border: "rgba(2, 132, 199, 0.25)",
    label: "DISCOVERED",
    icon: Search,
  },
};

export default function EditorialDrawer({
  topics,
  trigger,
}: {
  topics: TopicView[];
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"ALL" | "REJECTED" | "ACCEPTED" | "QUEUED">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = topics
    .filter((t) => (filter === "ALL" ? true : t.status === filter))
    .filter((t) =>
      searchQuery
        ? t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.rejectionReason?.toLowerCase().includes(searchQuery.toLowerCase())
        : true
    );

  return (
    <>
      <div onClick={() => setOpen(true)} className="cursor-pointer">
        {trigger}
      </div>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex justify-end">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs"
              onClick={() => setOpen(false)}
            />

            {/* Slide-in Panel */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="relative w-full max-w-2xl h-full bg-white border-l border-slate-200 p-6 overflow-y-auto flex flex-col gap-5 shadow-2xl z-10"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-600">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                      Editorial Rejection Audit Ledger
                    </h2>
                    <p className="text-xs text-slate-500">
                      Transparent audit log showing evaluated, accepted, and rejected topics.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setOpen(false)}
                  className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search & Filter Bar */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search topics or rejection reasons..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 font-mono"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {(["ALL", "REJECTED", "ACCEPTED", "QUEUED"] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFilter(f)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-medium border transition-all ${
                        filter === f
                          ? "bg-sky-100 border-sky-300 text-sky-800 font-bold"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Topics List */}
              <div className="flex flex-col gap-3 flex-1">
                {filtered.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 font-mono text-xs">
                    No matching topics found in audit ledger.
                  </div>
                ) : (
                  filtered.map((t) => {
                    const meta = STATUS_META[t.status] ?? {
                      color: "#475569",
                      bg: "rgba(71, 85, 105, 0.08)",
                      border: "rgba(71, 85, 105, 0.2)",
                      label: t.status,
                      icon: Filter,
                    };
                    const Icon = meta.icon;

                    return (
                      <div
                        key={t._id}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col gap-2.5 hover:bg-white hover:shadow-sm transition-all"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.68rem] font-mono font-bold border"
                            style={{
                              color: meta.color,
                              backgroundColor: meta.bg,
                              borderColor: meta.border,
                            }}
                          >
                            <Icon className="w-3 h-3" />
                            {meta.label}
                          </span>

                          <span
                            className="px-2.5 py-0.5 rounded-full text-[0.68rem] font-mono border font-medium"
                            style={{
                              color: sourceColor(t.source),
                              backgroundColor: `${sourceColor(t.source)}15`,
                              borderColor: `${sourceColor(t.source)}30`,
                            }}
                          >
                            {t.source}
                          </span>

                          {t.editorialScore !== undefined && (
                            <span className="text-xs font-mono font-bold text-slate-900 px-2 py-0.5 rounded-lg bg-white border border-slate-200">
                              Score: {t.editorialScore} / 100
                            </span>
                          )}

                          <span className="text-[0.68rem] text-slate-400 font-mono ml-auto">
                            {timeAgo(t.discoveredAt)}
                          </span>
                        </div>

                        <div className="flex items-start justify-between gap-3">
                          <h4 className="text-sm font-bold text-slate-900 leading-snug">
                            {t.title}
                          </h4>
                          {t.url && (
                            <a
                              href={t.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-400 hover:text-sky-600 p-1 flex-shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        {t.rejectionReason && (
                          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-snug">
                            <span className="font-bold uppercase tracking-wider font-mono text-[0.65rem] block text-rose-700 mb-0.5">
                              Rejection Rationale:
                            </span>
                            {t.rejectionReason}
                          </div>
                        )}

                        {t.acceptanceReason && (
                          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-snug">
                            <span className="font-bold uppercase tracking-wider font-mono text-[0.65rem] block text-emerald-700 mb-0.5">
                              Acceptance Rationale:
                            </span>
                            {t.acceptanceReason}
                          </div>
                        )}

                        {t.scoreBreakdown && (
                          <div className="pt-2 border-t border-slate-200">
                            <ScoreBars breakdown={t.scoreBreakdown} compact />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
