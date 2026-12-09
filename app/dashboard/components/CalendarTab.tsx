"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  RefreshCw,
  ArrowUpRight,
  Send,
} from "lucide-react";
import type { FeedPost } from "@/app/types";
import type { IPublication, PublicationStatus } from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
import { getPublicationLiveUrl } from "@/lib/dashboard/post-state";
import { useModalA11y } from "@/app/hooks/useModalA11y";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";
import DashboardPageIntro from "./DashboardPageIntro";
import {
  PlatformChip,
  PlatformLabel,
  PUBLICATION_STATUS_LABEL,
  SectionHead,
} from "./dash/primitives";
import PlatformAvailabilityNote from "./PlatformAvailabilityNote";
import {
  COMING_SOON_PLATFORMS,
  isPlatformActive,
  isPlatformComingSoon,
  type ComingSoonPlatform,
} from "@/lib/platformAvailability";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GradientButton } from "@/components/kokonutui/gradient-button";

interface CalendarTabProps {
  posts: FeedPost[];
  onCreateClick: () => void;
  onInspectPublication: (publicationId: string) => void;
}

/* ─── Publication state ──────────────────────────────────────────────
 * `PublicationStatus` literals are used verbatim. Every status gets a
 * label and a tone; the tone resolves to the dashboard's own status
 * tokens (`--dash-accent`, `--dash-warning`, `--dash-success`,
 * `--dash-danger`) so the state reads correctly in light and dark.
 * The label text stays ink so it always clears WCAG AA; the tone is
 * carried by the dot and the tinted surface.
 * ─────────────────────────────────────────────────────────────────── */

type StatusTone = "accent" | "warning" | "success" | "danger" | "neutral";

const STATUS_TONE: Record<PublicationStatus, StatusTone> = {
  draft: "neutral",
  approved: "neutral",
  scheduled: "warning",
  ready_to_publish: "accent",
  user_published: "success",
  api_published: "success",
  missed: "warning",
  cancelled: "danger",
  queued: "neutral",
  publishing: "accent",
  reconciling: "accent",
  published: "success",
  failed: "danger",
};

const TONE_SURFACE: Record<StatusTone, string> = {
  accent: "bg-[var(--dash-accent)]/10 border-[var(--dash-accent)]/30",
  warning: "bg-[var(--dash-warning)]/10 border-[var(--dash-warning)]/30",
  success: "bg-[var(--dash-success)]/10 border-[var(--dash-success)]/30",
  danger: "bg-[var(--dash-danger)]/10 border-[var(--dash-danger)]/30",
  neutral: "bg-[var(--dash-surface-muted)] border-[var(--dash-divider)]",
};

const TONE_DOT: Record<StatusTone, string> = {
  accent: "bg-[var(--dash-accent-strong)]",
  warning: "bg-[var(--dash-warning)]",
  success: "bg-[var(--dash-success)]",
  danger: "bg-[var(--dash-danger)]",
  neutral: "bg-[var(--dash-text-tertiary)]",
};

/** Statuses the engine is actively working on. */
const LIVE_STATUSES: PublicationStatus[] = [
  "ready_to_publish",
  "publishing",
  "reconciling",
];

