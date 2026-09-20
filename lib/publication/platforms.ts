import type { SocialPlatform } from "@/lib/types";

export interface PlatformConfig {
  id: SocialPlatform;
  displayName: string;
  shortName: string;
  charLimit: number;
  warnThreshold: number;
  badgeClass: string;
  accentColor: string;
  copyLabel: string;
  copiedLabel: string;
  openLabel: string;
  webComposerUrl: string;
  supportsMedia: boolean;
  requiresMedia: boolean;
  notes: string;
}

export const PLATFORM_CONFIGS: Record<SocialPlatform, PlatformConfig> = {
  linkedin: {
    id: "linkedin",
    displayName: "LinkedIn",
    shortName: "LI",
    charLimit: 3000,
    warnThreshold: 2800,
    badgeClass: "text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20",
    accentColor: "#0077B5",
    copyLabel: "Copy post",
    copiedLabel: "Copied post!",
    openLabel: "Open LinkedIn ↗",
    webComposerUrl: "https://www.linkedin.com/feed/",
    supportsMedia: true,
    requiresMedia: false,
    notes: "Ideal for technical breakdowns, systems engineering lessons, and strategic perspectives.",
  },
  x: {
    id: "x",
    displayName: "X (Twitter)",
    shortName: "X",
    charLimit: 280,
    warnThreshold: 260,
    badgeClass: "text-[var(--dash-text-primary)] bg-black/[0.04] dark:bg-white/[0.06] border-[var(--dash-divider)]",
    accentColor: "#000000",
    copyLabel: "Copy post",
    copiedLabel: "Copied post!",
    openLabel: "Open X ↗",
    webComposerUrl: "https://x.com/compose/post",
    supportsMedia: true,
    requiresMedia: false,
    notes: "Concise, punchy insights with strong hook and immediate value delta.",
  },
  instagram: {
    id: "instagram",
    displayName: "Instagram",
    shortName: "IG",
    charLimit: 2200,
    warnThreshold: 2000,
    badgeClass: "text-pink-600 dark:text-pink-400 bg-pink-500/10 border-pink-500/20",
    accentColor: "#E1306C",
    copyLabel: "Copy caption",
    copiedLabel: "Copied caption!",
    openLabel: "Open Instagram ↗",
    webComposerUrl: "https://www.instagram.com/",
    supportsMedia: true,
    requiresMedia: true,
    notes: "Visual slides / carousels accompanied by formatted caption and hashtag breakdown.",
  },
  facebook: {
    id: "facebook",
    displayName: "Facebook",
    shortName: "FB",
    charLimit: 5000,
    warnThreshold: 4500,
    badgeClass: "text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-500/20",
    accentColor: "#1877F2",
    copyLabel: "Copy post",
    copiedLabel: "Copied post!",
    openLabel: "Open Facebook ↗",
    webComposerUrl: "https://www.facebook.com/",
    supportsMedia: true,
    requiresMedia: false,
    notes: "Community discussion and long-form updates.",
  },
  threads: {
    id: "threads",
    displayName: "Threads",
    shortName: "TH",
    charLimit: 500,
    warnThreshold: 450,
    badgeClass: "text-[var(--dash-text-primary)] bg-black/[0.04] dark:bg-white/[0.06] border-[var(--dash-divider)]",
    accentColor: "#000000",
    copyLabel: "Copy post",
    copiedLabel: "Copied post!",
    openLabel: "Open Threads ↗",
    webComposerUrl: "https://www.threads.net/",
    supportsMedia: true,
    requiresMedia: false,
    notes: "Conversational thoughts and quick developer updates.",
  },
  generic: {
    id: "generic",
    displayName: "Generic / Web",
    shortName: "WEB",
    charLimit: 5000,
    warnThreshold: 4500,
    badgeClass: "text-[var(--dash-text-secondary)] bg-black/[0.04] dark:bg-white/[0.06] border-[var(--dash-divider)]",
    accentColor: "#64748B",
    copyLabel: "Copy content",
    copiedLabel: "Copied!",
    openLabel: "Open Web ↗",
    webComposerUrl: "",
    supportsMedia: true,
    requiresMedia: false,
    notes: "Platform-agnostic publication format.",
  },
};

export function getPlatformConfig(platform?: SocialPlatform | string): PlatformConfig {
  if (platform && platform in PLATFORM_CONFIGS) {
    return PLATFORM_CONFIGS[platform as SocialPlatform];
  }
  return PLATFORM_CONFIGS.generic;
}
