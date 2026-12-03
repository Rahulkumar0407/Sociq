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
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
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
  onCollapsedChange?: (collapsed: boolean) => void;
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

const workspaceNav: Array<{ id: TabType; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }> = [
  { id: "overview", label: "Home", icon: LayoutGrid },
  { id: "discover", label: "Ideas", icon: Sparkles },
  { id: "create", label: "Create", icon: PenLine },
  { id: "content", label: "Content", icon: Library },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
];

const accountNav: Array<{ id: TabType; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }> = [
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

// Syncs external mobileNavOpen with shadcn's internal mobile state.
function MobileSync({ mobileNavOpen, onMobileNavClose }: { mobileNavOpen: boolean; onMobileNavClose: () => void }) {
  const { openMobile, setOpenMobile } = useSidebar();
  useEffect(() => {
    if (mobileNavOpen && !openMobile) setOpenMobile(true);
    if (!mobileNavOpen && openMobile) setOpenMobile(false);
  }, [mobileNavOpen, openMobile, setOpenMobile]);
  useEffect(() => {
    if (!openMobile && mobileNavOpen) onMobileNavClose();
  }, [openMobile, mobileNavOpen, onMobileNavClose]);
  return null;
}

function SidebarBody(props: DashboardSidebarProps) {
  const {
    activeTab,
    onTabChange,
    mode,
    onModeChange,
    userName,
    onMobileNavClose,
    needsAttentionCount = 0,
    scheduledCount = 0,
    collapsed,
    enginePhase,
    engineMessage,
    isRunning,
    onRunEngine,
    lastRunAt,
    nextScheduledRun,
    lastEngineError,
    operationalStatus,
  } = props;

  const { isMobile } = useSidebar();
  const isCollapsed = collapsed && !isMobile;

  const navigate = (tab: TabType) => {
    onTabChange(tab);
    onMobileNavClose();
  };

  const renderNavItem = (item: { id: TabType; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }) => {
    const isActive = activeTab === item.id;
    const Icon = item.icon;
    const showCount =
      (item.id === "overview" && (needsAttentionCount ?? 0) > 0) ||
      (item.id === "calendar" && (scheduledCount ?? 0) > 0);
    const count = item.id === "overview" ? needsAttentionCount : scheduledCount;

    return (
      <SidebarMenuItem key={item.id}>
        <SidebarMenuButton
          isActive={isActive}
          tooltip={item.label}
          onClick={() => navigate(item.id)}
          data-tour={`tour-${item.id}`}
          className="dash-nav-item"
        >
          <Icon className="h-[17px] w-[17px]" strokeWidth={1.6} />
          <span className="truncate">{item.label}</span>
          {showCount && (
            <span className="ml-auto rounded-full bg-[var(--dash-accent-strong)] px-1.5 text-[10px] font-semibold text-white">
              {count}
            </span>
          )}
        </SidebarMenuButton>
      </SidebarMenuItem>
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

  return (
    <>
      <MobileSync mobileNavOpen={props.mobileNavOpen} onMobileNavClose={props.onMobileNavClose} />
      <Sidebar collapsible="icon" className="dash-rail border-r border-[var(--dash-frame-line)] bg-[var(--dash-frame)]">
        <SidebarHeader className="gap-2 pt-4 pb-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/60"
            aria-label="SOCIQ home"
          >
            <img src="/icon.svg" alt="" className="h-[25px] w-[25px]" />
            {!isCollapsed && (
              <span className="dash-rail-brand text-[20px] leading-none text-[var(--dash-text-primary)]">SOCIQ</span>
            )}
          </Link>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            {!isCollapsed && <SidebarGroupLabel className="dash-rail-label">Workspace</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>{workspaceNav.map(renderNavItem)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <div className="my-2 h-px bg-[var(--dash-divider)]" />

          <SidebarGroup>
            {!isCollapsed && <SidebarGroupLabel className="dash-rail-label">Account</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>{accountNav.map(renderNavItem)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="gap-2 px-3 pb-3">
          <button
            type="button"
            onClick={() => navigate("create")}
            data-tour="tour-newpost"
            className="dash-btn dash-btn-primary min-h-10 w-full"
            title={isCollapsed ? "New post" : undefined}
            aria-label={isCollapsed ? "New post" : undefined}
          >
            <PenLine className="h-3.5 w-3.5" />
            {!isCollapsed && <span>New post</span>}
          </button>

          {!isCollapsed && (
            <div className="dash-rail-panel flex items-center justify-between gap-2 p-2 px-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="dash-status-dot shrink-0" style={{ background: statusColor }} aria-hidden="true" />
                <span className="truncate text-[12px] font-medium text-[var(--dash-text-secondary)]">{statusLabel}</span>
              </div>
              <button type="button" onClick={onRunEngine} className="dash-icon-btn" aria-label="Run engine" disabled={isRunning}>
                {isRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              </button>
            </div>
          )}
        </SidebarFooter>
      </Sidebar>
    </>
  );
}

export default function DashboardSidebar(props: DashboardSidebarProps) {
  const { collapsed, onCollapsedChange, mobileNavOpen, onMobileNavClose } = props;
  return (
    <SidebarProvider
      open={!collapsed}
      onOpenChange={(open) => onCollapsedChange?.(!open)}
      defaultOpen={!collapsed}
    >
      <MobileSync mobileNavOpen={mobileNavOpen} onMobileNavClose={onMobileNavClose} />
      <SidebarBody {...props} />
    </SidebarProvider>
  );
}
