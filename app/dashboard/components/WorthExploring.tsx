"use client";

import React, { useState } from "react";
import { ArrowRight, Sparkles, X, Compass, ExternalLink } from "lucide-react";
import type { TopicView } from "@/app/types";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";

interface WorthExploringProps {
  topics: TopicView[];
  onSelectTopic: (topicTitle: string) => void;
  onRunEngine: () => void;
}

export default function WorthExploring({
  topics,
  onSelectTopic,
  onRunEngine,
}: WorthExploringProps) {
  const [dismissedTopicIds, setDismissedTopicIds] = useState<string[]>([]);

  // Filter out rejected and dismissed topics
  const activeTopics = topics.filter(
    (t) =>
      t.status !== "REJECTED" &&
      t.status !== "DISMISSED" &&
      t.decision !== "REJECT" &&
      !dismissedTopicIds.includes(t._id || t.title),
  );

  const handleDismiss = async (id: string, title: string, e: React.MouseEvent) => {
    e.stopPropagation();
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

  const getCleanReason = (text?: string) => {
    if (!text) return "This topic is gaining discussion and matches your active persona interests.";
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
    <section className="flex flex-col gap-4" aria-label="Topics worth talking about">
      <div>
        <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-[0.14em] text-[var(--dash-text-tertiary)] block">
          TOPIC DISCOVERY
        </span>
        <h3 className="text-[18px] font-semibold text-[var(--dash-text-primary)] tracking-[-0.02em]">
          Topics worth talking about
        </h3>
        <p className="text-[12px] text-[var(--dash-text-secondary)] mt-0.5">
          Discovered ideas and conversations that fit what you talk about.
        </p>
      </div>

      <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
        {activeTopics.length > 0 ? (
          activeTopics.slice(0, 4).map((t, idx) => {
            const topicId = t._id || t.title;
            return (
              <div
                key={topicId}
                className="group w-full py-4 px-2.5 flex items-start justify-between gap-3 text-left hover:bg-black/[0.015] dark:hover:bg-white/[0.02] rounded-xl transition-all duration-150"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--accent)] pt-0.5 tabular-nums">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div className="flex flex-col gap-1.5 min-w-0">
                    <span className="text-[13.5px] font-semibold text-[var(--dash-text-primary)] group-hover:text-[var(--accent)] transition-colors leading-snug">
                      {t.title}
                    </span>

                    {/* Why this matters explanation */}
                    <div className="text-[12px] text-[var(--dash-text-secondary)] line-clamp-2 leading-relaxed">
                      <strong className="text-[var(--dash-text-primary)] font-medium">Why it matters: </strong>
                      <span>
                        {getCleanReason(t.editorialAngle || t.acceptanceReason)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] pt-0.5">
                      <span>Source: {t.source || "Web"}</span>
                      <span>·</span>
                      {t.url ? (
                        <a
                          href={t.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[var(--accent)] hover:underline font-medium"
                        >
                          <span>Open source</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ) : (
                        <span>Source unavailable</span>
                      )}
                      <span>·</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        {t.editorialScore ? `Score ${t.editorialScore}/100` : "Relevant"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                  <button
                    type="button"
                    onClick={(e) => handleDismiss(topicId, t.title, e)}
                    className="p-1.5 rounded-lg text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-[11px]"
                    title="Not for me"
                    aria-label={`Dismiss topic: ${t.title}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTopic(t.title)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--accent)] text-white text-[11px] font-semibold hover:opacity-90 transition-all shadow-xs active:scale-[0.97]"
                    aria-label={`Create post from: ${t.title}`}
                  >
                    <span>Create post</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <EmptyState
            icon={<Compass className="w-6 h-6" />}
            title="No active topics"
            description="SOCIQ hasn't found something that fits your interests. We'll keep looking or you can check right now."
            action="Check for topics now →"
            onAction={onRunEngine}
          />
        )}
      </div>
    </section>
  );
}
