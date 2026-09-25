"use client";

import React, { useCallback, useEffect, useRef, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Menu, ArrowRight, Bell, Sparkles } from "lucide-react";
import type { FeedPost, StatusView, TopicView, ActivityItem } from "@/app/types";
import type { IPersona, ISocialAccount, IPublication } from "@/lib/types";
import { getPlatformConfig } from "@/lib/publication/platforms";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";
import SociqLogo from "@/app/components/ui/SociqLogo";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import {
  type WorkspaceMode,
  type PipelineFilter,
  type EnginePhase,
  getDashboardOverview,
  getWorkspaceMode,
  setWorkspaceMode as persistMode,
  syncWorkspaceMode,
  runAutonomousEngine,
  filterPipeline,
} from "@/lib/dashboard/service";

// Components
import SolarFlareCanvas from "@/app/components/ui/SolarFlareCanvas";
import DashboardSidebar, { type TabType } from "./components/DashboardSidebar";
import DashboardHeader from "./components/DashboardHeader";
import PersonaCommandCard from "./components/PersonaCommandCard";
import NeedsAttentionSection from "./components/NeedsAttentionSection";
import MetricLine from "./components/MetricLine";
import ContentPipeline from "./components/ContentPipeline";
import WorthExploring from "./components/WorthExploring";
import UpcomingSchedule from "./components/UpcomingSchedule";
import AIActivityStream from "./components/AIActivityStream";
import ContentInspector from "./components/ContentInspector";
import SocialAccountsModal from "./components/SocialAccountsModal";
import OnboardingModal from "./components/OnboardingModal";
import StudioTab from "./components/StudioTab";
import DiscoverTab from "./components/DiscoverTab";
import ContentTab from "./components/ContentTab";
import CalendarTab from "./components/CalendarTab";
import AnalyticsTab from "./components/AnalyticsTab";
import SettingsTab from "./components/SettingsTab";
import FadeIn from "./components/FadeIn";

