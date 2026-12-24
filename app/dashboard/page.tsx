"use client";

import React, { useCallback, useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import type { FeedPost, StatusView, TopicView, ActivityItem } from "@/app/types";
import type { IAutomationStats, IPersona, ISocialAccount, IPublication, ISourceContext } from "@/lib/types";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  type WorkspaceMode,
  type EnginePhase,
  getDashboardOverview,
  getDashboardPublications,
  getWorkspaceMode,
  syncWorkspaceMode,
  runAutonomousEngine,
} from "@/lib/dashboard/service";
import {
  isConfirmedPublicationStatus,
  isScheduledPublication,
} from "@/lib/dashboard/post-state";
import {
  loadLocalLlmKeys,
  hasUsableLocalLlmKey,
  LOCAL_LLM_KEYS_EVENT,
} from "@/lib/client/localLlmKeys";

// Components
import DashboardSidebar, { type TabType } from "./components/DashboardSidebar";
import DashboardHeader from "./components/DashboardHeader";
import DashboardHome from "./components/DashboardHome";
import ContentInspector from "./components/ContentInspector";
import SocialAccountsModal from "./components/SocialAccountsModal";
import OnboardingModal from "./components/OnboardingModal";
import StudioTab from "./components/StudioTab";
import DiscoverTab from "./components/DiscoverTab";
import ContentTab from "./components/ContentTab";
import CalendarTab from "./components/CalendarTab";
import AnalyticsTab from "./components/AnalyticsTab";
import ProductTour from "@/components/onboarding/ProductTour";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import SettingsTab, { type SettingsSection } from "./components/SettingsTab";
import AiProviderBanner, {
  type AiProviderReadiness,
  isAiProviderRequiredError,
} from "./components/AiProviderBanner";

