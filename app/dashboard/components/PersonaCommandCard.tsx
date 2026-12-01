"use client";

import React from "react";
import { Loader2, Zap } from "lucide-react";
import type { WorkspaceMode, EnginePhase } from "@/lib/dashboard/service";
import { formatRelativeTime, formatTimeUntil } from "@/lib/dashboard/service";

interface PersonaCommandCardProps {
  mode: WorkspaceMode;
  enginePhase: EnginePhase;
  engineMessage: string;
  isRunning: boolean;
  onRunEngine: () => void;
  lastRunAt?: Date | string | null;
  nextScheduledRun?: Date | string | null;
}

const phaseProgress: Record<string, number> = {
  idle: 0,
  queued: 6,
  running: 20,
  discovering: 28,
  evaluating: 46,
  researching: 62,
  creating: 80,
  saving: 92,
  complete: 100,
  error: 100,
};

export default function PersonaCommandCard({
  mode,
  enginePhase,
  engineMessage,
  isRunning,
  onRunEngine,
  lastRunAt,
  nextScheduledRun,
}: PersonaCommandCardProps) {
  const isAuto = mode === "autonomous";
  const hasError = enginePhase === "error";

  const statusLabel = hasError
    ? "Last run needs attention"
    : isRunning
      ? engineMessage || "Finding and writing…"
      : isAuto
        ? "SOCIQ is watching for ideas"
        : "SOCIQ is on standby";

  const detailLabel = hasError
    ? "The cycle stopped before it finished."
    : isRunning
      ? "You can leave this page while it works."
      : isAuto
        ? "It will prepare drafts in the background."
        : "Run it when you want a fresh idea.";

  const dotClass = hasError
    ? "bg-[var(--dash-danger)]"
    : isRunning
      ? "bg-[var(--dash-accent-strong)] motion-safe:animate-pulse"
      : isAuto
        ? "bg-[var(--dash-success)]"
        : "bg-[var(--dash-warning)]";

  const progress = isRunning ? phaseProgress[enginePhase] ?? 20 : hasError ? 100 : 0;

  const actionLabel = hasError
    ? "Try again"
    : isRunning
      ? "Working"
      : isAuto
        ? "Find ideas"
        : "Run now";

  return (
    <section
      className="relative flex h-full flex-col overflow-hidden rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] p-5"
      aria-label="SOCIQ engine status"
    >
      <div className="flex items-start gap-2.5">
        <span className={`dash-status-dot mt-[7px] h-2 w-2 ${dotClass}`} aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold leading-snug text-[var(--dash-text-primary)]">
            {isRunning ? engineMessage || statusLabel : statusLabel}
          </p>
          <p className="mt-1 text-[12.5px] leading-[1.5] text-[var(--dash-text-secondary)]">
            {detailLabel}
          </p>
        </div>
      </div>

      <div className="my-4 h-px bg-[var(--dash-divider)]" />

      <dl className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="dash-eyebrow">Last run</dt>
          <dd className="dash-figure text-[12px] text-[var(--dash-text-secondary)]">
            {formatRelativeTime(lastRunAt)}
          </dd>
        </div>
        {isAuto && (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="dash-eyebrow">Next check</dt>
            <dd className="dash-figure text-[12px] text-[var(--dash-text-secondary)]">
              {nextScheduledRun
                ? formatTimeUntil(nextScheduledRun)
                : "not scheduled"}
            </dd>
          </div>
        )}
      </dl>

      <button
        type="button"
        onClick={onRunEngine}
        disabled={isRunning}
        className="dash-btn dash-btn-secondary mt-4 h-9 w-full text-[12.5px]"
      >
        {isRunning ? (
          <>
            <Loader2 className="w-3.5 w-3.5 animate-spin" />
            {actionLabel}
          </>
        ) : (
          <>
            <Zap className="w-3.5 w-3.5" />
            {actionLabel}
          </>
        )}
      </button>

      {(isRunning || hasError) && (
        <div
          className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-[var(--dash-divider)]"
          aria-hidden="true"
        >
          <div
            className={`h-full transition-[width] duration-700 ease-out ${
              hasError ? "bg-[var(--dash-danger)]" : "bg-[var(--dash-accent-strong)]"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </section>
  );
}
