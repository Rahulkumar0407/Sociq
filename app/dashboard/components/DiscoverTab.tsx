"use client";

import React, { useEffect, useState } from "react";
import { ArrowUpRight, Calendar, ChevronDown, ExternalLink, Loader2, X } from "lucide-react";
import type { TopicView } from "@/app/types";
import type { IScheduleSlot, WritingPreferences } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchWithLocalLlmKeys } from "@/lib/client/localLlmKeys";
import FadeIn from "./FadeIn";
import EmptyState from "./EmptyState";
import DashboardPageIntro from "./DashboardPageIntro";

interface DiscoverTabProps {
  topics: TopicView[];
  onSelectTopic: (topic: { title: string; url?: string; snippet?: string }) => void;
  onRunEngine: (mode?: "full" | "discovery") => void;
  isRunning: boolean;
  lastRunAt?: string | Date | null;
  engineError?: string | null;
  engineRequiresAiProvider?: boolean;
  onNavigateToAiSettings?: () => void;
  onNavigateToCalendar?: () => void;
}

function formatLastChecked(value?: string | Date | null): string {
  if (!value) return "Not checked yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not checked yet";
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "Checked just now";
  if (minutes < 60) return `Checked ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Checked ${hours}h ago`;
  return `Checked ${Math.round(hours / 24)}d ago`;
}

