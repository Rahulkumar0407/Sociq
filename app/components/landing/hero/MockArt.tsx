"use client";

/**
 * MockArt — abstract, on-palette placeholder imagery for the hero product UI.
 *
 * The reference composition carries photographic thumbnails. This repository
 * ships only two mockup images, so instead of inventing fake customer photos
 * (or adding an image dependency) each thumbnail is drawn as a small, warm,
 * soft-focus scene using SVG primitives on the hero's own palette.
 *
 * Everything is inline, resolution independent, and free of network requests.
 * `preserveAspectRatio="xMidYMid slice"` makes every scene fill any box the
 * way a cropped photograph would.
 */

import React, { useId } from "react";

export type MockArtVariant =
  | "dusk"
  | "peaks"
  | "desk"
  | "workspace"
  | "creator"
  | "room"
  | "mountain"
  | "laptop"
  | "plum";

export default function MockArt({
  variant,
  className = "",
}: {
  variant: MockArtVariant;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (name: string) => `${variant}${name}${uid}`;

  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {variant === "dusk" ? (
        <>
          <defs>
            <linearGradient id={id("sky")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F7D9B2" />
              <stop offset="40%" stopColor="#EDAE7E" />
              <stop offset="70%" stopColor="#CC7A50" />
              <stop offset="100%" stopColor="#6B3E2E" />
            </linearGradient>
            <radialGradient id={id("sun")} cx="0.7" cy="0.38" r="0.42">
              <stop offset="0%" stopColor="#FFF4DE" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#FFF4DE" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("sky")})`} />
          <rect width="100" height="100" fill={`url(#${id("sun")})`} />
          <path d="M0 72 26 55 47 71 70 50 100 74v26H0Z" fill="#7C4A32" opacity="0.82" />
          <path d="M0 85 24 72 51 87 78 69 100 86v14H0Z" fill="#452619" opacity="0.9" />
        </>
      ) : null}

      {variant === "peaks" ? (
        <>
          <defs>
            <linearGradient id={id("sky")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#CBDDE9" />
              <stop offset="52%" stopColor="#E7EAEA" />
              <stop offset="100%" stopColor="#F7F2E8" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("sky")})`} />
          <circle cx="78" cy="22" r="17" fill="#FFE8C8" opacity="0.55" />
          <path d="M-4 80 24 44l20 24L64 36l40 40v24H-4Z" fill="#A7B9C6" />
          <path d="M24 44l10 13H8Z" fill="#FBFDFE" />
          <path d="M64 36l12 17H50Z" fill="#FBFDFE" />
          <path d="M-4 88 30 62l28 22 46-20v36H-4Z" fill="#8E9FB0" />
          <path d="M30 62l12 10H15Z" fill="#F3F7FA" />
        </>
      ) : null}

      {variant === "desk" ? (
        <>
          <defs>
            <linearGradient id={id("wood")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E0BC93" />
              <stop offset="60%" stopColor="#CFA277" />
              <stop offset="100%" stopColor="#B98A63" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("wood")})`} />
          <path d="M0 22h100M0 64h100" stroke="#A87A52" strokeWidth="0.7" opacity="0.5" />
          <rect x="16" y="26" width="60" height="44" rx="3" fill="#2F2B33" />
          <rect x="19.5" y="30" width="53" height="34" rx="1.6" fill="#7E93A8" />
          <path d="M19.5 52h53v12h-53z" fill="#5C7288" />
          <circle cx="46" cy="78" r="4" fill="#3F3A44" />
          <circle cx="84" cy="76" r="8" fill="#F6EDE3" />
          <circle cx="84" cy="76" r="5.4" fill="#D8C1AB" />
        </>
      ) : null}

      {variant === "workspace" ? (
        <>
          <defs>
            <linearGradient id={id("wall")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F3E4D2" />
              <stop offset="100%" stopColor="#E0C9AE" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("wall")})`} />
          <circle cx="80" cy="18" r="14" fill="#FFF0D8" opacity="0.7" />
          <rect x="46" y="26" width="42" height="30" rx="2.4" fill="#332F38" />
          <rect x="49" y="29" width="36" height="24" rx="1.2" fill="#8FA6B8" />
          <rect x="60" y="56" width="14" height="4" fill="#332F38" />
          <rect x="0" y="66" width="100" height="34" fill="#C1956C" />
          <circle cx="36" cy="44" r="8.4" fill="#4B2A1D" />
          <path d="M18 66c2-11 9-17 18-17s16 6 18 17Z" fill="#5C3627" />
        </>
      ) : null}

      {variant === "creator" ? (
        <>
          <defs>
            <linearGradient id={id("wall")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EFDCC6" />
              <stop offset="100%" stopColor="#D9B99A" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("wall")})`} />
          <circle cx="24" cy="24" r="13" fill="#FFF1DC" opacity="0.65" />
          <rect x="0" y="74" width="100" height="26" fill="#B98A63" />
          <circle cx="62" cy="40" r="9" fill="#3F2418" />
          <path d="M42 74c2-13 9-20 20-20s18 7 20 20Z" fill="#54301F" />
          <rect x="26" y="60" width="20" height="14" rx="1.6" fill="#332F38" />
          <rect x="28" y="62" width="16" height="9" fill="#93A9BB" />
        </>
      ) : null}

      {variant === "room" ? (
        <>
          <defs>
            <linearGradient id={id("wall")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F1DFC7" />
              <stop offset="100%" stopColor="#DFC4A4" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("wall")})`} />
          <rect x="7" y="12" width="38" height="32" rx="2" fill="#BFD5E1" />
          <path d="M26 12v32M7 28h38" stroke="#F7EFE3" strokeWidth="2" />
          <rect x="0" y="68" width="100" height="32" fill="#C89A70" />
          <rect x="52" y="46" width="38" height="24" rx="2.4" fill="#35313A" />
          <rect x="55" y="49" width="32" height="18" rx="1" fill="#93A9BB" />
          <circle cx="20" cy="56" r="7" fill="#7E9E6E" />
          <rect x="17.5" y="60" width="5" height="9" fill="#A9744C" />
        </>
      ) : null}

      {variant === "mountain" ? (
        <>
          <defs>
            <linearGradient id={id("sky")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#C6D8E6" />
              <stop offset="55%" stopColor="#E9E4DA" />
              <stop offset="100%" stopColor="#F8F2E7" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("sky")})`} />
          <circle cx="70" cy="20" r="16" fill="#FFE9CB" opacity="0.5" />
          <path d="M-8 96 34 30l30 40 18-22 26 48v4H-8Z" fill="#9DAFBE" />
          <path d="M34 30l14 19H22Z" fill="#FBFDFE" />
          <path d="M64 70l10 12H52Z" fill="#F2F7FA" />
          <path d="M-8 100 30 64l30 26 48-18v28H-8Z" fill="#7F92A4" />
        </>
      ) : null}

      {variant === "laptop" ? (
        <>
          <defs>
            <linearGradient id={id("wood")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E4C29B" />
              <stop offset="100%" stopColor="#C09067" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("wood")})`} />
          <circle cx="78" cy="22" r="22" fill="#FFF0D8" opacity="0.55" />
          <rect x="10" y="30" width="66" height="48" rx="3.2" fill="#33303A" />
          <rect x="14" y="34" width="58" height="40" rx="1.6" fill="#8CA2B6" />
          <path d="M14 58h58v16H14z" fill="#6B819A" />
          <path d="M6 78h74l6 12H0Z" fill="#4A454F" />
        </>
      ) : null}

      {variant === "plum" ? (
        <>
          <defs>
            <linearGradient id={id("plum")} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4A2440" />
              <stop offset="55%" stopColor="#33172C" />
              <stop offset="100%" stopColor="#22101D" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${id("plum")})`} />
          <circle cx="72" cy="26" r="26" fill="#7A3A54" opacity="0.38" />
          <circle cx="26" cy="80" r="30" fill="#5C2A44" opacity="0.32" />
        </>
      ) : null}
    </svg>
  );
}
