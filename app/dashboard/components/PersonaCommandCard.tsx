"use client";

import React from "react";
import {
  Sparkles,
  Zap,
  ArrowRight,
  Radio,
  Sliders,
  CheckCircle2,
  Loader2,
  Layers,
  Clock,
  Compass,
} from "lucide-react";
import type { IPersona, ISocialAccount, IAgentState } from "@/lib/types";
import type { WorkspaceMode, EnginePhase } from "@/lib/dashboard/service";
import { formatRelativeTime, formatTimeUntil } from "@/lib/dashboard/service";
import { getPlatformConfig } from "@/lib/publication/platforms";
import FadeIn from "./FadeIn";

interface PersonaCommandCardProps {
  persona: IPersona | null;
  socialAccounts: ISocialAccount[];
  mode: WorkspaceMode;
  onModeToggle: (newMode: WorkspaceMode) => void;
  enginePhase: EnginePhase;
  engineMessage: string;
  isRunning: boolean;
  onRunEngine: () => void;
  onCreateClick: () => void;
  onOpenAccountsModal: () => void;
  onOpenSettings: () => void;
  lastRunAt?: Date | string | null;
  nextScheduledRun?: Date | string | null;
}

export default function PersonaCommandCard({
  persona,
  socialAccounts,
  mode,
  onModeToggle,
  enginePhase,
  engineMessage,
  isRunning,
  onRunEngine,
  onCreateClick,
  onOpenAccountsModal,
  onOpenSettings,
  lastRunAt,
  nextScheduledRun,
}: PersonaCommandCardProps) {
  const activeAccount = socialAccounts.find((a) => a.isActive) || socialAccounts[0];
  const personaName = persona?.name || "Rahul Kumar";
  const bioSnippet =
    persona?.bio ||
    "Autonomous digital presence operating research, curation, and synthesis.";

  const isAuto = mode === "autonomous";

  return (
    <FadeIn delay={40}>
      <div className="relative rounded-3xl bg-black/[0.02] dark:bg-white/[0.025] border border-[var(--dash-divider)] p-6 sm:p-8 flex flex-col gap-6 overflow-hidden">
        {/* Subtle decorative background gradient accent */}
        <div className="absolute top-0 right-0 -mt-16 -mr-16 w-64 h-64 rounded-full bg-[var(--accent)]/[0.04] blur-3xl pointer-events-none" />

        {/* Top row: Persona Identity + Mode Switch */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          {/* Persona Monogram & Details */}
          <div className="flex items-start sm:items-center gap-4">
            {/* Avatar with dynamic aura */}
            <div className="relative shrink-0">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-[18px] transition-all ${isAuto
                    ? "bg-[var(--accent)] text-white shadow-lg shadow-[var(--accent)]/20"
                    : "bg-black/5 dark:bg-white/10 text-[var(--dash-text-primary)]"
                  }`}
              >
                {personaName.charAt(0).toUpperCase()}
              </div>
              <span
                className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-[var(--dash-bg)] ${isAuto
                    ? "bg-emerald-500 motion-safe:animate-pulse"
                    : "bg-amber-500"
                  }`}
                title={isAuto ? "Online · Autonomous" : "Online · Manual"}
              />
            </div>

            {/* Persona Info */}
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[18px] sm:text-[20px] font-semibold tracking-[-0.02em] text-[var(--dash-text-primary)]">
                  {personaName}
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-wider ${isAuto
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                      : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                    }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${isAuto ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                      }`}
                  />
                  <span>{isAuto ? "ONLINE · AUTONOMOUS" : "ONLINE · MANUAL"}</span>
                </span>
              </div>
              <p className="text-[13px] text-[var(--dash-text-secondary)] line-clamp-1 max-w-xl">
                {bioSnippet}
              </p>
            </div>
          </div>

          {/* Mode Switcher Pill */}
          <div className="flex items-center gap-3 self-start md:self-auto shrink-0">
            <div className="flex items-center p-1 rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] border border-[var(--dash-divider)]">
              <button
                type="button"
                onClick={() => onModeToggle("autonomous")}
                className={`px-4 py-2 rounded-xl text-[12px] font-semibold font-[var(--font-geist-mono),monospace] tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 ${isAuto
                    ? "bg-white dark:bg-white/15 text-[var(--dash-text-primary)] shadow-xs"
                    : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)]"
                  }`}
              >
                AUTONOMOUS
              </button>
              <button
                type="button"
                onClick={() => onModeToggle("manual")}
                className={`px-4 py-2 rounded-xl text-[12px] font-semibold font-[var(--font-geist-mono),monospace] tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 ${!isAuto
                    ? "bg-white dark:bg-white/15 text-[var(--dash-text-primary)] shadow-xs"
                    : "text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-secondary)]"
                  }`}
              >
                MANUAL
              </button>
            </div>
          </div>
        </div>

        {/* Middle row: Live State Progression & Telemetry */}
        <div className="p-4 sm:p-5 rounded-2xl bg-black/[0.015] dark:bg-white/[0.02] border border-[var(--dash-divider)] flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Status indicator & message */}
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  enginePhase === "error"
                    ? "bg-rose-500"
                    : isRunning
                    ? "bg-[var(--accent)] animate-ping"
                    : "bg-emerald-500"
                }`}
              />
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider font-bold">
                  <span className="text-[var(--dash-text-tertiary)]">ENGINE</span>
                  <span>·</span>
                  {enginePhase === "error" ? (
                    <span className="text-rose-600 dark:text-rose-400">Needs attention</span>
                  ) : enginePhase === "queued" ? (
                    <span className="text-amber-600 dark:text-amber-400">Queued</span>
                  ) : isRunning ? (
                    <span className="text-[var(--accent)]">Running</span>
                  ) : (
                    <span className="text-emerald-600 dark:text-emerald-400">Ready</span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[13px] font-medium text-[var(--dash-text-primary)] truncate">
                    {enginePhase === "error"
                      ? "Last run couldn't complete."
                      : engineMessage ||
                        (isRunning
                          ? "Finding and evaluating new signals…"
                          : isAuto
                          ? `Last run ${formatRelativeTime(lastRunAt)}`
                          : "Standing by — ready to check for topics or write your post")}
                  </span>
                  {enginePhase === "error" && (
                    <button
                      type="button"
                      onClick={onRunEngine}
                      className="text-[12px] font-semibold text-[var(--accent)] hover:underline ml-1"
                    >
                      Try again
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Timers */}
            <div className="flex items-center gap-4 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] shrink-0">
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Last run {formatRelativeTime(lastRunAt)}</span>
              </div>
              {isAuto && (
                <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <Compass className="w-3.5 h-3.5" />
                  <span>Next automatic check {formatTimeUntil(nextScheduledRun)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Real Pipeline Stage Indicators */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-[var(--dash-divider)] text-[11px] font-[var(--font-geist-mono),monospace]">
            {[
              { id: "queued", label: "Queued" },
              { id: "discovering", label: "Discovering" },
              { id: "evaluating", label: "Evaluating" },
              { id: "researching", label: "Researching" },
              { id: "creating", label: "Writing" },
              { id: "saving", label: "Saving" },
            ].map((step, idx) => {
              const stages = ["queued", "discovering", "evaluating", "researching", "creating", "saving"];
              const currentIdx = stages.indexOf(enginePhase);
              const isPast = currentIdx > idx || enginePhase === "complete";
              const isCurrent = currentIdx === idx;

              return (
                <div
                  key={step.id}
                  className={`px-2.5 py-1.5 rounded-lg border transition-all flex items-center justify-between ${
                    isCurrent && isRunning
                      ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)] font-bold animate-pulse"
                      : isPast
                      ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400 font-medium"
                      : "border-transparent bg-black/[0.01] dark:bg-white/[0.01] text-[var(--dash-text-tertiary)]"
                  }`}
                >
                  <span className="truncate">{step.label}</span>
                  {isCurrent && isRunning ? (
                    <Loader2 className="w-3 h-3 animate-spin shrink-0 ml-1" />
                  ) : isPast ? (
                    <CheckCircle2 className="w-3 h-3 shrink-0 ml-1" />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom row: Operating Channels + Primary Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-2">
          {/* Connected Channels Pill */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] font-bold uppercase tracking-wider mr-1">
              Posting to:
            </span>
            {activeAccount ? (
              <button
                type="button"
                onClick={onOpenAccountsModal}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--dash-divider)] bg-black/[0.02] dark:bg-white/[0.03] hover:border-[var(--accent)] text-[12px] font-medium text-[var(--dash-text-primary)] transition-colors group"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="font-semibold">
                  {getPlatformConfig(activeAccount.platform).displayName}
                </span>
                <span className="font-[var(--font-geist-mono),monospace] text-[var(--dash-text-secondary)]">
                  {activeAccount.accountHandle}
                </span>
                <Sliders className="w-3 h-3 text-[var(--dash-text-tertiary)] group-hover:text-[var(--accent)] ml-1" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAccountsModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 text-amber-600 dark:text-amber-400 text-[12px] font-medium hover:opacity-80 transition-opacity"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Connect Social Account</span>
              </button>
            )}

            {socialAccounts.length > 1 && (
              <button
                type="button"
                onClick={onOpenAccountsModal}
                className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)] underline transition-colors"
              >
                +{socialAccounts.length - 1} more accounts
              </button>
            )}
          </div>

          {/* Primary Action Buttons */}
          <div className="flex items-center gap-3 self-end lg:self-auto shrink-0">
            {/* Run Engine */}
            <button
              type="button"
              onClick={onRunEngine}
              disabled={isRunning}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-semibold hover:opacity-90 transition-all active:scale-[0.98] disabled:opacity-40 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{enginePhase === "queued" ? "Starting…" : "Engine running"}</span>
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>Check for new topics</span>
                </>
              )}
            </button>

            {/* Create Content in Studio */}
            <button
              type="button"
              onClick={onCreateClick}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] text-[var(--dash-text-primary)] text-[12px] font-semibold transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Create Post</span>
            </button>

            {/* Edit Persona Settings */}
            <button
              type="button"
              onClick={onOpenSettings}
              className="p-2.5 rounded-full border border-[var(--dash-divider)] hover:border-[var(--dash-text-primary)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              title="Persona settings"
            >
              <Sliders className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </FadeIn>
  );
}