function StatusPill({
  status,
  className = "",
}: {
  status: PublicationStatus;
  className?: string;
}) {
  const tone = STATUS_TONE[status] ?? "neutral";
  const isLive = LIVE_STATUSES.includes(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-[var(--font-geist-mono),monospace] text-[10px] font-semibold uppercase tracking-[0.1em] ${TONE_SURFACE[tone]} ${className}`}
    >
      <span
        className={`dash-status-dot ${TONE_DOT[tone]} ${
          isLive ? "motion-safe:animate-pulse" : ""
        }`}
        aria-hidden="true"
      />
      <span className="text-[var(--dash-text-primary)]">
        {PUBLICATION_STATUS_LABEL[status] ?? status}
      </span>
    </span>
  );
}

/* ─── Publication content ────────────────────────────────────────────
 * A publication carries its own text. `metadata.title` is used when
 * present; otherwise the first line of the published copy becomes the
 * headline and the rest becomes the excerpt. Nothing is invented.
 * ─────────────────────────────────────────────────────────────────── */

function publicationText(pub: IPublication): {
  headline: string;
  excerpt: string | null;
} {
  const meta = pub.metadata as Record<string, unknown> | undefined;
  const title = meta?.title;
  const body = meta?.customEditedText ?? meta?.text ?? meta?.body;

  const lines =
    typeof body === "string"
      ? body
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
      : [];

  if (typeof title === "string" && title.trim()) {
    const headline = title.trim();
    const rest = lines.join(" ").trim();
    return {
      headline,
      excerpt: rest ? truncate(rest, 200) : null,
    };
  }

  if (lines.length > 0) {
    const headline = truncate(lines[0], 150);
    const rest = lines.slice(1).join(" ").trim();
    return { headline, excerpt: rest ? truncate(rest, 200) : null };
  }

  return { headline: "", excerpt: null };
}

function truncate(value: string, max: number): string {
  const clean = value.trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

interface CalendarApiItem {
  id: string;
  occurrenceId?: string;
  slotId?: string;
  localDate?: string;
  scheduledAt: string;
  preparationAt?: string;
  timezone?: string;
  platform: string;
  status: string;
  origin: "autonomous" | "user_selected" | "manual";
  title?: string;
  ideaId?: string;
  topicTitle?: string;
  topicUrl?: string;
  contentId?: string;
  contentVariantId?: string;
  publicationId?: string;
  deliveryMode?: string;
  authorizeAutoPublish?: boolean;
  externalPostId?: string;
  externalUrl?: string;
  errorMessage?: string;
  blockedReason?: string;
  blockingCodes?: string[];
  validationErrors?: string[];
}

/** Occurrence statuses that represent an active, upcoming scheduled post. */
const ACTIVE_OCCURRENCE_STATUSES = new Set([
  "planned",
  "preparing",
  "scheduled",
  "awaiting_approval",
]);

/**
 * Display-only pseudo-publication for a publication-less occurrence (direct
 * idea schedules before generation creates the publication). Keyed `occ:<id>`
 * so click handling can route to occurrence actions instead of the
 * publication inspector. Once a publication is generated and linked, the
 * calendar API item gains a publicationId, these pseudo-items disappear from
 * `calendarOccurrences`, and the real publication takes their place.
 */
function occurrenceToPseudoPublication(occ: CalendarApiItem): IPublication {
  return {
    _id: `occ:${occ.occurrenceId}`,
    workspaceId: "",
    platform: occ.platform,
    status: occ.status,
    scheduledAt: occ.scheduledAt,
    timezone: occ.timezone,
    occurrenceId: occ.occurrenceId,
    deliveryMode: occ.deliveryMode ?? (occ.authorizeAutoPublish ? "api" : undefined),
    metadata: { title: occ.title, origin: occ.origin },
    createdAt: occ.scheduledAt,
    updatedAt: occ.scheduledAt,
  } as unknown as IPublication;
}

const ORIGIN_LABEL: Record<string, string> = {
  autonomous: "SOCIQ Autonomous",
  user_selected: "User-selected idea",
  manual: "Manually created post",
};

const OCCURRENCE_STATUS_LABEL: Record<string, string> = {
  planned: "Planned",
  preparing: "Preparing",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  publishing: "Publishing",
  published: "Published",
  needs_reconciliation: "Needs reconciliation",
  failed: "Failed",
  cancelled: "Cancelled",
  skipped: "Skipped",
  missed: "Missed",
};

function publicationOriginLabel(pub: IPublication): string {
  const meta = pub.metadata as Record<string, unknown> | undefined;
  if (meta?.origin === "user_selected") return ORIGIN_LABEL.user_selected;
  if (meta?.source === "autopilot" || meta?.origin === "autonomous") return ORIGIN_LABEL.autonomous;
  return ORIGIN_LABEL.manual;
}

export default function CalendarTab({
  onCreateClick,
  onInspectPublication,
}: CalendarTabProps) {
  const [publications, setPublications] = useState<IPublication[]>([]);
  const [calendarOccurrences, setCalendarOccurrences] = useState<CalendarApiItem[]>([]);
  const [reschedulingOccurrence, setReschedulingOccurrence] = useState<CalendarApiItem | null>(null);
  const [occScheduleTime, setOccScheduleTime] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reschedule Modal State
  const [reschedulingPub, setReschedulingPub] = useState<IPublication | null>(
    null,
  );
  const [newScheduleTime, setNewScheduleTime] = useState("");
  const [isRescheduling, setIsRescheduling] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const rescheduleModalRef = React.useRef<HTMLDivElement>(null);
  useModalA11y(
    Boolean(reschedulingPub),
    () => setReschedulingPub(null),
    rescheduleModalRef,
  );

  // ─── Fetch Publications & Occurrences ───────────────────────
  const loadPublications = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const [pubRes, calRes] = await Promise.all([
        fetch("/api/publications"),
        fetch("/api/calendar").catch(() => null),
      ]);
      const data = await pubRes.json();
      if (data.success && Array.isArray(data.publications)) {
        setPublications(data.publications);
      }
      if (calRes && calRes.ok) {
        const calData = await calRes.json();
        if (calData?.success && Array.isArray(calData.items)) {
          setCalendarOccurrences(
            calData.items.filter((item: CalendarApiItem) => item.occurrenceId && !item.publicationId),
          );
        }
      }
    } catch {
      setError("Failed to load publication calendar.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelOccurrence = async (occurrenceId: string) => {
    if (cancelingId) return;
    try {
      setCancelingId(occurrenceId);
      setError(null);
      const res = await fetch(`/api/calendar/occurrences/${occurrenceId}/cancel`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setError(data?.error || "Failed to cancel scheduled occurrence.");
        return;
      }
      setCalendarOccurrences((prev) =>
        prev.map((item) =>
          item.occurrenceId === occurrenceId ? { ...item, status: "cancelled" } : item,
        ),
      );
    } catch {
      setError("Failed to cancel scheduled occurrence.");
    } finally {
      setCancelingId(null);
    }
  };

  const handleConfirmRescheduleOccurrence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reschedulingOccurrence?.occurrenceId || !occScheduleTime || isRescheduling) return;
    try {
      setIsRescheduling(true);
      setError(null);
      const targetDate = new Date(occScheduleTime);
      if (targetDate.getTime() <= Date.now()) {
        throw new Error("Rescheduled time must be in the future.");
      }
      const res = await fetch(
        `/api/calendar/occurrences/${reschedulingOccurrence.occurrenceId}/reschedule`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scheduledAt: targetDate.toISOString() }),
        },
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to reschedule occurrence.");
      }
      setCalendarOccurrences((prev) =>
        prev.map((item) =>
          item.occurrenceId === reschedulingOccurrence.occurrenceId
            ? { ...item, scheduledAt: targetDate.toISOString(), status: data.occurrence?.status || item.status }
            : item,
        ),
      );
      setReschedulingOccurrence(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsRescheduling(false);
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

  // ─── Immediate Publish Action ──────────────────────────────
  const handlePublishNow = async (
    pubId: string,
    platform?: string,
    e?: React.MouseEvent,
  ) => {
    e?.stopPropagation();
    if (publishingId) return;
    // Legacy planned-channel records are read-only: never publish them.
    if (!isPlatformActive(platform)) return;

    try {
      setPublishingId(pubId);
      setError(null);
      const res = await fetch(`/api/publications/${pubId}/publish-now`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to publish to platform.");
      }

      if (data.publication) {
        setPublications((prev) =>
          prev.map((p) => (p._id === pubId ? data.publication : p)),
        );
      }
      loadPublications();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPublishingId(null);
    }
  };

  // Split into upcoming and past/completed
  const upcoming = [
    ...publications.filter((p) => p.status === "scheduled" || p.status === "ready_to_publish"),
    // Active future publication-less occurrences (direct idea schedules whose
    // preparation job has not generated the publication yet). Cancelled,
    // failed, skipped and past occurrences never appear as upcoming posts;
    // occurrences already linked to a publication are excluded (the real
    // publication represents them, in `publications` above).
    ...calendarOccurrences
      .filter(
        (occ) =>
          occ.occurrenceId &&
          ACTIVE_OCCURRENCE_STATUSES.has(occ.status) &&
          new Date(occ.scheduledAt).getTime() >= Date.now() &&
          !publications.some((p) => p.occurrenceId === occ.occurrenceId),
      )
      .map(occurrenceToPseudoPublication),
  ].sort(
    (a, b) =>
      new Date(a.scheduledAt || 0).getTime() - new Date(b.scheduledAt || 0).getTime(),
  );

  // Occurrences already represented in Next out (active/future) must not be
  // listed twice; the secondary tracked list keeps the rest (past/terminal).
  const trackedOnlyOccurrences = calendarOccurrences.filter(
    (occ) => !upcoming.some((p) => p._id === `occ:${occ.occurrenceId}`),
  );

  const publishedHistory = publications
    .filter(
      (p) =>
        p.status === "published" ||
        p.status === "api_published" ||
        p.status === "user_published",
    )
    .sort(
      (a, b) =>
        new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime(),
    );

  // ─── Real, derived figures for the side rail ────────────────
  const nowMs = new Date().getTime();

  const attentionOccurrences = trackedOnlyOccurrences.filter(
    (occ) =>
      occ.status === "failed" ||
      occ.status === "missed" ||
      (ACTIVE_OCCURRENCE_STATUSES.has(occ.status) &&
        new Date(occ.scheduledAt).getTime() < nowMs),
  );
  const attentionPublications = publications.filter(
    (p) => p.status === "failed" || p.status === "missed",
  );
  const attentionCount =
    attentionOccurrences.length + attentionPublications.length;
  const remainingTrackedOccurrences = trackedOnlyOccurrences.filter(
    (occ) => !attentionOccurrences.includes(occ),
  );
  const sevenDaysFromNow = nowMs + 7 * 86400000;
  const plannedThisWeek = upcoming.filter((p) => {
    if (!p.scheduledAt) return false;
    const at = new Date(p.scheduledAt).getTime();
    return at >= nowMs && at <= sevenDaysFromNow;
  }).length;

  const publishedToDate = publications.filter(
    (p) =>
      p.status === "published" ||
      p.status === "user_published" ||
      p.status === "api_published",
  ).length;

  const cancelledCount = publications.filter((p) => p.status === "cancelled").length;

  const channelMix = upcoming.reduce<Record<string, number>>((acc, pub) => {
    const key = pub.platform ?? "generic";
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  // ─── Month grid & mobile agenda grouping ────────────────────
  const year = calendarMonth.getFullYear();
  const monthIdx = calendarMonth.getMonth();
  const monthLabel = calendarMonth.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  // Direct idea schedules exist first as occurrences (publication is created
  // later by the preparation job). Clicking a publication-less occurrence in
  // the grid/agenda opens its reschedule flow instead of the inspector.
  const handleDisplayItemClick = (pub: IPublication) => {
    if (pub._id?.startsWith("occ:")) {
      const occ = calendarOccurrences.find((o) => `occ:${o.occurrenceId}` === pub._id);
      if (occ) {
        setReschedulingOccurrence(occ);
        setOccScheduleTime(new Date(occ.scheduledAt).toISOString().slice(0, 16));
      }
      return;
    }
    if (pub._id) onInspectPublication(pub._id);
  };

  const { calendarCells, monthAgendaGroups } = useMemo(() => {
    const firstDayOfWeek = new Date(year, monthIdx, 1).getDay();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const byDateKey = new Map<string, IPublication[]>();

    for (const pub of publications) {
      const rawDate = pub.scheduledAt || pub.publishedAt || pub.updatedAt;
      if (!rawDate) continue;
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) continue;
      if (d.getFullYear() !== year || d.getMonth() !== monthIdx) continue;
      const key = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const list = byDateKey.get(key) ?? [];
      list.push(pub);
      byDateKey.set(key, list);
    }

    // Publication-less occurrences (direct idea schedules awaiting
    // generation) appear in the grid/agenda immediately as planned items.
    // Terminal occurrences (cancelled/failed/skipped/...) never render here.
    for (const occ of calendarOccurrences) {
      if (!ACTIVE_OCCURRENCE_STATUSES.has(occ.status)) continue;
      const d = new Date(occ.scheduledAt);
      if (Number.isNaN(d.getTime())) continue;
      if (d.getFullYear() !== year || d.getMonth() !== monthIdx) continue;
      const key = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const list = byDateKey.get(key) ?? [];
      list.push(occurrenceToPseudoPublication(occ));
      byDateKey.set(key, list);
    }

    const cells: Array<{ day: number | null; dateKey: string | null; items: IPublication[] }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, dateKey: null, items: [] });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      cells.push({ day, dateKey, items: byDateKey.get(dateKey) ?? [] });
    }

    const groups = Array.from(byDateKey.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, items]) => {
        const [y, m, d] = dateKey.split("-").map(Number);
        const label = new Date(y, m - 1, d).toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
        });
        return { dateKey, label, items };
      });

    return { calendarCells: cells, monthAgendaGroups: groups };
  }, [publications, calendarOccurrences, year, monthIdx]);

  const todayKey = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  })();

  const openReschedule = (pub: IPublication) => {
    const localIso = pub.scheduledAt
      ? new Date(
          new Date(pub.scheduledAt).getTime() -
            new Date().getTimezoneOffset() * 60000,
        )
          .toISOString()
          .slice(0, 16)
      : "";
    setNewScheduleTime(localIso);
    setReschedulingPub(pub);
  };

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-10">
        <DashboardPageIntro
          eyebrow="Calendar"
          title="What goes out, and when"
          description="Your publishing queue across every connected channel. Reschedule, cancel, or open a post that is waiting for you."
        >
          <button
            type="button"
            onClick={loadPublications}
            disabled={isLoading}
            className="dash-icon-btn"
            aria-label="Refresh calendar"
            title="Refresh calendar"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </DashboardPageIntro>

        {/* Global Error Banner */}
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/30 bg-[var(--dash-danger)]/10 px-4 py-3 text-[13px] text-[var(--dash-danger)]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="shrink-0 rounded-sm px-1 text-[15px] leading-none text-[var(--dash-danger)] transition-opacity hover:opacity-70"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {/* ─── Calendar View: Desktop Grid + Mobile Agenda ────── */}
        <section aria-label="Monthly schedule" className="dash-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dash-divider)] pb-3">
            <h2 className="text-[14px] font-semibold text-[var(--dash-text-primary)]">
              {monthLabel}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCalendarMonth(new Date(year, monthIdx - 1, 1))}
                className="dash-icon-btn h-8 w-8"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                }}
                className="dash-btn dash-btn-secondary h-8 px-2.5 text-[11.5px]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setCalendarMonth(new Date(year, monthIdx + 1, 1))}
                className="dash-icon-btn h-8 w-8"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Desktop 7-column grid */}
          <div className="mt-4 hidden md:block">
            <div className="grid grid-cols-7 gap-1.5 pb-2 text-center text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--dash-text-tertiary)]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.day || !cell.dateKey) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[82px] rounded-lg bg-[var(--dash-surface-sunken)]/50"
                      aria-hidden="true"
                    />
                  );
                }
                const isTodayCell = cell.dateKey === todayKey;
                return (
                  <div
                    key={cell.dateKey}
                    className={`min-h-[82px] rounded-lg border p-1.5 transition-colors ${
                      isTodayCell
                        ? "border-[var(--dash-accent)]/60 bg-[var(--dash-accent)]/5"
                        : "border-[var(--dash-divider)] bg-[var(--dash-surface-solid)]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`dash-figure text-[11px] font-semibold ${
                          isTodayCell
                            ? "text-[var(--dash-accent)]"
                            : "text-[var(--dash-text-tertiary)]"
                        }`}
                      >
                        {cell.day}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-col gap-1">
                      {cell.items.slice(0, 2).map((pub, pIdx) => {
                        const { headline } = publicationText(pub);
                        const pConfig = getPlatformConfig(pub.platform);
                        return (
                          <button
                            key={pub._id || pIdx}
                            type="button"
                            onClick={() => handleDisplayItemClick(pub)}
                            className="w-full truncate rounded px-1.5 py-0.5 text-left text-[10.5px] font-medium bg-[var(--dash-surface-muted)] text-[var(--dash-text-primary)] hover:text-[var(--dash-accent)] transition-colors"
                            title={`${pConfig.displayName}: ${headline}`}
                          >
                            {headline || pConfig.displayName}
                          </button>
                        );
                      })}
                      {cell.items.length > 2 && (
                        <span className="px-1 text-[10px] text-[var(--dash-text-tertiary)]">
                          +{cell.items.length - 2} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile compact agenda list grouped by date */}
          <div className="mt-4 md:hidden">
            {monthAgendaGroups.length > 0 ? (
              <div className="flex flex-col divide-y divide-[var(--dash-divider)]">
                {monthAgendaGroups.map((group) => (
                  <div key={group.dateKey} className="py-3 first:pt-0 last:pb-0">
                    <p className="dash-figure text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--dash-accent)]">
                      {group.label}
                    </p>
                    <ul className="mt-2 flex flex-col gap-2">
                      {group.items.map((pub, pIdx) => {
                        const { headline } = publicationText(pub);
                        const pConfig = getPlatformConfig(pub.platform);
                        return (
                          <li key={pub._id || pIdx}>
                            <button
                              type="button"
                              onClick={() => handleDisplayItemClick(pub)}
                              className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] px-3 py-2 text-left"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[13px] font-medium text-[var(--dash-text-primary)]">
                                  {headline || `${pConfig.displayName} post`}
                                </p>
                                <p className="text-[11px] text-[var(--dash-text-tertiary)]">
                                  {pConfig.displayName} · {PUBLICATION_STATUS_LABEL[pub.status] ?? pub.status}
                                </p>
                              </div>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--dash-text-tertiary)]" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-4 text-center text-[12.5px] text-[var(--dash-text-secondary)]">
                Nothing scheduled in {monthLabel}.
              </p>
            )}
          </div>
        </section>

        {/* ─── 1. Upcoming queue — the hero of this tab ───────── */}
        <section aria-label="Upcoming publications" className="flex flex-col gap-5">
          <SectionHead
            eyebrow="Upcoming queue"
            title="Next out"
            count={`${upcoming.length} planned`}
          />

          {isLoading ? (
            <div className="flex flex-col gap-5" role="status" aria-label="Loading publications">
              <span className="sr-only">Loading your publishing queue…</span>
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex flex-col gap-3">
                  <div className="dash-skeleton-line w-28" />
                  <div className="dash-skeleton-line h-4 w-[min(420px,80%)]" />
                  <div className="dash-skeleton-line h-3 w-[min(320px,60%)]" />
                </div>
              ))}
            </div>
          ) : upcoming.length > 0 ? (
            <ol className="flex flex-col">
              {upcoming.map((pub) => {
                const pConfig = getPlatformConfig(pub.platform);
                const scheduledDate = pub.scheduledAt ? new Date(pub.scheduledAt) : null;
                const hasScheduledDate =
                  scheduledDate !== null && !Number.isNaN(scheduledDate.getTime());
                const now = new Date();
                const isToday = hasScheduledDate
                  ? scheduledDate.toDateString() === now.toDateString()
                  : false;
                const isTomorrow = hasScheduledDate
                  ? new Date(now.getTime() + 86400000).toDateString() ===
                    scheduledDate.toDateString()
                  : false;
                const dayLabel = !hasScheduledDate
                  ? "Time not set"
                  : isToday
                    ? "Today"
                    : isTomorrow
                      ? "Tomorrow"
                      : scheduledDate.toLocaleDateString("en-US", {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        });
                const timeStr = hasScheduledDate
                  ? scheduledDate.toLocaleTimeString("en-US", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "";
                const { headline, excerpt } = publicationText(pub);
                const title =
                  headline || `${pConfig.displayName} Publication`;
                const isOccPseudo = pub._id?.startsWith("occ:") ?? false;
                const occItem = isOccPseudo
                  ? calendarOccurrences.find((o) => `occ:${o.occurrenceId}` === pub._id)
                  : undefined;
                const deliveryLabel = isOccPseudo
                  ? occItem?.authorizeAutoPublish
                    ? "Scheduled for auto-publish"
                    : "Scheduled — awaiting preparation"
                  : pub.status === "api_published" || pub.status === "published"
                    ? "Published automatically"
                    : pub.deliveryMode === "api"
                      ? "Scheduled for auto-publish"
                      : pub.deliveryMode === "assisted"
                        ? "Assisted publishing"
                        : "Publishing mode not set";

                return (
                  <li
                    key={pub._id}
                    className="dash-row group grid grid-cols-1 gap-x-6 gap-y-4 border-b border-[var(--dash-divider)] py-6 sm:grid-cols-[112px_minmax(0,1fr)_auto] sm:items-start"
                  >
                    {/* When */}
                    <div className="flex items-baseline gap-2.5 sm:flex-col sm:items-start sm:gap-1">
                      <p className="dash-figure text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--dash-accent)]">
                        {dayLabel}
                      </p>
                      <p className="dash-figure text-[18px] font-medium leading-none text-[var(--dash-text-primary)]">
                        {timeStr}
                      </p>
                    </div>

                    {/* What */}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <PlatformChip platform={pub.platform} />
                        <span className="font-[var(--font-geist-mono),monospace] text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--dash-text-secondary)]">
                          {pConfig.displayName}
                        </span>
                        {isPlatformComingSoon(pub.platform) && (
                          <span className="dash-chip dash-chip-plain text-[9px] font-semibold text-[var(--dash-text-secondary)]">
                            Coming Soon
                          </span>
                        )}
                        {isOccPseudo ? (
                          <span className="dash-chip dash-chip-plain text-[10px] font-semibold">
                            {OCCURRENCE_STATUS_LABEL[pub.status] ?? pub.status}
                          </span>
                        ) : (
                          <StatusPill status={pub.status} />
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDisplayItemClick(pub);
                        }}
                        className="mt-3 block max-w-full text-left"
                      >
                        <span className="block text-[16px] font-medium leading-snug text-[var(--dash-text-primary)] transition-colors group-hover:text-[var(--dash-accent)]">
                          {title}
                        </span>
                      </button>

                      {excerpt && (
                        <p className="mt-2 max-w-[64ch] text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
                          {excerpt}
                        </p>
                      )}

                      <p className="mt-3 font-[var(--font-geist-mono),monospace] text-[10px] uppercase tracking-[0.1em] text-[var(--dash-text-tertiary)]">
                        {publicationOriginLabel(pub)} · {deliveryLabel}
                        {pub.deliveryMode === "assisted" && pub.status === "ready_to_publish"
                          ? " · Ready for confirmation"
                          : ""}
                        {typeof pub.attemptCount === "number" && pub.attemptCount > 0
                          ? ` · ${pub.attemptCount} attempt${pub.attemptCount > 1 ? "s" : ""}`
                          : ""}
                      </p>

                      {isPlatformComingSoon(pub.platform) && (
                        <div className="mt-3">
                          <PlatformAvailabilityNote
                            platform={pub.platform as ComingSoonPlatform}
                            compact
                          />
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      {isOccPseudo && occItem ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDisplayItemClick(pub);
                            }}
                            className="dash-btn dash-btn-secondary h-10 px-3 text-[12px] sm:h-8"
                            title="Reschedule occurrence"
                          >
                            Reschedule
                          </button>
                          <button
                            type="button"
                            disabled={cancelingId === occItem.occurrenceId}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (occItem.occurrenceId) void handleCancelOccurrence(occItem.occurrenceId);
                            }}
                            className="dash-btn dash-btn-quiet h-10 px-2 text-[12px] text-[var(--dash-text-tertiary)] hover:text-[var(--dash-danger)] disabled:opacity-50 sm:h-8"
                            title="Cancel occurrence"
                          >
                            {cancelingId === occItem.occurrenceId ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" />
                                <span>Canceling…</span>
                              </>
                            ) : (
                              <span>Cancel</span>
                            )}
                          </button>
                        </>
                      ) : isPlatformActive(pub.platform) ? (
                        <>
                          <button
                            type="button"
                            disabled={publishingId === pub._id}
                            onClick={(e) => pub._id && handlePublishNow(pub._id, pub.platform, e)}
                            className="dash-btn dash-btn-primary h-10 px-3 text-[12px] sm:h-8"
                            title={`Publish now to ${pConfig.displayName}`}
                          >
                            {publishingId === pub._id ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" />
                                <span>Publishing…</span>
                              </>
                            ) : (
                              <>
                                <Send className="h-3 w-3" />
                                <span>Publish now</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openReschedule(pub);
                            }}
                            className="dash-btn dash-btn-secondary h-10 px-3 text-[12px] sm:h-8"
                            title="Reschedule publication"
                          >
                            Reschedule
                          </button>

                          <button
                            type="button"
                            disabled={cancelingId === pub._id}
                            onClick={(e) => pub._id && handleCancelPublication(pub._id, e)}
                            className="dash-btn dash-btn-quiet h-10 px-2 text-[12px] text-[var(--dash-text-tertiary)] hover:text-[var(--dash-danger)] disabled:opacity-50 sm:h-8"
                            title="Cancel publication"
                          >
                            {cancelingId === pub._id ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin" />
                                <span>Canceling…</span>
                              </>
                            ) : (
                              <span>Cancel</span>
                            )}
                          </button>
                        </>
                      ) : (
                        <span className="dash-chip dash-chip-plain text-[10px] font-semibold text-[var(--dash-text-secondary)]">
                          Read only · publishing unavailable
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDisplayItemClick(pub);
                        }}
                        className="dash-icon-btn h-10 w-10 sm:h-8 sm:w-8"
                        aria-label={isOccPseudo ? `Reschedule occurrence: ${title}` : `Open publication: ${title}`}
                        title={isOccPseudo ? "Reschedule occurrence" : "Open publication"}
                      >
                        <ArrowUpRight className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState
              title="No upcoming publications"
              description="Your publishing calendar is clear. Generate or schedule content in the Studio to prepare your queue."
              action="Open the Studio"
              onAction={onCreateClick}
            />
          )}
        </section>

        {/* ─── 1a. Needs attention ─────────────────────────────── */}
        {attentionCount > 0 && (
          <section aria-label="Needs attention" className="flex flex-col gap-4">
            <SectionHead
              eyebrow="Needs attention"
              title="Needs attention"
              count={`${attentionCount} unresolved`}
            />
            {attentionOccurrences.length > 0 && (
              <ol className="flex flex-col divide-y divide-[var(--dash-divider)] rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)]">
                {attentionOccurrences.map((occ) => {
                  const isOverdueActive =
                    ACTIVE_OCCURRENCE_STATUSES.has(occ.status) &&
                    new Date(occ.scheduledAt).getTime() < nowMs;
                  const isLocked =
                    occ.status === "publishing" ||
                    occ.status === "needs_reconciliation" ||
                    occ.status === "published" ||
                    occ.status === "cancelled";
                  const reason =
                    occ.errorMessage ||
                    occ.blockedReason ||
                    (isOverdueActive
                      ? "Scheduled time has passed and preparation has not completed."
                      : "Preparation did not complete.");
                  return (
                    <li
                      key={occ.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="dash-chip dash-chip-plain text-[10px] font-semibold">
                            {isOverdueActive
                              ? "Overdue"
                              : (OCCURRENCE_STATUS_LABEL[occ.status] ?? occ.status)}
                          </span>
                          <span className="dash-chip dash-chip-plain text-[10px]">
                            {ORIGIN_LABEL[occ.origin] ?? occ.origin}
                          </span>
                          <span className="dash-figure text-[11px] text-[var(--dash-text-secondary)]">
                            {new Date(occ.scheduledAt).toLocaleString()}
                            {occ.timezone ? ` (${occ.timezone})` : ""}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[14px] font-medium text-[var(--dash-text-primary)]">
                          {occ.topicTitle || occ.title || "Reserved slot occurrence"}
                        </p>
                        <p className="mt-1 text-[12px] text-[var(--dash-danger)]">
                          {reason}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {occ.topicUrl && (
                          <a
                            href={occ.topicUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="dash-btn dash-btn-quiet h-8 px-2.5 text-[11.5px]"
                          >
                            Source
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        {!isLocked && occ.occurrenceId && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setReschedulingOccurrence(occ);
                                setOccScheduleTime(new Date(occ.scheduledAt).toISOString().slice(0, 16));
                              }}
                              className="dash-btn dash-btn-secondary h-8 px-3 text-[11.5px]"
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              disabled={cancelingId === occ.occurrenceId}
                              onClick={() => void handleCancelOccurrence(occ.occurrenceId!)}
                              className="dash-btn dash-btn-quiet h-8 px-2.5 text-[11.5px] text-[var(--dash-text-tertiary)] hover:text-[var(--dash-danger)]"
                            >
                              {cancelingId === occ.occurrenceId ? "Canceling…" : "Cancel"}
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {attentionPublications.length > 0 && (
              <div className="flex flex-col">
                {attentionPublications.map((pub) => {
                  const pConfig = getPlatformConfig(pub.platform);
                  const scheduledDate = pub.scheduledAt ? new Date(pub.scheduledAt) : null;
                  const hasScheduledDate =
                    scheduledDate !== null && !Number.isNaN(scheduledDate.getTime());
                  const dateLabel = hasScheduledDate
                    ? scheduledDate.toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })
                    : "";
                  const { headline } = publicationText(pub);
                  const title = headline || `${pConfig.displayName} Publication`;
                  return (
                    <div
                      key={pub._id}
                      className="dash-row group flex flex-col gap-3 border-b border-[var(--dash-divider)] py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        {hasScheduledDate && (
                          <span className="dash-figure w-14 shrink-0 text-[11px] uppercase tracking-[0.08em] text-[var(--dash-text-tertiary)]">
                            {dateLabel}
                          </span>
                        )}
                        <PlatformChip platform={pub.platform} />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => handleDisplayItemClick(pub)}
                            className="min-w-0 truncate text-left text-[13px] text-[var(--dash-text-secondary)] transition-colors hover:text-[var(--dash-accent)]"
                          >
                            {title}
                          </button>
                          <p className="mt-1 text-[12px] text-[var(--dash-danger)]">
                            {pub.errorMessage || "Publishing did not complete."}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 sm:justify-end">
                        <StatusPill status={pub.status} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ─── 1b. Reserved Occurrences & Preparing Ideas ──────── */}
        {remainingTrackedOccurrences.length > 0 && (
          <section aria-label="Tracked occurrences" className="flex flex-col gap-4">
            <SectionHead
              eyebrow="Occurrences"
              title="Tracked occurrences"
              count={`${remainingTrackedOccurrences.length} tracked`}
            />
            <ol className="flex flex-col divide-y divide-[var(--dash-divider)] rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)]">
              {remainingTrackedOccurrences.map((occ) => {
                const isLocked =
                  occ.status === "publishing" ||
                  occ.status === "needs_reconciliation" ||
                  occ.status === "published" ||
                  occ.status === "cancelled";
                return (
                  <li
                    key={occ.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="dash-chip dash-chip-plain text-[10px] font-semibold">
                          {OCCURRENCE_STATUS_LABEL[occ.status] ?? occ.status}
                        </span>
                        <span className="dash-chip dash-chip-plain text-[10px]">
                          {ORIGIN_LABEL[occ.origin] ?? occ.origin}
                        </span>
                        <span className="dash-figure text-[11px] text-[var(--dash-text-secondary)]">
                          {new Date(occ.scheduledAt).toLocaleString()}
                          {occ.timezone ? ` (${occ.timezone})` : ""}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[14px] font-medium text-[var(--dash-text-primary)]">
                        {occ.topicTitle || occ.title || "Reserved slot occurrence"}
                      </p>
                      {(occ.errorMessage || occ.blockedReason) && (
                        <p className="mt-1 text-[12px] text-[var(--dash-danger)]">
                          {occ.errorMessage || occ.blockedReason}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {occ.topicUrl && (
                        <a
                          href={occ.topicUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="dash-btn dash-btn-quiet h-8 px-2.5 text-[11.5px]"
                        >
                          Source
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {!isLocked && occ.occurrenceId && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setReschedulingOccurrence(occ);
                              setOccScheduleTime(new Date(occ.scheduledAt).toISOString().slice(0, 16));
                            }}
                            className="dash-btn dash-btn-secondary h-8 px-3 text-[11.5px]"
                          >
                            Reschedule
                          </button>
                          <button
                            type="button"
                            disabled={cancelingId === occ.occurrenceId}
                            onClick={() => void handleCancelOccurrence(occ.occurrenceId!)}
                            className="dash-btn dash-btn-quiet h-8 px-2.5 text-[11.5px] text-[var(--dash-text-tertiary)] hover:text-[var(--dash-danger)]"
                          >
                            {cancelingId === occ.occurrenceId ? "Canceling…" : "Cancel"}
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        <Dialog
          open={Boolean(reschedulingOccurrence)}
          onOpenChange={(open) => {
            if (!open) setReschedulingOccurrence(null);
          }}
        >
          <DialogContent className="max-w-md w-full bg-[var(--dash-surface-solid)] border-[var(--dash-divider)] text-[var(--dash-text-primary)] shadow-[var(--dash-shadow-pop)] rounded-xl p-6">
            <DialogHeader className="border-b border-[var(--dash-divider)] pb-3">
              <p className="dash-eyebrow">Occurrence</p>
              <DialogTitle className="dash-display text-[20px] text-[var(--dash-text-primary)]">
                Reschedule Occurrence
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleConfirmRescheduleOccurrence} className="flex flex-col gap-4 pt-2">
              <label className="flex flex-col gap-1.5 text-[12px] text-[var(--dash-text-secondary)]">
                <span>New date &amp; time</span>
                <input
                  type="datetime-local"
                  required
                  value={occScheduleTime}
                  onChange={(e) => setOccScheduleTime(e.target.value)}
                  className="dash-field h-9 px-2.5 text-[12px]"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReschedulingOccurrence(null)}
                  className="dash-btn dash-btn-quiet h-9 px-3 text-[12px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRescheduling}
                  className="dash-btn dash-btn-primary h-9 px-4 text-[12px]"
                >
                  {isRescheduling ? "Saving…" : "Save new time"}
                </button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* ─── 2. History + queue at a glance ──────────────────── */}
        <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-12">
          <section aria-label="Publication history" className="flex flex-col gap-5">
            <SectionHead
              eyebrow="History"
              title="What has already gone out"
              count={`${publishedHistory.length} recorded`}
            />

            {publishedHistory.length > 0 ? (
              <div className="flex flex-col">
                {publishedHistory.slice(0, 10).map((pub) => {
                  const pConfig = getPlatformConfig(pub.platform);
                  const recordedAt = pub.userPublishedAt || pub.publishedAt || pub.updatedAt;
                  const recordedDate = recordedAt ? new Date(recordedAt) : null;
                  const dateLabel =
                    recordedDate !== null && !Number.isNaN(recordedDate.getTime())
                      ? recordedDate.toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })
                      : "Date unavailable";
                  const { headline } = publicationText(pub);
                  const title = headline || `${pConfig.displayName} Publication`;
                  // Planned / unsupported channels stay readable but never
                  // open a composer or a platform link from this surface.
                  const liveUrl = isPlatformActive(pub.platform)
                    ? getPublicationLiveUrl(pub)
                    : null;

                  return (
                    <div
                      key={pub._id}
                      className="dash-row group flex flex-col gap-3 border-b border-[var(--dash-divider)] py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span className="dash-figure w-14 shrink-0 text-[11px] uppercase tracking-[0.08em] text-[var(--dash-text-tertiary)]">
                          {dateLabel}
                        </span>
                        <PlatformChip platform={pub.platform} />
                        {isPlatformComingSoon(pub.platform) && (
                          <span className="dash-chip dash-chip-plain text-[9px] font-semibold text-[var(--dash-text-secondary)]">
                            Coming Soon
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDisplayItemClick(pub)}
                          className="min-w-0 truncate text-left text-[13px] text-[var(--dash-text-secondary)] transition-colors hover:text-[var(--dash-accent)]"
                        >
                          {title}
                        </button>
                      </div>

                      <div className="flex shrink-0 items-center gap-3 sm:justify-end">
                        {liveUrl && (
                          <a
                            href={liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="dash-link inline-flex items-center gap-1 text-[11.5px] font-medium"
                            title="View live post on platform"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>View post</span>
                          </a>
                        )}
                        <StatusPill status={pub.status} />
                      </div>

                      {isPlatformComingSoon(pub.platform) && (
                        <div className="min-w-0 sm:pl-[64px]">
                          <PlatformAvailabilityNote
                            platform={pub.platform as ComingSoonPlatform}
                            compact
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-6 text-[13px] text-[var(--dash-text-secondary)]">
                Nothing has been published from this workspace yet.
              </p>
            )}
          </section>

          <aside aria-label="Queue at a glance" className="dash-panel h-fit p-6">
            <p className="dash-eyebrow">Queue at a glance</p>

            <dl className="mt-5 flex flex-col">
              {[
                { label: "In the queue", value: upcoming.length },
                { label: "Next 7 days", value: plannedThisWeek },
                { label: "Published to date", value: publishedToDate },
                { label: "Cancelled", value: cancelledCount },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-4 border-b border-[var(--dash-divider)] py-3 last:border-b-0 last:pb-0"
                >
                  <dt className="text-[12.5px] text-[var(--dash-text-secondary)]">
                    {row.label}
                  </dt>
                  <dd className="dash-figure text-[16px] font-medium text-[var(--dash-text-primary)]">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>

            {Object.keys(channelMix).length > 0 && (
              <>
                <p className="dash-eyebrow mt-7">Channels in the queue</p>
                <ul className="mt-4 flex flex-col gap-3">
                  {Object.entries(channelMix).map(([platform, count]) => (
                    <li
                      key={platform}
                      className="flex items-center justify-between gap-3"
                    >
                      <PlatformLabel platform={platform} />
                      <span className="dash-figure text-[12.5px] text-[var(--dash-text-secondary)]">
                        {count}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="mt-7 border-t border-[var(--dash-divider)] pt-4">
              <p className="dash-eyebrow">Planned channels</p>
              <div className="mt-3 flex flex-col gap-2">
                {COMING_SOON_PLATFORMS.map((key) => (
                  <PlatformAvailabilityNote key={key} platform={key} compact />
                ))}
              </div>
            </div>

            <p className="mt-7 border-t border-[var(--dash-divider)] pt-4 text-[11.5px] leading-relaxed text-[var(--dash-text-tertiary)]">
              Counts come from this workspace’s publication records. Nothing is
              estimated.
            </p>
          </aside>
        </div>

        {/* ─── 3. Reschedule Modal (Radix Dialog Portal) ───────── */}
        <Dialog
          open={Boolean(reschedulingPub)}
          onOpenChange={(open) => {
            if (!open) setReschedulingPub(null);
          }}
        >
          <DialogContent className="max-w-md w-full bg-[var(--dash-surface-solid)] border-[var(--dash-divider)] text-[var(--dash-text-primary)] shadow-[var(--dash-shadow-pop)] rounded-xl p-6">
            <DialogHeader className="border-b border-[var(--dash-divider)] pb-3">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-[var(--dash-accent)]" />
                <DialogTitle className="dash-display text-[22px] text-[var(--dash-text-primary)]">
                  Reschedule post
                </DialogTitle>
              </div>
            </DialogHeader>

            <form onSubmit={handleConfirmReschedule} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="reschedule-at"
                  className="dash-label"
                >
                  New publication date and time
                </label>
                <input
                  id="reschedule-at"
                  type="datetime-local"
                  value={newScheduleTime}
                  onChange={(e) => setNewScheduleTime(e.target.value)}
                  className="dash-field font-[var(--font-geist-mono),monospace]"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReschedulingPub(null)}
                  className="dash-btn dash-btn-quiet h-9"
                >
                  Cancel
                </button>
                <GradientButton
                  type="submit"
                  variant="orange"
                  disabled={isRescheduling}
                  className="h-9 px-5 text-[12px]"
                >
                  {isRescheduling ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Rescheduling…</span>
                    </>
                  ) : (
                    <span>Save schedule</span>
                  )}
                </GradientButton>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </FadeIn>
  );
}
