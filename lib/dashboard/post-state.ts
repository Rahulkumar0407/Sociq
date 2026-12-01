import type { FeedPost } from "@/app/types";
import type { IPublication, PublicationStatus } from "@/lib/types";

/**
 * Publication truth lives on IPublication, never on FeedPost.publishedAt.
 *
 * Feed posts are generated writing records. They have no persisted link to a
 * content variant or publication, so their timestamp can never prove that a
 * social post went live. A feed post stays Draft until a publication record
 * is explicitly associated with it.
 */

export const PUBLICATION_STATUS_LABEL: Record<PublicationStatus, string> = {
  draft: "Draft",
  approved: "Approved",
  scheduled: "Scheduled",
  ready_to_publish: "Ready to publish",
  user_published: "Published (manual)",
  api_published: "API published",
  missed: "Missed",
  cancelled: "Cancelled",
  queued: "Queued",
  publishing: "Publishing",
  reconciling: "Reconciling",
  published: "Published",
  failed: "Failed",
};

export function publicationStatusLabel(status?: string): string {
  if (status && status in PUBLICATION_STATUS_LABEL) {
    return PUBLICATION_STATUS_LABEL[status as PublicationStatus];
  }
  return "Unknown";
}

export type PostStateTone = "neutral" | "accent" | "success" | "warning" | "danger";

export interface PostState {
  label: string;
  dot: string;
  date: string;
  tone: PostStateTone;
  isPublished: boolean;
  liveUrl: string | null;
}

export type PostFilter = "all" | "draft" | "scheduled" | "published";

const TONE_DOT: Record<PostStateTone, string> = {
  neutral: "var(--dash-text-tertiary)",
  accent: "var(--dash-accent-strong)",
  success: "var(--dash-success)",
  warning: "var(--dash-warning)",
  danger: "var(--dash-danger)",
};

function parseDate(value?: string | Date | null): number | null {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

export function formatPostedAt(date: Date, now = Date.now()): string {
  const time = date.getTime();
  if (Number.isNaN(time)) return "Unknown";
  const diffMs = now - time;
  if (diffMs < 0) return "Just now";
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatScheduledAt(time: number): string {
  return new Date(time).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Resolve the state of generated feed content.
 *
 * `publishedAt` is a legacy generation timestamp. It is displayed as a
 * creation time and never interpreted as a social publication. There is no
 * reliable post-to-publication key in the current data model, so a feed post
 * is a Draft for publication purposes.
 */
export function resolvePostState(
  post: Pick<FeedPost, "publishedAt">,
  now = Date.now(),
): PostState {
  const created = parseDate(post.publishedAt);
  return {
    label: "Draft",
    dot: TONE_DOT.neutral,
    date: created !== null && created <= now
      ? `Created ${formatPostedAt(new Date(created), now)}`
      : "Created",
    tone: "neutral",
    isPublished: false,
    liveUrl: null,
  };
}

export function filterPostsByState(
  posts: FeedPost[],
  filter: PostFilter,
): FeedPost[] {
  if (filter === "all" || filter === "draft") return posts;
  return [];
}

export function isConfirmedPublicationStatus(status?: PublicationStatus): boolean {
  return (
    status === "api_published" ||
    status === "user_published" ||
    status === "published"
  );
}

export function isScheduledPublication(publication: IPublication): boolean {
  return publication.status === "scheduled";
}

export function publicationConfirmedAt(
  publication: IPublication,
): Date | null {
  if (!isConfirmedPublicationStatus(publication.status)) return null;
  if (publication.status === "user_published") {
    const userTime = parseDate(publication.userPublishedAt);
    if (userTime !== null) return new Date(userTime);
  }
  const published = parseDate(publication.publishedAt);
  return published !== null ? new Date(published) : null;
}

/**
 * Only a terminal, confirmed publication with a valid http(s) destination
 * gets a live action. A status or a source article URL is not a destination.
 */
export function getPublicationLiveUrl(publication: IPublication): string | null {
  if (!isConfirmedPublicationStatus(publication.status)) return null;
  const raw = publication.externalUrl?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function resolvePublicationState(
  publication: IPublication,
  now = Date.now(),
): PostState {
  const label = publicationStatusLabel(publication.status);
  const confirmed = isConfirmedPublicationStatus(publication.status);
  const liveUrl = getPublicationLiveUrl(publication);

  let tone: PostStateTone = "neutral";
  let date = label;

  if (confirmed) {
    tone = "success";
    const confirmedAt = publicationConfirmedAt(publication);
    date = confirmedAt
      ? `Published ${formatPostedAt(confirmedAt, now)}`
      : "Publication date unavailable";
  } else if (publication.status === "scheduled") {
    tone = "accent";
    const scheduled = parseDate(publication.scheduledAt);
    date = scheduled !== null ? `For ${formatScheduledAt(scheduled)}` : "Time not set";
  } else if (publication.status === "ready_to_publish") {
    tone = "warning";
    const ready = parseDate(publication.readyAt);
    date = ready !== null ? `Ready ${formatPostedAt(new Date(ready), now)}` : "Ready for review";
  } else if (publication.status === "failed") {
    tone = "danger";
  } else if (publication.status === "missed") {
    tone = "warning";
  } else if (
    publication.status === "publishing" ||
    publication.status === "reconciling" ||
    publication.status === "queued"
  ) {
    tone = "accent";
  }

  return {
    label,
    dot: TONE_DOT[tone],
    date,
    tone,
    isPublished: confirmed,
    liveUrl,
  };
}
