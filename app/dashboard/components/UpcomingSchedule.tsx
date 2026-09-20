"use client";

import React from "react";
import { Calendar, Clock, Plus, ArrowRight, Sparkles, Send } from "lucide-react";
import type { FeedPost } from "@/app/types";

interface UpcomingScheduleProps {
  posts: FeedPost[];
  onCreateClick: () => void;
  onInspectPost?: (post: FeedPost) => void;
  publishedCount: number;
  discoveredCount: number;
}

export default function UpcomingSchedule({
  posts,
  onCreateClick,
  onInspectPost,
  publishedCount,
  discoveredCount,
}: UpcomingScheduleProps) {
  const scheduled = posts
    .filter((p) => p.publishedAt && new Date(p.publishedAt) > new Date())
    .sort((a, b) => new Date(a.publishedAt!).getTime() - new Date(b.publishedAt!).getTime())
    .slice(0, 4);

  const nextPost = scheduled[0];

  return (
    <section className="flex flex-col gap-4" aria-label="Upcoming Schedule">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-[0.14em] text-[var(--dash-text-tertiary)] block">
            SCHEDULE
          </span>
          <h3 className="text-[18px] font-semibold text-[var(--dash-text-primary)] tracking-[-0.02em]">
            Upcoming posts
          </h3>
        </div>

        {scheduled.length > 0 && (
          <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent)]/10 text-[var(--accent)] text-[11px] font-[var(--font-geist-mono),monospace] font-bold">
            {scheduled.length} scheduled
          </span>
        )}
      </div>

      {nextPost && (
        <div className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] flex items-center justify-between gap-3 text-[12px]">
          <div className="flex items-center gap-2 text-[var(--dash-text-secondary)]">
            <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Next post</span>
          </div>
          <span className="font-[var(--font-geist-mono),monospace] font-semibold text-[var(--dash-text-primary)]">
            {new Date(nextPost.publishedAt!).toLocaleDateString("en-US", {
              weekday: "short",
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        </div>
      )}

      <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
        {scheduled.length > 0 ? (
          scheduled.map((post, idx) => {
            const d = new Date(post.publishedAt!);
            const time = d.toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
            });
            return (
              <button
                type="button"
                key={post._id || idx}
                onClick={() => onInspectPost?.(post)}
                className="w-full py-3 px-1.5 flex items-center justify-between gap-3 text-left hover:bg-black/[0.015] dark:hover:bg-white/[0.02] rounded-xl transition-colors cursor-pointer group focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--dash-text-primary)] tabular-nums shrink-0">
                    {time}
                  </span>
                  <span className="text-[10px] font-[var(--font-geist-mono),monospace] px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/5 text-[var(--dash-text-secondary)] font-medium shrink-0">
                    Ready
                  </span>
                  <span className="text-[13px] text-[var(--dash-text-secondary)] group-hover:text-[var(--dash-text-primary)] transition-colors truncate">
                    {post.title}
                  </span>
                </div>
                <span className="text-[10px] font-[var(--font-geist-mono),monospace] text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                  Scheduled
                </span>
              </button>
            );
          })
        ) : (
          <div className="py-8 px-4 text-center flex flex-col items-center gap-3">
            <Calendar className="w-8 h-8 text-[var(--dash-text-tertiary)] stroke-[1.5]" />
            <div className="flex flex-col gap-0.5">
              <span className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
                Nothing scheduled
              </span>
              <p className="text-[12px] text-[var(--dash-text-secondary)]">
                Posts you schedule will appear here.
              </p>
            </div>
            <button
              type="button"
              onClick={onCreateClick}
              className="mt-1 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create a post</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