export default function DiscoverTab({
  topics,
  onSelectTopic,
  onRunEngine,
  isRunning,
  lastRunAt,
  engineError,
  engineRequiresAiProvider,
  onNavigateToAiSettings,
  onNavigateToCalendar,
}: DiscoverTabProps) {
  const [dismissedTopicIds, setDismissedTopicIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"approved" | "rejected">("approved");

  // Manual idea scheduling modal state
  const [schedulingTopic, setSchedulingTopic] = useState<TopicView | null>(null);
  const [scheduleMode, setScheduleMode] = useState<"slot" | "custom">("slot");
  const [scheduleSlots, setScheduleSlots] = useState<IScheduleSlot[]>([]);
  const [workspaceTimezone, setWorkspaceTimezone] = useState<string>("Asia/Kolkata");
  const [selectedSlotId, setSelectedSlotId] = useState<string>("");
  const [localDate, setLocalDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [customDateTime, setCustomDateTime] = useState<string>("");
  const [authorizeGeneration, setAuthorizeGeneration] = useState<boolean>(true);
  const [authorizeAutoPublish, setAuthorizeAutoPublish] = useState<boolean>(true);
  const [writingModeOverride, setWritingModeOverride] = useState<"workspace" | "simple" | "advanced">("workspace");
  const [useEmojisOverride, setUseEmojisOverride] = useState<boolean>(false);
  const [highlightOverride, setHighlightOverride] = useState<boolean>(false);
  const [includeHashtagsOverride, setIncludeHashtagsOverride] = useState<boolean>(true);
  const [isLoadingSlots, setIsLoadingSlots] = useState<boolean>(false);
  const [isSubmittingSchedule, setIsSubmittingSchedule] = useState<boolean>(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [slotConflict, setSlotConflict] = useState<{ message: string; existing?: Record<string, unknown> } | null>(null);
  const [scheduledSuccess, setScheduledSuccess] = useState<{ scheduledAt: string; timezone: string } | null>(null);

  useEffect(() => {
    if (!schedulingTopic) return;
    let cancelled = false;
    setIsLoadingSlots(true);
    setScheduleError(null);
    setSlotConflict(null);
    setScheduledSuccess(null);
    fetch("/api/automation/status")
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const slots: IScheduleSlot[] = Array.isArray(data?.scheduleSlots)
          ? data.scheduleSlots.filter((s: IScheduleSlot) => s.enabled !== false)
          : [];
        setScheduleSlots(slots);
        if (slots.length > 0 && !selectedSlotId) {
          setSelectedSlotId(slots[0]._id || "");
        } else if (slots.length === 0) {
          setScheduleMode("custom");
        }
        if (typeof data?.timezone === "string" && data.timezone) {
          setWorkspaceTimezone(data.timezone);
        }
        if (data?.writingPreferences) {
          setUseEmojisOverride(Boolean(data.writingPreferences.useEmojis));
          setHighlightOverride(
            Boolean(data.writingPreferences.highlightImportantText ?? data.writingPreferences.highlightImportant),
          );
          setIncludeHashtagsOverride(data.writingPreferences.includeHashtags !== false);
        }
      })
      .catch(() => {
        if (!cancelled) setScheduleMode("custom");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [schedulingTopic]);

  const submitSchedule = async (replaceExisting = false) => {
    if (!schedulingTopic?._id) return;
    setIsSubmittingSchedule(true);
    setScheduleError(null);
    if (!replaceExisting) setSlotConflict(null);

    try {
      const writingPreferences: Partial<WritingPreferences> | undefined =
        writingModeOverride === "workspace"
          ? undefined
          : {
              writingMode: writingModeOverride,
              useEmojis: useEmojisOverride,
              highlightImportantText: highlightOverride,
              includeHashtags: includeHashtagsOverride,
            };

      const payload: Record<string, unknown> = {
        authorizeGeneration,
        authorizeAutoPublish,
        replaceExisting,
        platform: "linkedin",
        timezone: workspaceTimezone,
        ...(writingPreferences ? { writingPreferences } : {}),
      };

      if (scheduleMode === "slot") {
        payload.slotId = selectedSlotId;
        payload.localDate = localDate;
      } else {
        if (!customDateTime) {
          setScheduleError("Please choose a future date and time.");
          setIsSubmittingSchedule(false);
          return;
        }
        payload.scheduledAt = customDateTime;
      }

      const res = await fetchWithLocalLlmKeys(`/api/topics/${schedulingTopic._id}/schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (res.status === 409 && data?.code === "SLOT_OCCUPIED") {
        setSlotConflict({
          message: data.error || "This posting slot is already occupied.",
          existing: data.existing,
        });
        return;
      }

      if (!res.ok || !data?.success) {
        setScheduleError(data?.error || "Could not schedule this idea.");
        return;
      }

      setSlotConflict(null);
      setScheduledSuccess({
        scheduledAt: data.occurrence?.scheduledAt || "",
        timezone: data.occurrence?.timezone || workspaceTimezone,
      });
    } catch {
      setScheduleError("Network error while scheduling this idea.");
    } finally {
      setIsSubmittingSchedule(false);
    }
  };

  const activeTopics = topics.filter(
    (topic) =>
      topic.status !== "REJECTED" &&
      topic.status !== "DISMISSED" &&
      topic.decision !== "REJECT" &&
      !dismissedTopicIds.includes(topic._id || topic.title),
  );

  const rejectedTopics = topics.filter(
    (topic) =>
      (topic.status === "REJECTED" || topic.decision === "REJECT") &&
      topic.status !== "DISMISSED" &&
      !dismissedTopicIds.includes(topic._id || topic.title),
  );

  const visibleTopics = activeTab === "approved" ? activeTopics : rejectedTopics;

  const handleDismiss = async (id: string, title?: string) => {
    setDismissedTopicIds((prev) => [...prev, id]);
    try {
      await fetch("/api/topics/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topicId: id, title }),
      });
    } catch {
      // Optimistic dismissal; the next refresh reconciles it.
    }
  };

  const cleanReason = (text?: string) => {
    if (!text) return null;
    if (
      text.includes("LLM unavailable") ||
      text.includes("low-confidence fallback") ||
      text.includes("heuristic reject") ||
      text.includes("Heuristic reject") ||
      text.includes("Heuristic pass")
    ) {
      return null;
    }
    return text;
  };

  return (
    <FadeIn delay={40}>
      <div className="flex flex-col gap-8">
        <DashboardPageIntro
          eyebrow="Discover"
          title="Ideas from the web"
          description="SOCIQ reads the stream and brings back only what fits your voice and your audience. Pick one to write, or pass."
        >
          <button
            type="button"
            onClick={() => onRunEngine("discovery")}
            disabled={isRunning}
            className="dash-btn dash-btn-secondary h-9 px-4"
          >
            {isRunning ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Checking…
              </>
            ) : (
              "Check now"
            )}
          </button>
        </DashboardPageIntro>

        {engineError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dash-radius-md)] border border-[var(--dash-danger)]/30 border-l-[3px] border-l-[var(--dash-danger)] bg-[var(--dash-danger)]/[0.06] px-4 py-3 text-[13px] text-[var(--dash-text-primary)]"
          >
            <span className="min-w-0 flex-1">{engineError}</span>
            {engineRequiresAiProvider && onNavigateToAiSettings && (
              <button
                type="button"
                onClick={onNavigateToAiSettings}
                className="dash-btn dash-btn-secondary h-8 shrink-0 px-3 text-[12px]"
              >
                Set up API key
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--dash-divider)] pb-3">
          <button
            type="button"
            onClick={() => setActiveTab("approved")}
            className={`dash-btn h-9 px-4 text-[12.5px] ${activeTab === "approved" ? "dash-btn-secondary" : "dash-btn-quiet"}`}
            aria-pressed={activeTab === "approved"}
          >
            Approved by Agent
            <span className="dash-figure ml-2 text-[11px]">{activeTopics.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("rejected")}
            className={`dash-btn h-9 px-4 text-[12.5px] ${activeTab === "rejected" ? "dash-btn-secondary" : "dash-btn-quiet"}`}
            aria-pressed={activeTab === "rejected"}
          >
            Rejected by Agent
            <span className="dash-figure ml-2 text-[11px]">{rejectedTopics.length}</span>
          </button>
          <span className="ml-auto text-[11px] text-[var(--dash-text-tertiary)]">
            {formatLastChecked(lastRunAt)}
          </span>
        </div>

        <section aria-label="Open topics" className="flex flex-col gap-5">

          {(activeTab === "approved" ? activeTopics : rejectedTopics).length > 0 ? (
            <div className="columns-1 gap-3.5 xl:columns-2">
              {visibleTopics.map((topic, index) => {
                const topicId = topic._id || topic.title;
                const reason = cleanReason(
                  topic.editorialAngle || topic.acceptanceReason,
                );
                return (
                  <article
                    key={topicId}
                    className="dash-card mb-3.5 flex break-inside-avoid flex-col p-4 sm:p-5"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-3">
                          <span className="dash-figure w-6 shrink-0 pt-0.5 text-[10px] font-semibold text-[var(--dash-text-tertiary)]">
                            {String(index + 1).padStart(2, "0")}
                          </span>

                          <h3 className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onSelectTopic(topic)}
                              className="block w-full break-words text-left text-[15px] font-medium leading-[1.35] text-[var(--dash-text-primary)] transition-colors hover:text-[var(--dash-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40 rounded-sm"
                            >
                              {topic.title}
                            </button>
                          </h3>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2 pl-9">
                          {topic.source && (
                            <span className="dash-chip dash-chip-plain text-[9.5px]">
                              {topic.source}
                            </span>
                          )}
                          {topic.url && (
                            <a
                              href={topic.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dash-text-tertiary)] transition-colors hover:text-[var(--dash-text-primary)]"
                            >
                              Open source
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>

                        {reason && (
                          <p className="mt-2.5 line-clamp-3 max-w-[68ch] pl-9 text-[13px] leading-[1.55] text-[var(--dash-text-secondary)]">
                            {reason}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-9 sm:pl-0">
                        <button
                          type="button"
                          onClick={() => handleDismiss(topicId, topic.title)}
                          className="dash-icon-btn h-10 w-10 text-[var(--dash-text-tertiary)] sm:h-8 sm:w-8"
                          title="Not for me"
                          aria-label={`Dismiss topic: ${topic.title}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        {topic._id && activeTab === "approved" && (
                          <button
                            type="button"
                            onClick={() => setSchedulingTopic(topic)}
                            className="dash-btn dash-btn-secondary h-10 px-3 text-[12.5px] sm:h-9"
                            aria-label={`Schedule idea: ${topic.title}`}
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            Schedule
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectTopic(topic)}
                          className="dash-btn dash-btn-secondary h-10 px-3.5 text-[12.5px] sm:h-9"
                          aria-label={`Create post from: ${topic.title}`}
                        >
                          Create post
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title={activeTab === "approved" && rejectedTopics.length > 0 ? "No ideas approved by your agent" : "Nothing new right now"}
              description={
                activeTab === "approved" && rejectedTopics.length > 0
                  ? "No ideas were approved by your agent. You can still explore the ideas it discovered."
                  : "SOCIQ has not found a topic that clears your bar. Check again now, or refine what you talk about in Settings."
              }
              action={activeTab === "approved" && rejectedTopics.length > 0 ? "View rejected ideas" : "Check for topics"}
              onAction={
                activeTab === "approved" && rejectedTopics.length > 0
                  ? () => setActiveTab("rejected")
                  : onRunEngine
              }
            />
          )}
        </section>

        {activeTab === "rejected" && rejectedTopics.length > 0 && (
          <p className="max-w-[68ch] text-[12.5px] leading-[1.55] text-[var(--dash-text-secondary)]">
            These topics were reviewed and left out because they did not meet your
            editorial bar. They were never written or published. You can still
            use any of them to create a post manually.
          </p>
        )}

        <Dialog
          open={Boolean(schedulingTopic)}
          onOpenChange={(open) => {
            if (!open) setSchedulingTopic(null);
          }}
        >
          <DialogContent className="max-w-lg w-full bg-[var(--dash-surface-solid)] border-[var(--dash-divider)] text-[var(--dash-text-primary)] shadow-[var(--dash-shadow-pop)] rounded-xl p-6">
            <DialogHeader className="border-b border-[var(--dash-divider)] pb-3">
              <p className="dash-eyebrow">Manual Idea Scheduling</p>
              <DialogTitle className="dash-display text-[20px] text-[var(--dash-text-primary)]">
                Schedule Idea for Publication
              </DialogTitle>
            </DialogHeader>

            {schedulingTopic && (
              <div className="flex flex-col gap-4 pt-2">
                <div className="rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] bg-[var(--dash-surface-sunken)] p-3">
                  <p className="text-[13px] font-medium text-[var(--dash-text-primary)]">
                    {schedulingTopic.title}
                  </p>
                  <p className="mt-1 text-[11.5px] text-[var(--dash-text-secondary)]">
                    Timezone: <span className="dash-figure font-medium text-[var(--dash-text-primary)]">{workspaceTimezone}</span>
                  </p>
                </div>

                {isLoadingSlots ? (
                  <div className="flex items-center gap-2 py-4 text-[12.5px] text-[var(--dash-text-secondary)]">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading configured posting slots…
                  </div>
                ) : scheduledSuccess ? (
                  <div className="flex flex-col gap-3 rounded-[var(--dash-radius-sm)] border border-[var(--dash-success)]/30 bg-[var(--dash-success)]/10 p-4">
                    <p className="text-[13px] font-medium text-[var(--dash-text-primary)]">
                      Idea reserved and scheduled.
                    </p>
                    <p className="text-[12px] text-[var(--dash-text-secondary)]">
                      Scheduled for{" "}
                      <span className="dash-figure font-medium text-[var(--dash-text-primary)]">
                        {scheduledSuccess.scheduledAt
                          ? new Date(scheduledSuccess.scheduledAt).toLocaleString()
                          : "the selected slot"}
                      </span>{" "}
                      ({scheduledSuccess.timezone}).
                    </p>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      {onNavigateToCalendar && (
                        <button
                          type="button"
                          onClick={() => {
                            setSchedulingTopic(null);
                            onNavigateToCalendar();
                          }}
                          className="dash-btn dash-btn-primary h-9 px-3.5 text-[12px]"
                        >
                          View on Calendar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSchedulingTopic(null)}
                        className="dash-btn dash-btn-secondary h-9 px-3.5 text-[12px]"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setScheduleMode("slot")}
                        disabled={scheduleSlots.length === 0}
                        className={`dash-btn h-8 px-3 text-[12px] ${scheduleMode === "slot" ? "dash-btn-secondary" : "dash-btn-quiet"}`}
                      >
                        Configured slot
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleMode("custom")}
                        className={`dash-btn h-8 px-3 text-[12px] ${scheduleMode === "custom" ? "dash-btn-secondary" : "dash-btn-quiet"}`}
                      >
                        Custom date &amp; time
                      </button>
                    </div>

                    {scheduleMode === "slot" && scheduleSlots.length > 0 ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="flex flex-col gap-1 text-[11.5px] text-[var(--dash-text-secondary)]">
                          <span>Posting slot</span>
                          <select
                            value={selectedSlotId}
                            onChange={(e) => setSelectedSlotId(e.target.value)}
                            className="dash-field h-9 px-2.5 text-[12px]"
                          >
                            {scheduleSlots.map((slot) => (
                              <option key={slot._id} value={slot._id}>
                                {slot.localTime} ({slot.frequency})
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-[11.5px] text-[var(--dash-text-secondary)]">
                          <span>Date ({workspaceTimezone})</span>
                          <input
                            type="date"
                            value={localDate}
                            onChange={(e) => setLocalDate(e.target.value)}
                            className="dash-field h-9 px-2.5 text-[12px]"
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="flex flex-col gap-1 text-[11.5px] text-[var(--dash-text-secondary)]">
                        <span>Custom date &amp; time ({workspaceTimezone})</span>
                        <input
                          type="datetime-local"
                          value={customDateTime}
                          onChange={(e) => setCustomDateTime(e.target.value)}
                          className="dash-field h-9 px-2.5 text-[12px]"
                        />
                      </label>
                    )}

                    <div className="flex flex-col gap-2 rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] p-3 text-[12px]">
                      <label className="flex items-start gap-2 text-[var(--dash-text-secondary)]">
                        <input
                          type="checkbox"
                          checked={authorizeGeneration}
                          onChange={(e) => setAuthorizeGeneration(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[var(--dash-accent)]"
                        />
                        <span>Authorize SOCIQ to generate and prepare a grounded post from this idea</span>
                      </label>
                      <label className="flex items-start gap-2 text-[var(--dash-text-secondary)]">
                        <input
                          type="checkbox"
                          checked={authorizeAutoPublish}
                          onChange={(e) => setAuthorizeAutoPublish(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[var(--dash-accent)]"
                        />
                        <span>Authorize automatic LinkedIn publication at the scheduled time</span>
                      </label>
                    </div>

                    <div className="flex flex-col gap-2 rounded-[var(--dash-radius-sm)] border border-[var(--dash-divider)] p-3 text-[12px]">
                      <label className="flex items-center justify-between gap-2">
                        <span className="text-[var(--dash-text-secondary)]">Writing style</span>
                        <select
                          value={writingModeOverride}
                          onChange={(e) =>
                            setWritingModeOverride(e.target.value as "workspace" | "simple" | "advanced")
                          }
                          className="dash-field h-8 px-2 text-[11.5px]"
                        >
                          <option value="workspace">Use workspace default</option>
                          <option value="simple">Simple &amp; Conversational</option>
                          <option value="advanced">Advanced &amp; Professional</option>
                        </select>
                      </label>
                      {writingModeOverride !== "workspace" && (
                        <div className="flex flex-wrap gap-3 pt-1 text-[11.5px] text-[var(--dash-text-secondary)]">
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={useEmojisOverride}
                              onChange={(e) => setUseEmojisOverride(e.target.checked)}
                            />
                            Emojis
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={highlightOverride}
                              onChange={(e) => setHighlightOverride(e.target.checked)}
                            />
                            Highlight important text
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={includeHashtagsOverride}
                              onChange={(e) => setIncludeHashtagsOverride(e.target.checked)}
                            />
                            Hashtags
                          </label>
                        </div>
                      )}
                    </div>

                    {slotConflict && (
                      <div
                        role="alert"
                        className="flex flex-col gap-2 rounded-[var(--dash-radius-sm)] border border-[var(--dash-warning)]/40 bg-[var(--dash-warning)]/10 p-3 text-[12px]"
                      >
                        <p className="font-medium text-[var(--dash-text-primary)]">{slotConflict.message}</p>
                        {slotConflict.existing && (
                          <p className="text-[11.5px] text-[var(--dash-text-secondary)]">
                            Existing: {String(slotConflict.existing.title || slotConflict.existing.status || "Scheduled item")}
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isSubmittingSchedule}
                            onClick={() => void submitSchedule(true)}
                            className="dash-btn dash-btn-primary h-8 px-3 text-[11.5px]"
                          >
                            {isSubmittingSchedule ? "Replacing…" : "Confirm & replace existing"}
                          </button>
                        </div>
                      </div>
                    )}

                    {scheduleError && (
                      <div
                        role="alert"
                        className="rounded-[var(--dash-radius-sm)] border border-[var(--dash-danger)]/30 bg-[var(--dash-danger)]/10 px-3 py-2 text-[12px] text-[var(--dash-text-primary)]"
                      >
                        {scheduleError}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSchedulingTopic(null)}
                        className="dash-btn dash-btn-quiet h-9 px-3.5 text-[12px]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSubmittingSchedule || !authorizeGeneration}
                        onClick={() => void submitSchedule(false)}
                        className="dash-btn dash-btn-primary h-9 px-4 text-[12px]"
                      >
                        {isSubmittingSchedule ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Scheduling…
                          </>
                        ) : (
                          "Confirm schedule"
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </FadeIn>
  );
}
