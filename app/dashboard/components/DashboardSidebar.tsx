"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  LayoutGrid,
  Library,
  Loader2,
  LogOut,
  PenLine,
  Play,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import type { EnginePhase, WorkspaceMode } from "@/lib/dashboard/service";
import type { AutomationOperationalStatus } from "@/lib/types";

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
  collapsed: boolean;
  onOpenAccountsModal?: () => void;
  onOpenOnboarding?: () => void;
  enginePhase: EnginePhase;
  engineMessage: string;
  isRunning: boolean;
  onRunEngine: () => void;
  lastRunAt?: string | Date | null;
  nextScheduledRun?: string | Date | null;
  lastEngineError?: string | null;
  operationalStatus?: AutomationOperationalStatus;
}

const workspaceNav: Array<{
  id: TabType;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { id: "overview", label: "Home", icon: LayoutGrid },
  { id: "discover", label: "Ideas", icon: Sparkles },
  { id: "create", label: "Create", icon: PenLine },
  { id: "content", label: "Content", icon: Library },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
];

const accountNav: Array<{
  id: TabType;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { id: "settings", label: "Settings", icon: Settings },
];

function relativeTime(value?: string | Date | null) {
  if (!value) return "Not yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not yet";
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function untilTime(value?: string | Date | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const minutes = Math.max(0, Math.round((date.getTime() - Date.now()) / 60000));
  if (minutes < 60) return `${minutes}m`;
  return `${Math.round(minutes / 60)}h`;
}

export default function DashboardSidebar({
  activeTab,
  onTabChange,
  mode,
  onModeChange,
  userName,
  mobileNavOpen,
  onMobileNavClose,
  needsAttentionCount = 0,
  scheduledCount = 0,
  collapsed,
  onOpenAccountsModal,
  onOpenOnboarding,
  enginePhase,
  engineMessage,
  isRunning,
  onRunEngine,
  lastRunAt,
  nextScheduledRun,
  lastEngineError,
  operationalStatus,
}: DashboardSidebarProps) {
  const asideRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const isCollapsed = collapsed;

  useEffect(() => {
    if (!mobileNavOpen) return;
    const aside = asideRef.current;
    const trigger = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const getFocusable = () =>
      aside
        ? Array.from(
            aside.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((element) => element.offsetParent !== null)
        : [];

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onMobileNavClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      trigger?.focus?.();
    };
  }, [mobileNavOpen, onMobileNavClose]);

  const navigate = (tab: TabType) => {
    onTabChange(tab);
    onMobileNavClose();
  };

  const renderNavItem = (item: {
    id: TabType;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }) => {
    const isActive = activeTab === item.id;
    const showAttention = item.id === "overview" && needsAttentionCount > 0;
    const showScheduled = item.id === "calendar" && scheduledCount > 0;
    const Icon = item.icon;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => navigate(item.id)}
        className="dash-nav-item"
        data-tour={`tour-${item.id}`}
        aria-current={isActive ? "page" : undefined}
        title={isCollapsed ? item.label : undefined}
      >
        <span className="dash-nav-icon">
          <Icon className="h-[17px] w-[17px]" strokeWidth={1.6} />
        </span>
        {!isCollapsed && <span className="truncate">{item.label}</span>}
        {showAttention && (
          <span className="ml-auto flex items-center gap-1.5">
            <span className="sr-only">{needsAttentionCount} items need attention</span>
            <span
              className="dash-status-dot bg-[var(--dash-accent-strong)]"
              aria-hidden="true"
            />
          </span>
        )}
        {showScheduled && !showAttention && (
          <span className="ml-auto flex items-center gap-1.5">
            <span className="sr-only">{scheduledCount} scheduled posts</span>
            <span
              className="dash-status-dot bg-[var(--dash-accent-strong)]"
              aria-hidden="true"
            />
          </span>
        )}
      </button>
    );
  };

  const phaseLabel: Record<EnginePhase, string> = {
    idle: "Ready",
    queued: "Queued",
    running: "Working…",
    discovering: "Finding ideas…",
    evaluating: "Scoring ideas…",
    researching: "Researching…",
    creating: "Writing…",
    saving: "Saving…",
    complete: "Up to date",
    error: "Last check failed",
  };

  const statusLabel = isRunning
    ? engineMessage || phaseLabel[enginePhase]
    : lastEngineError
      ? "Last check failed"
      : operationalStatus === "scheduler_unavailable"
        ? "Scheduler unavailable"
        : operationalStatus === "needs_attention"
          ? "Needs attention"
          : operationalStatus === "delayed"
            ? "Delayed"
            : operationalStatus === "disabled"
              ? "On standby"
              : operationalStatus === "running"
                ? "Running"
                : mode === "autonomous"
                  ? "Watching for ideas"
                  : "On standby";

  const statusColor = isRunning
    ? "var(--dash-accent-strong)"
    : lastEngineError || operationalStatus === "scheduler_unavailable"
      ? "var(--dash-danger)"
      : operationalStatus === "needs_attention" || operationalStatus === "delayed"
        ? "var(--dash-warning)"
        : operationalStatus === "running"
          ? "var(--dash-accent-strong)"
          : operationalStatus === "disabled"
            ? "var(--dash-text-tertiary)"
            : mode === "autonomous"
              ? "var(--dash-success)"
              : "var(--dash-text-tertiary)";

  const statusTitle = isRunning
    ? "Working…"
    : operationalStatus === "scheduler_unavailable"
      ? "Scheduler issue"
      : operationalStatus === "needs_attention"
        ? "Needs attention"
        : operationalStatus === "delayed"
          ? "Delayed"
          : mode === "autonomous" && operationalStatus !== "disabled"
            ? "Autonomous"
            : "Manual";

  return (
    <>
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px] transition-opacity lg:hidden"
          onClick={onMobileNavClose}
          aria-hidden="true"
        />
      )}

      <aside
        id="dash-navigation"
        ref={asideRef}
        className={`dash-rail fixed top-0 left-0 z-50 flex h-[100dvh] w-[292px] shrink-0 flex-col border-r border-[var(--dash-frame-line)] bg-[var(--dash-frame)] transition-[width] duration-200 ease-out lg:relative lg:h-full lg:border-r-0
          lg:bg-transparent
          ${mobileNavOpen ? "translate-x-0 visible" : "-translate-x-full invisible lg:visible lg:translate-x-0"}
          ${isCollapsed ? "lg:w-[var(--dash-sidebar-w-collapsed)]" : "lg:w-[var(--dash-sidebar-w)]"}`}
        aria-label="Workspace navigation"
      >
        {/* Brand */}
        <div
          className={`flex shrink-0 items-center justify-between gap-2 pt-4 pb-3 ${
            isCollapsed ? "lg:justify-center lg:px-0 px-5" : "px-5"
          }`}
        >
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/60"
            aria-label="SOCIQ home"
          >
            <img src="/icon.svg" alt="" className="h-[25px] w-[25px]" />
            {!isCollapsed && (
              <span className="dash-rail-brand text-[20px] leading-none text-[var(--dash-text-primary)]">
                SOCIQ
              </span>
            )}
          </Link>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onMobileNavClose}
            className="dash-icon-btn -mr-1 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New post */}
        <div className={`shrink-0 pb-3 ${isCollapsed ? "lg:px-3 px-5" : "px-3"}`}>
          <button
            type="button"
            data-tour="tour-newpost"
            onClick={() => navigate("create")}
            className={`dash-btn dash-btn-primary min-h-10 w-full ${
              isCollapsed ? "lg:h-10 lg:px-0" : ""
            }`}
            title={isCollapsed ? "New post" : undefined}
            aria-label={isCollapsed ? "New post" : undefined}
          >
            <PenLine className="h-3.5 w-3.5" />
            {!isCollapsed && <span>New post</span>}
          </button>
        </div>

        {/* Navigation */}
        <nav
          className={`min-h-0 flex-1 overflow-y-auto dash-scroll pb-3 ${
            isCollapsed ? "lg:px-3 px-3" : "px-3"
          }`}
          aria-label="Workspace"
        >
          {!isCollapsed && <p className="dash-rail-label px-3 pb-1.5 pt-2">Workspace</p>}
          <div className="flex flex-col gap-0.5">{workspaceNav.map(renderNavItem)}</div>

          <div className="my-2 h-px bg-[var(--dash-divider)]" />

          {!isCollapsed && <p className="dash-rail-label px-3 pb-1.5 pt-1.5">Account</p>}
          <div className="flex flex-col gap-0.5">{accountNav.map(renderNavItem)}</div>
        </nav>

        {/* Compact automation state indicator */}
        {!isCollapsed && (
          <div className="shrink-0 px-3 pb-3">
            <div className="dash-rail-panel flex items-center justify-between gap-2 p-2 px-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="dash-status-dot shrink-0"
                  style={{ background: statusColor }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-medium leading-tight text-[var(--dash-text-primary)]">
                    {statusTitle}
                  </p>
                  <p className="truncate text-[10px] text-[var(--dash-text-tertiary)]" title={statusLabel}>
                    {statusLabel}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onRunEngine}
                disabled={isRunning}
                className="dash-icon-btn h-7 w-7 shrink-0 text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
                aria-label={isRunning ? "Engine running" : "Run engine check"}
                title="Run engine check"
              >
                {isRunning ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
              </button>
            </div>
          </div>
        )}

        {isCollapsed && (
          <div className="hidden shrink-0 flex-col items-center gap-1.5 pb-3 lg:flex">
            <span
              className="dash-status-dot h-2 w-2"
              style={{ background: statusColor }}
              title={statusLabel}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={onRunEngine}
              disabled={isRunning}
              className="dash-icon-btn h-8 w-8"
              aria-label={isRunning ? "Engine running" : "Run engine now"}
              title="Run engine now"
            >
              {isRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        )}

        {/* User */}
        <div
          className={`shrink-0 border-t border-[var(--dash-divider)] py-2.5 ${
            isCollapsed ? "lg:px-0 px-4" : "px-4"
          }`}
        >
          <div className={`flex items-center gap-2.5 ${isCollapsed ? "lg:justify-center" : ""}`}>
            <span className="dash-avatar" aria-hidden="true">
              {userName.charAt(0).toUpperCase()}
            </span>
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-[12px] font-semibold text-[var(--dash-text-primary)]"
                  title={userName}
                >
                  {userName}
                </p>
                <p className="truncate text-[10px] text-[var(--dash-text-tertiary)]">
                  Personal workspace
                </p>
              </div>
            )}
            <a
              href="/auth/signout"
              className="dash-icon-btn shrink-0"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </a>
          </div>

          {!isCollapsed && (
            <Link
              href="/"
              className="mt-2 inline-flex items-center gap-1 px-1 text-[10.5px] font-medium text-[var(--dash-text-tertiary)] transition-colors hover:text-[var(--dash-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/40"
            >
              sociq.ai
              <ArrowUpRight className="h-2.5 w-2.5" />
            </Link>
          )}
        </div>
      </aside>
    </>
  );
}
