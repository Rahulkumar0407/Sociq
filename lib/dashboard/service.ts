/**
 * Dashboard Service Layer
 *
 * Clean abstraction for all dashboard data fetching and mutations.
 * Decouples business logic from React components.
 * All functions are browser-safe and call the existing API routes.
 */

import { fetchWithLocalLlmKeys } from "@/lib/client/localLlmKeys";
import type { FeedPost, StatusView, TopicView, ActivityItem } from "@/app/types";
import { filterPostsByState } from "@/lib/dashboard/post-state";
import {
  ACTIVE_PLATFORMS,
  normalizeRequestedPlatforms,
  PlatformAvailabilityError,
} from "@/lib/platformAvailability";
import type {
  IPersona,
  ISocialAccount,
  IWorkspaceInterest,
  IPublication,
  IGeneratedContentResponse,
  SocialPlatform,
  ContentDepth,
  ISourceContext,
  WritingPreferences,
} from "@/lib/types";

// ─────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────

export type WorkspaceMode = "autonomous" | "manual";

export type PipelineFilter = "all" | "draft" | "scheduled" | "published";

export type EnginePhase =
  | "idle"
  | "queued"
  | "running"
  | "discovering"
  | "evaluating"
  | "researching"
  | "creating"
  | "saving"
  | "complete"
  | "error";

export interface DashboardOverview {
  status: StatusView | null;
  posts: FeedPost[];
  topics: TopicView[];
  activities: ActivityItem[];
  persona: IPersona | null;
  socialAccounts: ISocialAccount[];
  readyPublications: IPublication[];
  automationStats?: import("@/lib/types").IAutomationStats | null;
}

export interface EngineRunResult {
  success: boolean;
  error?: string;
  cycleId?: string;
  discoveredCount?: number;
  publishedPostId?: string;
  alreadyRunning?: boolean;
}

export interface GenerateResult {
  success: boolean;
  data?: IGeneratedContentResponse;
  error?: string;
  /** Controlled platform-rejection code, e.g. PLATFORM_COMING_SOON. */
  code?: string;
  platform?: string;
}

// ─────────────────────────────────────────────────────────────
// Workspace Mode (localStorage persistence + server sync)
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
  // Async server sync
  fetch("/api/automation/status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode }),
  }).catch(() => {
    // Non-blocking fallback
  });
}

/**
 * Authoritative server mode update with rollback support
 */
export async function syncWorkspaceMode(mode: WorkspaceMode): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch("/api/automation/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      if (typeof window !== "undefined") {
        localStorage.setItem(MODE_STORAGE_KEY, mode);
      }
      return { success: true };
    }
    return { success: false, error: data.error || "Failed to update mode." };
  } catch (err) {
    return { success: false, error: "Network error updating mode." };
  }
}

