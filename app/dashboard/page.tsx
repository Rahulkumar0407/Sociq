"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Sparkles,
  Compass,
  FileText,
  Calendar as CalendarIcon,
  BarChart3,
  Settings,
  ArrowRight,
  LogOut,
  Home,
  Menu,
  X,
  Zap,
  Copy,
  Check,
} from "lucide-react";
import type { FeedPost, StatusView, TopicView } from "@/app/types";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";
import SociqLogo from "@/app/components/ui/SociqLogo";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import {
  type WorkspaceMode,
  type PipelineFilter,
  getDashboardOverview,
  getWorkspaceMode,
  setWorkspaceMode as persistMode,
  runAutonomousEngine,
  generateContent,
  filterPipeline,
  getTimeGreeting,
  formatRelativeTime,
  formatTimeUntil,
} from "@/lib/dashboard/service";

// ─────────────────────────────────────────────────────────────
// Tab Type
// ─────────────────────────────────────────────────────────────

type TabType =
  | "overview"
  | "create"
  | "discover"
  | "content"
  | "calendar"
  | "analytics"
  | "settings";

// ─────────────────────────────────────────────────────────────
// Fade-In Wrapper (CSS-only, no Framer dependency)
// ─────────────────────────────────────────────────────────────

function FadeIn({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <div
      className={`motion-safe:animate-[fadeInUp_0.5s_ease-out_both] ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main Dashboard
// ─────────────────────────────────────────────────────────────

export default function DashboardPage() {
  // ─── State ─────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [status, setStatus] = useState<StatusView | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [topics, setTopics] = useState<TopicView[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [userName, setUserName] = useState("User");
  const [userEmail, setUserEmail] = useState("");
  const [mode, setMode] = useState<WorkspaceMode>("autonomous");
  const [pipelineFilter, setPipelineFilter] = useState<PipelineFilter>("all");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Loading & Error
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Studio State
  const [studioPrompt, setStudioPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedOutput, setGeneratedOutput] = useState<{
    canonicalIdea?: string;
    linkedin?: string;
    x?: string;
    instagram?: string;
  } | null>(null);
  const [copiedVariant, setCopiedVariant] = useState<string | null>(null);

  // Refs
  const mainRef = useRef<HTMLElement>(null);

  // ─── Init: Auth + Mode ────────────────────────────────────
  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        const name =
          data.user.user_metadata?.full_name ||
          data.user.user_metadata?.name ||
          data.user.email?.split("@")[0] ||
          "User";
        setUserName(name as string);
        if (data.user.email) setUserEmail(data.user.email);
      }
    });
    setMode(getWorkspaceMode());
  }, []);

  // ─── Data Fetching ────────────────────────────────────────
  const refresh = useCallback(async () => {
    try {
      setLoadError(null);
      const overview = await getDashboardOverview();
      if (overview.status) setStatus(overview.status);
      setPosts(overview.posts);
      setTopics(overview.topics);
      setLastSync(new Date());
    } catch {
      setLoadError("We couldn't load your workspace data.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, [refresh]);

  // ─── Mode Toggle ──────────────────────────────────────────
  const handleModeToggle = useCallback((newMode: WorkspaceMode) => {
    setMode(newMode);
    persistMode(newMode);
  }, []);

  // ─── Run Engine ───────────────────────────────────────────
  const handleRunEngine = useCallback(async () => {
    setIsRunning(true);
    await runAutonomousEngine();
    await refresh();
    setIsRunning(false);
  }, [refresh]);

  // ─── Studio Generate ─────────────────────────────────────
  const handleGenerate = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!studioPrompt.trim()) return;
      setIsGenerating(true);
      setGeneratedOutput(null);

      const result = await generateContent(studioPrompt);

      if (result.success && result.data) {
        const v = result.data.variants ?? {};
        setGeneratedOutput({
          canonicalIdea:
            result.data.canonical?.idea || studioPrompt,
          linkedin:
            v.linkedin?.text ||
            "Optimized long-form thought leadership variant.",
          x: v.x?.text || "Concise punchy insight with maximum reach.",
          instagram:
            v.instagram?.text || "Visual carousel slide breakdown.",
        });
      } else {
        // Fallback demo
        setGeneratedOutput({
          canonicalIdea: studioPrompt,
          linkedin: `The future of software is moving toward autonomous orchestration.\n\n1. Context over fine-tuning\n2. Real-time deterministic loops\n3. Tool-use reliability\n\nHow is your team adapting?`,
          x: `AI agents are not just assistants—they are becoming production systems. 3 things to watch:\n- Context windows\n- Subagent delegation\n- Verified execution`,
          instagram: `SLIDE 1: Why AI Agents Matter\nSLIDE 2: From Chatbots to Autopilot\nSLIDE 3: The Omnichannel Content Pipeline`,
        });
      }
      setIsGenerating(false);
    },
    [studioPrompt],
  );

  // ─── Copy to Clipboard ───────────────────────────────────
  const copyToClipboard = useCallback(
    async (text: string, variant: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedVariant(variant);
        setTimeout(() => setCopiedVariant(null), 2000);
      } catch {
        // Fallback
        setCopiedVariant(null);
      }
    },
    [],
  );

  // ─── Calculated Metrics ───────────────────────────────────
  const discoveredCount =
    status?.metrics?.topicsDiscovered ??
    (topics.length > 0 ? topics.length : 0);
  const draftsCount = status?.metrics?.topicsQueued ?? 0;
  const scheduledCount = status?.metrics?.duplicatesAvoided ?? 0;
  const publishedCount =
    status?.metrics?.postsPublished ??
    (posts.length > 0 ? posts.length : 0);

  const filteredPosts = filterPipeline(posts, pipelineFilter);

  // ─── Nav Items ────────────────────────────────────────────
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

  const handleNavClick = useCallback(
    (tab: TabType) => {
      setActiveTab(tab);
      setMobileNavOpen(false);
      if (mainRef.current) mainRef.current.scrollTop = 0;
    },
    [],
  );

  // ─────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen h-screen bg-[#FAFAFC] dark:bg-[#080A0F] text-[#101114] dark:text-[#F8FAFC] flex flex-col md:flex-row transition-colors duration-300 font-sans antialiased selection:bg-[#5B5BF7] selection:text-white overflow-hidden">
      {/* ═══════════════════════════════════════════════════════ */}
      {/* SIDEBAR                                                 */}
      {/* ═══════════════════════════════════════════════════════ */}

      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between px-5 py-4 border-b border-slate-200/80 dark:border-white/[0.06] bg-[#FAFAFC] dark:bg-[#080A0F] z-40">
        <Link href="/" className="hover:opacity-85 transition-opacity">
          <SociqLogo variant="full" size="sm" />
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            className="p-2 text-[#667085] hover:text-[#101114] dark:hover:text-white transition-colors"
            aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"}
          >
            {mobileNavOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Nav Overlay */}
      {mobileNavOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/20 dark:bg-black/50 z-30"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed md:relative z-40 top-0 left-0 h-full w-60 shrink-0
          bg-[#FAFAFC] dark:bg-[#080A0F]
          border-r border-slate-200/80 dark:border-white/[0.06]
          flex flex-col justify-between p-5 md:p-6
          transition-transform duration-300 ease-out
          ${mobileNavOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
        `}
        role="navigation"
        aria-label="Dashboard navigation"
      >
        <div className="flex flex-col gap-5">
          {/* Logo */}
          <Link
            href="/"
            className="flex items-center gap-2.5 hover:opacity-85 transition-opacity mb-2"
          >
            <SociqLogo variant="full" size="sm" />
          </Link>

          {/* Nav Groups */}
          <nav className="flex flex-col gap-5">
            {navGroups.map((group) => (
              <div key={group.label} className="flex flex-col gap-1">
                <span className="text-[10px] font-mono font-bold tracking-[0.2em] text-slate-400 dark:text-slate-500 uppercase px-3 mb-1">
                  {group.label}
                </span>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`group relative w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50 ${
                        isActive
                          ? "bg-[#5B5BF7]/[0.06] dark:bg-[#5B5BF7]/[0.10] text-[#101114] dark:text-white"
                          : "text-[#667085] dark:text-[#98A2B3] hover:text-[#101114] dark:hover:text-white hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                      }`}
                      aria-current={isActive ? "page" : undefined}
                    >
                      {isActive && (
                        <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#5B5BF7]" />
                      )}
                      <Icon
                        className={`w-[15px] h-[15px] transition-colors ${
                          isActive
                            ? "text-[#5B5BF7] dark:text-[#818cf8]"
                            : "text-[#98A2B3] dark:text-[#667085] group-hover:text-[#667085] dark:group-hover:text-[#98A2B3]"
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Sidebar Bottom */}
        <div className="flex flex-col gap-4 pt-4 border-t border-slate-200/60 dark:border-white/[0.06]">
          {/* Mode Toggle */}
          <div className="flex flex-col gap-2 px-1">
            <span className="text-[10px] font-mono font-bold tracking-[0.15em] text-slate-400 dark:text-slate-500 uppercase">
              ENGINE MODE
            </span>
            <div className="flex rounded-lg bg-slate-100 dark:bg-white/[0.04] p-0.5">
              <button
                type="button"
                onClick={() => handleModeToggle("autonomous")}
                className={`flex-1 text-[11px] font-semibold px-3 py-1.5 rounded-md transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50 ${
                  mode === "autonomous"
                    ? "bg-white dark:bg-white/[0.10] text-[#101114] dark:text-white shadow-sm"
                    : "text-[#98A2B3] dark:text-slate-500 hover:text-[#667085] dark:hover:text-slate-400"
                }`}
                aria-pressed={mode === "autonomous"}
                aria-label="Set engine to autonomous mode"
              >
                AUTO
              </button>
              <button
                type="button"
                onClick={() => handleModeToggle("manual")}
                className={`flex-1 text-[11px] font-semibold px-3 py-1.5 rounded-md transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50 ${
                  mode === "manual"
                    ? "bg-white dark:bg-white/[0.10] text-[#101114] dark:text-white shadow-sm"
                    : "text-[#98A2B3] dark:text-slate-500 hover:text-[#667085] dark:hover:text-slate-400"
                }`}
                aria-pressed={mode === "manual"}
                aria-label="Set engine to manual mode"
              >
                MANUAL
              </button>
            </div>
          </div>

          {/* User */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5 truncate">
              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#5B5BF7] to-[#818cf8] text-white flex items-center justify-center font-bold text-[11px] shrink-0">
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="flex flex-col truncate">
                <span className="text-xs font-semibold text-[#101114] dark:text-white truncate">
                  {userName}
                </span>
                <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 truncate">
                  Personal Workspace
                </span>
              </div>
            </div>
            <a
              href="/auth/signout"
              className="text-[#98A2B3] dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors p-1"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Footer Utils */}
          <div className="hidden md:flex items-center justify-between px-1 text-[10px] font-mono text-slate-400 dark:text-slate-500">
            <Link
              href="/"
              className="hover:text-[#101114] dark:hover:text-white flex items-center gap-1 transition-colors"
            >
              <Home className="w-3 h-3" />
              <span>Home</span>
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* MAIN WORKSPACE                                          */}
      {/* ═══════════════════════════════════════════════════════ */}
      <main
        ref={mainRef}
        className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden"
      >
        <div className="w-full max-w-[1120px] mx-auto px-6 sm:px-10 lg:px-14 py-8 md:py-10 flex flex-col gap-0">
          {/* ─── ERROR STATE ──────────────────────────────── */}
          {loadError && !isLoading && (
            <FadeIn className="mb-8">
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <h2 className="text-xl font-semibold text-[#101114] dark:text-white mb-2">
                  Something went wrong.
                </h2>
                <p className="text-sm text-[#667085] dark:text-[#98A2B3] mb-6 max-w-sm">
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsLoading(true);
                    refresh();
                  }}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#5B5BF7] hover:text-[#4d4df0] transition-colors"
                >
                  <span>Try again</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </FadeIn>
          )}

          {/* ─── LOADING STATE ────────────────────────────── */}
          {isLoading && !loadError && (
            <div className="flex flex-col items-center justify-center py-32 text-center motion-safe:animate-pulse">
              <p className="text-sm font-mono text-[#98A2B3] dark:text-slate-500">
                Loading your engine…
              </p>
            </div>
          )}

          {/* ─── LOADED CONTENT ───────────────────────────── */}
          {!isLoading && !loadError && (
            <>
              {/* ════════════════════════════════════════════ */}
              {/* HEADER                                        */}
              {/* ════════════════════════════════════════════ */}
              <FadeIn delay={0}>
                <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200/60 dark:border-white/[0.06] mb-10">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-mono font-bold tracking-[0.2em] text-[#5B5BF7] dark:text-[#818cf8] uppercase">
                      {activeTab === "overview" ? "DASHBOARD" : activeTab.toUpperCase()}
                    </span>
                    <h1 className="text-3xl sm:text-[2.75rem] font-semibold tracking-[-0.035em] leading-[1.1] text-[#101114] dark:text-white">
                      {getTimeGreeting()}, {userName.split(" ")[0]}.
                    </h1>
                    <p className="text-sm text-[#667085] dark:text-[#98A2B3] mt-0.5">
                      {mode === "autonomous"
                        ? "Your content engine is running quietly in the background."
                        : "SOCIQ is waiting for your direction."}
                    </p>
                  </div>

                  <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                    {/* Mode Indicator + Sync */}
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2 text-[11px] font-mono">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            mode === "autonomous"
                              ? "bg-emerald-500 motion-safe:animate-pulse"
                              : "bg-amber-500"
                          }`}
                        />
                        <span className={`font-bold uppercase tracking-wider ${
                          mode === "autonomous"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}>
                          {mode === "autonomous" ? "AUTONOMOUS" : "MANUAL"}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={handleRunEngine}
                        disabled={isRunning}
                        className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#101114] dark:bg-white text-white dark:text-[#101114] hover:bg-black dark:hover:bg-slate-100 text-xs font-semibold transition-all duration-150 active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50"
                        aria-label={isRunning ? "Engine is running" : "Run engine"}
                      >
                        <Zap className={`w-3.5 h-3.5 ${isRunning ? "motion-safe:animate-pulse" : ""}`} />
                        <span>{isRunning ? "Running…" : "Run Engine"}</span>
                      </button>
                    </div>

                    {/* Timestamp */}
                    <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                      Last run {formatRelativeTime(status?.lastRunAt)} · Next in{" "}
                      {formatTimeUntil(status?.nextScheduledRun)}
                    </span>
                  </div>
                </header>
              </FadeIn>

              {/* ════════════════════════════════════════════ */}
              {/* TAB: OVERVIEW                                 */}
              {/* ════════════════════════════════════════════ */}
              {activeTab === "overview" && (
                <div className="flex flex-col gap-14">
                  {/* Hero / Engine Section */}
                  <FadeIn delay={80}>
                    <section className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-8">
                      <div className="flex flex-col gap-3 max-w-xl">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              mode === "autonomous"
                                ? "bg-emerald-500 motion-safe:animate-pulse"
                                : "bg-amber-500"
                            }`}
                          />
                          <span className="text-[11px] font-mono font-bold uppercase tracking-[0.15em] text-emerald-600 dark:text-emerald-400">
                            {mode === "autonomous"
                              ? "AUTOPILOT · RUNNING"
                              : "MANUAL · STANDBY"}
                          </span>
                        </div>
                        <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#101114] dark:text-white leading-tight">
                          {mode === "autonomous"
                            ? "Your content engine is working."
                            : "Ready when you are."}
                        </h2>
                        <p className="text-sm text-[#667085] dark:text-[#98A2B3] leading-relaxed max-w-lg">
                          {mode === "autonomous"
                            ? "SOCIQ is discovering relevant conversations, selecting ideas and preparing content for your channels."
                            : "Start creating content manually or switch to autonomous mode to let SOCIQ work in the background."}
                        </p>
                      </div>

                      <div className="flex flex-col items-start sm:items-end gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleNavClick("create")}
                          className="group inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-[#101114] dark:bg-white text-white dark:text-[#101114] hover:bg-black dark:hover:bg-slate-100 text-sm font-semibold tracking-wide transition-all duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50"
                          aria-label="Navigate to Create"
                        >
                          <span>Create something</span>
                          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleNavClick("content")}
                          className="text-[13px] font-medium text-[#667085] dark:text-[#98A2B3] hover:text-[#101114] dark:hover:text-white transition-colors"
                          aria-label="View content library"
                        >
                          View activity →
                        </button>
                      </div>
                    </section>
                  </FadeIn>

                  {/* Editorial Metric Line */}
                  <FadeIn delay={160}>
                    <section
                      className="flex flex-wrap items-baseline gap-x-10 gap-y-6 py-6 border-y border-slate-200/60 dark:border-white/[0.06]"
                      aria-label="Key metrics"
                    >
                      {[
                        {
                          value: discoveredCount,
                          label: "discovered",
                          tab: "discover" as TabType,
                        },
                        {
                          value: draftsCount,
                          label: "drafts",
                          tab: "content" as TabType,
                        },
                        {
                          value: scheduledCount,
                          label: "scheduled",
                          tab: "calendar" as TabType,
                        },
                        {
                          value: publishedCount,
                          label: "published",
                          tab: "content" as TabType,
                        },
                      ].map((m) => (
                        <button
                          key={m.label}
                          type="button"
                          onClick={() => handleNavClick(m.tab)}
                          className="group flex items-baseline gap-2 hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50 rounded-md"
                          aria-label={`${m.value} ${m.label}, navigate to ${m.tab}`}
                        >
                          <span className="text-3xl sm:text-4xl font-bold text-[#101114] dark:text-white tracking-tight tabular-nums group-hover:text-[#5B5BF7] dark:group-hover:text-[#818cf8] transition-colors">
                            {m.value}
                          </span>
                          <span className="text-xs font-mono text-[#98A2B3] dark:text-slate-500 uppercase tracking-wider">
                            {m.label}
                          </span>
                        </button>
                      ))}
                    </section>
                  </FadeIn>

                  {/* Content Pipeline */}
                  <FadeIn delay={240}>
                    <section className="flex flex-col gap-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h3 className="text-lg font-semibold text-[#101114] dark:text-white tracking-tight">
                            Content pipeline
                          </h3>
                          <p className="text-xs text-[#98A2B3] dark:text-slate-500 mt-0.5">
                            Ideas becoming published work.
                          </p>
                        </div>

                        {/* Filters */}
                        <div
                          className="flex items-center gap-4 text-[13px]"
                          role="tablist"
                          aria-label="Pipeline filter"
                        >
                          {(
                            ["all", "draft", "scheduled", "published"] as PipelineFilter[]
                          ).map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => setPipelineFilter(f)}
                              role="tab"
                              aria-selected={pipelineFilter === f}
                              className={`capitalize transition-all duration-150 pb-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50 rounded-sm ${
                                pipelineFilter === f
                                  ? "text-[#101114] dark:text-white font-semibold border-b-2 border-[#5B5BF7]"
                                  : "text-[#98A2B3] dark:text-slate-500 hover:text-[#667085] dark:hover:text-slate-400"
                              }`}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Pipeline Items */}
                      <div className="flex flex-col divide-y divide-slate-200/50 dark:divide-white/[0.04]">
                        {filteredPosts.length > 0 ? (
                          filteredPosts.slice(0, 5).map((post, idx) => (
                            <button
                              key={post._id || idx}
                              type="button"
                              onClick={() => handleNavClick("content")}
                              className="group w-full flex items-center justify-between py-4 px-1 hover:bg-black/[0.015] dark:hover:bg-white/[0.015] rounded-lg transition-all duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50"
                            >
                              <div className="flex flex-col gap-1.5 max-w-2xl pr-4">
                                <span className="text-sm font-medium text-[#101114] dark:text-white group-hover:text-[#5B5BF7] dark:group-hover:text-[#818cf8] transition-colors leading-snug group-hover:translate-x-0.5 transform transition-transform">
                                  {post.title}
                                </span>
                                <div className="flex items-center gap-3 text-[11px] font-mono text-[#98A2B3] dark:text-slate-500">
                                  <span>LinkedIn · X · Instagram</span>
                                  <span>·</span>
                                  <span>
                                    {post.publishedAt
                                      ? formatRelativeTime(post.publishedAt)
                                      : "Draft"}
                                  </span>
                                </div>
                              </div>
                              <span className="text-xs font-mono text-[#98A2B3] dark:text-slate-500 group-hover:text-[#5B5BF7] dark:group-hover:text-[#818cf8] group-hover:translate-x-1 transition-all flex items-center gap-1">
                                <span className="hidden sm:inline">Inspect</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </span>
                            </button>
                          ))
                        ) : (
                          <EmptyState
                            title="No content yet"
                            description={
                              mode === "autonomous"
                                ? "Your autonomous engine hasn't created content yet. It will start discovering and drafting soon."
                                : "Start by creating your first piece of content."
                            }
                            action="Create something →"
                            onAction={() => handleNavClick("create")}
                          />
                        )}
                      </div>
                    </section>
                  </FadeIn>

                  {/* Two-Column: Worth Exploring + Schedule */}
                  <FadeIn delay={320}>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-14">
                      {/* Worth Exploring */}
                      <section className="flex flex-col gap-4">
                        <div>
                          <h3 className="text-lg font-semibold text-[#101114] dark:text-white tracking-tight">
                            Worth exploring
                          </h3>
                          <p className="text-xs text-[#98A2B3] dark:text-slate-500 mt-0.5">
                            High-relevance ideas for your niche.
                          </p>
                        </div>

                        <div className="flex flex-col divide-y divide-slate-200/50 dark:divide-white/[0.04]">
                          {(topics.length > 0
                            ? topics.slice(0, 4)
                            : [
                                {
                                  _id: "demo-1",
                                  title:
                                    "AI infrastructure is moving closer to the edge.",
                                  source: "HackerNews",
                                  editorialScore: 9.6,
                                  status: "ACCEPTED",
                                  url: "",
                                  discoveredAt: new Date().toISOString(),
                                  decision: "ACCEPT" as const,
                                },
                                {
                                  _id: "demo-2",
                                  title:
                                    "Why autonomous agents are becoming production systems.",
                                  source: "Twitter",
                                  editorialScore: 9.4,
                                  status: "ACCEPTED",
                                  url: "",
                                  discoveredAt: new Date().toISOString(),
                                  decision: "ACCEPT" as const,
                                },
                                {
                                  _id: "demo-3",
                                  title:
                                    "The new economics of sub-second AI inference.",
                                  source: "RSS",
                                  editorialScore: 8.8,
                                  status: "PENDING",
                                  url: "",
                                  discoveredAt: new Date().toISOString(),
                                  decision: "PENDING" as const,
                                },
                              ]
                          ).map((t, idx) => (
                            <button
                              key={t._id}
                              type="button"
                              onClick={() => {
                                setStudioPrompt(t.title);
                                handleNavClick("create");
                              }}
                              className="group w-full py-3.5 flex items-start justify-between gap-3 text-left hover:bg-black/[0.015] dark:hover:bg-white/[0.015] rounded-lg px-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50"
                            >
                              <div className="flex items-start gap-3">
                                <span className="text-xs font-mono font-bold text-[#5B5BF7] dark:text-[#818cf8] pt-0.5 tabular-nums">
                                  {String(idx + 1).padStart(2, "0")}
                                </span>
                                <div className="flex flex-col gap-1">
                                  <span className="text-sm font-medium text-[#101114] dark:text-white group-hover:text-[#5B5BF7] dark:group-hover:text-[#818cf8] transition-colors leading-snug">
                                    {t.title}
                                  </span>
                                  <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400 dark:text-slate-500">
                                    <span>{t.source || "Web"}</span>
                                    <span>·</span>
                                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                      {t.editorialScore || "—"}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <ArrowRight className="w-3.5 h-3.5 mt-1 text-slate-400 dark:text-slate-500 group-hover:text-[#5B5BF7] group-hover:translate-x-1 transition-all shrink-0" />
                            </button>
                          ))}
                        </div>
                      </section>

                      {/* Upcoming Schedule */}
                      <section className="flex flex-col gap-4">
                        <div>
                          <h3 className="text-lg font-semibold text-[#101114] dark:text-white tracking-tight">
                            Upcoming schedule
                          </h3>
                          <p className="text-xs text-[#98A2B3] dark:text-slate-500 mt-0.5">
                            Automated publishing cadence.
                          </p>
                        </div>

                        <div className="flex flex-col divide-y divide-slate-200/50 dark:divide-white/[0.04]">
                          {[
                            {
                              time: "09:30",
                              platform: "LinkedIn",
                              title:
                                "AI infrastructure shifts and latency constraints",
                            },
                            {
                              time: "14:00",
                              platform: "X",
                              title:
                                "Autonomous agents replacing repetitive workflows",
                            },
                            {
                              time: "18:30",
                              platform: "Instagram",
                              title:
                                "Omnichannel social automation breakdown",
                            },
                          ].map((slot, idx) => (
                            <div
                              key={idx}
                              className="py-3 flex items-center justify-between px-1"
                            >
                              <div className="flex items-center gap-3">
                                <span className="text-xs font-mono font-bold text-[#101114] dark:text-white tabular-nums w-10">
                                  {slot.time}
                                </span>
                                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.04] text-[#667085] dark:text-slate-400 font-semibold">
                                  {slot.platform}
                                </span>
                                <span className="text-xs text-[#667085] dark:text-[#98A2B3] truncate max-w-[200px] sm:max-w-xs">
                                  {slot.title}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                                Queued
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Performance */}
                        <div className="mt-2 p-5 rounded-2xl bg-white/60 dark:bg-white/[0.02] border border-slate-200/50 dark:border-white/[0.04]">
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-semibold text-[#101114] dark:text-white">
                              Content performance
                            </span>
                            <span className="text-[10px] font-mono text-[#5B5BF7] font-semibold">
                              +18% this week
                            </span>
                          </div>

                          <svg
                            className="w-full h-14"
                            viewBox="0 0 300 56"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M0 42 C 50 38, 80 14, 130 22 C 180 32, 220 4, 300 10 L 300 56 L 0 56 Z"
                              fill="url(#sg)"
                              opacity="0.25"
                            />
                            <path
                              d="M0 42 C 50 38, 80 14, 130 22 C 180 32, 220 4, 300 10"
                              stroke="#5B5BF7"
                              strokeWidth="1.5"
                            />
                            <defs>
                              <linearGradient
                                id="sg"
                                x1="0"
                                y1="0"
                                x2="0"
                                y2="1"
                              >
                                <stop
                                  offset="0%"
                                  stopColor="#5B5BF7"
                                  stopOpacity="0.7"
                                />
                                <stop
                                  offset="100%"
                                  stopColor="#5B5BF7"
                                  stopOpacity="0"
                                />
                              </linearGradient>
                            </defs>
                          </svg>

                          <div className="flex items-center justify-between pt-3 border-t border-slate-200/40 dark:border-white/[0.04] text-[11px] font-mono">
                            <div>
                              <span className="text-slate-400">Reach </span>
                              <span className="font-bold text-[#101114] dark:text-white">
                                24.8K
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400">Engagement </span>
                              <span className="font-bold text-[#101114] dark:text-white">
                                8.4%
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400">Conversion </span>
                              <span className="font-bold text-[#101114] dark:text-white">
                                3.2%
                              </span>
                            </div>
                          </div>
                        </div>
                      </section>
                    </div>
                  </FadeIn>
                </div>
              )}

              {/* ════════════════════════════════════════════ */}
              {/* TAB: CREATE / STUDIO                          */}
              {/* ════════════════════════════════════════════ */}
              {activeTab === "create" && (
                <FadeIn delay={60}>
                  <div className="flex flex-col gap-8 max-w-3xl">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-2xl font-semibold tracking-tight text-[#101114] dark:text-white">
                        SOCIQ Studio
                      </h2>
                      <p className="text-sm text-[#667085] dark:text-[#98A2B3]">
                        Enter a core thesis and SOCIQ will generate canonical
                        content with native multi-platform adaptations.
                      </p>
                    </div>

                    <form
                      onSubmit={handleGenerate}
                      className="flex flex-col gap-4"
                    >
                      <div className="relative rounded-xl bg-white dark:bg-white/[0.02] border border-slate-200/80 dark:border-white/[0.06] p-4 focus-within:border-[#5B5BF7] dark:focus-within:border-[#818cf8] transition-colors">
                        <textarea
                          rows={4}
                          value={studioPrompt}
                          onChange={(e) => setStudioPrompt(e.target.value)}
                          placeholder="e.g. Why AI agents will replace traditional ETL pipelines in enterprise data stacks..."
                          className="w-full bg-transparent resize-none text-sm text-[#101114] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-hidden leading-relaxed"
                          aria-label="Content idea"
                        />

                        <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-white/[0.04]">
                          <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                            Gemini Intelligence + Brand Memory
                          </span>
                          <button
                            type="submit"
                            disabled={isGenerating || !studioPrompt.trim()}
                            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#5B5BF7] hover:bg-[#4d4df0] text-white text-xs font-semibold transition-all active:scale-[0.97] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {isGenerating
                                ? "Synthesizing…"
                                : "Generate"}
                            </span>
                          </button>
                        </div>
                      </div>
                    </form>

                    {/* Output */}
                    {generatedOutput && (
                      <div className="flex flex-col gap-5 motion-safe:animate-[fadeInUp_0.4s_ease-out_both]">
                        <div className="p-5 rounded-xl bg-white dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/[0.06]">
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-[10px] font-mono font-bold text-[#5B5BF7] tracking-wider">
                              CANONICAL THESIS
                            </span>
                            <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                              AI READY
                            </span>
                          </div>
                          <p className="text-sm font-medium text-[#101114] dark:text-white leading-relaxed">
                            {generatedOutput.canonicalIdea}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {[
                            {
                              label: "LinkedIn",
                              key: "linkedin",
                              text: generatedOutput.linkedin,
                              color: "text-sky-600 dark:text-sky-400",
                            },
                            {
                              label: "X Post",
                              key: "x",
                              text: generatedOutput.x,
                              color: "text-[#101114] dark:text-white",
                            },
                            {
                              label: "Instagram",
                              key: "instagram",
                              text: generatedOutput.instagram,
                              color: "text-purple-600 dark:text-purple-400",
                            },
                          ].map((v) => (
                            <div
                              key={v.key}
                              className="p-4 rounded-xl bg-white dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/[0.06] flex flex-col justify-between gap-3"
                            >
                              <div className="flex flex-col gap-2">
                                <span
                                  className={`text-[10px] font-mono uppercase font-bold ${v.color}`}
                                >
                                  {v.label}
                                </span>
                                <p className="text-xs text-[#667085] dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                                  {v.text}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  copyToClipboard(v.text || "", v.key)
                                }
                                className="flex items-center gap-1.5 text-[11px] font-mono text-[#5B5BF7] font-semibold hover:underline"
                                aria-label={`Copy ${v.label} variant`}
                              >
                                {copiedVariant === v.key ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </FadeIn>
              )}

              {/* ════════════════════════════════════════════ */}
              {/* TAB: DISCOVER                                 */}
              {/* ════════════════════════════════════════════ */}
              {activeTab === "discover" && (
                <FadeIn delay={60}>
                  <div className="flex flex-col gap-6 max-w-3xl">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-2xl font-semibold tracking-tight text-[#101114] dark:text-white">
                        Signal Discovery
                      </h2>
                      <p className="text-sm text-[#667085] dark:text-[#98A2B3]">
                        Live web and industry radar monitoring relevant
                        conversations across your brand space.
                      </p>
                    </div>

                    <div className="flex flex-col divide-y divide-slate-200/50 dark:divide-white/[0.04]">
                      {topics.length > 0 ? (
                        topics.map((t) => (
                          <div
                            key={t._id}
                            className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-1 hover:bg-black/[0.015] dark:hover:bg-white/[0.015] rounded-lg transition-all"
                          >
                            <div className="flex flex-col gap-1">
                              <span className="text-sm font-medium text-[#101114] dark:text-white">
                                {t.title}
                              </span>
                              <div className="flex items-center gap-2 text-[11px] font-mono text-[#98A2B3] dark:text-slate-500">
                                <span>{t.source || "Web"}</span>
                                <span>·</span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                  {t.editorialScore || "—"}
                                </span>
                                <span>·</span>
                                <span>{t.status}</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setStudioPrompt(t.title);
                                handleNavClick("create");
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-100 dark:bg-white/[0.04] hover:bg-[#5B5BF7] hover:text-white text-xs font-mono font-semibold transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50"
                              aria-label={`Create post from: ${t.title}`}
                            >
                              <span>Create Post</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      ) : (
                        <EmptyState
                          title="No signals yet"
                          description="Your engine hasn't discovered any topics yet. Run the engine or wait for the next autonomous cycle."
                          action="Run engine →"
                          onAction={handleRunEngine}
                        />
                      )}
                    </div>
                  </div>
                </FadeIn>
              )}

              {/* ════════════════════════════════════════════ */}
              {/* TAB: CONTENT                                  */}
              {/* ════════════════════════════════════════════ */}
              {activeTab === "content" && (
                <FadeIn delay={60}>
                  <div className="flex flex-col gap-6 max-w-3xl">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-2xl font-semibold tracking-tight text-[#101114] dark:text-white">
                        Content Library
                      </h2>
                      <p className="text-sm text-[#667085] dark:text-[#98A2B3]">
                        All generated canonical stories, platform adaptations,
                        and published posts.
                      </p>
                    </div>

                    <div className="flex flex-col gap-4">
                      {posts.length > 0 ? (
                        posts.map((post) => (
                          <div
                            key={post._id}
                            className="p-5 rounded-xl bg-white dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/[0.06] flex flex-col gap-3"
                          >
                            <div className="flex items-start justify-between gap-4">
                              <h4 className="text-sm font-semibold text-[#101114] dark:text-white leading-snug">
                                {post.title}
                              </h4>
                              <span className="text-[11px] font-mono text-[#5B5BF7] font-semibold shrink-0">
                                {post.editorialScore || "—"}
                              </span>
                            </div>
                            <p className="text-xs text-[#667085] dark:text-slate-400 leading-relaxed line-clamp-3">
                              {post.summary || post.content}
                            </p>
                            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-white/[0.04] text-[11px] font-mono text-[#98A2B3] dark:text-slate-500">
                              <span>
                                {post.publishedAt
                                  ? formatRelativeTime(post.publishedAt)
                                  : "Draft"}
                              </span>
                              <span>LinkedIn · X · Instagram</span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <EmptyState
                          title="No content published yet"
                          description="Your first piece is one idea away. Use Studio or let Autopilot create your first canonical post."
                          action="Create something →"
                          onAction={() => handleNavClick("create")}
                        />
                      )}
                    </div>
                  </div>
                </FadeIn>
              )}

              {/* ════════════════════════════════════════════ */}
              {/* TAB: CALENDAR                                 */}
              {/* ════════════════════════════════════════════ */}
              {activeTab === "calendar" && (
                <FadeIn delay={60}>
                  <div className="flex flex-col gap-6 max-w-3xl">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-2xl font-semibold tracking-tight text-[#101114] dark:text-white">
                        Publishing Schedule
                      </h2>
                      <p className="text-sm text-[#667085] dark:text-[#98A2B3]">
                        Upcoming automated drops across LinkedIn, X and
                        Instagram.
                      </p>
                    </div>

                    <div className="flex flex-col divide-y divide-slate-200/50 dark:divide-white/[0.04]">
                      {[
                        {
                          date: "TODAY",
                          time: "09:30",
                          platform: "LinkedIn",
                          topic:
                            "AI infrastructure shifts and latency constraints",
                        },
                        {
                          date: "TODAY",
                          time: "14:00",
                          platform: "X",
                          topic:
                            "Autonomous agents replacing repetitive workflows",
                        },
                        {
                          date: "TODAY",
                          time: "18:30",
                          platform: "Instagram",
                          topic: "Omnichannel social automation breakdown",
                        },
                        {
                          date: "TOMORROW",
                          time: "10:00",
                          platform: "LinkedIn",
                          topic:
                            "Zero-loss omnichannel adaptation architecture",
                        },
                        {
                          date: "TOMORROW",
                          time: "15:30",
                          platform: "X",
                          topic:
                            "The future of content creators in an agentic world",
                        },
                      ].map((slot, idx) => (
                        <div
                          key={idx}
                          className="py-4 flex items-center justify-between px-1"
                        >
                          <div className="flex items-center gap-4">
                            <span className="text-[11px] font-mono font-bold text-[#5B5BF7] dark:text-[#818cf8] w-24 shrink-0">
                              {slot.date} {slot.time}
                            </span>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.04] font-semibold text-[#667085] dark:text-slate-400">
                              {slot.platform}
                            </span>
                            <span className="text-xs text-[#667085] dark:text-[#98A2B3]">
                              {slot.topic}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
                            QUEUED
                          </span>
                        </div>
                      ))}
                    </div>

                    {posts.length === 0 && (
                      <EmptyState
                        title="Nothing scheduled"
                        description="Your publishing calendar is clear. Create content to start scheduling."
                        action="Create content →"
                        onAction={() => handleNavClick("create")}
                      />
                    )}
                  </div>
                </FadeIn>
              )}

              {/* ════════════════════════════════════════════ */}
              {/* TAB: ANALYTICS                                */}
              {/* ════════════════════════════════════════════ */}
              {activeTab === "analytics" && (
                <FadeIn delay={60}>
                  <div className="flex flex-col gap-8 max-w-3xl">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-2xl font-semibold tracking-tight text-[#101114] dark:text-white">
                        Content Intelligence
                      </h2>
                      <p className="text-sm text-[#667085] dark:text-[#98A2B3]">
                        Performance telemetry and brand voice adherence.
                      </p>
                    </div>

                    {/* Metrics */}
                    <div className="flex flex-wrap items-baseline gap-x-10 gap-y-6 py-6 border-y border-slate-200/60 dark:border-white/[0.06]">
                      {[
                        { value: "24.8K", label: "ESTIMATED REACH", sub: "+18.4% this week" },
                        { value: "8.4%", label: "ENGAGEMENT RATE", sub: "Top 5% in tech" },
                        { value: "9.4", label: "AVG QUALITY SCORE", sub: "High editorial selectivity" },
                      ].map((m) => (
                        <div key={m.label} className="flex flex-col gap-1">
                          <span className="text-[10px] font-mono text-[#98A2B3] dark:text-slate-500 uppercase tracking-wider">
                            {m.label}
                          </span>
                          <span className="text-3xl font-bold text-[#101114] dark:text-white tracking-tight">
                            {m.value}
                          </span>
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                            {m.sub}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Sparkline */}
                    <div className="p-5 rounded-xl bg-white/60 dark:bg-white/[0.02] border border-slate-200/50 dark:border-white/[0.04]">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-semibold text-[#101114] dark:text-white">
                          Weekly performance trend
                        </span>
                        <span className="text-[10px] font-mono text-[#5B5BF7] font-semibold">
                          7-day rolling
                        </span>
                      </div>
                      <svg
                        className="w-full h-16"
                        viewBox="0 0 300 60"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M0 45 C 40 42, 60 20, 100 28 C 140 36, 170 12, 200 18 C 230 24, 260 8, 300 14 L 300 60 L 0 60 Z"
                          fill="url(#asg)"
                          opacity="0.2"
                        />
                        <path
                          d="M0 45 C 40 42, 60 20, 100 28 C 140 36, 170 12, 200 18 C 230 24, 260 8, 300 14"
                          stroke="#5B5BF7"
                          strokeWidth="1.5"
                        />
                        <defs>
                          <linearGradient id="asg" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#5B5BF7" stopOpacity="0.6" />
                            <stop offset="100%" stopColor="#5B5BF7" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                      </svg>
                    </div>
                  </div>
                </FadeIn>
              )}

              {/* ════════════════════════════════════════════ */}
              {/* TAB: SETTINGS                                 */}
              {/* ════════════════════════════════════════════ */}
              {activeTab === "settings" && (
                <FadeIn delay={60}>
                  <div className="flex flex-col gap-8 max-w-2xl">
                    <div className="flex flex-col gap-1">
                      <h2 className="text-2xl font-semibold tracking-tight text-[#101114] dark:text-white">
                        Workspace Settings
                      </h2>
                      <p className="text-sm text-[#667085] dark:text-[#98A2B3]">
                        Manage brand persona, publishing frequencies and
                        connected channels.
                      </p>
                    </div>

                    {/* Account */}
                    <section className="flex flex-col gap-5">
                      <h3 className="text-xs font-mono font-bold text-[#98A2B3] dark:text-slate-500 uppercase tracking-wider">
                        ACCOUNT
                      </h3>
                      <div className="flex flex-col divide-y divide-slate-200/50 dark:divide-white/[0.04]">
                        <div className="flex items-center justify-between py-3">
                          <span className="text-sm text-[#101114] dark:text-white">
                            Email
                          </span>
                          <span className="text-sm font-mono text-[#667085] dark:text-slate-400">
                            {userEmail || "—"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-3">
                          <span className="text-sm text-[#101114] dark:text-white">
                            Name
                          </span>
                          <span className="text-sm text-[#667085] dark:text-slate-400">
                            {userName}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-3">
                          <span className="text-sm text-[#101114] dark:text-white">
                            Engine Mode
                          </span>
                          <span className="text-sm font-mono text-[#667085] dark:text-slate-400 capitalize">
                            {mode}
                          </span>
                        </div>
                      </div>
                    </section>

                    {/* Brand Voice */}
                    <section className="flex flex-col gap-5">
                      <h3 className="text-xs font-mono font-bold text-[#98A2B3] dark:text-slate-500 uppercase tracking-wider">
                        BRAND VOICE
                      </h3>
                      <div className="flex flex-col divide-y divide-slate-200/50 dark:divide-white/[0.04]">
                        <div className="flex items-center justify-between py-3">
                          <span className="text-sm text-[#101114] dark:text-white">
                            Persona
                          </span>
                          <span className="text-sm text-[#667085] dark:text-slate-400 text-right max-w-xs">
                            {status?.persona ||
                              "Autonomous systems architect, senior technical authority"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-3">
                          <span className="text-sm text-[#101114] dark:text-white">
                            Tone
                          </span>
                          <span className="text-sm text-[#667085] dark:text-slate-400">
                            Crisp, direct, authoritative
                          </span>
                        </div>
                      </div>
                    </section>

                    {/* Integrations */}
                    <section className="flex flex-col gap-5">
                      <h3 className="text-xs font-mono font-bold text-[#98A2B3] dark:text-slate-500 uppercase tracking-wider">
                        INTEGRATIONS
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        {[
                          { name: "LinkedIn", color: "text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/20" },
                          { name: "X", color: "text-[#667085] dark:text-slate-300 bg-slate-50 dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.06]" },
                          { name: "Instagram", color: "text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/20" },
                        ].map((ch) => (
                          <span
                            key={ch.name}
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-mono font-semibold border ${ch.color}`}
                          >
                            {ch.name} · Connected
                          </span>
                        ))}
                      </div>
                    </section>
                  </div>
                </FadeIn>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Empty State Component
// ─────────────────────────────────────────────────────────────

function EmptyState({
  title,
  description,
  action,
  onAction,
}: {
  title: string;
  description: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="py-16 flex flex-col items-center text-center">
      <h4 className="text-base font-semibold text-[#101114] dark:text-white mb-1.5">
        {title}
      </h4>
      <p className="text-sm text-[#667085] dark:text-[#98A2B3] max-w-sm mb-5">
        {description}
      </p>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center gap-2 text-sm font-semibold text-[#5B5BF7] hover:text-[#4d4df0] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B5BF7]/50 rounded-md"
      >
        {action}
      </button>
    </div>
  );
}
