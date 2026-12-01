import type { DiscoveredItem, TopicSource } from "@/lib/types";
import { truncate } from "@/lib/agent/text";

interface GitHubRepo {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  forks_count?: number;
  pushed_at?: string;
  created_at?: string;
}

interface GitHubSearchResponse {
  items: GitHubRepo[];
}

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Map one repository to the discovery contract.
 *
 * `stargazers_count` is a CUMULATIVE counter. It is preserved because it is a
 * real provider fact, but it is explicitly flagged as non-qualifying: a
 * popular repository being returned by a `pushed:>` search is not evidence of
 * a current surge. `pushed_at` is the freshness timestamp.
 */
export function mapGitHubRepo(
  repo: GitHubRepo,
  retrievedAt: Date = new Date(),
): DiscoveredItem {
  const pushedAt = repo.pushed_at ? new Date(repo.pushed_at) : undefined;
  const activity =
    typeof repo.stargazers_count === "number" &&
    Number.isFinite(repo.stargazers_count)
      ? {
          kind: "stars" as const,
          value: repo.stargazers_count,
          label:
            typeof repo.forks_count === "number"
              ? `GitHub total stars (cumulative; ${repo.forks_count} forks)`
              : "GitHub total stars (cumulative)",
          qualifiesAsTrendSignal: false,
        }
      : undefined;

  return {
    title: `${repo.full_name}: ${repo.description ?? ""}`,
    url: repo.html_url,
    source: "GitHub" as TopicSource,
    snippet: truncate(
      `${repo.description ?? ""} (${repo.stargazers_count} stars)`,
      400,
    ),
    sourceUpdatedAt:
      pushedAt && Number.isFinite(pushedAt.getTime()) ? pushedAt : undefined,
    providerId: `gh:${repo.full_name}`,
    sourceKey: "GitHub",
    retrievedAt,
    activity,
  };
}

export async function fetchGitHub(limit = 10): Promise<DiscoveredItem[]> {
  const since = isoDaysAgo(20);
  const query = encodeURIComponent(
    `topic:llm topic:ai stars:>30 pushed:>${since}`,
  );
  const url = `https://api.github.com/search/repositories?q=${query}&sort=stars&order=desc&per_page=15`;

  const data = await fetchWithAuth(url);
  const retrievedAt = new Date();
  return data.items
    .filter((r) => r.description)
    .slice(0, limit)
    .map((r) => mapGitHubRepo(r, retrievedAt));
}

/**
 * A rate limit or outage is a SOURCE FAILURE, not an empty result set.
 *
 * Returning `[]` made discovery record `{ ok: true, itemCount: 0 }`, so
 * unauthenticated GitHub rate limiting (HTTP 403) was persisted as a healthy
 * zero-item source — source evidence that overstates coverage. Discovery keeps
 * only the error NAME in persisted evidence, so this carries no request URL or
 * provider body into storage.
 */
class GitHubSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GitHubSourceError";
  }
}

async function fetchWithAuth(url: string): Promise<GitHubSearchResponse> {
  let res: Response;
  const headers: Record<string, string> = {
    "User-Agent": "Byte-Autonomous-Creator",
    Accept: "application/vnd.github+json",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  try {
    res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new GitHubSourceError("GitHub search request failed or timed out");
  }
  if (!res.ok) {
    throw new GitHubSourceError(`GitHub search returned HTTP ${res.status}`);
  }
  return (await res.json()) as GitHubSearchResponse;
}
