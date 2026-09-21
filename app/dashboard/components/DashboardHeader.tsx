"use client";

import React from "react";
import { Zap, Bell, Radio, User, Sliders, HelpCircle, Sparkles } from "lucide-react";
import { getTimeGreeting, formatRelativeTime, formatTimeUntil } from "@/lib/dashboard/service";
import type { WorkspaceMode } from "@/lib/dashboard/service";
import type { StatusView } from "@/app/types";
import type { IPersona, ISocialAccount } from "@/lib/types";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import FadeIn from "./FadeIn";

interface DashboardHeaderProps {
  userName: string;
  persona: IPersona | null;
  socialAccounts: ISocialAccount[];
  mode: WorkspaceMode;
  onModeToggle: (mode: WorkspaceMode) => void;
  status: StatusView | null;
  isRunning: boolean;
  onRunEngine: () => void;
  needsAttentionCount: number;
  onOpenAccountsModal: () => void;
  onOpenSettings: () => void;
  onOpenOnboarding?: () => void;
}

export default function DashboardHeader({
  userName,
  persona,
  socialAccounts,
  mode,
  onModeToggle,
  status,
  isRunning,
  onRunEngine,
  needsAttentionCount,
  onOpenAccountsModal,
  onOpenSettings,
  onOpenOnboarding,
}: DashboardHeaderProps) {
  const firstName = userName.split(" ")[0];
  const personaName = persona?.name || firstName;
  const isAuto = mode === "autonomous";

  return (
    <FadeIn>
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 pb-6 border-b border-[var(--dash-divider)]">
        {/* Left: Identity Greeting & Editorial Subtitle */}
        <div className="flex flex-col gap-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-[11px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] uppercase tracking-wider font-bold">
            <span>SOCIQ COMMAND CENTER</span>
            <span>·</span>
            <span className={isAuto ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>
              {isAuto ? "AUTONOMOUS AUTOPILOT" : "MANUAL SUPERVISION"}
            </span>
          </div>

          <h1 className="text-[clamp(1.85rem,4.5vw,2.75rem)] font-semibold tracking-[-0.04em] leading-[1.1] text-[var(--dash-text-primary)]">
            {getTimeGreeting()}, {firstName}.
          </h1>
          <p className="text-[14px] text-[var(--dash-text-secondary)] leading-relaxed">
            {isAuto
              ? "SOCIQ watches for things worth talking about, helps turn them into posts, and can publish them for you."
              : "Manual mode active — SOCIQ is ready when you want to check for topics or write a post."}
          </p>
        </div>

        {/* Right: Quick Controls (Notifications + Setup Guide + Theme + Channels) */}
        <div className="flex items-center gap-2.5 shrink-0 self-start md:self-end">
          {/* Quick Setup Guide Button */}
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[var(--dash-divider)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-[12px] font-medium text-[var(--dash-text-secondary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
              title="Open Setup Guide"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Setup Guide</span>
            </button>
          )}

          {/* Notifications / Attention Indicator */}
          {needsAttentionCount > 0 && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="relative p-2.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50"
              title={`${needsAttentionCount} items need attention`}
            >
              <Bell className="w-4 h-4 animate-bounce" />
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
                {needsAttentionCount}
              </span>
            </button>
          )}

          {/* Theme Toggle */}
          <ThemeToggle />

          {/* Channels Button */}
          <button
            type="button"
            onClick={onOpenAccountsModal}
            className="p-2.5 rounded-full border border-[var(--dash-divider)] hover:border-[var(--dash-text-primary)] text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50"
            title="Manage Social Channels"
          >
            <Radio className="w-4 h-4" />
          </button>
        </div>
      </header>
    </FadeIn>
  );
}
