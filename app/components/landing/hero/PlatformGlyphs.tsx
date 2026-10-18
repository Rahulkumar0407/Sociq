"use client";

/**
 * PlatformGlyphs — recognisable LinkedIn / X / Instagram marks for the hero's
 * output cards, plus the X verified badge.
 *
 * Drawn inline rather than pulled from the icon set: lucide's `Linkedin`,
 * `Twitter` and `Instagram` are monochrome outline marks, and the hero cards
 * need the platforms' own identity at 20–24px. No new dependency.
 */

import React, { useId } from "react";

export function LinkedInGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="LinkedIn">
      <rect width="24" height="24" rx="5" fill="#0A66C2" />
      <path
        d="M7.35 9.6h2.28v7.5H7.35Zm1.14-3.5a1.32 1.32 0 1 1 0 2.65 1.32 1.32 0 0 1 0-2.65Z"
        fill="#fff"
      />
      <path
        d="M11.6 9.6h2.19v1.03h.03a2.4 2.4 0 0 1 2.16-1.19c2.31 0 2.74 1.52 2.74 3.5v4.16h-2.28v-3.69c0-.88-.02-2.01-1.23-2.01-1.23 0-1.42.96-1.42 1.95v3.75H11.6Z"
        fill="#fff"
      />
    </svg>
  );
}

export function XGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="X">
      <rect width="24" height="24" rx="5" fill="#161616" />
      <path
        d="M18.24 5.5h1.94l-4.24 4.85 4.99 6.6h-3.91l-3.06-4.01-3.5 4.01H5.51l4.53-5.18L5.25 5.5h4.01l2.77 3.66Zm-.68 10.29h1.08L8.92 6.6H7.76Z"
        fill="#fff"
      />
    </svg>
  );
}

/** Bare X mark in `currentColor`, for the conversation card's round badge. */
export function XMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function InstagramGlyph({ className = "" }: { className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const grad = `ig${uid}`;
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="Instagram">
      <defs>
        <radialGradient id={grad} cx="0.28" cy="1.08" r="1.25">
          <stop offset="0%" stopColor="#FFD776" />
          <stop offset="26%" stopColor="#F7A24B" />
          <stop offset="52%" stopColor="#E1306C" />
          <stop offset="78%" stopColor="#C13584" />
          <stop offset="100%" stopColor="#833AB4" />
        </radialGradient>
      </defs>
      <rect x="2.1" y="2.1" width="19.8" height="19.8" rx="5.6" fill="none" stroke={`url(#${grad})`} strokeWidth="1.95" />
      <circle cx="12" cy="12" r="4.15" fill="none" stroke={`url(#${grad})`} strokeWidth="1.95" />
      <circle cx="16.95" cy="7.05" r="1.18" fill={`url(#${grad})`} />
    </svg>
  );
}

export function VerifiedBadge({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="Verified">
      <path
        d="M12 1.6 14.4 4l3.36-.44 1.02 3.24 3.02 1.6-1.02 3.26 1.72 2.9-2.72 2.06-.44 3.36-3.32.34L12 22.4l-2.7-2.08-3.32-.34-.44-3.36L2.82 14.56l1.72-2.9-1.02-3.26 3.02-1.6L7.56 3.56 10.92 4Z"
        fill="#1D9BF0"
      />
      <path d="m10.72 15.5-3.06-3.06 1.36-1.36 1.7 1.7 4.14-4.14 1.36 1.36Z" fill="#fff" />
    </svg>
  );
}
