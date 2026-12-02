"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  Calendar,
  PenLine,
  Sparkles,
  Telescope,
} from "lucide-react";
import type { FeedPost, TopicView, ActivityItem } from "@/app/types";
import type { AutomationOperationalStatus, IPersona, ISocialAccount, IPublication } from "@/lib/types";
import type { WorkspaceMode, PipelineFilter } from "@/lib/dashboard/service";
import { getTimeGreeting } from "@/lib/dashboard/service";
import { getPlatformConfig } from "@/lib/publication/platforms";
import FadeIn from "./FadeIn";
import {
  PlatformChip,
  resolvePostState,
} from "./dash/primitives";
import {
  filterPostsByState,
  isScheduledPublication,
} from "@/lib/dashboard/post-state";
import type { TabType } from "./DashboardSidebar";

interface DashboardHomeProps {
  userName: string;
  mode: WorkspaceMode;
  onRunEngine: () => void;
  posts: FeedPost[];
  topics: TopicView[];
  activities: ActivityItem[];
  persona: IPersona | null;
  socialAccounts: ISocialAccount[];
  readyPublications: IPublication[];
  publications: IPublication[] | null;
  lastEngineError: string | null;
  onNavigate: (tab: TabType) => void;
  onInspectPost: (post: FeedPost) => void;
  onInspectPublication: (publicationId: string) => void;
  onSelectTopic: (topic: { title: string; url?: string; snippet?: string }) => void;
  onOpenAccountsModal: () => void;
  operationalStatus?: AutomationOperationalStatus;
}

const filters: Array<{ id: PipelineFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "scheduled", label: "Scheduled" },
  { id: "published", label: "Published" },
];

function StateChip({ label, dot }: { label: string; dot: string }) {
  return (
    <span className="dash-chip dash-chip-plain">
      <span className="dash-status-dot" style={{ background: dot }} aria-hidden="true" />
      {label}
    </span>
  );
}

function AttentionBar({
  readyPublications,
  onInspectPublication,
}: {
  readyPublications: IPublication[];
  onInspectPublication: (publicationId: string) => void;
}) {
  if (readyPublications.length === 0) return null;

  const first = readyPublications[0];
  const platformName = first.platform
    ? getPlatformConfig(first.platform).displayName
    : "Social";
  const title =
    readyPublications.length === 1
      ? `A ${platformName} post is ready for your approval`
      : `${readyPublications.length} posts are ready for your approval`;

  return (
    <section aria-label="Needs attention" className="dash-attention flex-wrap">
      <span className="dash-attention-icon" aria-hidden="true">
        <Sparkles className="h-4 w-4" />
      </span>

      <div className="min-w-[190px] flex-1">
        <p className="text-[13.5px] font-semibold leading-snug text-[var(--dash-text-primary)]">
          {title}
        </p>
        <p className="mt-0.5 text-[12px] leading-snug text-[var(--dash-text-secondary)]">
          Review the copy and tone, then approve when ready.
        </p>
      </div>

      {first._id && (
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => onInspectPublication(first._id!)}
            className="dash-btn dash-btn-primary h-9 px-3.5 text-[12.5px]"
          >
            Review post
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </section>
  );
}

function UpcomingCard({
  publications,
  onInspectPublication,
  onCreateClick,
  onOpenCalendar,
}: {
  publications: IPublication[] | null;
  onInspectPublication: (publicationId: string) => void;
  onCreateClick: () => void;
  onOpenCalendar: () => void;
}) {
  const scheduled = [...(publications ?? [])]
    .filter(isScheduledPublication)
    .sort((a, b) => {
      const at = a.scheduledAt ? new Date(a.scheduledAt).getTime() : Number.POSITIVE_INFINITY;
      const bt = b.scheduledAt ? new Date(b.scheduledAt).getTime() : Number.POSITIVE_INFINITY;
      return at - bt;
    });
  const next = scheduled[0];
  const unavailable = publications === null;

  return (
    <section className="dash-card p-5 sm:p-6" aria-label="Upcoming">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--dash-divider)] pb-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-[var(--dash-accent)]" strokeWidth={1.8} />
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--dash-text-secondary)]">
            Upcoming
          </h2>
        </div>
        {next && <StateChip label="Scheduled" dot="var(--dash-accent-strong)" />}
      </div>

      {!next ? (
        <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[15px] font-medium text-[var(--dash-text-primary)]">
              {unavailable ? "Publication status unavailable" : "No posts scheduled"}
            </p>
            <p className="mt-1 text-[12.5px] text-[var(--dash-text-secondary)] max-w-[46ch]">
              {unavailable
                ? "Could not load the calendar feed. Open calendar to retry."
                : "Schedule a draft or turn an idea into your next post."}
            </p>
          </div>
          <div className="shrink-0">
            <button
              type="button"
              onClick={unavailable ? onOpenCalendar : onCreateClick}
              className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12.5px]"
            >
              {unavailable ? "Open calendar" : "Create post"}
            </button>
          </div>
        </div>
      ) : (
        (() => {
          const scheduledDate = next.scheduledAt ? new Date(next.scheduledAt) : null;
          const hasDate = scheduledDate !== null && !Number.isNaN(scheduledDate.getTime());
          const dateStr = hasDate
            ? new Intl.DateTimeFormat("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              }).format(scheduledDate)
            : "Time not set";
          const platformName = next.platform
            ? getPlatformConfig(next.platform).displayName
            : "Social";

          return (
            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[12px] text-[var(--dash-text-tertiary)]">
                  {next.platform && (
                    <PlatformChip platform={next.platform} className="h-4 w-4 text-[7px]" />
                  )}
                  <span>{platformName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[var(--dash-text-secondary)]">{dateStr}</span>
                </div>
                <p className="mt-2 text-[15px] font-medium leading-snug text-[var(--dash-text-primary)] line-clamp-2">
                  {`${platformName} scheduled publication`}
                </p>
              </div>

              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    next._id ? onInspectPublication(next._id) : onOpenCalendar()
                  }
                  className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12.5px]"
                >
                  {next._id ? "Review post" : "Open calendar"}
                </button>
              </div>
            </div>
          );
        })()
      )}
    </section>
  );
}

