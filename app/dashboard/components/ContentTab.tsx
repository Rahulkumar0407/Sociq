"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpRight, Check, Copy, ExternalLink } from "lucide-react";
import type { FeedPost } from "@/app/types";
import type { IPublication } from "@/lib/types";
import {
  getPublicationLiveUrl,
  isConfirmedPublicationStatus,
  isScheduledPublication,
  resolvePublicationState,
} from "@/lib/dashboard/post-state";
import { getPlatformConfig } from "@/lib/publication/platforms";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";
import DashboardPageIntro from "./DashboardPageIntro";
import { CreatorMark, PlatformChip, resolvePostState } from "./dash/primitives";

type ContentFilter = "all" | "drafts" | "scheduled" | "published" | "needs_review";

interface ContentTabProps {
  posts: FeedPost[];
  publications?: IPublication[] | null;
  onInspectPost: (post: FeedPost) => void;
  onInspectPublication?: (publicationId: string) => void;
  onCreateClick: () => void;
}

const CONTENT_FILTERS: Array<{ id: ContentFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "drafts", label: "Drafts" },
  { id: "scheduled", label: "Scheduled" },
  { id: "published", label: "Published" },
  { id: "needs_review", label: "Needs review" },
];

function publicationBody(pub: IPublication): string {
  const meta = pub.metadata as Record<string, unknown> | undefined;
  const body = meta?.customEditedText ?? meta?.text ?? meta?.body;
  return typeof body === "string" ? body.trim() : "";
}

function publicationHeadline(pub: IPublication): string {
  const meta = pub.metadata as Record<string, unknown> | undefined;
  if (typeof meta?.title === "string" && meta.title.trim()) return meta.title.trim();
  const body = publicationBody(pub);
  const firstLine = body.split("\n").map((l) => l.trim()).find(Boolean);
  if (firstLine) return firstLine.slice(0, 120);
  const platformName = pub.platform ? getPlatformConfig(pub.platform).displayName : "Social";
  return `${platformName} post`;
}