export async function getAutomationStats(): Promise<import("@/lib/types").IAutomationStats | null> {
  try {
    const res = await fetch("/api/automation/status", { cache: "no-store" });
    const data = await res.json();
    if (data.success && data.stats) {
      if (data.stats.activeMode) {
        localStorage.setItem(MODE_STORAGE_KEY, data.stats.activeMode);
      }
      return data.stats;
    }
    return null;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────
// Data Fetching
// ─────────────────────────────────────────────────────────────

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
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

export async function getPersona(): Promise<IPersona | null> {
  try {
    const data = await fetchJson<{ success: boolean; persona: IPersona }>("/api/persona");
    return data.success ? data.persona : null;
  } catch {
    return null;
  }
}

export async function getSocialAccounts(): Promise<ISocialAccount[]> {
  try {
    const data = await fetchJson<{ success: boolean; accounts: ISocialAccount[] }>("/api/social-accounts");
    return data.success && Array.isArray(data.accounts) ? data.accounts : [];
  } catch {
    return [];
  }
}

export async function getReadyPublications(): Promise<IPublication[]> {
  try {
    const data = await fetchJson<{ success: boolean; publications: IPublication[] }>(
      "/api/publications?status=ready_to_publish",
    );
    return data.success && Array.isArray(data.publications) ? data.publications : [];
  } catch {
    return [];
  }
}

/**
 * Confirmed or scheduled publication records for the workspace.
 *
 * This is the only source the dashboard uses for scheduled/published state.
 * Feed posts carry no reliable publication relationship, so their timestamp is
 * never used for these states.
 */
export async function getDashboardPublications(): Promise<IPublication[]> {
  const data = await fetchJson<{ success: boolean; publications: IPublication[] }>(
    "/api/publications?status=scheduled,api_published,user_published,published",
  );
  if (!data.success || !Array.isArray(data.publications)) {
    throw new Error("Publication records could not be loaded.");
  }
  return data.publications;
}

export async function getDashboardOverview(): Promise<DashboardOverview> {
  let consolidatedError: unknown = null;

  try {
    const data = await fetchJson<{
      success: boolean;
      status: StatusView | null;
      posts: FeedPost[];
      topics: TopicView[];
      activities: ActivityItem[];
      persona: IPersona | null;
      socialAccounts: ISocialAccount[];
      readyPublications: IPublication[];
      automationStats?: import("@/lib/types").IAutomationStats | null;
    }>("/api/dashboard/overview");

    if (data.success) {
      if (data.automationStats?.activeMode) {
        localStorage.setItem(MODE_STORAGE_KEY, data.automationStats.activeMode);
      }
      return {
        status: data.status,
        posts: data.posts ?? [],
        topics: data.topics ?? [],
        activities: data.activities ?? [],
        persona: data.persona,
        socialAccounts: data.socialAccounts ?? [],
        readyPublications: data.readyPublications ?? [],
        automationStats: data.automationStats ?? null,
      };
    }

    consolidatedError = new Error("The workspace overview could not be loaded.");
  } catch (err) {
    consolidatedError = err;
    console.warn("Consolidated overview fetch failed, falling back to parallel fetch:", err);
  }

  // Graceful fallback for older deployments. Unlike the lenient per-endpoint
  // helpers above, this keeps track of whether every request failed so the
  // dashboard can show a retry state instead of an empty-looking workspace.
  const settled = await Promise.allSettled([
    fetchJson<StatusView & { success: boolean }>("/api/status"),
    fetchJson<{ posts: FeedPost[] }>("/api/feed"),
    fetchJson<{ topics: TopicView[] }>("/api/topics"),
    fetchJson<{ activities: ActivityItem[] }>("/api/activity"),
    fetchJson<{ success: boolean; persona: IPersona }>("/api/persona"),
    fetchJson<{ success: boolean; accounts: ISocialAccount[] }>("/api/social-accounts"),
    fetchJson<{ success: boolean; publications: IPublication[] }>(
      "/api/publications?status=ready_to_publish",
    ),
  ]);

  if (settled.every((result) => result.status === "rejected")) {
    throw consolidatedError instanceof Error
      ? consolidatedError
      : new Error("Could not load your workspace.");
  }

  const valueOr = <T, F>(result: PromiseSettledResult<T>, fallback: F): T | F =>
    result.status === "fulfilled" ? result.value : fallback;

  const [statusResult, postsResult, topicsResult, activitiesResult, personaResult, accountsResult, publicationsResult] =
    settled;

  const statusData = valueOr(statusResult, null);
  const personaData = valueOr(personaResult, null);
  const accountsData = valueOr(accountsResult, null);
  const publicationsData = valueOr(publicationsResult, null);

  return {
    status: statusData?.success ? statusData : null,
    posts: valueOr(postsResult, { posts: [] }).posts ?? [],
    topics: valueOr(topicsResult, { topics: [] }).topics ?? [],
    activities: valueOr(activitiesResult, { activities: [] }).activities ?? [],
    persona: personaData?.success ? personaData.persona : null,
    socialAccounts:
      accountsData?.success && Array.isArray(accountsData.accounts)
        ? accountsData.accounts
        : [],
    readyPublications:
      publicationsData?.success && Array.isArray(publicationsData.publications)
        ? publicationsData.publications
        : [],
  };
}

// ─────────────────────────────────────────────────────────────
// Social Accounts Management
// ─────────────────────────────────────────────────────────────

export async function connectSocialAccount(input: {
  platform: SocialPlatform;
  accountHandle: string;
  displayName?: string;
  avatarUrl?: string;
  isActive?: boolean;
}): Promise<{ success: boolean; account?: ISocialAccount; error?: string }> {
  try {
    const data = await fetchJson<{ success: boolean; account: ISocialAccount; error?: string }>(
      "/api/social-accounts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    return data;
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function updateSocialAccount(
  id: string,
  update: Partial<ISocialAccount>,
): Promise<{ success: boolean; account?: ISocialAccount; error?: string }> {
  try {
    const data = await fetchJson<{ success: boolean; account: ISocialAccount; error?: string }>(
      `/api/social-accounts/${id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(update),
      },
    );
    return data;
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

export async function disconnectSocialAccount(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const data = await fetchJson<{ success: boolean; error?: string }>(
      `/api/social-accounts/${id}`,
      { method: "DELETE" },
    );
    return data;
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

// ─────────────────────────────────────────────────────────────
// Engine Control with Live Stage Progression
// ─────────────────────────────────────────────────────────────

export async function runAutonomousEngine(
  onProgress?: (phase: EnginePhase, message: string) => void,
  mode: "full" | "discovery" = "full",
): Promise<EngineRunResult> {
  try {
    onProgress?.("queued", "Starting…");

    const res = await fetchWithLocalLlmKeys(`/api/dashboard/run${mode === "discovery" ? "?mode=discovery" : ""}`, { method: "POST" });
    const data = await res.json();

    if (!res.ok && res.status !== 202) {
      const errorMsg = data.error || "Could not start engine.";
      onProgress?.("error", errorMsg);
      return { success: false, error: errorMsg };
    }

    if (data.alreadyRunning) {
      onProgress?.("running", "Engine is already running");
    } else {
      onProgress?.("running", "Engine running");
    }

    const jobId = data.jobId;
    if (!jobId) {
      onProgress?.("complete", "Engine cycle initiated.");
      return { success: true };
    }

    // Poll the single job status endpoint every 2.5 seconds (Requirement 8)
    const pollIntervalMs = 2500;
    const maxPollAttempts = 120; // 5 minutes max
    let attempts = 0;

    while (attempts < maxPollAttempts) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      attempts++;

      try {
        const jobRes = await fetch(`/api/automation/jobs/${jobId}`, { cache: "no-store" });
        if (!jobRes.ok) continue;
        const jobData = await jobRes.json();
        if (!jobData.success || !jobData.job) continue;

        const job = jobData.job;
        const stage = job.progress?.stage;
        const stageMessage = job.progress?.message;

        if (stage === "Completed" || job.status === "completed") {
          onProgress?.("complete", "Engine cycle completed successfully.");
          return {
            success: true,
            cycleId: jobId,
          };
        }

        if (stage === "Failed" || job.status === "failed" || job.status === "dead_letter") {
          const safeError = job.safeError || "Last run couldn't complete.";
          onProgress?.("error", safeError);
          return {
            success: false,
            error: safeError,
          };
        }

        // Map pipeline stage to EnginePhase
        let mappedPhase: EnginePhase = "running";
        if (stage === "Queued") mappedPhase = "queued";
        else if (stage === "Discovering") mappedPhase = "discovering";
        else if (stage === "Evaluating") mappedPhase = "evaluating";
        else if (stage === "Researching") mappedPhase = "researching";
        else if (stage === "Writing") mappedPhase = "creating";
        else if (stage === "Saving") mappedPhase = "saving";

        onProgress?.(mappedPhase, stageMessage || "Working…");
      } catch {
        // Transient network error during poll, continue polling
      }
    }

    onProgress?.("complete", "Engine is continuing in the background.");
    return { success: true, cycleId: jobId };
  } catch {
    onProgress?.("error", "Network connection failed.");
    return { success: false, error: "Network error. Please check your connection." };
  }
}

// ─────────────────────────────────────────────────────────────
// Content Generation (Studio)
// ─────────────────────────────────────────────────────────────

export async function generateContent(
  idea: string,
  opts?: {
    hookStyle?: string;
    contentDepth?: ContentDepth;
    targetMinChars?: number;
    targetMaxChars?: number;
    expandShortDraft?: boolean;
    sourceContext?: ISourceContext;
    writingPreferences?: Partial<WritingPreferences>;
    /** Explicit platform requests are validated locally before any fetch. */
    platforms?: readonly SocialPlatform[];
  },
): Promise<GenerateResult> {
  // Reject an explicit x/instagram request locally, using the same frozen
  // contract as the server, BEFORE any HTTP request is issued. Omitted input
  // normalizes to the active platform set (["linkedin"] only).
  let platforms: SocialPlatform[];
  try {
    platforms = normalizeRequestedPlatforms(
      opts?.platforms ?? ACTIVE_PLATFORMS,
      "generate content",
    );
  } catch (err) {
    if (err instanceof PlatformAvailabilityError) {
      return { success: false, error: err.message, code: err.code, platform: err.platform };
    }
    throw err;
  }

  try {
    const res = await fetchWithLocalLlmKeys("/api/content/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idea,
        // Only active platforms are ever sent; a coming-soon request was
        // already rejected above, so this is always ["linkedin"] today.
        platforms,
        expandShortDraft: opts?.expandShortDraft,
        sourceContext: opts?.sourceContext,
        writingPreferences: opts?.writingPreferences,
        generationConfig: opts
          ? {
              hookStyle: opts.hookStyle,
              contentDepth: opts.contentDepth,
              targetMinChars: opts.targetMinChars,
              targetMaxChars: opts.targetMaxChars,
            }
          : undefined,
      }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      data?: IGeneratedContentResponse;
      error?: string;
      code?: string;
      platform?: string;
    };
    return {
      success: data.success ?? false,
      data: data.data,
      error: data.error,
      ...(data.code ? { code: data.code } : {}),
      ...(data.platform ? { platform: data.platform } : {}),
    };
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
  return filterPostsByState(posts, filter);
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
