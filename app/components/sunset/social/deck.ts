/**
 * Deck model for the social hero.
 *
 * The deck keeps one physical arrangement: the active platform card sits
 * front and centre, its two siblings peek behind on the left and right. The
 * ring order below decides which sibling takes which side, so switching
 * always reads as the same shuffle: right card slides in, front card slides
 * out to the left, left card rotates around the back.
 */

export type PlatformKey = "linkedin" | "twitter" | "instagram";

/** Ring order — also the tab order. */
export const PLATFORM_ORDER: readonly PlatformKey[] = [
  "linkedin",
  "twitter",
  "instagram",
];

export type DeckRole = "active" | "left" | "right";

/** Which role each platform plays while `active` is in front. */
export function deckRoles(active: PlatformKey): Record<PlatformKey, DeckRole> {
  const i = PLATFORM_ORDER.indexOf(active);
  const right = PLATFORM_ORDER[(i + 1) % PLATFORM_ORDER.length];
  const roles = {} as Record<PlatformKey, DeckRole>;
  for (const key of PLATFORM_ORDER) {
    roles[key] =
      key === active ? "active" : key === right ? "right" : "left";
  }
  return roles;
}

/**
 * Clamp a post to the X character budget, appending an ellipsis when the
 * loaded take overflows a single post.
 */
export function clampPost(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1).trimEnd()}\u2026`;
}

/** "Priya Anand" → "PA" for avatar monograms. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** Compact engagement counts ("2,041", "18.2K" passes through). */
export function formatEngagement(value: number): string {
  return value.toLocaleString("en-US");
}
