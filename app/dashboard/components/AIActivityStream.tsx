"use client";

import React, { useState } from "react";
import type { ActivityItem } from "@/app/types";
import { formatRelativeTime } from "@/lib/dashboard/service";
import FadeIn from "./FadeIn";
import { SectionHead } from "./dash/primitives";

interface AIActivityStreamProps {
  activities: ActivityItem[];
  onExploreTopics?: () => void;
}

type FilterType = "all" | "discovery" | "evaluation" | "generation" | "publication";

const filters: Array<{ id: FilterType; label: string }> = [
  { id: "all", label: "All" },
  { id: "discovery", label: "Found" },
  { id: "evaluation", label: "Checked" },
  { id: "generation", label: "Written" },
  { id: "publication", label: "Posted" },
];

const eventGroup = (event: string): FilterType => {
  if (
    event === "discovery_started" ||
    event === "topic_discovered" ||
    event === "duplicate_detected"
  ) {
    return "discovery";
  }
  if (
    event === "topic_evaluated" ||
    event === "topic_accepted" ||
    event === "topic_rejected"
  ) {
    return "evaluation";
  }
  if (
    event === "research_completed" ||
    event === "post_generated" ||
    event === "content_generation_started" ||
    event === "content_generation_completed"
  ) {
    return "generation";
  }
  if (
    event === "post_published" ||
    event === "publication_scheduled" ||
    event === "publication_ready" ||
    event === "cadence_deferred"
  ) {
    return "publication";
  }
  return "all";
};

const groupColor: Record<Exclude<FilterType, "all">, string> = {
  discovery: "var(--dash-accent-strong)",
  evaluation: "var(--dash-success)",
  generation: "var(--dash-berry)",
  publication: "var(--dash-success)",
};

const humanizeEvent = (event: string) => {
  const labels: Record<string, string> = {
    discovery_started: "Started checking for ideas",
    topic_discovered: "Found a new idea",
    duplicate_detected: "Skipped a topic already covered",
    topic_evaluated: "Scored a topic for fit",
    topic_accepted: "Accepted a topic",
    topic_rejected: "Passed on a topic",
    research_completed: "Finished background research",
    post_generated: "Wrote a new post",
    content_generation_started: "Started writing a post",
    content_generation_completed: "Finished writing a post",
    post_published: "Created a post",
    publication_scheduled: "Scheduled a post",
    publication_ready: "Prepared a post for review",
    cadence_deferred: "Held a post for a later slot",
    cycle_completed: "Finished a workspace check",
  };
  if (labels[event]) return labels[event];
  return event
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};

export default function AIActivityStream({
  activities,
  onExploreTopics,
}: AIActivityStreamProps) {
  const [filter, setFilter] = useState<FilterType>("all");

  const filtered = activities.filter(
    (activity) => filter === "all" || eventGroup(activity.event) === filter,
  );

  // Roving tabindex: the tablist owns a single tab stop, and the arrow
  // keys move between the filters (WAI-ARIA authoring practices).
  const onFilterKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const index = filters.findIndex((f) => f.id === filter);
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = (index + 1) % filters.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (index - 1 + filters.length) % filters.length;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = filters.length - 1;
    }
    if (next < 0) return;
    event.preventDefault();
    const target = filters[next].id;
    setFilter(target);
    window.requestAnimationFrame(() => {
      document.getElementById(`activity-filter-tab-${target}`)?.focus();
    });
  };

  return (
    <FadeIn delay={120}>
      <section aria-label="Recent workspace activity">
        <SectionHead
          eyebrow="Recent activity"
          title="What SOCIQ did"
          action={
            activities.length > 0 ? (
              <div
                className="flex items-center gap-5"
                role="tablist"
                aria-label="Filter activity"
              >
                {filters.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`activity-filter-tab-${tab.id}`}
                    aria-controls="activity-filter-panel"
                    aria-selected={filter === tab.id}
                    tabIndex={filter === tab.id ? 0 : -1}
                    onClick={() => setFilter(tab.id)}
                    onKeyDown={onFilterKeyDown}
                    className="dash-filter"
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : undefined
          }
        />

        {filtered.length > 0 ? (
          <ol
            id="activity-filter-panel"
            role="tabpanel"
            aria-labelledby={`activity-filter-tab-${filter}`}
            className="mt-4 grid grid-cols-1 gap-x-10 gap-y-0 md:grid-cols-2"
          >
            {filtered.slice(0, 6).map((activity, index) => {
              const group = eventGroup(activity.event);
              const primary =
                activity.topicTitle && activity.topicTitle.trim().length > 0
                  ? activity.topicTitle
                  : humanizeEvent(activity.event);
              const detail = [
                activity.topicTitle ? humanizeEvent(activity.event) : null,
                activity.score !== undefined
                  ? `Score ${activity.score.toFixed(0)}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <li
                  key={activity._id || index}
                  className="flex items-start gap-3 border-b border-[var(--dash-divider)] py-3 last:border-b-0 md:border-b-0 md:py-2.5"
                >
                  <span
                    className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      background:
                        group === "all"
                          ? "var(--dash-text-tertiary)"
                          : groupColor[group],
                    }}
                    aria-hidden="true"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-[var(--dash-text-primary)]">
                      {primary}
                    </p>
                    {detail && (
                      <p className="mt-0.5 text-[11.5px] text-[var(--dash-text-tertiary)]">
                        {detail}
                      </p>
                    )}
                  </div>

                  <span className="dash-figure shrink-0 text-[10.5px] text-[var(--dash-text-tertiary)]">
                    {formatRelativeTime(activity.timestamp)}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="pt-5">
            <p className="text-[13px] leading-[1.5] text-[var(--dash-text-secondary)]">
              {activities.length === 0
                ? "Nothing recorded yet. SOCIQ logs its work here."
                : "No activity in this filter."}
            </p>
            {activities.length === 0 && onExploreTopics && (
              <button
                type="button"
                onClick={onExploreTopics}
                className="dash-link mt-2 text-[12px] font-semibold"
              >
                Check for ideas
              </button>
            )}
          </div>
        )}
      </section>
    </FadeIn>
  );
}
