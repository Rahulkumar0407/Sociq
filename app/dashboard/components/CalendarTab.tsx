"use client";

import React, { useEffect, useState } from "react";
import {
  Calendar as CalendarIcon,
  Clock,
  ExternalLink,
  RefreshCw,
  XCircle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  MoreVertical,
} from "lucide-react";
import type { FeedPost } from "@/app/types";
import type { IPublication, PublicationStatus } from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
import { useModalA11y } from "@/app/hooks/useModalA11y";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";

interface CalendarTabProps {
  posts: FeedPost[];
  onCreateClick: () => void;
  onInspectPublication: (publicationId: string) => void;
}

export default function CalendarTab({
  posts,
  onCreateClick,
  onInspectPublication,
}: CalendarTabProps) {
  const [publications, setPublications] = useState<IPublication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reschedule Modal State
  const [reschedulingPub, setReschedulingPub] = useState<IPublication | null>(null);
  const [newScheduleTime, setNewScheduleTime] = useState("");
  const [isRescheduling, setIsRescheduling] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const rescheduleModalRef = React.useRef<HTMLDivElement>(null);
  useModalA11y(Boolean(reschedulingPub), () => setReschedulingPub(null), rescheduleModalRef);

  // ─── Fetch Publications ────────────────────────────────────
  const loadPublications = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await fetch("/api/publications");
      const data = await res.json();
      if (data.success && Array.isArray(data.publications)) {
        setPublications(data.publications);
      }
    } catch {
      setError("Failed to load publication calendar.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPublications();
  }, []);

  // ─── Cancel Publication (with double-click prevention & immediate loading) ─
  const handleCancelPublication = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (cancelingId) return; // Prevent double click (Requirement 19)

    try {
      setCancelingId(id);
      const res = await fetch(`/api/publications/${id}/cancel`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setPublications((prev) =>
          prev.map((p) => (p._id === id ? { ...p, status: "cancelled" } : p)),
        );
      } else {
        setError(data.error || "Failed to cancel publication.");
      }
    } catch {
      setError("Failed to cancel publication.");
    } finally {
      setCancelingId(null);
    }
  };

  // ─── Reschedule Submit ─────────────────────────────────────
  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reschedulingPub?._id || !newScheduleTime || isRescheduling) return;

    try {
      setIsRescheduling(true);
      const targetDate = new Date(newScheduleTime);
      if (targetDate.getTime() <= Date.now()) {
        throw new Error("Rescheduled time must be in the future.");
      }

      const res = await fetch(`/api/publications/${reschedulingPub._id}/reschedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledAt: targetDate.toISOString() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to reschedule.");
      }

      setPublications((prev) =>
        prev.map((p) => (p._id === reschedulingPub._id ? data.publication : p)),
      );
      setReschedulingPub(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsRescheduling(false);
    }
  };

  // Split into upcoming and past/completed
  const upcoming = publications
    .filter((p) => p.status === "scheduled" || p.status === "ready_to_publish")
    .sort((a, b) => new Date(a.scheduledAt || 0).getTime() - new Date(b.scheduledAt || 0).getTime());

  const completedOrCancelled = publications
    .filter((p) => p.status !== "scheduled" && p.status !== "ready_to_publish")
    .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());

  const getStatusBadge = (status: PublicationStatus) => {
    switch (status) {
      case "ready_to_publish":
        return "bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]/30 motion-safe:animate-pulse font-bold";
      case "publishing":
        return "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30 motion-safe:animate-pulse font-bold";
      case "scheduled":
        return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 font-bold";
      case "api_published":
        return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-bold";
      case "user_published":
      case "published":
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 font-bold";
      case "failed":
        return "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 font-bold";
      case "cancelled":
        return "bg-rose-500/10 text-rose-500 border-rose-500/20 font-medium";
      case "missed":
        return "bg-amber-500/10 text-amber-500 border-amber-500/20 font-medium";
      default:
        return "bg-black/[0.04] dark:bg-white/[0.06] text-[var(--dash-text-secondary)] border-transparent";
    }
  };

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-10 max-w-3xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)]">
              Publishing Schedule & Calendar
            </h2>
            <p className="text-[14px] text-[var(--dash-text-secondary)] leading-relaxed">
              Active publication cadence, delivery schedule, and assisted publishing queue across LinkedIn, X, and Instagram.
            </p>
          </div>
          <button
            type="button"
            onClick={loadPublications}
            disabled={isLoading}
            className="p-2 rounded-xl border border-[var(--dash-divider)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] self-start sm:self-auto transition-colors"
            aria-label="Refresh calendar"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Global Error Banner */}
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-[13px] flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-rose-500 hover:opacity-80">
              ×
            </button>
          </div>
        )}

        {/* ─── 1. Upcoming Scheduled & Ready Publications ──────── */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[12px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--dash-text-tertiary)] uppercase tracking-[0.15em]">
              UPCOMING QUEUE ({upcoming.length})
            </h3>
          </div>

          <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
            {isLoading ? (
              <div className="py-12 flex justify-center text-[var(--dash-text-tertiary)]">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : upcoming.length > 0 ? (
              upcoming.map((pub) => {
                const pConfig = getPlatformConfig(pub.platform);
                const schedDate = pub.scheduledAt ? new Date(pub.scheduledAt) : new Date();
                const now = new Date();
                const isToday = schedDate.toDateString() === now.toDateString();
                const isTomorrow =
                  new Date(now.getTime() + 86400000).toDateString() === schedDate.toDateString();
                const dayLabel = isToday
                  ? "TODAY"
                  : isTomorrow
                  ? "TOMORROW"
                  : schedDate
                      .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
                      .toUpperCase();
                const timeStr = schedDate.toLocaleTimeString("en-US", {
                  hour: "2-digit",
                  minute: "2-digit",
                });

                return (
                  <div
                    key={pub._id}
                    onClick={() => pub._id && onInspectPublication(pub._id)}
                    className="py-4 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left hover:bg-black/[0.015] dark:hover:bg-white/[0.015] rounded-xl transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--accent)] shrink-0 w-32">
                        {dayLabel} · {timeStr}
                      </span>
                      <span className={`text-[10px] font-[var(--font-geist-mono),monospace] uppercase px-2 py-0.5 rounded-md border shrink-0 ${pConfig.badgeClass}`}>
                        {pConfig.displayName}
                      </span>
                      <span className="text-[13px] text-[var(--dash-text-primary)] font-medium truncate">
                        {pub.metadata?.title
                          ? String(pub.metadata.title)
                          : `${pConfig.displayName} Assisted Publication`}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                      <span className={`text-[10px] font-[var(--font-geist-mono),monospace] px-2.5 py-0.5 rounded-full uppercase border ${getStatusBadge(pub.status)}`}>
                        {pub.status === "ready_to_publish" ? "READY TO PUBLISH" : pub.status.toUpperCase()}
                      </span>

                      {/* Action buttons */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const localIso = pub.scheduledAt
                            ? new Date(new Date(pub.scheduledAt).getTime() - new Date().getTimezoneOffset() * 60000)
                                .toISOString()
                                .slice(0, 16)
                            : "";
                          setNewScheduleTime(localIso);
                          setReschedulingPub(pub);
                        }}
                        className="p-1.5 rounded-md text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors text-[11px] font-[var(--font-geist-mono),monospace]"
                        title="Reschedule publication"
                      >
                        Reschedule
                      </button>

                      <button
                        type="button"
                        disabled={cancelingId === pub._id}
                        onClick={(e) => pub._id && handleCancelPublication(pub._id, e)}
                        className="p-1.5 rounded-md text-[var(--dash-text-tertiary)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors text-[11px] font-[var(--font-geist-mono),monospace] disabled:opacity-50 inline-flex items-center gap-1"
                        title="Cancel publication"
                      >
                        {cancelingId === pub._id ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Canceling…</span>
                          </>
                        ) : (
                          <span>Cancel</span>
                        )}
                      </button>

                      <ArrowRight className="w-4 h-4 text-[var(--dash-text-tertiary)] group-hover:text-[var(--dash-text-primary)] group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>
                );
              })
            ) : (
              <EmptyState
                title="No upcoming publications"
                description="Your publishing calendar is clear. Generate or schedule content in the Studio to prepare your queue."
                action="Open Content Studio →"
                onAction={onCreateClick}
              />
            )}
          </div>
        </div>

        {/* ─── 2. Past & Completed Publications ───────────────── */}
        {completedOrCancelled.length > 0 && (
          <div className="flex flex-col gap-4 pt-2">
            <h3 className="text-[12px] font-[var(--font-geist-mono),monospace] font-bold text-[var(--dash-text-tertiary)] uppercase tracking-[0.15em]">
              HISTORY & LOG ({completedOrCancelled.length})
            </h3>

            <div className="flex flex-col divide-y divide-[var(--dash-divider)] border-y border-[var(--dash-divider)]">
              {completedOrCancelled.slice(0, 10).map((pub) => {
                const pConfig = getPlatformConfig(pub.platform);
                const d = pub.userPublishedAt || pub.publishedAt || pub.updatedAt || new Date();
                const dateLabel = new Date(d).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                });

                return (
                  <div
                    key={pub._id}
                    onClick={() => pub._id && onInspectPublication(pub._id)}
                    className="py-3 px-2 flex items-center justify-between gap-4 text-left hover:bg-black/[0.015] dark:hover:bg-white/[0.015] rounded-xl transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] shrink-0 w-20">
                        {dateLabel}
                      </span>
                      <span className={`text-[10px] font-[var(--font-geist-mono),monospace] uppercase px-2 py-0.5 rounded-md border shrink-0 ${pConfig.badgeClass}`}>
                        {pConfig.displayName}
                      </span>
                      <span className="text-[13px] text-[var(--dash-text-secondary)] truncate">
                        {pub.metadata?.title
                          ? String(pub.metadata.title)
                          : `${pConfig.displayName} Publication`}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {pub.externalUrl && (
                        <a
                          href={pub.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline font-medium"
                          title="View live post on platform"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{pub.platform === "instagram" ? "View on Instagram ↗" : "View Post"}</span>
                        </a>
                      )}
                      <span className={`text-[10px] font-[var(--font-geist-mono),monospace] px-2.5 py-0.5 rounded-full uppercase border ${getStatusBadge(pub.status)}`}>
                        {pub.status === "user_published"
                          ? "PUBLISHED (MANUAL)"
                          : pub.status === "api_published"
                          ? "API PUBLISHED"
                          : pub.status.toUpperCase()}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[var(--dash-text-tertiary)] group-hover:text-[var(--dash-text-primary)] transition-colors" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ─── 3. Reschedule Modal ────────────────────────────── */}
        {reschedulingPub && (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setReschedulingPub(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs motion-safe:animate-[fadeIn_0.15s_ease-out]"
          >
            <div
              ref={rescheduleModalRef}
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[var(--dash-surface-solid)] border border-[var(--dash-divider)] rounded-3xl p-6 shadow-2xl flex flex-col gap-5 outline-hidden"
            >
              <div className="flex items-center justify-between border-b border-[var(--dash-divider)] pb-3">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-[15px] font-semibold text-[var(--dash-text-primary)]">
                    Reschedule Publication
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReschedulingPub(null)}
                  className="text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)]"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleConfirmReschedule} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold">
                    New Publication Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={newScheduleTime}
                    onChange={(e) => setNewScheduleTime(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.04] border border-[var(--dash-divider)] text-[13px] text-[var(--dash-text-primary)] focus:outline-hidden focus:border-[var(--accent)] font-[var(--font-geist-mono),monospace]"
                    required
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setReschedulingPub(null)}
                    className="px-4 py-2 rounded-full text-[13px] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isRescheduling}
                    className="inline-flex items-center gap-2 px-6 py-2 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 transition-all disabled:opacity-40"
                  >
                    {isRescheduling ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Rescheduling…</span>
                      </>
                    ) : (
                      <span>Save Schedule</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </FadeIn>
  );
}
