"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import { formatTimeUntil } from "@/lib/dashboard/service";
import type { WorkspaceMode } from "@/lib/dashboard/service";
import type { StatusView } from "@/app/types";
import EngineIndicator from "./EngineIndicator";
import FadeIn from "./FadeIn";

interface EngineHeroProps {
  mode: WorkspaceMode;
  status: StatusView | null;
  onCreateClick: () => void;
  onActivityClick: () => void;
}

export default function EngineHero({
  mode,
  status,
  onCreateClick,
  onActivityClick,
}: EngineHeroProps) {
  return (
    <FadeIn delay={80}>
      <section className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-10 mb-4">
        {/* Left */}
        <div className="flex flex-col gap-4 max-w-xl">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-[7px] h-[7px] rounded-full ${
                mode === "autonomous"
                  ? "bg-emerald-500 motion-safe:animate-pulse"
                  : "bg-amber-500"
              }`}
            />
            <span
              className={`text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-[0.15em] ${
                mode === "autonomous"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {mode === "autonomous" ? "AUTOPILOT · RUNNING" : "MANUAL · STANDBY"}
            </span>
          </div>

          <h2 className="text-[clamp(1.5rem,3vw,2rem)] font-semibold tracking-[-0.03em] text-[var(--dash-text-primary)] leading-tight">
            {mode === "autonomous"
              ? "Your content engine is working."
              : "Ready when you are."}
          </h2>

          <p className="text-[14px] text-[var(--dash-text-secondary)] leading-[1.6] max-w-lg">
            {mode === "autonomous"
              ? "SOCIQ is discovering relevant conversations, selecting ideas and preparing content for your channels."
              : "Start creating content manually or switch to autonomous mode to let SOCIQ work in the background."}
          </p>

          {/* CTAs */}
          <div className="flex items-center gap-5 pt-2">
            <button
              type="button"
              onClick={onCreateClick}
              className="group inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] hover:opacity-90 text-[13px] font-semibold tracking-wide transition-all duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              aria-label="Navigate to Create"
            >
              <span>Create something</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
            <button
              type="button"
              onClick={onActivityClick}
              className="text-[13px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors"
              aria-label="View content library"
            >
              View activity →
            </button>
          </div>
        </div>

        {/* Right: Engine indicator */}
        <div className="flex flex-col items-center sm:items-end gap-4 shrink-0">
          <EngineIndicator active={mode === "autonomous"} />
          <span className="text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)]">
            Next run · {formatTimeUntil(status?.nextScheduledRun)}
          </span>
        </div>
      </section>
    </FadeIn>
  );
}
