"use client";

import React from "react";
import { ArrowRight, Sparkles, Send, Clock, FileEdit, CheckCircle2 } from "lucide-react";
import type { FeedPost } from "@/app/types";
import { formatRelativeTime, type PipelineFilter } from "@/lib/dashboard/service";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";

interface ContentPipelineProps {
  posts: FeedPost[];
  filter: PipelineFilter;
  onFilterChange: (filter: PipelineFilter) => void;
  onInspectPost: (post: FeedPost) => void;
  inspectedPostId?: string | null;
  onCreateClick: () => void;
  mode: "autonomous" | "manual";
}

export default function ContentPipeline({
  posts,
  filter,
  onFilterChange,
  onInspectPost,
  inspectedPostId,
  onCreateClick,
  mode,
}: ContentPipelineProps) {
  const filters: Array<{ id: PipelineFilter; label: string }> = [
    { id: "all", label: "All Items" },
    { id: "draft", label: "Drafts" },
    { id: "scheduled", label: "Scheduled" },
    { id: "published", label: "Published" },
  ];

  return (
    <FadeIn delay={100}>
      <section className="flex flex-col gap-6" aria-label="Content Pipeline">
        {/* Header with Filters */}
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4">
          <div>
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-[0.14em] text-[var(--dash-text-tertiary)] block">
              YOUR CONTENT
            </span>
            <h3 className="text-[18px] font-semibold text-[var(--dash-text-primary)] tracking-[-0.02em]">
              Your posts
            </h3>
          </div>

          {/* Pipeline text filters */}
          <div
            className="flex items-center gap-1 p-1 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--dash-divider)] text-[12px]"
            role="tablist"
            aria-label="Pipeline filter"
          >
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => onFilterChange(f.id)}
                className={`px-3 py-1 rounded-lg font-[var(--font-geist-mono),monospace] transition-all duration-150 ${
                  filter === f.id
                    ? "bg-white dark:bg-white/15 text-[var(--dash-text-primary)] font-semibold shadow-2xs"
                    : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Pipeline Rows */}
        <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
          {posts.length > 0 ? (
            posts.slice(0, 6).map((post, idx) => {
              const isSelected = inspectedPostId === post._id;
              const isScheduled = post.publishedAt && new Date(post.publishedAt) > new Date();
              const isPublished = post.publishedAt && new Date(post.publishedAt) <= new Date();

              return (
                <button
                  key={post._id || idx}
                  type="button"
                  onClick={() => onInspectPost(post)}
                  className={`group w-full flex items-center justify-between py-4 px-2 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] rounded-xl transition-all duration-200 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 ${
                    isSelected ? "bg-[var(--accent)]/[0.04] dark:bg-[var(--accent)]/[0.08]" : ""
                  }`}
                >
                  <div className="flex flex-col gap-1.5 max-w-2xl pr-4">
                    <span className="text-[14px] font-medium text-[var(--dash-text-primary)] group-hover:text-[var(--accent)] transition-colors duration-150 leading-snug">
                      {post.title}
                    </span>
                    <div className="flex items-center gap-3 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                      <span className="inline-flex items-center gap-1">
                        {isPublished ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                        ) : isScheduled ? (
                          <Clock className="w-3 h-3 text-[var(--accent)]" />
                        ) : (
                          <FileEdit className="w-3 h-3 text-amber-500" />
                        )}
                        <span>{isPublished ? "Published" : isScheduled ? "Scheduled" : "Draft"}</span>
                      </span>
                      <span>·</span>
                      <span>
                        {post.publishedAt ? formatRelativeTime(post.publishedAt) : "Drafted"}
                      </span>
                      {post.editorialScore ? (
                        <>
                          <span>·</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Score {post.editorialScore.toFixed(1)}/10
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] group-hover:text-[var(--accent)] group-hover:translate-x-1 transition-all duration-200 flex items-center gap-1 shrink-0">
                    <span className="hidden sm:inline">Inspect post</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              );
            })
          ) : (
            <EmptyState
              title={filter === "all" ? "No posts yet" : `No ${filter} posts`}
              description={
                mode === "autonomous"
                  ? "Create your first post or let SOCIQ find an idea for you."
                  : "Create your first post in the Studio or check for new topics."
              }
              action="Create a post →"
              onAction={onCreateClick}
            />
          )}
        </div>
      </section>
    </FadeIn>
  );
}
