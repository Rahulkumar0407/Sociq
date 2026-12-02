import type { ScoreBreakdown } from "@/lib/types";

export interface FeedPost {
  _id: string;
  title: string;
  content: string;
  summary: string;
  whySelected: string;
  whyNow: string;
  sources: string[];
  editorialScore: number;
  scoreBreakdown: ScoreBreakdown;
  persona: string;
  keyTakeaways: string[];
  /** Generation timestamp; never proof of a social publication. */
  publishedAt: string;
  topic?: { title: string; url: string; source: string };
}

export interface StatusView {
  status: "idle" | "processing";
  isProcessing: boolean;
  persona: string;
  lastDiscoveryAt?: string;
  lastPublicationAt?: string;
  lastRunAt?: string;
  nextScheduledRun: string;
  metrics: {
    topicsDiscovered: number;
    topicsRejected: number;
    topicsQueued: number;
    postsPublished: number;
    duplicatesAvoided: number;
    rejectionRate: string;
  };
}

export interface ActivityItem {
  _id: string;
  timestamp: string;
  event: string;
  topicTitle?: string;
  topicUrl?: string;
  score?: number;
  reason?: string;
  postId?: string;
  metadata?: Record<string, unknown>;
}

export type TopicDecision = "ACCEPT" | "REJECT" | "PENDING";

export interface TopicView {
  _id: string;
  title: string;
  url: string;
  snippet?: string;
  source: string;
  status: string;
  editorialScore?: number;
  editorialAngle?: string;
  scoreBreakdown?: ScoreBreakdown;
  rejectionReason?: string;
  acceptanceReason?: string;
  discoveredAt: string;
  decision: TopicDecision;
}