const SIDEBAR_COLLAPSED_STORAGE_KEY = "sociq_sidebar_collapsed";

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
  const [publications, setPublications] = useState<IPublication[] | null>(null);
  const [automationStats, setAutomationStats] = useState<IAutomationStats | null>(null);

  // ─── Engine Execution State ────────────────────────────────
  const [isRunning, setIsRunning] = useState(false);
  const [enginePhase, setEnginePhase] = useState<EnginePhase>("idle");
  const [engineMessage, setEngineMessage] = useState("");
  const [lastEngineError, setLastEngineError] = useState<string | null>(null);

  // ─── Workspace & User State ────────────────────────────────
  const [userName, setUserName] = useState("Rahul");
  const [userEmail, setUserEmail] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>("autonomous");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isAccountsModalOpen, setIsAccountsModalOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  // ─── Loading & Error Feedback ──────────────────────────────
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modeToast, setModeToast] = useState<string | null>(null);

  // ─── Inspector & Studio Navigation ─────────────────────────
  const [inspectedPost, setInspectedPost] = useState<FeedPost | null>(null);
  const [studioSeedPrompt, setStudioSeedPrompt] = useState("");
  const [studioSeedSourceContext, setStudioSeedSourceContext] = useState<ISourceContext | undefined>(undefined);
  const [selectedPublicationId, setSelectedPublicationId] = useState<string | null>(null);

  // ─── AI Provider Readiness & Settings Routing ──────────────
  const [aiReadiness, setAiReadiness] = useState<AiProviderReadiness | null>(null);
  const [isLoadingAiReadiness, setIsLoadingAiReadiness] = useState(true);
  const [settingsSectionRequest, setSettingsSectionRequest] = useState<{
    section: SettingsSection;
    nonce: number;
  } | null>(null);
  const [engineRequiresAiProvider, setEngineRequiresAiProvider] = useState(false);

  const mainRef = useRef<HTMLDivElement>(null);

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
        if (data.user.id) setUserId(data.user.id);
        if (data.user.user_metadata?.sociq_onboarding_completed === true) {
          try {
            localStorage.setItem("sociq_onboarding_completed", "true");
          } catch {}
          if (typeof window !== "undefined" && !new URLSearchParams(window.location.search).get("onboard")) {
            setIsOnboardingOpen(false);
          }
        }
      }
    });
    setMode(getWorkspaceMode());

    // Check if first-time user
    if (typeof window !== "undefined") {
      const completed = localStorage.getItem("sociq_onboarding_completed");
      if (!completed) {
        setIsOnboardingOpen(true);
      }
      setSidebarCollapsed(
        window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true",
      );
    }
  }, []);

  // ─── Sidebar collapse (persisted) + Cmd/Ctrl+B ───────────────
  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "b" || !(event.metaKey || event.ctrlKey)) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      event.preventDefault();
      toggleSidebar();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  // ─── Data Fetching ────────────────────────────────────────
  const refreshAiReadiness = useCallback(async () => {
    // Local-first: keys live in this browser only. If any are stored here,
    // readiness is derived locally; the server-state call is only a legacy
    // fallback for workspaces that still hold a server-stored copy.
    const record = loadLocalLlmKeys();
    if (record.groq || record.gemini) {
      setAiReadiness({
        hasUsableProvider: hasUsableLocalLlmKey(record),
        hasInvalidOrUnreadableProvider: Boolean(
          record.groq?.status === "invalid" || record.gemini?.status === "invalid",
        ),
        isRateLimited: Boolean(
          record.groq?.status === "rate_limited" || record.gemini?.status === "rate_limited",
        ),
      });
      setIsLoadingAiReadiness(false);
      return;
    }
    try {
      const res = await fetch("/api/settings/llm-credentials", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success) {
        setAiReadiness({
          hasUsableProvider: Boolean(data.hasUsableProvider),
          hasInvalidOrUnreadableProvider: Boolean(data.hasInvalidOrUnreadableProvider),
          isRateLimited: Boolean(data.isRateLimited),
        });
      }
    } catch {
      // Keep existing readiness state on transient fetch errors.
    } finally {
      setIsLoadingAiReadiness(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      setLoadError(null);
      const [overviewResult, publicationsResult, automationResult] = await Promise.allSettled([
        getDashboardOverview(),
        getDashboardPublications(),
        fetch("/api/automation/status").then((res) => (res.ok ? res.json() : null)),
      ]);
      void refreshAiReadiness();

      if (overviewResult.status === "rejected") {
        throw overviewResult.reason;
      }

      const overview = overviewResult.value;
      if (overview.status) setStatus(overview.status);
      setPosts(overview.posts || []);
      setTopics(overview.topics || []);
      setActivities(overview.activities || []);
      if (overview.persona) setPersona(overview.persona);
      if (overview.socialAccounts) setSocialAccounts(overview.socialAccounts);
      if (overview.readyPublications) setReadyPublications(overview.readyPublications);

      // Publication records are a separate authority. A failure here means
      // "unknown", never "none": the UI must not claim the calendar is clear.
      setPublications(
        publicationsResult.status === "fulfilled" ? publicationsResult.value : null,
      );

      if (
        automationResult.status === "fulfilled" &&
        automationResult.value?.success &&
        automationResult.value?.stats
      ) {
        setAutomationStats(automationResult.value.stats);
      }
    } catch {
      setLoadError("We couldn't reach your workspace. Check your connection and try again.");
    } finally {
      setIsLoading(false);
    }
  }, [refreshAiReadiness]);

  // Keep AI readiness in sync when browser-local keys change (Settings save/remove).
  useEffect(() => {
    const onLocalKeysChanged = () => void refreshAiReadiness();
    window.addEventListener(LOCAL_LLM_KEYS_EVENT, onLocalKeysChanged);
    return () => window.removeEventListener(LOCAL_LLM_KEYS_EVENT, onLocalKeysChanged);
  }, [refreshAiReadiness]);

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
  const handleRunEngine = useCallback(async (mode: "full" | "discovery" = "full") => {
    setIsRunning(true);
    setLastEngineError(null);
    setEngineRequiresAiProvider(false);
    setEnginePhase("queued");
    setEngineMessage("Starting…");

    const res = await runAutonomousEngine((phase, msg) => {
      setEnginePhase(phase);
      setEngineMessage(msg);
    }, mode);

    if (!res.success) {
      const needsProvider = isAiProviderRequiredError(null, res.error);
      setEngineRequiresAiProvider(needsProvider);
      setLastEngineError(
        needsProvider
          ? "Connect a Groq or Gemini API key in Settings → AI Provider to discover ideas and run AI automation."
          : res.error || "Last run couldn't complete.",
      );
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

  const navigateToAiProviderSettings = useCallback(() => {
    setSettingsSectionRequest({ section: "ai", nonce: Date.now() });
    navigateToTab("settings");
  }, [navigateToTab]);

  const handleSelectTopicToCreate = useCallback(
    (topic: { title: string; url?: string; snippet?: string }) => {
      setStudioSeedPrompt(topic.title);
      setStudioSeedSourceContext({
        title: topic.title,
        url: topic.url,
        text: topic.snippet,
      });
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

  // Dismissing the wizard (Escape, backdrop) must NOT mark setup complete —
  // that would silently discard first-run setup on a stray tap. The modal owns
  // the persisted flag for its explicit "Skip to dashboard" and "Finish" paths.
  const handleCloseOnboarding = useCallback(() => {
    setIsOnboardingOpen(false);
  }, []);

  const handleCloseAccountsModal = useCallback(() => {
    setIsAccountsModalOpen(false);
  }, []);

  // ─── Metrics & Attention Counts ───────────────────────────
  const discoveredCount =
    status?.metrics?.topicsDiscovered ?? (topics.length > 0 ? topics.length : 0);
  const scheduledPublicationCount = publications
    ? publications.filter(isScheduledPublication).length
    : null;
  const confirmedPublicationCount = publications
    ? publications.filter((publication) =>
        isConfirmedPublicationStatus(publication.status),
      ).length
    : null;

  // Attention conditions
  const linkedInNeedsReconnect = socialAccounts.some(
    (account) =>
      account.platform === "linkedin" &&
      Boolean(account.hasApiAuth) &&
      !account.publishingSupported,
  );
  const needsAttentionCount =
    readyPublications.length +
    (socialAccounts.length === 0 ? 1 : 0) +
    (linkedInNeedsReconnect ? 1 : 0) +
    (persona && (!persona.bio?.trim() || (persona.expertise?.length || 0) === 0) ? 1 : 0) +
    (lastEngineError ? 1 : 0);

  // ─────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────

  return (
    <div
      className="sociq-dash flex h-[100dvh] min-h-[100dvh] overflow-hidden text-[var(--dash-text-primary)] antialiased selection:bg-[var(--dash-accent-strong)] selection:text-[var(--dash-berry-deep)]"
      data-sidebar={sidebarCollapsed ? "collapsed" : "expanded"}
    >
      <a
        href="#dash-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-lg focus:bg-[var(--dash-text-primary)] focus:px-4 focus:py-2.5 focus:text-[12px] focus:font-semibold focus:text-[var(--dash-bg)]"
      >
        Skip to content
      </a>

      <ProductTour userId={userId} />
      <SidebarProvider open={!sidebarCollapsed} onOpenChange={(open) => setSidebarCollapsed(!open)} defaultOpen={!sidebarCollapsed} openMobile={mobileNavOpen} onOpenMobileChange={setMobileNavOpen} style={{ "--sidebar-width": "236px", "--sidebar-width-icon": "72px" } as React.CSSProperties}>
      <DashboardSidebar
        activeTab={activeTab}
        onTabChange={navigateToTab}
        mode={mode}
        onModeChange={handleModeToggle}
        userName={userName}
        mobileNavOpen={mobileNavOpen}
        onMobileNavClose={() => setMobileNavOpen(false)}
        needsAttentionCount={needsAttentionCount}
        scheduledCount={scheduledPublicationCount ?? 0}
        collapsed={sidebarCollapsed}
        onCollapsedChange={setSidebarCollapsed}
        onOpenAccountsModal={() => setIsAccountsModalOpen(true)}
        onOpenOnboarding={() => setIsOnboardingOpen(true)}
        enginePhase={enginePhase}
        engineMessage={engineMessage}
        isRunning={isRunning}
        onRunEngine={handleRunEngine}
        lastRunAt={status?.lastRunAt}
        nextScheduledRun={status?.nextScheduledRun}
        lastEngineError={lastEngineError}
        operationalStatus={automationStats?.operationalStatus}
      />

      <SidebarInset
        id="dash-main"
        ref={mainRef}
        className="dash-sheet relative flex min-w-0 flex-1 flex-col overflow-y-auto overflow-x-hidden dash-scroll"
      >
        <DashboardHeader
          activeTab={activeTab}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenAccountsModal={() => setIsAccountsModalOpen(true)}
          onOpenOnboarding={() => setIsOnboardingOpen(true)}
          isRunning={isRunning}
          mobileNavOpen={mobileNavOpen}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={toggleSidebar}
        />

        {modeToast && (
          <div
            className="pointer-events-none fixed left-1/2 top-20 z-[55] -translate-x-1/2 rounded-lg border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] px-4 py-2.5 text-[12px] font-medium text-[var(--dash-text-primary)] shadow-[var(--dash-shadow-md)] motion-safe:animate-[toastIn_0.25s_ease-out]"
            role="status"
            aria-live="polite"
          >
            {modeToast}
          </div>
        )}

        <div className="mx-auto flex w-full max-w-[var(--dash-content-max)] flex-1 flex-col px-5 py-7 sm:px-7 sm:py-9 lg:px-10 lg:py-11">
          {loadError && !isLoading && (
            <section className="max-w-[560px] py-24 sm:py-32" role="alert">
              <p className="dash-eyebrow">Workspace unavailable</p>
              <h1 className="dash-display mt-3 text-[clamp(2.2rem,4vw,3.25rem)] text-[var(--dash-text-primary)]">
                We couldn&apos;t open your workspace.
              </h1>
              <p className="mt-4 text-[14px] leading-relaxed text-[var(--dash-text-secondary)]">
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsLoading(true);
                  refresh();
                }}
                className="dash-btn dash-btn-primary mt-7 h-10"
              >
                Try again
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </section>
          )}

          {isLoading && !loadError && (
            <div
              className="dash-overview"
              role="status"
              aria-busy="true"
              aria-label="Loading your workspace"
            >
              <span className="sr-only">Loading your workspace…</span>
              <div className="dash-hero">
                <div className="flex flex-col justify-center">
                  <div className="dash-skeleton-line w-40" />
                  <div className="dash-skeleton-line mt-4 h-10 w-[min(520px,88%)] rounded-md" />
                  <div className="dash-skeleton-line mt-5 h-3.5 w-[min(440px,72%)]" />
                  <div className="mt-6 flex gap-3">
                    <div className="dash-skeleton-line h-10 w-32 rounded-[var(--dash-radius-md)]" />
                    <div className="dash-skeleton-line h-10 w-28 rounded-[var(--dash-radius-md)]" />
                  </div>
                </div>
                <div className="dash-next-frame">
                  <div className="dash-next-ticket">
                    <div className="dash-skeleton-line w-24" />
                    <div className="dash-skeleton-line mt-6 h-9 w-20 rounded-md" />
                    <div className="dash-skeleton-line mt-6 h-4 w-4/5" />
                    <div className="dash-skeleton-line mt-2 h-4 w-2/3" />
                    <div className="dash-skeleton-line mt-auto" />
                  </div>
                </div>
              </div>

              <div className="dash-attention mt-5">
                <div className="h-[34px] w-[34px] shrink-0 rounded-full bg-[var(--dash-surface-muted)]" />
                <div className="flex min-w-[190px] flex-1 flex-col gap-2">
                  <div className="dash-skeleton-line h-3.5 w-[min(320px,80%)]" />
                  <div className="dash-skeleton-line h-3 w-[min(420px,65%)]" />
                </div>
              </div>

              <div className="dash-workbench mt-9">
                <div className="min-w-0">
                  <div className="border-b border-[var(--dash-divider)] pb-4">
                    <div className="dash-skeleton-line w-24" />
                    <div className="dash-skeleton-line mt-3 h-5 w-36" />
                  </div>
                  <div className="mt-5 flex flex-col gap-4 rounded-[var(--dash-radius-lg)] border border-[var(--dash-divider)] bg-[var(--dash-card)] p-6">
                    <div className="dash-skeleton-line w-36" />
                    <div className="dash-skeleton-line mt-2 h-6 w-[min(460px,90%)]" />
                    <div className="dash-skeleton-line h-3.5 w-full" />
                    <div className="dash-skeleton-line h-3.5 w-[92%]" />
                    <div className="dash-skeleton-line mt-4 h-8 w-24 rounded-[var(--dash-radius-sm)]" />
                  </div>
                  {[0, 1].map((i) => (
                    <div
                      key={i}
                      className="flex items-center gap-4 border-b border-[var(--dash-divider)] py-4"
                    >
                      <div className="h-2 w-2 shrink-0 rounded-full bg-[var(--dash-surface-muted)]" />
                      <div className="flex flex-1 flex-col gap-2">
                        <div className="dash-skeleton-line w-[min(420px,80%)]" />
                        <div className="dash-skeleton-line h-3 w-[min(340px,60%)]" />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col gap-8">
                  <div className="flex flex-col gap-3">
                    <div className="dash-skeleton-line w-24" />
                    <div className="dash-skeleton-line mt-1 h-5 w-40" />
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex flex-col gap-2 border-b border-[var(--dash-divider)] py-4">
                        <div className="dash-skeleton-line w-5" />
                        <div className="dash-skeleton-line h-3.5 w-full" />
                        <div className="dash-skeleton-line h-3 w-2/3" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {!isLoading && !loadError && (
            <>
              <AiProviderBanner
                readiness={aiReadiness}
                isLoading={isLoadingAiReadiness}
                onNavigateToAiSettings={navigateToAiProviderSettings}
              />

              {activeTab === "overview" && (
                <DashboardHome
                  userName={userName}
                  mode={mode}
                  onRunEngine={handleRunEngine}
                  posts={posts}
                  topics={topics}
                  activities={activities}
                  persona={persona}
                  socialAccounts={socialAccounts}
                  readyPublications={readyPublications}
                  publications={publications}
                  lastEngineError={lastEngineError}
                  onNavigate={navigateToTab}
                  onInspectPost={setInspectedPost}
                  onInspectPublication={handleInspectPublication}
                  onSelectTopic={handleSelectTopicToCreate}
                  onOpenAccountsModal={() => setIsAccountsModalOpen(true)}
                  operationalStatus={automationStats?.operationalStatus}
                />
              )}

              {activeTab === "create" && (
                <StudioTab
                  initialPrompt={studioSeedPrompt}
                  initialSourceContext={studioSeedSourceContext}
                  publicationId={selectedPublicationId}
                  onNavigateToCalendar={() => navigateToTab("calendar")}
                  onNavigateToAiSettings={navigateToAiProviderSettings}
                />
              )}

              {activeTab === "discover" && (
                <DiscoverTab
                  topics={topics}
                  onSelectTopic={handleSelectTopicToCreate}
                  onRunEngine={handleRunEngine}
                  isRunning={isRunning}
                  lastRunAt={status?.lastRunAt}
                  engineError={lastEngineError}
                  engineRequiresAiProvider={engineRequiresAiProvider}
                  onNavigateToAiSettings={navigateToAiProviderSettings}
                  onNavigateToCalendar={() => navigateToTab("calendar")}
                />
              )}

              {activeTab === "content" && (
                <ContentTab
                  posts={posts}
                  publications={publications}
                  onInspectPost={setInspectedPost}
                  onInspectPublication={handleInspectPublication}
                  onCreateClick={() => navigateToTab("create")}
                />
              )}

              {activeTab === "calendar" && (
                <CalendarTab
                  posts={posts}
                  onCreateClick={() => navigateToTab("create")}
                  onInspectPublication={handleInspectPublication}
                />
              )}

              {activeTab === "analytics" && (
                <AnalyticsTab
                  posts={posts}
                  discoveredCount={discoveredCount}
                  publishedCount={confirmedPublicationCount}
                  scheduledCount={scheduledPublicationCount}
                  publications={publications}
                  metrics={status?.metrics}
                  activities={activities}
                />
              )}

              {activeTab === "settings" && (
                <SettingsTab
                  userName={userName}
                  userEmail={userEmail}
                  mode={mode}
                  onModeChange={handleModeToggle}
                  status={status}
                  initialPersona={persona}
                  onPersonaChange={(updated) => setPersona(updated)}
                  onOpenOnboarding={() => setIsOnboardingOpen(true)}
                  requestedSection={settingsSectionRequest}
                  onCredentialsChanged={refreshAiReadiness}
                />
              )}
            </>
          )}
        </div>
      </SidebarInset>

      <ContentInspector
        post={inspectedPost}
        onClose={() => setInspectedPost(null)}
      />

      <SocialAccountsModal
        isOpen={isAccountsModalOpen}
        onClose={handleCloseAccountsModal}
        accounts={socialAccounts}
        onAccountsChange={refresh}
      />

      <OnboardingModal
        isOpen={isOnboardingOpen}
        onClose={handleCloseOnboarding}
        onComplete={handleOnboardingComplete}
        userName={userName}
        initialPersona={persona}
        initialSocialAccounts={socialAccounts}
        initialMode={mode}
        onModeChange={handleModeToggle}
      />
      </SidebarProvider>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="sociq-dash flex min-h-[100dvh] items-center justify-center bg-[var(--dash-bg)]">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--dash-accent)] border-t-transparent" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
