"use client";

import React, { useState } from "react";
import { ArrowRight, Copy, Check } from "lucide-react";
import type { FeedPost } from "@/app/types";
import { formatRelativeTime } from "@/lib/dashboard/service";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";

interface ContentTabProps {
  posts: FeedPost[];
  onInspectPost: (post: FeedPost) => void;
  onCreateClick: () => void;
}

export default function ContentTab({
  posts,
  onInspectPost,
  onCreateClick,
}: ContentTabProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback
    }
  };

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-8 max-w-3xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]">
              Content Library
            </h2>
            <p className="text-[14px] text-[var(--dash-text-secondary)] leading-relaxed">
              All generated canonical stories, multichannel adaptations, and published posts.
            </p>
          </div>
          <span className="text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] shrink-0">
            {posts.length} {posts.length === 1 ? "piece" : "pieces"}
          </span>
        </div>

        {/* List */}
        <div className="flex flex-col gap-4">
          {posts.length > 0 ? (
            posts.map((post, idx) => (
              <div
                key={post._id || idx}
                className="p-6 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] flex flex-col gap-3.5 hover:border-[var(--accent)]/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-4">
                  <h3 className="text-[15px] font-semibold text-[var(--dash-text-primary)] leading-snug">
                    {post.title}
                  </h3>
                  {post.editorialScore ? (
                    <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--accent)] font-semibold shrink-0">
                      Score {post.editorialScore}
                    </span>
                  ) : null}
                </div>

                <p className="text-[13px] text-[var(--dash-text-secondary)] leading-relaxed line-clamp-3">
                  {post.summary || post.content}
                </p>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--dash-divider)] text-[11px] font-[var(--font-geist-mono),monospace]">
                  <div className="flex items-center gap-3 text-[var(--dash-text-tertiary)]">
                    <span>
                      {post.publishedAt
                        ? `Published ${formatRelativeTime(post.publishedAt)}`
                        : "Draft"}
                    </span>
                    <span>·</span>
                    <span>LinkedIn · X</span>
                  </div>

                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(post.content || post.summary || post.title, post._id || String(idx))
                      }
                      className="text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 rounded-sm"
                    >
                      {copiedId === (post._id || String(idx)) ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectPost(post)}
                      className="text-[var(--accent)] font-semibold hover:underline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 rounded-sm"
                    >
                      <span>Inspect</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <EmptyState
              title="No posts in your library yet"
              description="Create your first post in the Studio or let SOCIQ find topics for you."
              action="Create a post →"
              onAction={onCreateClick}
            />
          )}
        </div>
      </div>
    </FadeIn>
  );
}
