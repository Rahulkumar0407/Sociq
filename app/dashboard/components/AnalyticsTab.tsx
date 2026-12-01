"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ActivityItem, FeedPost, StatusView } from "@/app/types";
import type { IPublication } from "@/lib/types";
import { publicationConfirmedAt } from "@/lib/dashboard/post-state";
import FadeIn from "./FadeIn";
import DashboardPageIntro from "./DashboardPageIntro";
import { SectionHead, formatPostedAt } from "./dash/primitives";

interface AnalyticsTabProps {
  posts: FeedPost[];
  discoveredCount: number;
  publishedCount: number | null;
  scheduledCount?: number | null;
  publications?: IPublication[] | null;
  metrics?: StatusView["metrics"];
  activities?: ActivityItem[];
}

/* ─── Scope helpers ──────────────────────────────────────────────────
 * Every figure on this tab comes from a field the workspace really
 * holds. Nothing here estimates reach, impressions, followers or
 * engagement — SOCIQ has no such data and will not invent it.
 * ─────────────────────────────────────────────────────────────────── */

function timestampOf(value?: string | null): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

/* ─── Weekly publishing series ───────────────────────────────────────
 * Eight Monday-anchored weeks ending with the current week, counted
 * from confirmed publication records only. A generated post timestamp
 * is not publication evidence.
 * ─────────────────────────────────────────────────────────────────── */

type WeekBucket = {
  start: Date;
  label: string;
  count: number;
};

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const offset = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - offset);
  d.setHours(0, 0, 0, 0);
  return d;
}

function buildWeeks(publications: IPublication[], weeks: number): WeekBucket[] {
  const now = new Date();
  const thisWeek = startOfWeek(now);
  const buckets: WeekBucket[] = [];

  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(thisWeek);
    start.setDate(start.getDate() - i * 7);
    buckets.push({
      start,
      label: start.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      count: 0,
    });
  }

  for (const publication of publications) {
    const confirmedAt = publicationConfirmedAt(publication);
    if (!confirmedAt) continue;
    const time = confirmedAt.getTime();
    if (time > now.getTime()) continue;
    const week = startOfWeek(confirmedAt).getTime();
    const index = buckets.findIndex((b) => b.start.getTime() === week);
    if (index >= 0) buckets[index].count += 1;
  }

  return buckets;
}

const CHART_HEIGHT = 188;
const PAD_LEFT = 30;
const PAD_RIGHT = 22;
const PAD_TOP = 10;
const PAD_BOTTOM = 26;

