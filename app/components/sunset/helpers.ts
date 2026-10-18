"use client";

/**
 * Small client helpers shared by the landing page's interactive surfaces.
 */

/**
 * Copy text to the clipboard with a `textarea` fallback for insecure
 * contexts. Resolves `true` when the text is on the clipboard.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }

  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Format an engagement count the way the reference does (4,201 / 1.4k). */
export function formatCount(value: number): string {
  if (value < 10_000) return value.toLocaleString("en-US");
  return `${(value / 1000).toFixed(1)}k`;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
