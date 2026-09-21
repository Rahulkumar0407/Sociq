"use client";

import React, { useState } from "react";
import {
  Compass,
  FileText,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
  Search,
  ExternalLink,
  ChevronRight,
} from "lucide-react";
import type { ActivityItem, FeedPost } from "@/app/types";
import { formatRelativeTime } from "@/lib/dashboard/service";
import FadeIn from "./FadeIn";

interface AIActivityStreamProps {
  activities: ActivityItem[];
  onInspectPost?: (post: FeedPost) => void;
  onExploreTopics?: () => void;
}

type FilterType = "all" | "discovery" | "evaluation" | "generation" | "publication";

export default function AIActivityStream({
  activities,
  onInspectPost,
  onExploreTopics,
}: AIActivityStreamProps) {
  const [filter, setFilter] = useState<FilterType>("all");

  const filtered = activities.filter((act) => {
    if (filter === "all") return true;
    if (filter === "discovery") {
      return (
        act.event === "discovery_started" ||
        act.event === "topic_discovered" ||
        act.event === "duplicate_detected"
      );
    }
    if (filter === "evaluation") {
      return (
        act.event === "topic_evaluated" ||
        act.event === "topic_accepted" ||
        act.event === "topic_rejected"
      );
    }
    if (filter === "generation") {
      return (
        act.event === "research_completed" ||
        act.event === "post_generated" ||
        act.event === "content_generation_started" ||
        act.event === "content_generation_completed"
      );
    }
    if (filter === "publication") {
      return (
        act.event === "post_published" ||
        act.event === "publication_scheduled" ||
        act.event === "publication_ready" ||
        act.event === "cadence_deferred"
      );
    }
    return true;
  });

  const getEventBadge = (event: ActivityItem["event"]) => {
    switch (event) {
      case "topic_discovered":
      case "discovery_started":
        return {
          label: "DISCOVERED",
          color: "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20",
          icon: <Compass className="w-3.5 h-3.5" />,
        };
      case "topic_accepted":
      case "topic_evaluated":
        return {
          label: "CHECKED",
          color: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
          icon: <CheckCircle2 className="w-3.5 h-3.5" />,
        };
      case "topic_rejected":
      case "duplicate_detected":
        return {
          label: "SKIPPED",
          color: "text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20",
          icon: <XCircle className="w-3.5 h-3.5" />,
        };
      case "research_completed":
      case "post_generated":
      case "content_generation_completed":
        return {
          label: "WRITTEN",
          color: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
          icon: <Sparkles className="w-3.5 h-3.5" />,
        };
      case "post_published":
      case "publication_ready":
      case "publication_scheduled":
        return {
          label: "POSTED",
          color: "text-[var(--accent)] bg-[var(--accent)]/10 border-[var(--accent)]/20",
          icon: <Send className="w-3.5 h-3.5" />,
        };
      default:
        return {
          label: "ACTIVITY",
          color: "text-[var(--dash-text-tertiary)] bg-black/5 dark:bg-white/5 border-[var(--dash-divider)]",
          icon: <Clock className="w-3.5 h-3.5" />,
        };
    }
  };

  return (
    <FadeIn delay={120}>
      <section className="flex flex-col gap-6 pt-4 border-t border-[var(--dash-divider)]">
        {/* Header & Filter Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-[0.14em] text-[var(--dash-text-tertiary)]">
              RECENT ACTIVITY
            </span>
            <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--dash-text-primary)]">
              What SOCIQ has done recently
            </h3>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--dash-divider)]">
            {(
              [
                { id: "all", label: "All" },
                { id: "discovery", label: "Discovered" },
                { id: "evaluation", label: "Checked" },
                { id: "generation", label: "Written" },
                { id: "publication", label: "Posted" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-lg text-[11px] font-[var(--font-geist-mono),monospace] font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 ${
                  filter === tab.id
                    ? "bg-white dark:bg-white/15 text-[var(--dash-text-primary)] shadow-2xs font-semibold"
                    : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Activity Stream Feed */}
        {filtered.length === 0 ? (
          <div className="p-10 rounded-2xl border border-dashed border-[var(--dash-divider)] text-center flex flex-col items-center gap-2">
            <Clock className="w-6 h-6 text-[var(--dash-text-tertiary)]" />
            <p className="text-[13px] text-[var(--dash-text-secondary)]">
              No recent activity yet. When SOCIQ checks for topics or drafts posts, you will see it here.
            </p>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
            {filtered.slice(0, 10).map((act, i) => {
              const badge = getEventBadge(act.event);
              const eventTitle =
                act.topicTitle ||
                (act.event === "cycle_completed"
                  ? "Autonomous execution cycle completed"
                  : act.event.replace(/_/g, " "));

              return (
                <div
                  key={act._id || i}
                  className="py-3.5 px-2 hover:bg-black/[0.015] dark:hover:bg-white/[0.015] transition-colors rounded-xl flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-wider border shrink-0 ${badge.color}`}
                    >
                      {badge.icon}
                      <span className="hidden sm:inline">{badge.label}</span>
                    </span>

                    <span className="text-[13px] font-medium text-[var(--dash-text-primary)] truncate">
                      {eventTitle}
                    </span>

                    {act.score !== undefined && (
                      <span className="px-2 py-0.5 rounded bg-black/5 dark:bg-white/5 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-secondary)] shrink-0">
                        {act.score.toFixed(1)}/10
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] shrink-0">
                    {formatRelativeTime(act.timestamp)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </FadeIn>
  );
}