function RecentContentRow({
  post,
  onInspectPost,
}: {
  post: FeedPost;
  onInspectPost: (post: FeedPost) => void;
}) {
  const state = resolvePostState(post);
  const rawExcerpt = (post.summary || post.content || "").trim();
  const normalizedTitle = post.title.trim().toLowerCase();
  const showExcerpt =
    rawExcerpt.length > 0 &&
    rawExcerpt.toLowerCase() !== normalizedTitle &&
    !rawExcerpt.toLowerCase().startsWith(normalizedTitle);

  return (
    <article className="group flex items-start justify-between gap-4 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <StateChip label={state.label} dot={state.dot} />
          <span className="text-[11px] text-[var(--dash-text-tertiary)]">{state.date}</span>
        </div>

        <button
          type="button"
          onClick={() => onInspectPost(post)}
          className="text-left text-[14px] font-medium leading-snug text-[var(--dash-text-primary)] transition-colors hover:text-[var(--dash-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40 rounded-sm"
        >
          {post.title}
        </button>

        {showExcerpt && (
          <p className="mt-1 line-clamp-1 text-[12.5px] leading-relaxed text-[var(--dash-text-secondary)]">
            {rawExcerpt}
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => onInspectPost(post)}
        className="dash-btn dash-btn-secondary h-8 px-3 text-[12px] shrink-0 self-center"
      >
        View
      </button>
    </article>
  );
}

export default function DashboardHome({
  userName,
  mode,
  posts,
  readyPublications,
  publications,
  onNavigate,
  onInspectPost,
  onInspectPublication,
  operationalStatus,
}: DashboardHomeProps) {
  const [filter, setFilter] = useState<PipelineFilter>("all");

  const firstName = userName.split(" ")[0] || "Creator";
  const readyCount = readyPublications.length;
  const draftCount = posts.length;
  const scheduledCount = (publications ?? []).filter(isScheduledPublication).length;

  const statusSummary = readyCount > 0
    ? `${readyCount} post${readyCount === 1 ? "" : "s"} waiting for your approval.`
    : scheduledCount > 0
      ? `${scheduledCount} post${scheduledCount === 1 ? "" : "s"} scheduled on your calendar.`
      : draftCount > 0
        ? `${draftCount} draft${draftCount === 1 ? "" : "s"} in your content library.`
        : operationalStatus === "scheduler_unavailable"
          ? "Automation scheduler is currently unavailable."
          : operationalStatus === "needs_attention"
            ? "Automation needs your attention in Settings."
            : operationalStatus === "delayed"
              ? "Automation run is delayed."
              : mode === "autonomous" && operationalStatus !== "disabled"
                ? "Autopilot is watching for relevant ideas."
                : "Your workspace is ready when you are.";

  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
  })
    .format(new Date())
    .toUpperCase();

  const visiblePosts = filterPostsByState(posts, filter);

  return (
    <div className="dash-overview flex flex-col gap-6 max-w-4xl mx-auto w-full">
      {/* A. Greeting & Primary Actions */}
      <FadeIn>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
          <div>
            <p className="dash-figure text-[11px] font-semibold tracking-[0.12em] uppercase text-[var(--dash-text-tertiary)]">
              {today}
            </p>
            <h1 className="mt-1.5 text-[28px] sm:text-[32px] font-normal tracking-tight text-[var(--dash-text-primary)]">
              {getTimeGreeting()},{" "}
              <span className="font-semibold text-[var(--dash-accent)]">{firstName}</span>.
            </h1>
            <p className="mt-1.5 text-[13.5px] text-[var(--dash-text-secondary)]">
              {statusSummary}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("create")}
              className="dash-btn dash-btn-primary h-10 px-4 text-[13px] shadow-sm"
            >
              <PenLine className="h-3.5 w-3.5 mr-1.5" />
              Create post
            </button>
            <button
              type="button"
              onClick={() => onNavigate("discover")}
              className="dash-btn dash-btn-secondary h-10 px-3.5 text-[13px]"
            >
              <Telescope className="h-3.5 w-3.5 mr-1.5" />
              Find ideas
            </button>
          </div>
        </div>
      </FadeIn>

      {/* B. Needs Attention (only when posts genuinely require approval) */}
      <AttentionBar
        readyPublications={readyPublications}
        onInspectPublication={onInspectPublication}
      />

      {/* C. Upcoming */}
      <FadeIn delay={60}>
        <UpcomingCard
          publications={publications}
          onInspectPublication={onInspectPublication}
          onCreateClick={() => onNavigate("create")}
          onOpenCalendar={() => onNavigate("calendar")}
        />
      </FadeIn>

      {/* D. Recent Content */}
      <FadeIn delay={100}>
        <section className="dash-card p-5 sm:p-6" aria-label="Recent content">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--dash-divider)] pb-3">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--dash-text-secondary)]">
              Recent Content
            </h2>

            <div className="flex items-center gap-1.5" role="tablist" aria-label="Filter content">
              {filters.map((item) => {
                const active = filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(item.id)}
                    className={`px-2.5 py-1 text-[11.5px] rounded-md transition-colors ${
                      active
                        ? "bg-[var(--dash-surface-muted)] text-[var(--dash-text-primary)] font-semibold"
                        : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-1">
            {visiblePosts.length === 0 ? (
              <div className="py-8 text-center flex flex-col items-center">
                <p className="text-[13.5px] font-medium text-[var(--dash-text-primary)]">
                  {filter === "all" ? "No posts drafted yet" : `No ${filter} posts`}
                </p>
                <p className="mt-1 text-[12px] text-[var(--dash-text-secondary)] max-w-[42ch]">
                  {filter === "all"
                    ? "Start writing a post in Create or explore ideas."
                    : "Check your other filters or open the full library."}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate("create")}
                  className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px] mt-4"
                >
                  Create post
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--dash-divider)]">
                {visiblePosts.slice(0, 5).map((post) => (
                  <RecentContentRow
                    key={post._id}
                    post={post}
                    onInspectPost={onInspectPost}
                  />
                ))}
              </div>
            )}
          </div>

          {posts.length > 5 && (
            <div className="mt-3 pt-3 border-t border-[var(--dash-divider)] flex justify-end">
              <button
                type="button"
                onClick={() => onNavigate("content")}
                className="dash-link inline-flex items-center gap-1 text-[11.5px] font-semibold"
              >
                View all in library
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </section>
      </FadeIn>
    </div>
  );
}