export default function ContentTab({
  posts,
  publications = null,
  onInspectPost,
  onInspectPublication,
  onCreateClick,
}: ContentTabProps) {
  const [filter, setFilter] = useState<ContentFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard can be unavailable in insecure contexts.
    }
  };

  const { needsReviewPubs, scheduledPubs, publishedPubs } = useMemo(() => {
    const allPubs = publications ?? [];
    return {
      needsReviewPubs: allPubs.filter((p) => p.status === "ready_to_publish"),
      scheduledPubs: allPubs.filter(isScheduledPublication),
      publishedPubs: allPubs.filter((p) => isConfirmedPublicationStatus(p.status)),
    };
  }, [publications]);

  const showPosts = filter === "all" || filter === "drafts";
  const visiblePublications = useMemo(() => {
    if (filter === "needs_review") return needsReviewPubs;
    if (filter === "scheduled") return scheduledPubs;
    if (filter === "published") return publishedPubs;
    if (filter === "all") {
      // Show needs-review & scheduled publications alongside drafts in All
      return [...needsReviewPubs, ...scheduledPubs];
    }
    return [];
  }, [filter, needsReviewPubs, scheduledPubs, publishedPubs]);

  const totalVisible = (showPosts ? posts.length : 0) + visiblePublications.length;

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-8">
        <DashboardPageIntro
          eyebrow="Library"
          title="Everything you've written"
          description="Drafts, posts awaiting review, scheduled items, and published work."
        >
          <span className="dash-figure text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--dash-text-tertiary)]">
            {totalVisible} {totalVisible === 1 ? "item" : "items"}
          </span>
        </DashboardPageIntro>

        {/* Status Filter Tabs */}
        <div
          className="flex flex-wrap items-center gap-2 border-b border-[var(--dash-divider)] pb-3"
          role="tablist"
          aria-label="Filter content by status"
        >
          {CONTENT_FILTERS.map((item) => {
            const active = filter === item.id;
            const count =
              item.id === "all"
                ? posts.length + needsReviewPubs.length + scheduledPubs.length
                : item.id === "drafts"
                  ? posts.length
                  : item.id === "scheduled"
                    ? scheduledPubs.length
                    : item.id === "published"
                      ? publishedPubs.length
                      : needsReviewPubs.length;

            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] transition-colors ${
                  active
                    ? "bg-[var(--dash-surface-muted)] font-semibold text-[var(--dash-text-primary)]"
                    : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)]"
                }`}
              >
                <span>{item.label}</span>
                <span className="dash-figure text-[10.5px] opacity-75">{count}</span>
              </button>
            );
          })}
        </div>

        <section aria-label="Content library">
          {totalVisible > 0 ? (
            <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
              {visiblePublications.map((pub, index) => {
                const id = pub._id || `pub-${index}`;
                const state = resolvePublicationState(pub);
                const headline = publicationHeadline(pub);
                const body = publicationBody(pub);
                const liveUrl = getPublicationLiveUrl(pub);
                const platformName = pub.platform
                  ? getPlatformConfig(pub.platform).displayName
                  : "Social";
                const primaryActionLabel =
                  pub.status === "ready_to_publish"
                    ? "Review & approve"
                    : isScheduledPublication(pub)
                      ? "Edit schedule"
                      : "View post";

                return (
                  <article key={id} className="dash-card group flex flex-col p-5 sm:p-6">
                    <button
                      type="button"
                      onClick={() => pub._id && onInspectPublication?.(pub._id)}
                      className="block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/50"
                      aria-label={`Open ${platformName} post: ${headline}`}
                    >
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="dash-chip dash-chip-plain">
                          <span
                            className="dash-status-dot"
                            style={{ background: state.dot }}
                            aria-hidden="true"
                          />
                          {state.label}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--dash-text-tertiary)]">
                          {pub.platform && (
                            <PlatformChip platform={pub.platform} className="h-4 w-4 text-[7px]" />
                          )}
                          {platformName}
                        </span>
                      </span>

                      <span className="mt-3 block text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[var(--dash-text-primary)] transition-colors group-hover:text-[var(--dash-accent)]">
                        {headline}
                      </span>

                      {body && body !== headline && (
                        <span className="mt-2 line-clamp-2 max-w-[68ch] text-[13.5px] leading-[1.55] text-[var(--dash-text-secondary)]">
                          {body}
                        </span>
                      )}
                    </button>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--dash-divider)] pt-3.5">
                      <span className="dash-figure text-[11px] text-[var(--dash-text-tertiary)]">
                        {state.date}
                      </span>

                      <div className="flex items-center gap-2">
                        {liveUrl && (
                          <a
                            href={liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="dash-btn dash-btn-quiet text-[12px]"
                          >
                            View live
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {pub._id && onInspectPublication && (
                          <button
                            type="button"
                            onClick={() => onInspectPublication(pub._id!)}
                            className={`dash-btn h-9 px-3.5 text-[12.5px] ${
                              pub.status === "ready_to_publish"
                                ? "dash-btn-primary"
                                : "dash-btn-secondary"
                            }`}
                          >
                            {primaryActionLabel}
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}

              {showPosts &&
                posts.map((post, index) => {
                  const id = post._id || String(index);
                  const state = resolvePostState(post);
                  const excerpt = post.summary || post.content || "";
                  const source = post.topic?.source;
                  const sourceUrl = post.topic?.url;

                  return (
                    <article
                      key={id}
                      className="dash-card group flex flex-col p-5 sm:p-6"
                    >
                      <button
                        type="button"
                        onClick={() => onInspectPost(post)}
                        className="block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/50"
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
                        </span>

                        <span className="mt-3 block text-[17px] font-semibold leading-snug tracking-[-0.015em] text-[var(--dash-text-primary)] transition-colors group-hover:text-[var(--dash-accent)]">
                          {post.title}
                        </span>

                        {excerpt && (
                          <span className="mt-2 line-clamp-2 max-w-[68ch] text-[13.5px] leading-[1.55] text-[var(--dash-text-secondary)]">
                            {excerpt}
                          </span>
                        )}
                      </button>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[var(--dash-divider)] pt-3.5">
                        <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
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
                            onClick={() =>
                              handleCopy(
                                post.content || post.summary || post.title,
                                id,
                              )
                            }
                            className="dash-btn dash-btn-quiet text-[12px]"
                            aria-label={`Copy the text of: ${post.title}`}
                          >
                            {copiedId === id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[var(--dash-success)]" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                Copy
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onInspectPost(post)}
                            className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12.5px]"
                          >
                            Read post
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      </div>
                    </article>
                  );
                })}
            </div>
          ) : (
            <EmptyState
              title={filter === "all" ? "The library is empty" : `No ${filter.replace("_", " ")} posts`}
              description={
                filter === "all"
                  ? "Everything SOCIQ writes will live here. Start with a topic SOCIQ found, or a blank page in Create."
                  : "Nothing matches this status right now. Try another filter or create a new post."
              }
              action="Create a post"
              onAction={onCreateClick}
            />
          )}
        </section>
      </div>
    </FadeIn>
  );
}
