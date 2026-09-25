"use client";

import React from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Sparkles,
  Compass,
  FileText,
  Calendar as CalendarIcon,
  BarChart3,
  Settings,
  LogOut,
  Home,
  X,
} from "lucide-react";
import SociqLogo from "@/app/components/ui/SociqLogo";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import type { WorkspaceMode } from "@/lib/dashboard/service";

export type TabType =
  | "overview"
  | "create"
  | "discover"
  | "content"
  | "calendar"
  | "analytics"
  | "settings";

interface DashboardSidebarProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  userName: string;
  mobileNavOpen: boolean;
  onMobileNavClose: () => void;
  needsAttentionCount?: number;
  scheduledCount?: number;
}

export default function DashboardSidebar({
  activeTab,
  onTabChange,
  mode,
  onModeChange,
  userName,
  mobileNavOpen,
  onMobileNavClose,
  needsAttentionCount,
  scheduledCount,
}: DashboardSidebarProps) {
  const navGroups = [
    {
      label: "WORKSPACE",
      items: [
        { id: "overview" as TabType, label: "Overview", icon: LayoutDashboard },
        { id: "create" as TabType, label: "Create", icon: Sparkles },
        { id: "discover" as TabType, label: "Discover", icon: Compass },
        { id: "content" as TabType, label: "Content", icon: FileText },
        { id: "calendar" as TabType, label: "Calendar", icon: CalendarIcon },
      ],
    },
    {
      label: "INSIGHTS",
      items: [
        { id: "analytics" as TabType, label: "Analytics", icon: BarChart3 },
      ],
    },
    {
      label: "SYSTEM",
      items: [
        { id: "settings" as TabType, label: "Settings", icon: Settings },
      ],
    },
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileNavOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/40 dark:bg-black/60 z-40 backdrop-blur-xs transition-opacity"
          onClick={onMobileNavClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`
          fixed md:relative z-50 top-0 left-0 h-full w-[240px] shrink-0
          bg-[var(--dash-sidebar-bg)] backdrop-blur-xl
          border-r border-[var(--dash-divider)]
          flex flex-col justify-between p-5
          transition-transform duration-300 ease-out
          ${mobileNavOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
        `}
        role="navigation"
        aria-label="Dashboard sidebar navigation"
      >
        {/* Scrollable Navigation Area */}
        <div className="min-h-0 flex-1 overflow-y-auto pr-1 flex flex-col gap-6">
          {/* Header / Logo */}
          <div className="flex items-center justify-between shrink-0">
            <Link
              href="/"
              className="flex items-center gap-2 hover:opacity-85 transition-opacity"
              aria-label="SOCIQ Home"
            >
              <SociqLogo variant="full" size="sm" />
            </Link>
            <button
              type="button"
              onClick={onMobileNavClose}
              className="md:hidden p-1 text-[var(--dash-text-tertiary)] hover:text-[var(--dash-text-primary)]"
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Nav Groups */}
          <nav className="flex flex-col gap-6 pb-2">
            {navGroups.map((group) => (
              <div key={group.label} className="flex flex-col gap-1">
                <span className="text-[10px] font-[var(--font-geist-mono),monospace] font-bold tracking-[0.15em] text-[var(--dash-text-tertiary)] uppercase px-2.5 mb-1">
                  {group.label}
                </span>

                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onTabChange(item.id);
                        onMobileNavClose();
                      }}
                      className={`group relative w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] font-medium transition-all duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 ${
                        isActive
                          ? "bg-[var(--accent)]/[0.08] dark:bg-[var(--accent)]/[0.12] text-[var(--dash-text-primary)] font-semibold"
                          : "text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                      }`}
                      aria-current={isActive ? "page" : undefined}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full bg-[var(--accent)]" />
                      )}
                      <Icon
                        className={`w-4 h-4 transition-colors ${
                          isActive
                            ? "text-[var(--accent)]"
                            : "text-[var(--dash-text-tertiary)] group-hover:text-[var(--dash-text-secondary)]"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>

                      {item.id === "settings" && Number(needsAttentionCount) > 0 && (
                        <span className="ml-auto w-4 h-4 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                          {needsAttentionCount}
                        </span>
                      )}

                      {item.id === "calendar" && Number(scheduledCount) > 0 && (
                        <span className="ml-auto px-1.5 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-[10px] font-[var(--font-geist-mono),monospace] font-bold shrink-0">
                          {scheduledCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Sidebar Bottom Controls (Pinned to bottom, cannot overlap) */}
        <div className="shrink-0 flex flex-col gap-3 pt-3 mt-2 border-t border-[var(--dash-divider)] bg-[var(--dash-sidebar-bg)]">
          {/* Mode Indicator (Informative status) */}
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--dash-divider)]">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  mode === "autonomous"
                    ? "bg-emerald-500 animate-pulse"
                    : "bg-amber-500"
                }`}
              />
              <span className="text-[11px] font-medium text-[var(--dash-text-primary)] truncate">
                {mode === "autonomous" ? "Autonomous" : "Manual"}
              </span>
            </div>
            <span className="text-[9px] font-[var(--font-geist-mono),monospace] uppercase tracking-wider text-[var(--dash-text-tertiary)] font-bold shrink-0 ml-1">
              {mode === "autonomous" ? "ACTIVE" : "STANDBY"}
            </span>
          </div>

          {/* User Account / Workspace */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[var(--accent)] to-[#818cf8] text-white flex items-center justify-center font-bold text-[11px] shrink-0">
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[12px] font-semibold text-[var(--dash-text-primary)] truncate" title={userName}>
                  {userName}
                </span>
                <span className="text-[10px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] truncate">
                  Personal
                </span>
              </div>
            </div>

            <a
              href="/auth/signout"
              className="text-[var(--dash-text-tertiary)] hover:text-rose-500 transition-colors p-1.5 shrink-0 ml-1 rounded-md hover:bg-black/[0.03] dark:hover:bg-white/[0.05]"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Footer Utility icons */}
          <div className="flex items-center justify-between px-1 pt-0.5 text-[11px] text-[var(--dash-text-tertiary)]">
            <Link
              href="/"
              className="hover:text-[var(--dash-text-primary)] flex items-center gap-1.5 transition-colors py-1"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Home</span>
            </Link>
            <div className="shrink-0">
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
