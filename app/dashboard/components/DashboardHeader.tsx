"use client";

import React from "react";
import Link from "next/link";
import { Loader2, Menu, PanelLeft } from "lucide-react";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import type { TabType } from "./DashboardSidebar";
import NotificationBell from "./NotificationBell";

interface DashboardHeaderProps {
  activeTab: TabType;
  onOpenMobileNav: () => void;
  onOpenAccountsModal?: () => void;
  onOpenOnboarding?: () => void;
  isRunning?: boolean;
  mobileNavOpen?: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

const sectionLabels: Record<TabType, string> = {
  overview: "Home",
  create: "Create",
  discover: "Ideas",
  content: "Content",
  calendar: "Calendar",
  analytics: "Insights",
  settings: "Settings",
};

export default function DashboardHeader({
  activeTab,
  onOpenMobileNav,
  isRunning = false,
  mobileNavOpen = false,
  collapsed,
  onToggleCollapsed,
}: DashboardHeaderProps) {
  return (
    <header className="dash-sheet-header flex h-14 shrink-0 items-center border-b border-[var(--dash-divider)]">
      <div className="mx-auto flex w-full max-w-[var(--dash-content-max)] items-center justify-between gap-3 px-5 sm:px-7 lg:px-10">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleCollapsed}
            className="dash-icon-btn hidden md:inline-flex"
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            aria-pressed={collapsed}
            title={`${collapsed ? "Expand" : "Collapse"} navigation (⌘B)`}
          >
            <PanelLeft className="h-[16px] w-[16px]" strokeWidth={1.6} />
          </button>

          <button
            type="button"
            onClick={onOpenMobileNav}
            id="dash-mobile-menu-button"
            className="dash-icon-btn md:hidden"
            aria-label="Open navigation menu"
            aria-expanded={mobileNavOpen}
            aria-controls="dash-navigation"
          >
            <Menu className="w-[18px] h-[18px]" strokeWidth={1.6} />
          </button>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 py-2 md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/50 rounded-sm"
            aria-label="SOCIQ home"
          >
            <img src="/icon.svg" alt="" className="h-[18px] w-[18px]" />
            <span className="dash-rail-brand text-[15px] leading-none text-[var(--dash-text-primary)]">
              SOCIQ
            </span>
          </Link>

          <span className="hidden h-3 w-px bg-[var(--dash-divider)] md:block" aria-hidden="true" />

          <h1
            className="dash-crumb truncate text-[13.5px] font-semibold text-[var(--dash-text-primary)]"
            aria-current="page"
          >
            {sectionLabels[activeTab]}
          </h1>
        </div>

        <div className="flex items-center gap-1">
          {isRunning && (
            <span className="hidden items-center gap-1.5 pr-2 text-[11px] font-medium text-[var(--dash-accent)] sm:inline-flex">
              <Loader2 className="w-3 h-3 animate-spin" />
              Working
            </span>
          )}

          <NotificationBell />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
