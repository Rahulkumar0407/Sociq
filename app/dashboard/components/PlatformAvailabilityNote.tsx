"use client";

import React from "react";
import {
  COMING_SOON_COPY,
  type ComingSoonPlatform,
} from "@/lib/platformAvailability";
import { PlatformChip } from "./dash/primitives";

interface PlatformAvailabilityNoteProps {
  /** One of the two promoted planned integrations. */
  platform: ComingSoonPlatform;
  /** Tighter padding/type for dense rows and tiles. */
  compact?: boolean;
  /** Badge + title only, when the surrounding row already explains the state. */
  hideDescription?: boolean;
  className?: string;
}

/**
 * The single, quiet "Coming Soon" state for planned platforms.
 *
 * This is deliberately a `<div role="note">`, never a button or a link: it
 * cannot be selected, focused, clicked, or used to open a composer or an
 * OAuth connection. All copy comes from the frozen availability contract so
 * the exact roadmap wording is defined in exactly one place. It renders only
 * semantic dash tokens, so it reads correctly in both themes without any
 * new colour or gradient.
 */
export default function PlatformAvailabilityNote({
  platform,
  compact = false,
  hideDescription = false,
  className = "",
}: PlatformAvailabilityNoteProps) {
  const copy = COMING_SOON_COPY[platform];

  return (
    <div
      role="note"
      aria-label={`${copy.title}: ${copy.label}. ${copy.description}`}
      className={`flex min-w-0 items-start gap-2.5 rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-muted)]/60 ${
        compact ? "px-2.5 py-2" : "px-3.5 py-3"
      } ${className}`}
    >
      <PlatformChip platform={platform} className="mt-0.5 shrink-0 opacity-70" />
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span
            className={`font-semibold text-[var(--dash-text-secondary)] ${
              compact ? "text-[12px]" : "text-[12.5px]"
            }`}
          >
            {copy.title}
          </span>
          <span className="dash-chip dash-chip-plain shrink-0 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.06em]">
            {copy.label}
          </span>
        </span>
        {!hideDescription && (
          <span
            className={`leading-relaxed text-[var(--dash-text-secondary)] ${
              compact ? "text-[10.5px]" : "text-[11.5px]"
            }`}
          >
            {copy.description}
          </span>
        )}
      </span>
    </div>
  );
}
