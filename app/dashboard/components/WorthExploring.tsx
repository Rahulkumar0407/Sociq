"use client";

import React, { useState } from "react";
import { ArrowUpRight, ExternalLink, X } from "lucide-react";
import type { TopicView } from "@/app/types";
import FadeIn from "./FadeIn";
import { SectionHead } from "./dash/primitives";

interface WorthExploringProps {
  topics: TopicView[];
  onSelectTopic: (topic: { title: string; url?: string; snippet?: string }) => void;
  onRunEngine: () => void;
  onViewAll?: () => void;
}

export default function WorthExploring({
  topics,
  onSelectTopic,
  onRunEngine,
  onViewAll,
}: WorthExploringProps) {
  const [dismissedTopicIds, setDismissedTopicIds] = useState<string[]>([]);

  const activeTopics = topics.filter(
    (topic) =>
      topic.status !== "REJECTED" &&
      topic.status !== "DISMISSED" &&
      topic.decision !== "REJECT" &&
      !dismissedTopicIds.includes(topic._id || topic.title),
  );

  const handleDismiss = async (id: string, title: string) => {
    setDismissedTopicIds((prev) => [...prev, id]);
    try {
      await fetch("/api/topics/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topicId: id, title }),
      });
    } catch {
      // Dismissal is optimistic; the next refresh reconciles it.
    }
  };

  const cleanReason = (text?: string) => {
    if (!text) return null;
    if (
      text.includes("LLM unavailable") ||
      text.includes("low-confidence fallback") ||
      text.includes("heuristic reject") ||
      text.includes("Heuristic reject")
    ) {
      return null;
    }
    if (text.includes("Heuristic pass")) return null;
    return text;
  };

  return (
    <FadeIn delay={80}>
      <section aria-label="Ideas worth exploring">
        <SectionHead
          eyebrow="On the radar"
          title="Worth a look"
          count={activeTopics.length > 0 ? `${activeTopics.length} ideas` : undefined}
        />

        {activeTopics.length > 0 ? (
          <div className="mt-3 flex flex-col">
            {activeTopics.slice(0, 3).map((topic, index) => {
              const topicId = topic._id || topic.title;
              const reason = cleanReason(
                topic.editorialAngle || topic.acceptanceReason,
              );
              return (
                <div
                  key={topicId}
                  className="group border-b border-[var(--dash-divider)] py-4 last:border-b-0"
                >
                  <div className="flex items-start gap-2.5">
                    <span className="dash-figure w-5 shrink-0 pt-0.5 text-[10px] font-semibold text-[var(--dash-text-tertiary)]">
                      {String(index + 1).padStart(2, "0")}
                    </span>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onSelectTopic(topic)}
                        className="block w-full text-left text-[14px] font-medium leading-[1.4] text-[var(--dash-text-primary)] transition-colors hover:text-[var(--dash-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40 rounded-sm"
                      >
                        {topic.title}
                      </button>

                      {reason && (
                        <p className="mt-1.5 line-clamp-2 text-[12px] leading-[1.5] text-[var(--dash-text-secondary)]">
                          {reason}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDismiss(topicId, topic.title)}
                      className="dash-icon-btn h-9 w-9 shrink-0 text-[var(--dash-text-tertiary)] opacity-70 transition-opacity hover:opacity-100 sm:h-7 sm:w-7"
                      aria-label={`Dismiss idea: ${topic.title}`}
                      title="Not for me"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pl-[30px]">
                    <span className="flex flex-wrap items-center gap-2">
                      {topic.source && (
                        <span className="dash-chip dash-chip-plain text-[9.5px]">
                          {topic.source}
                        </span>
                      )}
                      {typeof topic.editorialScore === "number" && (
                        <span className="dash-figure text-[10.5px] font-semibold text-[var(--dash-text-tertiary)]">
                          Score {Math.round(topic.editorialScore)}
                        </span>
                      )}
                      {topic.url && (
                        <a
                          href={topic.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 py-1 text-[11px] font-medium text-[var(--dash-text-tertiary)] transition-colors hover:text-[var(--dash-text-primary)]"
                        >
                          Open
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={() => onSelectTopic(topic)}
                      className="dash-link inline-flex items-center gap-1 py-1.5 text-[11.5px] font-semibold"
                    >
                      Use this idea
                      <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            {onViewAll && (
              <button
                type="button"
                onClick={onViewAll}
                className="dash-link mt-1 inline-flex items-center gap-1.5 self-start py-1.5 text-[12px] font-semibold"
              >
                See all ideas
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
          </div>
        ) : (
          <div className="pt-4">
            <p className="text-[13px] leading-[1.5] text-[var(--dash-text-secondary)]">
              Nothing on the radar right now.
            </p>
            <button
              type="button"
              onClick={onRunEngine}
              className="dash-link mt-2 inline-flex items-center gap-1.5 text-[12px] font-semibold"
            >
              Check for ideas
              <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
        )}
      </section>
    </FadeIn>
  );
}
