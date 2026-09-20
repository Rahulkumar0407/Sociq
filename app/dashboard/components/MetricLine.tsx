"use client";

import React from "react";
import FadeIn from "./FadeIn";

type TabType =
  | "overview"
  | "create"
  | "discover"
  | "content"
  | "calendar"
  | "analytics"
  | "settings";

interface MetricItem {
  value: number;
  label: string;
  tab: TabType;
}

interface MetricLineProps {
  discoveredCount: number;
  draftsCount: number;
  scheduledCount: number;
  publishedCount: number;
  onNavigate: (tab: TabType) => void;
}

export default function MetricLine({
  discoveredCount,
  draftsCount,
  scheduledCount,
  publishedCount,
  onNavigate,
}: MetricLineProps) {
  const metrics: MetricItem[] = [
    { value: discoveredCount, label: "discovered", tab: "discover" },
    { value: draftsCount, label: "drafts", tab: "content" },
    { value: scheduledCount, label: "scheduled", tab: "calendar" },
    { value: publishedCount, label: "published", tab: "content" },
  ];

  return (
    <FadeIn delay={160}>
      <section
        className="flex flex-wrap items-baseline gap-x-12 gap-y-6 py-8 border-y border-[var(--dash-divider)]"
        aria-label="Key metrics"
      >
        {metrics.map((m) => (
          <button
            key={m.label}
            type="button"
            onClick={() => onNavigate(m.tab)}
            className="group flex items-baseline gap-2.5 hover:opacity-75 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 rounded-md"
            aria-label={`${m.value} ${m.label}, navigate to ${m.tab}`}
          >
            <span className="text-[clamp(1.75rem,3.5vw,2.5rem)] font-bold text-[var(--dash-text-primary)] tracking-tight tabular-nums group-hover:text-[var(--accent)] transition-colors duration-200">
              {m.value}
            </span>
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase tracking-[0.1em]">
              {m.label}
            </span>
          </button>
        ))}
      </section>
    </FadeIn>
  );
}
