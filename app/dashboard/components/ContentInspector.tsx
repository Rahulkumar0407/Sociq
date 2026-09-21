"use client";

import React, { useState, useRef } from "react";
import { X, Copy, Check, ExternalLink, Sparkles } from "lucide-react";
import type { FeedPost } from "@/app/types";
import { formatRelativeTime } from "@/lib/dashboard/service";
import { useModalA11y } from "@/app/hooks/useModalA11y";

interface ContentInspectorProps {
  post: FeedPost | null;
  onClose: () => void;
}

export default function ContentInspector({ post, onClose }: ContentInspectorProps) {
  const [copied, setCopied] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);

  useModalA11y(Boolean(post), onClose, modalRef);

  if (!post) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(post.content || post.summary || post.title);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 dark:bg-black/70 backdrop-blur-xs transition-opacity duration-300"
      onClick={onClose}
      aria-modal="true"
      role="dialog"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="w-full max-w-xl bg-[var(--background)] h-full overflow-y-auto border-l border-[var(--dash-divider)] shadow-2xl p-6 sm:p-8 flex flex-col justify-between gap-6 motion-safe:animate-[fadeInUp_0.25s_ease-out] outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col gap-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--dash-divider)]">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--accent)] uppercase tracking-[0.15em]">
                CONTENT INSPECTOR
              </span>
              <span className="text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
                {post.publishedAt
                  ? `Published ${formatRelativeTime(post.publishedAt)}`
                  : "Draft item"}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              aria-label="Close inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Title */}
          <h2 className="text-[18px] sm:text-[20px] font-semibold text-[var(--dash-text-primary)] tracking-[-0.02em] leading-snug">
            {post.title}
          </h2>

          {/* Metadata badges */}
          <div className="flex flex-wrap items-center gap-2">
            {post.editorialScore && (
              <span className="text-[11px] font-[var(--font-geist-mono),monospace] px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold border border-emerald-500/20">
                Quality: {post.editorialScore}/100
              </span>
            )}
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] px-2.5 py-1 rounded-md bg-black/[0.03] dark:bg-white/[0.05] text-[var(--dash-text-secondary)] border border-[var(--dash-divider)] font-medium">
              Platforms: LinkedIn · X
            </span>
            {post.persona && (
              <span className="text-[11px] font-[var(--font-geist-mono),monospace] px-2.5 py-1 rounded-md bg-black/[0.03] dark:bg-white/[0.05] text-[var(--dash-text-secondary)] border border-[var(--dash-divider)] font-medium">
                Persona: {post.persona}
              </span>
            )}
          </div>

          {/* Content Body */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--dash-text-tertiary)] uppercase tracking-wider">
              GENERATED COPY
            </span>
            <div className="p-4 rounded-xl bg-black/[0.02] dark:bg-white/[0.02] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] leading-relaxed whitespace-pre-wrap">
              {post.content || post.summary}
            </div>
          </div>

          {/* Editorial Rationale (Why Selected & Why Now) */}
          {(post.whySelected || post.whyNow) && (
            <div className="flex flex-col gap-3 p-4 rounded-xl bg-[var(--accent)]/[0.03] border border-[var(--accent)]/15">
              <div className="flex items-center gap-1.5 text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--accent)]">
                <Sparkles className="w-3 h-3" />
                <span>EDITORIAL RATIONALE</span>
              </div>
              {post.whySelected && (
                <div>
                  <span className="text-[11px] font-semibold text-[var(--dash-text-primary)]">Why Selected: </span>
                  <span className="text-[12px] text-[var(--dash-text-secondary)]">{post.whySelected}</span>
                </div>
              )}
              {post.whyNow && (
                <div>
                  <span className="text-[11px] font-semibold text-[var(--dash-text-primary)]">Timing Relevance: </span>
                  <span className="text-[12px] text-[var(--dash-text-secondary)]">{post.whyNow}</span>
                </div>
              )}
            </div>
          )}

          {/* Key Takeaways */}
          {post.keyTakeaways && post.keyTakeaways.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--dash-text-tertiary)] uppercase tracking-wider">
                KEY TAKEAWAYS
              </span>
              <ul className="flex flex-col gap-1.5 pl-4 list-disc text-[12px] text-[var(--dash-text-secondary)]">
                {post.keyTakeaways.map((takeaway, idx) => (
                  <li key={idx} className="leading-normal">
                    {takeaway}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Sources */}
          {post.sources && post.sources.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--dash-text-tertiary)] uppercase tracking-wider">
                ORIGINAL SIGNALS
              </span>
              <div className="flex flex-col gap-1">
                {post.sources.map((src, idx) => (
                  <a
                    key={idx}
                    href={src}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--accent)] hover:underline truncate max-w-full"
                  >
                    <span>{src}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-4 border-t border-[var(--dash-divider)] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copied to clipboard</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy post content</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-[12px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 rounded-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
