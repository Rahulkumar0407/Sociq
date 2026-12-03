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
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarSeparator,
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

export default function DashboardSidebar(props: DashboardSidebarProps) {
  const {
    activeTab,
    onTabChange,
    userName,
    mobileNavOpen,
    onMobileNavClose,
    needsAttentionCount = 0,
    scheduledCount = 0,
    collapsed,
    enginePhase,
    engineMessage,
    isRunning,
    onRunEngine,
    lastEngineError,
    operationalStatus,
    mode,
  } = props;

  const asideRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const isCollapsed = collapsed;

  useEffect(() => {
    if (!mobileNavOpen) return;
    const aside = asideRef.current;
    const trigger = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onMobileNavClose();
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

  const phaseLabel: Record<EnginePhase, string> = {
    idle: "Ready", queued: "Queued", running: "Working…", discovering: "Finding ideas…",
    evaluating: "Scoring ideas…", researching: "Researching…", creating: "Writing…",
    saving: "Saving…", complete: "Up to date", error: "Last check failed",
  };

  const statusTitle = isRunning ? "Working…" : lastEngineError ? "Last check failed" : operationalStatus === "scheduler_unavailable" ? "Scheduler issue" : mode === "autonomous" && operationalStatus !== "disabled" ? "Autonomous" : "Manual";
  const statusLabel = isRunning ? (engineMessage || "Working…") : lastEngineError ? "Last check failed" : operationalStatus === "scheduler_unavailable" ? "Scheduler unavailable" : operationalStatus === "needs_attention" ? "Needs attention" : operationalStatus === "delayed" ? "Delayed" : operationalStatus === "disabled" ? "On standby" : operationalStatus === "running" ? "Running" : mode === "autonomous" ? "Watching for ideas" : "On standby";

  const statusColor = isRunning ? "var(--sidebar-primary)"
    : lastEngineError || operationalStatus === "scheduler_unavailable" ? "var(--destructive)"
    : operationalStatus === "needs_attention" || operationalStatus === "delayed" ? "var(--chart-4, #d97706)"
    : operationalStatus === "running" ? "var(--sidebar-primary)"
    : operationalStatus === "disabled" ? "var(--sidebar-foreground)"
    : mode === "autonomous" ? "var(--chart-2, #16a34a)" : "var(--sidebar-foreground)";

  return (
    <>
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] transition-opacity lg:hidden" onClick={onMobileNavClose} aria-hidden="true" />
      )}

      <Sidebar
        ref={asideRef as any}
        collapsible="icon"
        style={{ "--sidebar-width": "236px", "--sidebar-width-icon": "72px" } as React.CSSProperties}
        className={mobileNavOpen ? "translate-x-0" : ""}
        aria-label="Workspace navigation"
      >
        <SidebarHeader>
          <Link href="/" className="flex items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring" aria-label="SOCIQ home">
            <img src="/icon.svg" alt="" className="h-[25px] w-[25px]" />
            {!isCollapsed && <span className="text-[20px] font-extrabold leading-none tracking-[-0.045em]">SOCIQ</span>}
          </Link>
          <button ref={closeButtonRef} type="button" onClick={onMobileNavClose} className="lg:hidden" aria-label="Close navigation menu">
            <X className="h-4 w-4" />
          </button>
        </SidebarHeader>

        <div className="px-2 pb-2">
          <button type="button" onClick={() => navigate("create")} data-tour="tour-newpost" className="flex w-full items-center justify-center gap-2 rounded-md bg-sidebar-primary px-3 py-2 text-sm font-medium text-sidebar-primary-foreground hover:opacity-90" aria-label={isCollapsed ? "New post" : undefined}>
            <PenLine className="h-4 w-4" />
            {!isCollapsed && <span>New post</span>}
          </button>
        </div>

        <SidebarContent>
          <SidebarGroup>
            {!isCollapsed && <SidebarGroupLabel>Workspace</SidebarGroupLabel>}
            <SidebarMenu>
              {workspaceNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const count = item.id === "overview" ? needsAttentionCount : item.id === "calendar" ? scheduledCount : 0;
                const showCount = count > 0;
                return (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton isActive={isActive} tooltip={item.label} onClick={() => navigate(item.id)} data-tour={`tour-${item.id}`}>
                      <Icon className="h-[17px] w-[17px]" strokeWidth={1.6} />
                      <span>{item.label}</span>
                      {showCount && <SidebarMenuBadge>{count}</SidebarMenuBadge>}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>

          <SidebarSeparator />

          <SidebarGroup>
            {!isCollapsed && <SidebarGroupLabel>Account</SidebarGroupLabel>}
            <SidebarMenu>
              {accountNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton isActive={isActive} tooltip={item.label} onClick={() => navigate(item.id)} data-tour={`tour-${item.id}`}>
                      <Icon className="h-[17px] w-[17px]" strokeWidth={1.6} />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          {!isCollapsed && (
            <div className="flex items-center justify-between gap-2 rounded-md bg-sidebar-accent p-2 text-sidebar-accent-foreground">
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusColor }} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-medium leading-tight">{statusTitle}</p>
                  <p className="truncate text-[10px] opacity-70" title={statusLabel}>{statusLabel}</p>
                </div>
              </div>
              <button type="button" onClick={onRunEngine} disabled={isRunning} className="rounded p-1 hover:bg-sidebar-accent/80" aria-label={isRunning ? "Engine running" : "Run engine check"}>
                {isRunning ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
              </button>
            </div>
          )}

          <div className="flex items-center gap-2.5 border-t border-sidebar-border py-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sidebar-accent text-xs font-semibold">
              {userName.charAt(0).toUpperCase()}
            </span>
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold" title={userName}>{userName}</p>
                <p className="truncate text-[10px] opacity-70">Personal workspace</p>
              </div>
            )}
            <a href="/auth/signout" className="rounded p-1 hover:bg-sidebar-accent" title="Sign out" aria-label="Sign out">
              <LogOut className="h-3.5 w-3.5" />
            </a>
          </div>

          {!isCollapsed && (
            <Link href="/" className="inline-flex items-center gap-1 px-1 text-[10.5px] opacity-70 transition-opacity hover:opacity-100">
              sociq.ai
              <ArrowUpRight className="h-2.5 w-2.5" />
            </Link>
          )}
        </SidebarFooter>
      </Sidebar>
    </>
  );
}
