"use client";

import React, { useState, useRef } from "react";
import { X, Copy, Check, ExternalLink, Send, Loader2 } from "lucide-react";
import type { FeedPost } from "@/app/types";
import { useModalA11y } from "@/app/hooks/useModalA11y";
import { CreatorMark, resolvePostState } from "./dash/primitives";

interface ContentInspectorProps {
  post: FeedPost | null;
  onClose: () => void;
}

/**
 * The post reader.
 *
 * A slide-over that holds one piece of writing at reading size: the title
 * is the largest thing in it, the body sits on a comfortable measure at
 * 15px/1.65, and everything that is *about* the post — who wrote it, where
 * it came from, why it was chosen — is set apart as secondary matter so it
 * never competes with the writing itself.
 */
export default function ContentInspector({ post, onClose }: ContentInspectorProps) {
  const [copied, setCopied] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishSuccess, setPublishSuccess] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  useModalA11y(Boolean(post), onClose, modalRef);

  if (!post) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(post.content || post.summary || post.title);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be unavailable in insecure contexts.
    }
  };

  const handlePublishNow = async () => {
    if (!post._id || isPublishing) return;
    try {
      setIsPublishing(true);
      setPublishError(null);
      const res = await fetch(`/api/publications/${post._id}/publish-now`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to publish.");
      }
      setPublishSuccess(data.externalUrl || "Published successfully!");
    } catch (err) {
      setPublishError((err as Error).message);
    } finally {
      setIsPublishing(false);
    }
  };

  const state = resolvePostState(post);
  const body = post.content || post.summary || "";
  const topic = post.topic;
  const hasTopic = Boolean(topic && (topic.title || topic.source));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[var(--dash-berry-deep)]/45 backdrop-blur-[2px]"
      onClick={onClose}
      aria-modal="true"
      role="dialog"
      aria-label={`Post: ${post.title}`}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="relative flex h-full w-full max-w-[640px] flex-col overflow-hidden border-l border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] shadow-[var(--dash-shadow-pop)] outline-none motion-safe:animate-[fadeInUp_0.2s_ease-out]"
        onClick={(event) => event.stopPropagation()}
      >
        {/* ── Header ─────────────────────────────────────────────── */}
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--dash-divider)] px-6 py-4 sm:px-8">
          <div className="flex min-w-0 flex-col gap-2.5">
            <p className="dash-eyebrow">Post</p>
            <span className="dash-chip dash-chip-plain w-fit">
              <span
                className="dash-status-dot"
                style={{ background: state.dot }}
                aria-hidden="true"
              />
              {state.label}
              {state.date ? ` · ${state.date}` : ""}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="dash-icon-btn -mr-2 -mt-1"
            aria-label="Close post preview"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* ── Reading column ─────────────────────────────────────── */}
        <div className="dash-scroll min-h-0 flex-1 overflow-y-auto">
          <article className="mx-auto w-full max-w-[66ch] px-6 pb-12 pt-8 sm:px-8 sm:pt-10">
            <h2 className="dash-display text-[clamp(1.6rem,3vw,2.1rem)] text-[var(--dash-text-primary)]">
              {post.title}
            </h2>

            {/* Creator, provenance and score */}
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-y border-[var(--dash-divider)] py-3.5">
              {post.persona && (
                <span className="inline-flex items-center gap-2.5">
                  <CreatorMark name={post.persona} />
                  <span className="text-[13px] font-medium text-[var(--dash-text-primary)]">
                    {post.persona}
                  </span>
                </span>
              )}

              {hasTopic && topic && (
                <span className="inline-flex min-w-0 items-center gap-2">
                  {topic.source && (
                    <span className="dash-chip dash-chip-plain shrink-0">
                      {topic.source}
                    </span>
                  )}
                  {topic.url ? (
                    <a
                      href={topic.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="dash-link inline-flex min-w-0 items-center gap-1 text-[12.5px]"
                    >
                      <span className="truncate">{topic.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ) : (
                    <span className="truncate text-[12.5px] text-[var(--dash-text-secondary)]">
                      {topic.title}
                    </span>
                  )}
                </span>
              )}

              {typeof post.editorialScore === "number" && (
                <span className="inline-flex items-baseline gap-1.5">
                  <span className="dash-eyebrow">Score</span>
                  <span className="dash-figure text-[15px] font-semibold text-[var(--dash-text-primary)]">
                    {post.editorialScore.toFixed(1)}
                  </span>
                </span>
              )}
            </div>

            {/* The post itself */}
            <div className="mt-8 whitespace-pre-wrap break-words text-[15px] leading-[1.65] text-[var(--dash-text-primary)]">
              {body}
            </div>

            {/* Key takeaways */}
            {post.keyTakeaways?.length > 0 && (
              <section
                className="mt-11 border-t border-[var(--dash-divider)] pt-7"
                aria-label="Key takeaways"
              >
                <p className="dash-eyebrow">Key takeaways</p>
                <ul className="mt-4 flex flex-col gap-3">
                  {post.keyTakeaways.map((takeaway, index) => (
                    <li key={index} className="flex gap-3.5">
                      <span className="dash-figure pt-[3px] text-[10px] font-semibold text-[var(--dash-text-tertiary)]">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="text-[13.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
                        {takeaway}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Rationale */}
            {(post.whySelected || post.whyNow) && (
              <section
                className="mt-11 border-t border-[var(--dash-divider)] pt-7"
                aria-label="Why this, why now"
              >
                <p className="dash-eyebrow">Why this, why now</p>
                <div className="mt-4 flex flex-col gap-5">
                  {post.whySelected && (
                    <div>
                      <p className="text-[12.5px] font-semibold text-[var(--dash-text-primary)]">
                        Why this
                      </p>
                      <p className="mt-1.5 text-[13.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
                        {post.whySelected}
                      </p>
                    </div>
                  )}
                  {post.whyNow && (
                    <div>
                      <p className="text-[12.5px] font-semibold text-[var(--dash-text-primary)]">
                        Why now
                      </p>
                      <p className="mt-1.5 text-[13.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
                        {post.whyNow}
                      </p>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Sources */}
            {post.sources?.length > 0 && (
              <section
                className="mt-11 border-t border-[var(--dash-divider)] pt-7"
                aria-label="Sources"
              >
                <p className="dash-eyebrow">Sources</p>
                <div className="mt-4 flex flex-col gap-2.5">
                  {post.sources.map((source, index) => (
                    <a
                      key={index}
                      href={source}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="dash-link inline-flex max-w-full items-center gap-1.5 text-[12.5px]"
                    >
                      <span className="truncate">{source}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </section>
            )}
          </article>
        </div>

        {/* ── Footer ─────────────────────────────────────────────── */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-t border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] px-6 py-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isPublishing || Boolean(publishSuccess)}
              onClick={handlePublishNow}
              className="dash-btn dash-btn-primary h-10"
              title="Publish immediately to LinkedIn"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Publishing…</span>
                </>
              ) : publishSuccess ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Published to LinkedIn</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Publish to LinkedIn now</span>
                </>
              )}
            </button>

            <button type="button" onClick={handleCopy} className="dash-btn dash-btn-secondary h-10">
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy post</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-3">
            {publishSuccess && (
              <a
                href={publishSuccess}
                target="_blank"
                rel="noopener noreferrer"
                className="dash-link inline-flex items-center gap-1 text-[12.5px] font-medium"
              >
                <span>View on LinkedIn</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {publishError && (
              <span className="text-[12px] text-[var(--dash-danger)]">
                {publishError}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="dash-btn dash-btn-quiet"
            >
              Close
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
