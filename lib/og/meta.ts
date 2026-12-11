/**
 * Share-card metadata shared by the rendered image and the document head.
 *
 * Kept free of `next/og` and `node:fs` imports so `app/layout.tsx` can import
 * the alt text and dimensions without pulling the image renderer into the
 * page bundle.
 */

export const ogSize = { width: 1200, height: 630 } as const;

/** Plain, stable public URL — no build hash, no dynamic route. */
export const ogImagePath = "/og-image.png";

export const ogAlt =
  "SOCIQ: a tool to find interesting ideas, write in your own voice, and share them. Live on LinkedIn, with X and Instagram coming soon.";
