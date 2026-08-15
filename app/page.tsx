"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getBrowserSupabaseClient } from "@/lib/supabase/client";
import type {
  ActivityItem,
  FeedPost,
  StatusView,
  TopicView,
} from "@/app/types";
import LandingPage from "@/app/components/LandingPage";
import AgentHeader from "@/app/components/AgentHeader";
import AnalyticsCards from "@/app/components/AnalyticsCards";
import ActivityFeed from "@/app/components/ActivityFeed";
import SocialFeed from "@/app/components/SocialFeed";
import EditorialDrawer from "@/app/components/EditorialDrawer";
import ManualTriggerButton from "@/app/components/ManualTriggerButton";
import WorkspaceSwitcher from "@/app/components/WorkspaceSwitcher";
import SemanticMemoryGraph from "@/app/components/ui/SemanticMemoryGraph";
import SourceIntelligenceCard from "@/app/components/ui/SourceIntelligenceCard";
import GlowingBackdrop from "@/app/components/ui/GlowingBackdrop";
import { ShieldCheck, RefreshCw, Radio, Brain, Shield, LayoutDashboard, Home } from "lucide-react";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export default function Dashboard() {
  const [sessionStatus, setSessionStatus] = useState<
    "loading" | "authenticated" | "unauthenticated"
  >("loading");
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"landing" | "command">("landing");
  const [status, setStatus] = useState<StatusView | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [topics, setTopics] = useState<TopicView[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [intelligenceView, setIntelligenceView] = useState<"memory" | "sources">("memory");

  const refresh = useCallback(async () => {
    try {
      const [s, f, a, t] = await Promise.all([
        getJson<StatusView & { success: boolean }>("/api/status"),
        getJson<{ posts: FeedPost[] }>("/api/feed"),
        getJson<{ activities: ActivityItem[] }>("/api/activity"),
        getJson<{ topics: TopicView[] }>("/api/topics"),
      ]);
      setStatus(s);
      setPosts(f.posts ?? []);
      setActivities(a.activities ?? []);
      setTopics(t.topics ?? []);
      setError(null);
      setLastSync(new Date());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const runCycle = useCallback(async () => {
    setIsRunning(true);
    try {
      await fetch("/api/agent/run", { method: "POST" });
    } catch {
      // ignore network errors; refresh will reconcile state
    } finally {
      await refresh();
      setIsRunning(false);
    }
  }, [refresh]);

  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return;
      setSessionStatus(data.user ? "authenticated" : "unauthenticated");
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionStatus(session?.user ? "authenticated" : "unauthenticated");
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (sessionStatus === "unauthenticated") router.replace("/login");
  }, [router, sessionStatus]);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    refresh();
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, [refresh, sessionStatus]);

  if (sessionStatus !== "authenticated") {
    return <main className="min-h-screen bg-slate-50" />;
  }

  return (
    <div className="min-h-screen w-full relative bg-[#f8fafc] text-[#0f172a]">
      {/* 3D Atmospheric Background */}
      <GlowingBackdrop />

      {/* Top Navigation Header */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          {/* Logo & Identity */}
          <button
            onClick={() => setActiveTab("landing")}
            className="flex items-center gap-2.5 hover:opacity-90 transition-opacity"
          >
            <div className="w-8 h-8 rounded-xl bg-sky-600 flex items-center justify-center text-white shadow-sm font-bold text-base">
              B
            </div>
            <div className="flex flex-col text-left">
              <span className="text-base font-extrabold tracking-tight text-slate-900 leading-tight">
                Byte
              </span>
              <span className="text-[0.65rem] font-mono text-slate-500 uppercase tracking-wider font-semibold">
                Autonomous AI Engineer
              </span>
            </div>
          </button>

          {/* Navigation Mode Switcher */}
          <nav className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100/80 border border-slate-200">
            <button
              onClick={() => setActiveTab("landing")}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                activeTab === "landing"
                  ? "bg-white text-sky-700 shadow-sm font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              <span>Landing & Motto</span>
            </button>

            <button
              onClick={() => setActiveTab("command")}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                activeTab === "command"
                  ? "bg-white text-sky-700 shadow-sm font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Command Center</span>
            </button>
          </nav>

          {/* Action & Live Status */}
          <div className="flex items-center gap-2.5">
            <WorkspaceSwitcher onWorkspaceChanged={refresh} />
            <div className="hidden sm:block">
              <ManualTriggerButton onRun={runCycle} isRunning={isRunning} />
            </div>
          </div>
        </div>
      </header>

      {/* Main Body Content */}
      <main className="max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-8 flex flex-col gap-6 relative">
        {activeTab === "landing" ? (
          <LandingPage
            status={status}
            posts={posts}
            topics={topics}
            onEnterCommandCenter={() => setActiveTab("command")}
            onRunCycle={runCycle}
            isRunning={isRunning}
          />
        ) : (
          <>
            {/* Living Telemetry Header with 3D Neural Core */}
            <AgentHeader status={status} />

            {/* Action Hub & Real-Time Sync Bar */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <ManualTriggerButton onRun={runCycle} isRunning={isRunning} />
                <EditorialDrawer
                  topics={topics}
                  trigger={
                    <button className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-white/80 hover:bg-white text-xs md:text-sm font-mono font-medium text-slate-700 transition-all shadow-2xs">
                      <ShieldCheck className="w-4 h-4 text-sky-600" />
                      <span>Editorial Rejection Audit</span>
                      <span className="text-[0.7rem] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold border border-slate-200">
                        {topics.filter((t) => t.status === "REJECTED").length}
                      </span>
                    </button>
                  }
                />
              </div>

              <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                {error ? (
                  <span className="text-rose-600 flex items-center gap-1.5 font-medium">
                    <Radio className="w-3.5 h-3.5 animate-pulse" />
                    Sync Error: {error}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-slate-500">
                    <RefreshCw className="w-3.5 h-3.5 text-sky-600 animate-spin" />
                    <span>Live Telemetry</span>
                    <span>&bull;</span>
                    <span>{lastSync ? lastSync.toLocaleTimeString() : "Syncing…"}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Cybernetic Selectivity & Analytics HUD */}
            <AnalyticsCards status={status} />

            {/* Cognitive Intelligence Tabs: Semantic Memory vs Source Verification */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setIntelligenceView("memory")}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-mono font-medium transition-all ${
                      intelligenceView === "memory"
                        ? "bg-sky-100 border border-sky-300 text-sky-800 font-bold shadow-2xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                    }`}
                  >
                    <Brain className="w-3.5 h-3.5 text-sky-600" />
                    <span>Semantic Memory Clusters</span>
                  </button>

                  <button
                    onClick={() => setIntelligenceView("sources")}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-mono font-medium transition-all ${
                      intelligenceView === "sources"
                        ? "bg-emerald-100 border border-emerald-300 text-emerald-800 font-bold shadow-2xs"
                        : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Source Verification & Confidence</span>
                  </button>
                </div>

                <span className="text-[0.7rem] font-mono text-slate-400 hidden sm:inline-block">
                  Cognitive Layer v2.0
                </span>
              </div>

              {intelligenceView === "memory" ? (
                <SemanticMemoryGraph />
              ) : (
                <SourceIntelligenceCard />
              )}
            </div>

            {/* Main 3-Column Command Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Left 2 Columns: Published Editorial Feed */}
              <div className="lg:col-span-2">
                <SocialFeed posts={posts} />
              </div>

              {/* Right 1 Column: Live Autonomous Telemetry Console */}
              <div className="lg:col-span-1 sticky top-20">
                <ActivityFeed activities={activities} />
              </div>
            </div>
          </>
        )}

        {/* Footer */}
        <footer className="mt-8 pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-slate-500 text-center sm:text-left">
          <div>
            Byte &mdash; Autonomous AI Systems Engineer &bull; Continuous 48h Execution
          </div>
          <div className="flex items-center gap-2 text-slate-500">
            <span>Three.js 3D WebGL</span>
            <span>&bull;</span>
            <span>Next.js 16</span>
            <span>&bull;</span>
            <span>Gemini Intelligence</span>
          </div>
        </footer>
      </main>
    </div>
  );
}