function PublishedPerWeekChart({
  publications,
  available,
}: {
  publications: IPublication[];
  available: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(520);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(260, el.clientWidth));
    const frame = requestAnimationFrame(measure);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, []);

  const weeks = useMemo(() => buildWeeks(publications, 8), [publications]);
  const total = weeks.reduce((sum, week) => sum + week.count, 0);

  if (!available) {
    return (
      <div className="mt-6 flex flex-col gap-2 rounded-[var(--dash-radius-md)] border border-dashed border-[var(--dash-divider-strong)] px-5 py-9">
        <p className="text-[13px] font-medium text-[var(--dash-text-primary)]">
          Publication data unavailable.
        </p>
        <p className="max-w-[46ch] text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
          Open Calendar to retry the publication records. Generated drafts are not
          counted as published.
        </p>
      </div>
    );
  }

  if (total === 0) {
    return (
      <div className="mt-6 flex flex-col gap-2 rounded-[var(--dash-radius-md)] border border-dashed border-[var(--dash-divider-strong)] px-5 py-9">
        <p className="text-[13px] font-medium text-[var(--dash-text-primary)]">
          No confirmed publications in the last 8 weeks.
        </p>
        <p className="max-w-[46ch] text-[12px] leading-relaxed text-[var(--dash-text-secondary)]">
          A bar appears when a publication is confirmed and has a recorded date.
        </p>
      </div>
    );
  }

  const plotWidth = Math.max(40, width - PAD_LEFT - PAD_RIGHT);
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const maxCount = weeks.reduce((max, week) => Math.max(max, week.count), 0);
  const niceMax = maxCount <= 1 ? 1 : Math.ceil(maxCount / 2) * 2;
  const ticks = niceMax <= 1 ? [0, 1] : [0, niceMax / 2, niceMax];
  const slot = plotWidth / weeks.length;
  const barWidth = Math.min(28, Math.max(6, slot * 0.46));
  const labelEvery = width >= 480 ? 1 : 4;
  const baseline = PAD_TOP + plotHeight;

  return (
    <div ref={containerRef} className="mt-6 w-full">
      <svg
        width={width}
        height={CHART_HEIGHT}
        viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
        role="img"
        aria-label={`Posts published per week over the last 8 weeks. ${total} published in total.`}
        className="block"
      >
        <title>
          Posts published per week over the last 8 weeks — {total} published in
          total
        </title>

        {/* Horizontal gridlines only */}
        {ticks.map((tick) => {
          const y = baseline - (tick / niceMax) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={PAD_LEFT}
                x2={PAD_LEFT + plotWidth}
                y1={y}
                y2={y}
                stroke="var(--dash-divider)"
                strokeWidth={1}
              />
              <text
                x={PAD_LEFT - 8}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={9.5}
                fill="var(--dash-text-tertiary)"
                className="dash-figure"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        <g className="motion-safe:animate-[fadeInUp_0.15s_ease-out]">
          {weeks.map((week, index) => {
            const barHeight =
              week.count === 0 ? 0 : Math.max(3, (week.count / niceMax) * plotHeight);
            const x = PAD_LEFT + index * slot + (slot - barWidth) / 2;
            const y = baseline - barHeight;
            return (
              <g key={week.start.toISOString()}>
                {week.count > 0 && (
                  <>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx={Math.min(2, barHeight / 2)}
                      fill="var(--dash-accent-strong)"
                    />
                    <title>
                      {week.count} post{week.count > 1 ? "s" : ""} published — week
                      of {week.label}
                    </title>
                  </>
                )}
                {(index % labelEvery === 0 || index === weeks.length - 1) && (
                  <text
                    x={PAD_LEFT + index * slot + slot / 2}
                    y={CHART_HEIGHT - 8}
                    textAnchor="middle"
                    fontSize={9.5}
                    fill="var(--dash-text-tertiary)"
                    className="dash-figure"
                  >
                    {week.label}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Baseline */}
        <line
          x1={PAD_LEFT}
          x2={PAD_LEFT + plotWidth}
          y1={baseline}
          y2={baseline}
          stroke="var(--dash-divider-strong)"
          strokeWidth={1}
        />
      </svg>

      <p className="mt-4 max-w-[54ch] text-[11.5px] leading-relaxed text-[var(--dash-text-tertiary)]">
        Confirmed publication records with a recorded date, counted by week.
        Generated drafts and scheduled publications are not included.
      </p>
    </div>
  );
}

/* ─── Engine activity ──────────────────────────────────────────────── */

const ACTIVITY_LABEL: Record<string, string> = {
  topic_discovered: "Found a topic",
  topic_evaluated: "Scored a topic",
  topic_rejected: "Passed on a topic",
  content_generation_started: "Started writing",
  content_generation_completed: "Finished writing",
  publication_scheduled: "Scheduled a post",
  publication_publish_started: "Started publishing",
  publication_api_published: "Published",
  publication_user_published: "Published by you",
  post_published: "Created a post",
  publication_publish_failed: "Failed to publish",
  publication_cancelled: "Cancelled a post",
};

function activityLabel(event: string): string {
  const known = ACTIVITY_LABEL[event];
  if (known) return known;
  const human = event.replace(/_/g, " ");
  return human.charAt(0).toUpperCase() + human.slice(1);
}

export default function AnalyticsTab({
  posts,
  discoveredCount,
  publishedCount,
  scheduledCount,
  publications,
  metrics,
  activities,
}: AnalyticsTabProps) {
  const publicationsAvailable = publications != null;

  const figures = [
    {
      label: "Ideas found",
      value: discoveredCount,
      note: "All time, found by SOCIQ",
    },
    {
      label: "Posts written",
      value: posts.length,
      note: "Generated drafts in the library",
    },
    {
      label: "Scheduled",
      value: scheduledCount ?? null,
      note: "Publication records with scheduled status",
    },
    {
      label: "Published",
      value: publishedCount,
      note: "Confirmed publication records",
    },
  ];

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-10">
        <DashboardPageIntro
          eyebrow="Insights"
          title="A quiet read of the work"
          description="What this workspace knows for certain: ideas found, posts written, and what has gone out. SOCIQ does not estimate reach or engagement, so it will not show them."
        />

        <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:gap-12">
          {/* ── Figures and sieve telemetry ── */}
          <div className="flex flex-col gap-10">
            <section aria-label="Library figures" className="dash-panel p-6 sm:p-7">
              <SectionHead
                eyebrow="Inside the library"
                title="What the workspace holds"
                count="Current scope"
              />

              <div className="mt-7 grid grid-cols-2 gap-x-8 gap-y-9">
                {figures.map((figure) => (
                  <div key={figure.label}>
                    <p className="dash-eyebrow">{figure.label}</p>
                    <p className="dash-figure mt-2.5 text-[2.6rem] font-medium leading-none text-[var(--dash-text-primary)]">
                      {figure.value ?? "—"}
                    </p>
                    <p className="mt-2.5 max-w-[26ch] text-[11.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                      {figure.note}
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-7 border-t border-[var(--dash-divider)] pt-4 text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                <span className="dash-figure text-[var(--dash-text-primary)]">
                  {posts.length}
                </span>{" "}
                generated {posts.length === 1 ? "draft is" : "drafts are"} in the
                library.{" "}
                {publishedCount === null
                  ? "Confirmed publication records are unavailable right now."
                  : `${publishedCount} ${
                      publishedCount === 1 ? "publication is" : "publications are"
                    } confirmed in the publication records. Live links appear only when a destination was recorded.`}
              </p>
            </section>

            {metrics && (
              <section aria-label="How the sieve works" className="dash-panel p-6 sm:p-7">
                <SectionHead
                  eyebrow="How the sieve works"
                  title="What SOCIQ passed on"
                  count="All time"
                />

                <div className="mt-7 grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-4">
                  {[
                    {
                      label: "Rejected",
                      value: metrics.topicsRejected,
                      note: "Did not clear your bar",
                    },
                    {
                      label: "Duplicates avoided",
                      value: metrics.duplicatesAvoided,
                      note: "Already covered elsewhere",
                    },
                    {
                      label: "Rejection rate",
                      value: metrics.rejectionRate,
                      note: "Share of ideas turned down",
                    },
                    {
                      label: "Topics queued",
                      value: metrics.topicsQueued,
                      note: "Accepted, not yet written",
                    },
                  ].map((figure) => (
                    <div key={figure.label}>
                      <p className="dash-eyebrow">{figure.label}</p>
                      <p className="dash-figure mt-2 text-[1.9rem] font-medium leading-none text-[var(--dash-text-primary)]">
                        {figure.value}
                      </p>
                      <p className="mt-2 max-w-[22ch] text-[11px] leading-relaxed text-[var(--dash-text-secondary)]">
                        {figure.note}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="mt-7 max-w-[62ch] border-t border-[var(--dash-divider)] pt-4 text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                  SOCIQ discovered {discoveredCount} ideas in total. It rejected{" "}
                  {metrics.topicsRejected} that did not clear your editorial bar
                  and skipped {metrics.duplicatesAvoided} near-duplicates before
                  anything was written.
                </p>
              </section>
            )}
          </div>

          {/* ── The chart and what the engine did ── */}
          <div className="flex flex-col gap-10">
            <section aria-label="Publishing rhythm" className="dash-panel p-6 sm:p-7">
              <SectionHead
                eyebrow="Publishing rhythm"
                title="Confirmed publications"
                count="Last 8 weeks"
              />
              <PublishedPerWeekChart
                publications={publications ?? []}
                available={publicationsAvailable}
              />
            </section>

            {activities && activities.length > 0 && (
              <section aria-label="Recent engine activity" className="dash-panel p-6 sm:p-7">
                <SectionHead eyebrow="Recent activity" title="What SOCIQ did" />

                <ul className="mt-6 flex flex-col">
                  {activities.slice(0, 5).map((activity, index) => (
                    <li
                      key={activity._id || `${activity.event}-${index}`}
                      className="flex items-start justify-between gap-4 border-b border-[var(--dash-divider)] py-3 last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-medium text-[var(--dash-text-primary)]">
                          {activityLabel(activity.event)}
                        </p>
                        {activity.topicTitle && (
                          <p className="mt-0.5 truncate text-[11.5px] text-[var(--dash-text-tertiary)]">
                            {activity.topicTitle}
                          </p>
                        )}
                      </div>
                      <span className="dash-figure shrink-0 pt-0.5 text-[11px] text-[var(--dash-text-tertiary)]">
                        {timestampOf(activity.timestamp) !== null
                          ? formatPostedAt(new Date(activity.timestamp))
                          : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </FadeIn>
  );
}