function DashboardContent() {
  const searchParams = useSearchParams();

  // ─── Core Data State ───────────────────────────────────────
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [status, setStatus] = useState<StatusView | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [topics, setTopics] = useState<TopicView[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [persona, setPersona] = useState<IPersona | null>(null);
  const [socialAccounts, setSocialAccounts] = useState<ISocialAccount[]>([]);
  const [readyPublications, setReadyPublications] = useState<IPublication[]>([]);

  // ─── Engine Execution State ────────────────────────────────
  const [isRunning, setIsRunning] = useState(false);
  const [enginePhase, setEnginePhase] = useState<EnginePhase>("idle");
  const [engineMessage, setEngineMessage] = useState("");
  const [lastEngineError, setLastEngineError] = useState<string | null>(null);

  // ─── Workspace & User State ────────────────────────────────
  const [userName, setUserName] = useState("Rahul");
  const [userEmail, setUserEmail] = useState("");
  const [mode, setMode] = useState<WorkspaceMode>("autonomous");
  const [pipelineFilter, setPipelineFilter] = useState<PipelineFilter>("all");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isAccountsModalOpen, setIsAccountsModalOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  // ─── Loading & Error Feedback ──────────────────────────────
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modeToast, setModeToast] = useState<string | null>(null);

  // ─── Inspector & Studio Navigation ─────────────────────────
  const [inspectedPost, setInspectedPost] = useState<FeedPost | null>(null);
  const [studioSeedPrompt, setStudioSeedPrompt] = useState("");
  const [selectedPublicationId, setSelectedPublicationId] = useState<string | null>(null);

  const mainRef = useRef<HTMLElement>(null);

  // ─── Query Params Init ────────────────────────────────────
  useEffect(() => {
    const tabParam = searchParams.get("tab") as TabType;
    const pubIdParam = searchParams.get("publicationId");
    const promptParam = searchParams.get("prompt");
    const onboardParam = searchParams.get("onboard");

    if (
      tabParam &&
      ["overview", "discover", "create", "content", "calendar", "analytics", "settings"].includes(
        tabParam,
      )
    ) {
      setActiveTab(tabParam);
    }
    if (pubIdParam) {
      setSelectedPublicationId(pubIdParam);
      setActiveTab("create");
    }
    if (promptParam) {
      setStudioSeedPrompt(promptParam);
      setActiveTab("create");
    }
    if (onboardParam === "true") {
      setIsOnboardingOpen(true);
    }
  }, [searchParams]);

  // ─── Init: Auth + Mode + First-Time Onboarding Check ─────
  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        const name =
          data.user.user_metadata?.full_name ||
          data.user.user_metadata?.name ||
          data.user.email?.split("@")[0] ||
          "Rahul";
        setUserName(name as string);
        if (data.user.email) setUserEmail(data.user.email);
      }
    });
    setMode(getWorkspaceMode());

    // Check if first-time user
    if (typeof window !== "undefined") {
      const completed = localStorage.getItem("sociq_onboarding_completed");
      if (!completed) {
        setIsOnboardingOpen(true);
      }
    }
  }, []);

  // ─── Data Fetching ────────────────────────────────────────
  const refresh = useCallback(async () => {
    try {
      setLoadError(null);
      const overview = await getDashboardOverview();

      if (overview.status) setStatus(overview.status);
      setPosts(overview.posts || []);
      setTopics(overview.topics || []);
      setActivities(overview.activities || []);
      if (overview.persona) setPersona(overview.persona);
      if (overview.socialAccounts) setSocialAccounts(overview.socialAccounts);
      if (overview.readyPublications) setReadyPublications(overview.readyPublications);
    } catch {
      setLoadError("We couldn't load your workspace command center.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ─── Visibility-Aware Polling & Multi-Tab Synchronization ──────
  useEffect(() => {
    // Initial fetch
    refresh();

    // BroadcastChannel for cross-tab synchronization (Requirement 26)
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        channel = new BroadcastChannel("sociq_workspace_sync");
        channel.onmessage = (event) => {
          if (event.data?.type === "MODE_CHANGED" && event.data.mode) {
            setMode(event.data.mode);
          } else if (event.data?.type === "DATA_REFRESH") {
            refresh();
          }
        };
      }
    } catch {
      // Graceful fallback if unsupported
    }

    let intervalId: NodeJS.Timeout | null = null;

    const startPolling = () => {
      if (intervalId) clearInterval(intervalId);
      // Low-frequency polling (60s) instead of 15s flood (Requirement 7)
      intervalId = setInterval(() => {
        if (typeof document !== "undefined" && document.visibilityState === "visible" && !isRunning) {
          refresh();
        }
      }, 60000);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refresh(); // Single fresh fetch on refocus
        startPolling();
      } else {
        // Stop polling when tab is hidden (Requirement 7)
        if (intervalId) clearInterval(intervalId);
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
      if (document.visibilityState === "visible" && !isRunning) {
        startPolling();
      }
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      if (channel) {
        channel.close();
      }
    };
  }, [refresh, isRunning]);

  // ─── Mode Toggle with Server Authority & Rollback (Req 25) ─
  const handleModeToggle = useCallback(
    async (newMode: WorkspaceMode) => {
      const previousMode = mode;
      // Optimistic state
      setMode(newMode);
      setModeToast(
        newMode === "autonomous"
          ? "Autonomous mode enabling…"
          : "Manual mode enabling…",
      );

      const res = await syncWorkspaceMode(newMode);
      if (!res.success) {
        // Rollback on failure
        setMode(previousMode);
        setModeToast("Could not update mode. Reverted to previous setting.");
        setTimeout(() => setModeToast(null), 4000);
        return;
      }

      setModeToast(
        newMode === "autonomous"
          ? "Autonomous mode enabled — SOCIQ will check for topics and prepare drafts in the background."
          : "Manual mode enabled — SOCIQ is on standby for your instructions.",
      );
      setTimeout(() => setModeToast(null), 3500);

      // Broadcast to other tabs
      try {
        if (typeof window !== "undefined" && "BroadcastChannel" in window) {
          const syncChan = new BroadcastChannel("sociq_workspace_sync");
          syncChan.postMessage({ type: "MODE_CHANGED", mode: newMode });
          syncChan.close();
        }
      } catch {}
    },
    [mode],
  );

  // ─── Run Engine with Live Progression ──────────────────────
  const handleRunEngine = useCallback(async () => {
    setIsRunning(true);
    setLastEngineError(null);
    setEnginePhase("queued");
    setEngineMessage("Starting…");

    const res = await runAutonomousEngine((phase, msg) => {
      setEnginePhase(phase);
      setEngineMessage(msg);
    });

    if (!res.success) {
      setLastEngineError(res.error || "Last run couldn't complete.");
    }

    await refresh();
    setIsRunning(false);

    // Notify other tabs to refresh
    try {
      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        const syncChan = new BroadcastChannel("sociq_workspace_sync");
        syncChan.postMessage({ type: "DATA_REFRESH" });
        syncChan.close();
      }
    } catch {}

    setTimeout(() => {
      if (res.success) {
        setEnginePhase("complete");
      } else {
        setEnginePhase("error");
      }
    }, 1000);
  }, [refresh]);

  // ─── Navigation Helpers ───────────────────────────────────
  const navigateToTab = useCallback((tab: TabType) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
    if (tab !== "create") {
      setSelectedPublicationId(null);
    }
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, []);

  const handleSelectTopicToCreate = useCallback(
    (topicTitle: string) => {
      setStudioSeedPrompt(topicTitle);
      setSelectedPublicationId(null);
      navigateToTab("create");
    },
    [navigateToTab],
  );

  const handleInspectPublication = useCallback(
    (pubId: string) => {
      setSelectedPublicationId(pubId);
      navigateToTab("create");
    },
    [navigateToTab],
  );

  const handleOnboardingComplete = useCallback(
    async (opts?: { triggerScan?: boolean }) => {
      await refresh();
      if (opts?.triggerScan) {
        handleRunEngine();
      }
    },
    [refresh, handleRunEngine],
  );

  // ─── Metrics & Attention Counts ───────────────────────────
  const discoveredCount =
    status?.metrics?.topicsDiscovered ?? (topics.length > 0 ? topics.length : 0);
  const draftsCount = status?.metrics?.topicsQueued ?? 0;
  const scheduledCount = posts.filter(
    (p) => p.publishedAt && new Date(p.publishedAt) > new Date(),
  ).length;
  const publishedCount =
    status?.metrics?.postsPublished ??
    posts.filter((p) => p.publishedAt && new Date(p.publishedAt) <= new Date()).length;

  const filteredPosts = filterPipeline(posts, pipelineFilter);

  // Attention conditions
  const needsAttentionCount =
    readyPublications.length +
    (socialAccounts.length === 0 ? 1 : 0) +
    (persona && (!persona.bio?.trim() || (persona.expertise?.length || 0) === 0) ? 1 : 0) +
    (lastEngineError ? 1 : 0);

  // ─────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen h-screen bg-[var(--dash-bg)] text-[var(--dash-text-primary)] flex flex-col md:flex-row transition-colors duration-200 font-sans antialiased overflow-hidden selection:bg-[var(--accent)] selection:text-white">
      {/* Same Solar Flare environment, moderate expression: the neutral
          translucent veils above let currents move behind sidebar + content
          without ever competing with dense product text. */}
      <SolarFlareCanvas className="fixed inset-0 z-0 opacity-60 dark:opacity-25" />
      {/* ─── Mobile Header ───────────────────────────────────── */}
      <header className="md:hidden flex items-center justify-between px-5 py-4 border-b border-[var(--dash-divider)] bg-[var(--dash-sidebar-bg)] backdrop-blur-xl z-30 shrink-0">
        <Link href="/" className="hover:opacity-85 transition-opacity">
          <SociqLogo variant="full" size="sm" />
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="p-1.5 rounded-md text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)]"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* ─── Persistent Sidebar ──────────────────────────────── */}
      <DashboardSidebar
        activeTab={activeTab}
        onTabChange={navigateToTab}
        mode={mode}
        onModeChange={handleModeToggle}
        userName={userName}
        mobileNavOpen={mobileNavOpen}
        onMobileNavClose={() => setMobileNavOpen(false)}
        needsAttentionCount={needsAttentionCount}
        scheduledCount={scheduledCount}
      />

      {/* ─── Main Command Center Content ─────────────────────── */}
      <main
        ref={mainRef}
        className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden relative z-10 dash-scroll"
      >
        {/* Mode Confirmation Toast */}
        {modeToast && (
          <div
            className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full bg-[var(--dash-text-primary)] text-white dark:bg-white dark:text-[var(--dash-text-primary)] text-[12px] font-medium shadow-xl motion-safe:animate-[toastIn_0.25s_ease-out] pointer-events-none"
            role="status"
            aria-live="polite"
          >
            {modeToast}
          </div>
        )}

        {/* Content Container */}
        <div className="w-full max-w-[1120px] mx-auto px-6 sm:px-10 lg:px-14 py-8 md:py-12 flex flex-col gap-0">
          {/* Error State */}
          {loadError && !isLoading && (
            <FadeIn>
              <div className="py-24 flex flex-col items-center text-center">
                <h2 className="text-[20px] font-semibold text-[var(--dash-text-primary)] mb-2">
                  Something went wrong.
                </h2>
                <p className="text-[14px] text-[var(--dash-text-secondary)] max-w-sm mb-6">
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsLoading(true);
                    refresh();
                  }}
                  className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--accent)] hover:opacity-80 transition-opacity"
                >
                  <span>Try again</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </FadeIn>
          )}

          {/* Loading State */}
          {isLoading && !loadError && (
            <div className="py-36 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-6 h-6 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
              <p className="text-[12px] font-[var(--font-geist-mono),monospace] text-[var(--dash-text-tertiary)] tracking-wider uppercase">
                Synchronizing persona state…
              </p>
            </div>
          )}

          {/* Loaded Tab Content */}
          {!isLoading && !loadError && (
            <>
              {/* Header (Greeting, Mode Badge, Notifications, Theme, Setup Guide) */}
              <DashboardHeader
                userName={userName}
                persona={persona}
                socialAccounts={socialAccounts}
                mode={mode}
                onModeToggle={handleModeToggle}
                status={status}
                isRunning={isRunning}
                onRunEngine={handleRunEngine}
                needsAttentionCount={needsAttentionCount}
                onOpenAccountsModal={() => setIsAccountsModalOpen(true)}
                onOpenSettings={() => navigateToTab("settings")}
                onOpenOnboarding={() => setIsOnboardingOpen(true)}
              />

              {/* OVERVIEW TAB: Command Center */}
              {activeTab === "overview" && (
                <div className="flex flex-col gap-12">
                  {/* First-Time Guided Hero (When no posts and no topics exist yet) */}
                  {posts.length === 0 && topics.length === 0 && (
                    <FadeIn delay={10}>
                      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--accent)]/[0.08] via-black/[0.01] to-black/[0.03] dark:from-[var(--accent)]/[0.12] dark:via-white/[0.01] dark:to-white/[0.03] border border-[var(--accent)]/30 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-sm">
                        <div className="flex flex-col gap-2 max-w-xl">
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            <span className="text-[11px] font-[var(--font-geist-mono),monospace] font-bold uppercase tracking-wider text-[var(--accent)]">
                              SOCIQ IS READY
                            </span>
                          </div>
                          <h2 className="text-[20px] sm:text-[22px] font-semibold text-[var(--dash-text-primary)] tracking-[-0.02em]">
                            Welcome to your social AI workspace.
                          </h2>
                          <p className="text-[13px] sm:text-[14px] text-[var(--dash-text-secondary)] leading-relaxed">
                            You haven&apos;t created any posts yet. SOCIQ can find your first topic matching your interests, or you can create a post yourself.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={handleRunEngine}
                            disabled={isRunning}
                            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 transition-all shadow-md shadow-[var(--accent)]/20 active:scale-[0.98] disabled:opacity-40"
                          >
                            <Sparkles className="w-4 h-4" />
                            <span>Find my first topic</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => navigateToTab("create")}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-black/5 dark:bg-white/10 hover:bg-black/10 text-[var(--dash-text-primary)] text-[13px] font-semibold transition-all active:scale-[0.98]"
                          >
                            <span>Create a post</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </FadeIn>
                  )}
                  {/* Needs Attention Panel (Only appears when attention is required) */}
                  <NeedsAttentionSection
                    socialAccounts={socialAccounts}
                    persona={persona}
                    readyPublications={readyPublications}
                    lastError={lastEngineError}
                    onOpenAccountsModal={() => setIsAccountsModalOpen(true)}
                    onInspectPublication={handleInspectPublication}
                    onNavigateToSettings={() => navigateToTab("settings")}
                    onRetryEngine={handleRunEngine}
                  />

                  {/* Persona Identity & Live Activity Command Card */}
                  <PersonaCommandCard
                    persona={persona}
                    socialAccounts={socialAccounts}
                    mode={mode}
                    onModeToggle={handleModeToggle}
                    enginePhase={enginePhase}
                    engineMessage={engineMessage}
                    isRunning={isRunning}
                    onRunEngine={handleRunEngine}
                    onCreateClick={() => navigateToTab("create")}
                    onOpenAccountsModal={() => setIsAccountsModalOpen(true)}
                    onOpenSettings={() => navigateToTab("settings")}
                    lastRunAt={status?.lastRunAt}
                    nextScheduledRun={status?.nextScheduledRun}
                  />

                  {/* Horizontal Metric Line */}
                  <MetricLine
                    discoveredCount={discoveredCount}
                    draftsCount={draftsCount}
                    scheduledCount={scheduledCount}
                    publishedCount={publishedCount}
                    onNavigate={navigateToTab}
                  />

                  {/* Editorial Content Output Pipeline */}
                  <ContentPipeline
                    posts={filteredPosts}
                    filter={pipelineFilter}
                    onFilterChange={setPipelineFilter}
                    onInspectPost={setInspectedPost}
                    inspectedPostId={inspectedPost?._id}
                    onCreateClick={() => navigateToTab("create")}
                    mode={mode}
                  />

                  {/* Two-Column: Worth Exploring Radar + Upcoming Schedule */}
                  <FadeIn delay={200}>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 pt-4 border-t border-[var(--dash-divider)]">
                      <WorthExploring
                        topics={topics}
                        onSelectTopic={handleSelectTopicToCreate}
                        onRunEngine={handleRunEngine}
                      />
                      <UpcomingSchedule
                        posts={posts}
                        onCreateClick={() => navigateToTab("create")}
                        onInspectPost={setInspectedPost}
                        publishedCount={publishedCount}
                        discoveredCount={discoveredCount}
                      />
                    </div>
                  </FadeIn>

                  {/* Recent Autonomous Activity Stream */}
                  <AIActivityStream
                    activities={activities}
                    onInspectPost={setInspectedPost}
                    onExploreTopics={() => navigateToTab("discover")}
                  />
                </div>
              )}

              {/* CREATE / STUDIO TAB */}
              {activeTab === "create" && (
                <StudioTab
                  initialPrompt={studioSeedPrompt}
                  publicationId={selectedPublicationId}
                  onNavigateToCalendar={() => navigateToTab("calendar")}
                />
              )}

              {/* DISCOVER TAB */}
              {activeTab === "discover" && (
                <DiscoverTab
                  topics={topics}
                  onSelectTopic={handleSelectTopicToCreate}
                  onRunEngine={handleRunEngine}
                  isRunning={isRunning}
                />
              )}

              {/* CONTENT TAB */}
              {activeTab === "content" && (
                <ContentTab
                  posts={posts}
                  onInspectPost={setInspectedPost}
                  onCreateClick={() => navigateToTab("create")}
                />
              )}

              {/* CALENDAR TAB */}
              {activeTab === "calendar" && (
                <CalendarTab
                  posts={posts}
                  onCreateClick={() => navigateToTab("create")}
                  onInspectPublication={handleInspectPublication}
                />
              )}

              {/* ANALYTICS TAB */}
              {activeTab === "analytics" && (
                <AnalyticsTab
                  posts={posts}
                  status={status}
                  discoveredCount={discoveredCount}
                  publishedCount={publishedCount}
                  scheduledCount={scheduledCount}
                />
              )}

              {/* SETTINGS TAB */}
              {activeTab === "settings" && (
                <SettingsTab
                  userName={userName}
                  userEmail={userEmail}
                  mode={mode}
                  onModeChange={handleModeToggle}
                  status={status}
                  onOpenOnboarding={() => setIsOnboardingOpen(true)}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* ─── Content Inspector Drawer ─────────────────────────── */}
      <ContentInspector
        post={inspectedPost}
        onClose={() => setInspectedPost(null)}
      />

      {/* ─── Social Accounts Modal ────────────────────────────── */}
      <SocialAccountsModal
        isOpen={isAccountsModalOpen}
        onClose={() => setIsAccountsModalOpen(false)}
        accounts={socialAccounts}
        onAccountsChange={refresh}
      />

      {/* ─── First-Time Onboarding Wizard Modal ──────────────── */}
      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        onComplete={handleOnboardingComplete}
        userName={userName}
        initialPersona={persona}
        initialSocialAccounts={socialAccounts}
        initialMode={mode}
        onModeChange={handleModeToggle}
      />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--dash-bg)] flex items-center justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
