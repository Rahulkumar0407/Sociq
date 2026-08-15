/**
 * Dashboard Service Layer
 *
 * Clean abstraction for all dashboard data fetching and mutations.
 * Decouples business logic from React components.
 * All functions are browser-safe and call the existing API routes.
 */

import type { FeedPost, StatusView, TopicView, ActivityItem } from "@/app/types";

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export type WorkspaceMode = "autonomous" | "manual";

export type PipelineFilter = "all" | "draft" | "scheduled" | "published";

export interface DashboardOverview {
  status: StatusView | null;
  posts: FeedPost[];
  topics: TopicView[];
  activities: ActivityItem[];
}

export interface EngineRunResult {
  success: boolean;
  error?: string;
}

export interface GenerateResult {
  success: boolean;
  data?: {
    canonical?: { idea: string; content: string };
    variants?: Record<string, { text: string; platform: string }>;
  };
  error?: string;
}

// ─────────────────────────────────────────────────────────────
// Workspace Mode (localStorage persistence)
// ─────────────────────────────────────────────────────────────

const MODE_STORAGE_KEY = "sociq_workspace_mode";

export function getWorkspaceMode(): WorkspaceMode {
  if (typeof window === "undefined") return "autonomous";
  const stored = localStorage.getItem(MODE_STORAGE_KEY);
  if (stored === "manual") return "manual";
  return "autonomous";
}

export function setWorkspaceMode(mode: WorkspaceMode): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(MODE_STORAGE_KEY, mode);
}

// ─────────────────────────────────────────────────────────────
// Data Fetching
// ─────────────────────────────────────────────────────────────

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function getEngineStatus(): Promise<StatusView | null> {
  try {
    const data = await fetchJson<StatusView & { success: boolean }>("/api/status");
    if (!data.success) return null;
    return data;
  } catch {
    return null;
  }
}

export async function getContentPipeline(limit = 50): Promise<FeedPost[]> {
  try {
    const data = await fetchJson<{ posts: FeedPost[] }>("/api/feed");
    return (data.posts ?? []).slice(0, limit);
  } catch {
    return [];
  }
}

export async function getDiscoveredTopics(): Promise<TopicView[]> {
  try {
    const data = await fetchJson<{ topics: TopicView[] }>("/api/topics");
    return data.topics ?? [];
  } catch {
    return [];
  }
}

export async function getActivityFeed(limit = 50): Promise<ActivityItem[]> {
  try {
    const data = await fetchJson<{ activities: ActivityItem[] }>("/api/activity");
    return (data.activities ?? []).slice(0, limit);
  } catch {
    return [];
  }
}

export async function getDashboardOverview(): Promise<DashboardOverview> {
  const [status, posts, topics, activities] = await Promise.all([
    getEngineStatus(),
    getContentPipeline(),
    getDiscoveredTopics(),
    getActivityFeed(),
  ]);
  return { status, posts, topics, activities };
}

// ─────────────────────────────────────────────────────────────
// Engine Control
// ─────────────────────────────────────────────────────────────

export async function runAutonomousEngine(): Promise<EngineRunResult> {
  try {
    const res = await fetch("/api/dashboard/run", { method: "POST" });
    const data = await res.json();
    return { success: data.success ?? false, error: data.error };
  } catch {
    return { success: false, error: "Network error. Please check your connection." };
  }
}

// ─────────────────────────────────────────────────────────────
// Content Generation (Studio)
// ─────────────────────────────────────────────────────────────

export async function generateContent(idea: string): Promise<GenerateResult> {
  try {
    const res = await fetch("/api/content/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idea }),
    });
    const data = await res.json();
    return { success: data.success ?? false, data: data.data, error: data.error };
  } catch {
    return { success: false, error: "Content generation failed. Please try again." };
  }
}

// ─────────────────────────────────────────────────────────────
// Pipeline Filtering
// ─────────────────────────────────────────────────────────────

export function filterPipeline(
  posts: FeedPost[],
  filter: PipelineFilter,
): FeedPost[] {
  if (filter === "all") return posts;
  // Posts from the API may not have an explicit "status" field,
  // so we infer from publishedAt and scheduling metadata.
  return posts.filter((p) => {
    const hasPublished = !!p.publishedAt;
    switch (filter) {
      case "published":
        return hasPublished;
      case "draft":
        return !hasPublished;
      case "scheduled":
        // For now, treat posts with a future publishedAt as scheduled
        if (!p.publishedAt) return false;
        return new Date(p.publishedAt) > new Date();
      default:
        return true;
    }
  });
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

export function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function formatRelativeTime(dateStr?: string | Date | null): string {
  if (!dateStr) return "—";
  const date = new Date(dateStr);
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffMin = Math.round(diffMs / 60000);

  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatTimeUntil(dateStr?: string | Date | null): string {
  if (!dateStr) return "~30 min";
  const date = new Date(dateStr);
  const now = Date.now();
  const diffMs = date.getTime() - now;
  if (diffMs < 0) return "soon";
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 60) return `~${diffMin} min`;
  const diffHr = Math.round(diffMin / 60);
  return `~${diffHr}h`;
}
