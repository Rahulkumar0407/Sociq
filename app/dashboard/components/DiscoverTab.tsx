"use client";

import React, { useState } from "react";
import { ArrowRight, Sparkles, X, Compass, Loader2, ExternalLink, ShieldCheck } from "lucide-react";
import type { TopicView } from "@/app/types";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";

interface DiscoverTabProps {
  topics: TopicView[];
  onSelectTopic: (topicTitle: string) => void;
  onRunEngine: () => void;
  isRunning: boolean;
}

export default function DiscoverTab({
  topics,
  onSelectTopic,
  onRunEngine,
  isRunning,
}: DiscoverTabProps) {
  const [dismissedTopicIds, setDismissedTopicIds] = useState<string[]>([]);
  const [showRejectedAudit, setShowRejectedAudit] = useState(false);

  // Separate active accepted topics from rejected topics
  const activeTopics = topics.filter(
    (t) =>
      t.status !== "REJECTED" &&
      t.status !== "DISMISSED" &&
      t.decision !== "REJECT" &&
      !dismissedTopicIds.includes(t._id || t.title),
  );

  const rejectedTopics = topics.filter(
    (t) =>
      (t.status === "REJECTED" || t.decision === "REJECT") &&
      t.status !== "DISMISSED" &&
      !dismissedTopicIds.includes(t._id || t.title),
  );

  const handleDismiss = async (id: string, title?: string) => {
    setDismissedTopicIds((prev) => [...prev, id]);
    try {
      await fetch("/api/topics/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topicId: id, title }),
      });
    } catch {
      // Non-blocking fallback
    }
  };

  const getCleanReason = (text?: string, fallback = "Matches your focus areas and community signals.") => {
    if (!text) return fallback;
    if (
      text.includes("LLM unavailable") ||
      text.includes("low-confidence fallback") ||
      text.includes("heuristic reject") ||
      text.includes("Heuristic reject")
    ) {
      return "Doesn't strongly align with your editorial interests.";
    }
    if (text.includes("Heuristic pass")) {
      return "Aligned with your focus domains.";
    }
    return text;
  };

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-8 max-w-3xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]">
              Topic Discovery
            </h2>
            <p className="text-[14px] text-[var(--dash-text-secondary)] leading-relaxed">
              SOCIQ checks the web for discussions, releases, and stories that match what you talk about.
            </p>
          </div>

          <button
            type="button"
            onClick={onRunEngine}
            disabled={isRunning}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 disabled:opacity-40 transition-all shrink-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking web…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Check for topics now</span>
              </>
            )}
          </button>
        </div>

        {/* Topic List */}
        <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
          {activeTopics.length > 0 ? (
            activeTopics.map((t, idx) => {
              const topicId = t._id || t.title;
              return (
                <div
                  key={topicId}
                  className="py-5 px-3 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-black/[0.015] dark:hover:bg-white/[0.015] rounded-xl transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="text-[12px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--accent)] pt-0.5 tabular-nums">
                      {String(idx + 1).padStart(2, "0")}
                    </span>

                    <div className="flex flex-col gap-2 min-w-0">
                      <h3 className="text-[15px] font-semibold text-[var(--dash-text-primary)] leading-snug">
                        {t.title}
                      </h3>

                      {/* Why it matters */}
                      <div className="text-[13px] text-[var(--dash-text-secondary)] leading-relaxed">
                        <strong className="text-[var(--dash-text-primary)] font-medium">Why it matters: </strong>
                        <span>
                          {getCleanReason(t.editorialAngle || t.acceptanceReason)}
                        </span>
                      </div>

                      {/* Sources and Metadata */}
                      <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                        <span>Source: {t.source || "Web"}</span>
                        <span>·</span>
                        {t.url ? (
                          <a
                            href={t.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline font-medium"
                          >
                            <span>Open source</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span>Source unavailable</span>
                        )}
                        <span>·</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {t.editorialScore ? `Relevance Score: ${t.editorialScore}/100` : "Discovered"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-start shrink-0 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleDismiss(topicId, t.title)}
                      className="p-2 rounded-lg text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-[12px]"
                      title="Not for me"
                      aria-label="Dismiss topic"
                    >
                      <X className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectTopic(t.title)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-white text-[12px] font-semibold hover:opacity-90 transition-all shrink-0 shadow-xs"
                      aria-label={`Create post from: ${t.title}`}
                    >
                      <span>Create Post</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <EmptyState
              icon={<Compass className="w-7 h-7" />}
              title="No active topics"
              description="SOCIQ hasn't found fresh topics matching your interests right now. Try scanning now or refine what you talk about in Settings."
              action="Check for topics now →"
              onAction={onRunEngine}
            />
          )}
        </div>

        {/* Audit: Filtered Topics */}
        {rejectedTopics.length > 0 && (
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowRejectedAudit((prev) => !prev)}
              className="text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)] transition-colors flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {showRejectedAudit ? "Hide filtered topics" : `View ${rejectedTopics.length} filtered topics (editorial audit)`}
              </span>
            </button>

            {showRejectedAudit && (
              <div className="mt-3 flex flex-col divide-y divide-[var(--dash-divider)] border border-[var(--dash-divider)] rounded-2xl p-4 bg-black/[0.01] dark:bg-white/[0.01]">
                <p className="text-[12px] text-[var(--dash-text-secondary)] pb-3">
                  These topics were reviewed by editorial evaluation and filtered out because they did not meet your quality bar. They cannot be published.
                </p>
                {rejectedTopics.map((rt) => (
                  <div key={rt._id || rt.title} className="py-3 flex flex-col gap-1 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--dash-text-primary)]">{rt.title}</span>
                      <span className="px-2 py-0.5 rounded-sm bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-bold font-[var(--font-geist-mono),monospace]">
                        FILTERED
                      </span>
                    </div>
                    <span className="text-[var(--dash-text-secondary)]">
                      Reason: {getCleanReason(rt.rejectionReason, "Did not strongly align with your editorial interests.")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </FadeIn>
  );
}
