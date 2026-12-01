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
  note: string;
}

interface MetricLineProps {
  discoveredCount: number;
  draftCount: number;
  scheduledCount: number;
  publishedCount: number;
  onNavigate: (tab: TabType) => void;
}

/**
 * The workspace ledger.
 *
 * This replaces a grid of four identical KPI boxes with one honest line of
 * numbers. Every figure is a real count, every figure comes from the same
 * scope, and every figure is a link to the place where it can be acted on.
 */
export default function MetricLine({
  discoveredCount,
  draftCount,
  scheduledCount,
  publishedCount,
  onNavigate,
}: MetricLineProps) {
  const metrics: MetricItem[] = [
    {
      value: discoveredCount,
      label: "Found",
      tab: "discover",
      note: "ideas worth reading",
    },
    {
      value: draftCount,
      label: "Drafts",
      tab: "content",
      note: "in your library",
    },
    {
      value: scheduledCount,
      label: "Scheduled",
      tab: "calendar",
      note: "waiting to go out",
    },
    {
      value: publishedCount,
      label: "Published",
      tab: "content",
      note: "already live",
    },
  ];

  return (
    <FadeIn delay={160}>
      <section aria-label="Workspace at a glance">
        <div className="flex flex-col gap-2 border-b border-[var(--dash-divider)] pb-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="dash-eyebrow">This workspace</p>
            <h2 className="dash-display mt-2 text-[1.4rem] text-[var(--dash-text-primary)] sm:text-[1.55rem]">
              At a glance
            </h2>
          </div>
        </div>

        <div className="dash-ledger mt-4">
          {metrics.map((metric) => (
            <button
              key={metric.label}
              type="button"
              onClick={() => onNavigate(metric.tab)}
              className="dash-ledger-item group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40 rounded-sm"
              aria-label={`${metric.value} ${metric.label.toLowerCase()}, ${metric.note}`}
            >
              <span className="dash-figure block text-[1.65rem] font-semibold leading-none text-[var(--dash-text-primary)] transition-colors group-hover:text-[var(--dash-accent)]">
                {metric.value}
              </span>
              <span className="mt-2 block font-[var(--font-geist-mono),monospace] text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--dash-text-secondary)]">
                {metric.label}
              </span>
              <span className="mt-1 block text-[11px] leading-tight text-[var(--dash-text-tertiary)]">
                {metric.note}
              </span>
            </button>
          ))}
        </div>
      </section>
    </FadeIn>
  );
}
