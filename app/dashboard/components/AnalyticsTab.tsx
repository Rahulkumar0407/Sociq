"use client";

import React from "react";
import { BarChart3, Info } from "lucide-react";
import type { FeedPost, StatusView } from "@/app/types";
import FadeIn from "./FadeIn";

interface AnalyticsTabProps {
  posts: FeedPost[];
  status: StatusView | null;
  discoveredCount: number;
  publishedCount: number;
  scheduledCount?: number;
}

export default function AnalyticsTab({
  posts,
  status,
  discoveredCount,
  publishedCount,
  scheduledCount = 0,
}: AnalyticsTabProps) {
  const postsCreatedCount = posts.length;

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-10 max-w-3xl">
        {/* Header */}
        <div className="flex flex-col gap-1">
          <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]">
            Workspace Metrics
          </h2>
          <p className="text-[14px] text-[var(--dash-text-secondary)] leading-relaxed">
            Internal content creation, scheduling, and publication telemetry.
          </p>
        </div>

        {/* Actual Internal Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-8 border-y border-[var(--dash-divider)]">
          <div className="flex flex-col gap-1 p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)]">
            <span className="text-[10px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase tracking-wider font-semibold">
              POSTS CREATED
            </span>
            <span className="text-[28px] sm:text-[34px] font-bold text-[var(--dash-text-primary)] tracking-tight">
              {postsCreatedCount}
            </span>
            <span className="text-[11px] text-[var(--dash-text-secondary)]">
              Total generated drafts
            </span>
          </div>

          <div className="flex flex-col gap-1 p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)]">
            <span className="text-[10px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase tracking-wider font-semibold">
              SCHEDULED
            </span>
            <span className="text-[28px] sm:text-[34px] font-bold text-[var(--dash-text-primary)] tracking-tight">
              {scheduledCount}
            </span>
            <span className="text-[11px] text-[var(--dash-text-secondary)]">
              Upcoming in calendar
            </span>
          </div>

          <div className="flex flex-col gap-1 p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)]">
            <span className="text-[10px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase tracking-wider font-semibold">
              PUBLISHED
            </span>
            <span className="text-[28px] sm:text-[34px] font-bold text-[var(--dash-text-primary)] tracking-tight">
              {publishedCount}
            </span>
            <span className="text-[11px] text-[var(--dash-text-secondary)]">
              Sent to active platforms
            </span>
          </div>

          <div className="flex flex-col gap-1 p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)]">
            <span className="text-[10px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase tracking-wider font-semibold">
              TOPICS DISCOVERED
            </span>
            <span className="text-[28px] sm:text-[34px] font-bold text-[var(--dash-text-primary)] tracking-tight">
              {discoveredCount}
            </span>
            <span className="text-[11px] text-[var(--dash-text-secondary)]">
              Identified by engine
            </span>
          </div>
        </div>

        {/* External Performance Section (Truthful empty state per Requirement 16) */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between text-[11px] font-[var(--font-geist-mono),monospace]">
            <span className="text-[var(--dash-text-secondary)] font-medium">
              EXTERNAL AUDIENCE & PERFORMANCE
            </span>
            <span className="text-[var(--dash-text-tertiary)]">Platform Integration</span>
          </div>

          <div className="p-8 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-dashed border-[var(--dash-divider)] flex flex-col items-center justify-center text-center gap-3">
            <div className="w-10 h-10 rounded-full bg-black/5 dark:bg-white/5 flex items-center justify-center text-[var(--dash-text-tertiary)]">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="flex flex-col gap-1 max-w-md">
              <h3 className="text-[15px] font-semibold text-[var(--dash-text-primary)]">
                Performance data will appear after platform analytics are connected.
              </h3>
              <p className="text-[13px] text-[var(--dash-text-secondary)] leading-relaxed">
                External impressions, reach, click-through rates, and audience engagement metrics will be displayed here once read analytics permissions are authorized for your connected channels.
              </p>
            </div>
          </div>
        </div>
      </div>
    </FadeIn>
  );
}
