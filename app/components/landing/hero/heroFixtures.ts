/**
 * Hero demo data.
 *
 * Every string below is ILLUSTRATIVE DEMO CONTENT for the hero product
 * preview. Nothing here is captured telemetry, a real SOCIQ account, a real
 * conversation, or a customer result. Topic labels, post counts, drafts and
 * the social post are placeholders written to match the reference
 * composition — not measurements.
 */

import type { MockArtVariant } from "./MockArt";
import type { HeroAvatarTone } from "./HeroAvatar";

export interface HeroTopic {
  id: string;
  name: string;
  posts: string;
  art: MockArtVariant;
}

/** Trending conversations shown in the hero's discovery panel. */
export const heroTopics: readonly HeroTopic[] = [
  { id: "ai-students", name: "AI tools for students", posts: "12.4K posts", art: "dusk" },
  { id: "remote-work", name: "Remote work habits", posts: "8.1K posts", art: "peaks" },
  { id: "indie-hackers", name: "Indie hacker stories", posts: "6.3K posts", art: "desk" },
  { id: "productivity", name: "Productivity systems", posts: "5.2K posts", art: "workspace" },
  { id: "creator-economy", name: "Creator economy", posts: "4.7K posts", art: "creator" },
] as const;

/** The seed draft a creator is working from in the hero's compose panel. */
export const heroDraft =
  "Here's a simple framework I use to stay consistent with content without burning out...";

/** Compact rewrite controls under the draft. */
export const heroDraftActions = [
  { id: "shorten", label: "Shorten" },
  { id: "casual", label: "Make it casual" },
  { id: "examples", label: "Add examples" },
] as const;

/** Voice selector label. */
export const heroVoiceLabel = "Use your voice";

export interface HeroPlatformOutput {
  id: "linkedin" | "x" | "instagram";
  name: string;
  body: string;
  lines?: readonly string[];
  tail?: string;
  art: MockArtVariant;
  artTone?: "wide" | "tall" | "grid";
  gridSecond?: MockArtVariant;
  /** Planned channels appear as illustrative previews only, never as active outputs. */
  comingSoon?: boolean;
}

/**
 * Illustrative previews of the same demo draft. Only LinkedIn is an active
 * output; X and Instagram are marked Coming Soon and produce no draft.
 */
export const heroOutputs: readonly HeroPlatformOutput[] = [
  {
    id: "linkedin",
    name: "LinkedIn",
    body: "Here's a simple framework I use to stay consistent with content without burning out....",
    art: "room",
    artTone: "wide",
  },
  {
    id: "x",
    name: "X (Twitter)",
    comingSoon: true,
    body: "A simple framework I use to stay consistent with content without burning out. 📝",
    lines: ["1/ Find topics", "2/ Write in your voice", "3/ Keep it simple"],
    art: "mountain",
    artTone: "tall",
  },
  {
    id: "instagram",
    name: "Instagram",
    comingSoon: true,
    body: "Stay consistent with content without burning out. ✨",
    tail: "Here's my simple framework →",
    art: "laptop",
    artTone: "grid",
    gridSecond: "plum",
  },
] as const;

/** The floating social post preview. Demo content. */
export const heroConversation = {
  label: "Top conversation",
  platform: "x" as const,
  author: { name: "Aryan", handle: "@aryanbuilds", time: "· 2h", tone: "clay" as HeroAvatarTone },
  body: "I've been using AI tools to speed up my workflow. The biggest change has been how I approach content creation...",
  metrics: { likes: "24", replies: "112", reposts: "28" },
} as const;

/** Voice-picker face row in the compose panel header. */
export const heroVoiceFaces: readonly HeroAvatarTone[] = ["amber", "clay", "plum"] as const;

/** Bottom-left hero feature row. */
export const heroFeatures = [
  { id: "topics", icon: "search", line1: "Relevant", line2: "topic ideas" },
  { id: "voice", icon: "pencil", line1: "In your", line2: "voice" },
  { id: "channels", icon: "layers", line1: "Ready for", line2: "LinkedIn" },
  { id: "schedule", icon: "calendar", line1: "Schedule", line2: "and publish" },
] as const;

/** Vertical workspace navigation in the hero dashboard. */
export const heroSidebarItems = [
  { id: "discover", label: "Discover", icon: "search", active: true },
  { id: "create", label: "Create", icon: "pencil", active: false },
  { id: "adapt", label: "Adapt", icon: "layers", active: false },
  { id: "schedule", label: "Schedule", icon: "calendar", active: false },
  { id: "library", label: "Library", icon: "archive", active: false },
] as const;
