"use client";

import React from "react";

interface SociqLogoProps {
  variant?: "full" | "mark" | "wordmark";
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  theme?: "light" | "dark" | "auto";
}

export default function SociqLogo({
  variant = "full",
  size = "md",
  className = "",
  theme = "auto",
}: SociqLogoProps) {
  // Height & scale mappings
  const heightMap = {
    sm: "h-6",
    md: "h-8",
    lg: "h-10",
    xl: "h-12",
  };

  const currentHeight = heightMap[size] || "h-8";

  // Text color based on theme
  const textColorClass =
    theme === "dark"
      ? "text-white fill-white"
      : theme === "light"
      ? "text-[#111318] fill-[#111318]"
      : "text-slate-900 dark:text-white fill-slate-900 dark:fill-white";

  // Gradient definitions for the 3D ribbon S-mark
  const SMarkSvg = (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-full w-auto aspect-square flex-shrink-0"
    >
      <defs>
        {/* Top ribbon gradient: cyan to indigo/violet */}
        <linearGradient id="sociq-top-grad" x1="10" y1="20" x2="105" y2="55" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00C6FF" />
          <stop offset="45%" stopColor="#0072FF" />
          <stop offset="100%" stopColor="#A78BFA" />
        </linearGradient>

        {/* Middle loop gradient: intense cobalt & blue */}
        <linearGradient id="sociq-mid-grad" x1="15" y1="45" x2="105" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0072FF" />
          <stop offset="60%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>

        {/* Bottom ribbon gradient: purple to electric violet */}
        <linearGradient id="sociq-bot-grad" x1="20" y1="65" x2="105" y2="105" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4338CA" />
          <stop offset="50%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#C084FC" />
        </linearGradient>

        {/* Soft shadow / depth filter */}
        <filter id="sociq-glow" x="-10%" y="-10%" width="120%" height="120%" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#3B82F6" floodOpacity="0.25" />
        </filter>
      </defs>

      <g filter="url(#sociq-glow)">
        {/* Bottom layer fold */}
        <path
          d="M32 94C24 88 22 76 30 68L64 42C72 35 84 37 90 45C96 53 94 65 86 72L52 98C44 104 36 100 32 94Z"
          fill="url(#sociq-bot-grad)"
          opacity="0.95"
        />

        {/* Middle cross fold */}
        <path
          d="M26 62C18 53 20 40 30 33L66 12C76 5 89 8 96 18C102 27 100 40 90 47L54 68C44 75 32 71 26 62Z"
          fill="url(#sociq-mid-grad)"
          opacity="0.85"
        />

        {/* Top front fold */}
        <path
          d="M24 38C16 30 18 18 28 12C38 6 51 9 58 18L92 50C100 58 98 70 88 76C78 82 65 79 58 70L24 38Z"
          fill="url(#sociq-top-grad)"
        />
      </g>
    </svg>
  );

  // Wordmark SVG
  const WordmarkSvg = (
    <span className={`font-black tracking-[-0.04em] text-xl sm:text-2xl leading-none select-none uppercase ${textColorClass}`}>
      SOCIQ
    </span>
  );

  if (variant === "mark") {
    return (
      <div className={`inline-flex items-center justify-center ${currentHeight} ${className}`}>
        {SMarkSvg}
      </div>
    );
  }

  if (variant === "wordmark") {
    return (
      <div className={`inline-flex items-center ${currentHeight} ${className}`}>
        {WordmarkSvg}
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 ${currentHeight} ${className}`}>
      {SMarkSvg}
      {WordmarkSvg}
    </div>
  );
}
