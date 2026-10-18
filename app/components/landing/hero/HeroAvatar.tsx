"use client";

/**
 * HeroAvatar — small illustrated portrait stand-in for the hero's demo feed.
 *
 * The reference shows photographic avatars. This repository ships no portrait
 * assets, and inventing photographs of people would be worse than drawing
 * them: these are abstract, warm, obviously illustrative. Every face in the
 * hero dashboard is demo content, never a real SOCIQ user.
 */

import React, { useId } from "react";

export type HeroAvatarTone = "amber" | "clay" | "plum" | "sage";

const TONES: Record<HeroAvatarTone, { bg: string; skin: string; hair: string; cloth: string }> = {
  amber: { bg: "#F6D8B4", skin: "#C98A5E", hair: "#3A2318", cloth: "#8A4A33" },
  clay: { bg: "#EFCDB2", skin: "#B87B52", hair: "#2C1A12", cloth: "#42506B" },
  plum: { bg: "#E8CBAE", skin: "#9E6440", hair: "#241209", cloth: "#6B3548" },
  sage: { bg: "#E2D2B8", skin: "#C08A62", hair: "#331F14", cloth: "#4C5C4A" },
};

export default function HeroAvatar({
  tone = "amber",
  className = "",
}: {
  tone?: HeroAvatarTone;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const t = TONES[tone];
  const id = (n: string) => `${tone}${n}${uid}`;

  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={id("bg")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={t.bg} />
          <stop offset="100%" stopColor={t.cloth} stopOpacity="0.32" />
        </linearGradient>
        <clipPath id={id("clip")}>
          <circle cx="24" cy="24" r="24" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id("clip")})`}>
        <rect width="48" height="48" fill={`url(#${id("bg")})`} />
        {/* shoulders */}
        <path d="M4 48c1.6-10.4 9.4-16.4 20-16.4S42.4 37.6 44 48Z" fill={t.cloth} />
        <path d="M20 30.5h8v6.5h-8Z" fill={t.skin} />
        {/* head */}
        <circle cx="24" cy="20" r="9.6" fill={t.skin} />
        {/* hair */}
        <path
          d="M14.6 19.4c-.5-6.2 3.8-10.6 9.4-10.6s9.9 4.4 9.4 10.6c-1-4-4-6-9.4-6s-8.4 2-9.4 6Z"
          fill={t.hair}
        />
        {/* collar */}
        <path d="M24 31.6 27.4 36h-6.8Z" fill="#FFF8EE" opacity="0.75" />
      </g>
    </svg>
  );
}
