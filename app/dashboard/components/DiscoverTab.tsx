"use client";

import React, { useState } from "react";
import { ArrowUpRight, ChevronDown, ExternalLink, Loader2, X } from "lucide-react";
import type { TopicView } from "@/app/types";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";
import DashboardPageIntro from "./DashboardPageIntro";

interface DiscoverTabProps {
  topics: TopicView[];
  onSelectTopic: (topic: { title: string; url?: string; snippet?: string }) => void;
  onRunEngine: (mode?: "full" | "discovery") => void;
  isRunning: boolean;
  lastRunAt?: string | Date | null;
  engineError?: string | null;
  engineRequiresAiProvider?: boolean;
  onNavigateToAiSettings?: () => void;
}

function formatLastChecked(value?: string | Date | null): string {
  if (!value) return "Not checked yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not checked yet";
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "Checked just now";
  if (minutes < 60) return `Checked ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Checked ${hours}h ago`;
  return `Checked ${Math.round(hours / 24)}d ago`;
}

export default function DiscoverTab({
  topics,
  onSelectTopic,
  onRunEngine,
  isRunning,
  lastRunAt,
  engineError,
  engineRequiresAiProvider,
  onNavigateToAiSettings,
}: DiscoverTabProps) {
  const [dismissedTopicIds, setDismissedTopicIds] = useState<string[]>([]);
  const [showRejectedAudit, setShowRejectedAudit] = useState(false);

  const activeTopics = topics.filter(
    (topic) =>
      topic.status !== "REJECTED" &&
      topic.status !== "DISMISSED" &&
      topic.decision !== "REJECT" &&
      !dismissedTopicIds.includes(topic._id || topic.title),
  );

  const rejectedTopics = topics.filter(
    (topic) =>
      (topic.status === "REJECTED" || topic.decision === "REJECT") &&
      topic.status !== "DISMISSED" &&
      !dismissedTopicIds.includes(topic._id || topic.title),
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
      // Optimistic dismissal; the next refresh reconciles it.
    }
  };

  const cleanReason = (text?: string) => {
    if (!text) return null;
    if (
      text.includes("LLM unavailable") ||
      text.includes("low-confidence fallback") ||
      text.includes("heuristic reject") ||
      text.includes("Heuristic reject") ||
      text.includes("Heuristic pass")
    ) {
      return null;
    }
    return text;
  };

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-8">
        <DashboardPageIntro
          eyebrow="Discover"
          title="Ideas from the web"
          description="SOCIQ reads the stream and brings back only what fits your voice and your audience. Pick one to write, or pass."
        >
          <button
            type="button"
            onClick={() => onRunEngine("discovery")}
            disabled={isRunning}
            className="dash-btn dash-btn-secondary h-9 px-4"
          >
            {isRunning ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Checking…
              </>
            ) : (
              "Check now"
            )}
          </button>
        </DashboardPageIntro>

        {engineError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/30 border-l-[3px] border-l-[var(--dash-danger)] bg-[var(--dash-danger)]/[0.06] px-4 py-3 text-[13px] text-[var(--dash-text-primary)]"
          >
            <span className="min-w-0 flex-1">{engineError}</span>
            {engineRequiresAiProvider && onNavigateToAiSettings && (
              <button
                type="button"
                onClick={onNavigateToAiSettings}
                className="dash-btn dash-btn-secondary h-8 shrink-0 px-3 text-[12px]"
              >
                Set up API key
              </button>
            )}
          </div>
        )}

        <section aria-label="Open topics" className="flex flex-col gap-5">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[var(--dash-divider)] pb-3">
            <div className="flex items-baseline gap-3">
              <p className="dash-eyebrow">Open topics</p>
              <span className="text-[11px] text-[var(--dash-text-tertiary)]">
                {formatLastChecked(lastRunAt)}
              </span>
            </div>
            <span className="dash-figure text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--dash-text-tertiary)]">
              {activeTopics.length} found
            </span>
          </div>

          {activeTopics.length > 0 ? (
            <div className="columns-1 gap-3.5 xl:columns-2">
              {activeTopics.map((topic, index) => {
                const topicId = topic._id || topic.title;
                const reason = cleanReason(
                  topic.editorialAngle || topic.acceptanceReason,
                );
                return (
                  <article
                    key={topicId}
                    className="dash-card mb-3.5 flex break-inside-avoid flex-col p-4 sm:p-5"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-3">
                          <span className="dash-figure w-6 shrink-0 pt-0.5 text-[10px] font-semibold text-[var(--dash-text-tertiary)]">
                            {String(index + 1).padStart(2, "0")}
                          </span>

                          <h3 className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onSelectTopic(topic)}
                              className="block w-full break-words text-left text-[15px] font-medium leading-[1.35] text-[var(--dash-text-primary)] transition-colors hover:text-[var(--dash-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40 rounded-sm"
                            >
                              {topic.title}
                            </button>
                          </h3>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2 pl-9">
                          {topic.source && (
                            <span className="dash-chip dash-chip-plain text-[9.5px]">
                              {topic.source}
                            </span>
                          )}
                          {topic.url && (
                            <a
                              href={topic.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dash-text-tertiary)] transition-colors hover:text-[var(--dash-text-primary)]"
                            >
                              Open source
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>

                        {reason && (
                          <p className="mt-2.5 line-clamp-3 max-w-[68ch] pl-9 text-[13px] leading-[1.55] text-[var(--dash-text-secondary)]">
                            {reason}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 pl-9 sm:pl-0">
                        <button
                          type="button"
                          onClick={() => handleDismiss(topicId, topic.title)}
                          className="dash-icon-btn h-10 w-10 text-[var(--dash-text-tertiary)] sm:h-8 sm:w-8"
                          title="Not for me"
                          aria-label={`Dismiss topic: ${topic.title}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectTopic(topic)}
                          className="dash-btn dash-btn-secondary h-10 px-3.5 text-[12.5px] sm:h-9"
                          aria-label={`Create post from: ${topic.title}`}
                        >
                          Create post
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="Nothing new right now"
              description="SOCIQ has not found a topic that clears your bar. Check again now, or refine what you talk about in Settings."
              action="Check for topics"
              onAction={onRunEngine}
            />
          )}
        </section>

        {rejectedTopics.length > 0 && (
          <section aria-label="Filtered topics audit" className="flex flex-col">
            <button
              type="button"
              onClick={() => setShowRejectedAudit((prev) => !prev)}
              className="dash-btn dash-btn-quiet self-start text-[12px]"
              aria-expanded={showRejectedAudit}
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${
                  showRejectedAudit ? "rotate-180" : ""
                }`}
              />
              <span>
                {showRejectedAudit ? "Hide" : "Show"}{" "}
                <span className="dash-figure">{rejectedTopics.length}</span>{" "}
                filtered topics
              </span>
            </button>

            {showRejectedAudit && (
              <div className="dash-panel mt-4 p-5">
                <p className="max-w-[68ch] text-[12.5px] leading-[1.55] text-[var(--dash-text-secondary)]">
                  These topics were reviewed and left out because they did not meet
                  your editorial bar. They were never written or published.
                </p>
                <ul className="mt-4 flex flex-col">
                  {rejectedTopics.map((topic) => {
                    const reason = cleanReason(topic.rejectionReason);
                    return (
                      <li
                        key={topic._id || topic.title}
                        className="border-b border-[var(--dash-divider)] py-3 last:border-b-0 last:pb-0"
                      >
                        <p className="text-[13px] font-medium leading-snug text-[var(--dash-text-primary)]">
                          {topic.title}
                        </p>
                        <p className="mt-1 max-w-[68ch] text-[12px] leading-[1.5] text-[var(--dash-text-tertiary)]">
                          {reason || "No reason recorded."}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </FadeIn>
  );
}
