"use client";

import React, { useState } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { FeedPost } from "@/app/types";
import { type PipelineFilter } from "@/lib/dashboard/service";
import { filterPostsByState } from "@/lib/dashboard/post-state";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";
import { CreatorMark, SectionHead, resolvePostState } from "./dash/primitives";

interface ContentPipelineProps {
  posts: FeedPost[];
  onInspectPost: (post: FeedPost) => void;
  onCreateClick: () => void;
  onViewAll: () => void;
  mode: "autonomous" | "manual";
}

const filters: Array<{ id: PipelineFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "scheduled", label: "Scheduled" },
  { id: "published", label: "Published" },
];

function filterPosts(posts: FeedPost[], filter: PipelineFilter): FeedPost[] {
  return filterPostsByState(posts, filter);
}

export default function ContentPipeline({
  posts,
  onInspectPost,
  onCreateClick,
  onViewAll,
  mode,
}: ContentPipelineProps) {
  const [filter, setFilter] = useState<PipelineFilter>("all");
  const visiblePosts = filterPosts(posts, filter).slice(0, 4);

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
      document.getElementById(`posts-filter-tab-${target}`)?.focus();
    });
  };

  return (
    <FadeIn delay={100}>
      <section aria-label="Your posts">
        <SectionHead
          eyebrow="Your posts"
          title="Recent work"
          action={
            posts.length > 0 ? (
              <div
                className="flex items-center gap-5"
                role="tablist"
                aria-label="Filter posts"
              >
                {filters.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    id={`posts-filter-tab-${f.id}`}
                    aria-controls="posts-filter-panel"
                    aria-selected={filter === f.id}
                    tabIndex={filter === f.id ? 0 : -1}
                    onClick={() => setFilter(f.id)}
                    onKeyDown={onFilterKeyDown}
                    className="dash-filter"
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            ) : undefined
          }
        />

        {visiblePosts.length > 0 ? (
          <>
            <div
              id="posts-filter-panel"
              role="tabpanel"
              aria-labelledby={`posts-filter-tab-${filter}`}
              className="mt-5 flex flex-col gap-3.5"
            >
              {visiblePosts.map((post, index) => {
                const state = resolvePostState(post);
                const excerpt = post.summary || post.content || "";
                const source = post.topic?.source;
                const sourceUrl = post.topic?.url;

                return (
                  <article
                    key={post._id || index}
                    className="dash-card group p-5 sm:p-5"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectPost(post)}
                      className="block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/60 focus-visible:ring-inset"
                      aria-label={`Open post: ${post.title}`}
                    >
                      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                        <span className="dash-chip dash-chip-plain">
                          <span
                            className="dash-status-dot"
                            style={{ background: state.dot }}
                            aria-hidden="true"
                          />
                          {state.label}
                        </span>

                        {typeof post.editorialScore === "number" && (
                          <span className="dash-figure text-[11px] font-semibold text-[var(--dash-text-tertiary)]">
                            Score {Math.round(post.editorialScore)}
                          </span>
                        )}
                      </span>

                      <span className="mt-3 block text-[18px] font-semibold leading-[1.3] tracking-[-0.018em] text-[var(--dash-text-primary)] transition-colors group-hover:text-[var(--dash-accent)]">
                        {post.title}
                      </span>

                      {excerpt && (
                        <span className="mt-2 line-clamp-2 max-w-[68ch] text-[14px] leading-[1.6] text-[var(--dash-text-secondary)]">
                          {excerpt}
                        </span>
                      )}
                    </button>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--dash-divider)] pt-3.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <CreatorMark
                          name={post.persona}
                          className="h-[22px] w-[22px] text-[9.5px]"
                        />
                        <span className="truncate text-[11.5px] text-[var(--dash-text-tertiary)]">
                          {post.persona || "Your voice"}
                        </span>
                        {source && (
                          <>
                            <span
                              aria-hidden="true"
                              className="text-[var(--dash-text-tertiary)]"
                            >
                              ·
                            </span>
                            {sourceUrl ? (
                              <a
                                href={sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="dash-link truncate text-[11.5px]"
                                onClick={(event) => event.stopPropagation()}
                              >
                                {source}
                              </a>
                            ) : (
                              <span className="truncate text-[11.5px] text-[var(--dash-text-tertiary)]">
                                {source}
                              </span>
                            )}
                          </>
                        )}
                      </span>

                      <span className="flex shrink-0 items-center gap-3">
                        <span className="dash-figure text-[11px] text-[var(--dash-text-tertiary)]">
                          {state.date}
                        </span>
                        <button
                          type="button"
                          onClick={() => onInspectPost(post)}
                          className="dash-btn dash-btn-secondary h-8 px-3 text-[12px]"
                        >
                          Read
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="mt-5 flex items-center justify-between gap-4">
              <p className="dash-figure text-[11px] text-[var(--dash-text-tertiary)]">
                Showing {visiblePosts.length} of {posts.length}
              </p>
              <button
                type="button"
                onClick={onViewAll}
                className="dash-link inline-flex items-center gap-1.5 text-[12px] font-semibold"
              >
                View all posts
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </>
        ) : (
          <EmptyState
            title={filter === "all" ? "No posts yet" : `No ${filter} posts`}
            description={
              filter === "all"
                ? mode === "autonomous"
                  ? "Write something yourself, or let SOCIQ find a topic worth your voice."
                  : "Write your first post in the Studio — a blank page is a fine place to begin."
                : "Nothing in this state right now. The other filters may have more."
            }
            action={filter === "all" ? "Create a post" : undefined}
            onAction={filter === "all" ? onCreateClick : undefined}
          />
        )}
      </section>
    </FadeIn>
  );
}
