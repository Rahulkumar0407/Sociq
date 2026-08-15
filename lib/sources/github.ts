import type { DiscoveredItem, TopicSource } from "@/lib/types";
import { truncate } from "@/lib/agent/text";

interface GitHubRepo {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
}

interface GitHubSearchResponse {
  items: GitHubRepo[];
}

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export async function fetchGitHub(limit = 10): Promise<DiscoveredItem[]> {
  const since = isoDaysAgo(20);
  const query = encodeURIComponent(
    `topic:llm topic:ai stars:>30 pushed:>${since}`,
  );
  const url = `https://api.github.com/search/repositories?q=${query}&sort=stars&order=desc&per_page=15`;

  const res = await fetchWithAuth(url);
  if (!res) return [];
  const data = res as GitHubSearchResponse;
  return data.items
    .filter((r) => r.description)
    .slice(0, limit)
    .map((r) => ({
      title: `${r.full_name}: ${r.description ?? ""}`,
      url: r.html_url,
      source: "GitHub" as TopicSource,
      snippet: truncate(
        `${r.description ?? ""} (${r.stargazers_count} stars)`,
        400,
      ),
    }));
}

async function fetchWithAuth(
  url: string,
): Promise<GitHubSearchResponse | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Byte-Autonomous-Creator",
        Accept: "application/vnd.github+json",
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as GitHubSearchResponse;
  } catch {
    return null;
  }
}
