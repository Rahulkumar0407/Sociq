"use client";

/**
 * Small shared primitives for the SOCIQ dashboard.
 *
 * These exist so the Overview and the individual tabs can speak the same
 * visual language without duplicating markup: platform identity, post
 * state, and section headings.
 *
 * Nothing here is allowed to invent data. Every component renders only
 * what it is given.
 */

import React, { useState } from "react";
import { getPlatformConfig } from "@/lib/publication/platforms";
import {
  PUBLICATION_STATUS_LABEL,
  formatPostedAt,
  publicationStatusLabel,
  resolvePostState,
  type PostState,
} from "@/lib/dashboard/post-state";

export {
  PUBLICATION_STATUS_LABEL,
  formatPostedAt,
  publicationStatusLabel,
  resolvePostState,
};
export type { PostState };

/* ─── Platform identity ────────────────────────────────────────────── */

/**
 * A platform badge built from the real platform configuration.
 * `badgeClass` is theme-aware (it carries light + dark colours), so the
 * chip reads as LinkedIn-blue or Instagram-pink without hardcoding a
 * hex value in a component.
 */
export function PlatformChip({
  platform,
  className = "",
}: {
  platform?: string | null;
  className?: string;
}) {
  const config = getPlatformConfig(platform ?? undefined);
  return (
    <span
      className={`dash-platform ${config.badgeClass} ${className}`}
      role="img"
      aria-label={config.displayName}
      title={config.displayName}
    >
      <span aria-hidden="true">{config.shortName}</span>
    </span>
  );
}

/** A platform badge plus its readable name, for places with room. */
export function PlatformLabel({
  platform,
  className = "",
}: {
  platform?: string | null;
  className?: string;
}) {
  const config = getPlatformConfig(platform ?? undefined);
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <PlatformChip platform={platform} />
      <span className="text-[11.5px] font-medium text-[var(--dash-text-secondary)]">
        {config.displayName}
      </span>
    </span>
  );
}

/* ─── Section heading ─────────────────────────────────────────────── */

/**
 * The consistent header for every dashboard section: a mono eyebrow, a
 * serif heading at section scale (never at greeting scale), and an
 * optional right-hand slot for a count or a link.
 */
export function SectionHead({
  eyebrow,
  title,
  count,
  action,
  className = "",
}: {
  eyebrow: string;
  title: string;
  count?: string | number;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col gap-3 border-b border-[var(--dash-divider)] pb-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6 ${className}`}
    >
      <div className="min-w-0">
        <p className="dash-eyebrow">{eyebrow}</p>
        <h2 className="dash-display mt-2 text-[1.4rem] text-[var(--dash-text-primary)] sm:text-[1.55rem]">
          {title}
        </h2>
      </div>

      {(count !== undefined || action) && (
        <div className="flex shrink-0 items-center gap-4 sm:pb-1">
          {count !== undefined && (
            <span className="dash-figure text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--dash-text-tertiary)]">
              {count}
            </span>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

/* ─── Creator identity ────────────────────────────────────────────── */

export function CreatorMark({
  name,
  className = "",
}: {
  name?: string | null;
  className?: string;
}) {
  const initial = (name?.trim().charAt(0) || "S").toUpperCase();
  return (
    <span
      className={`dash-avatar ${className}`}
      title={name || undefined}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

/**
 * An account avatar that degrades to the monogram when the remote image
 * is missing or fails to load. A broken-image glyph is never acceptable
 * in a product surface.
 */
export function AccountAvatar({
  name,
  src,
  className = "",
  imageClassName = "",
}: {
  name?: string | null;
  src?: string | null;
  className?: string;
  imageClassName?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <CreatorMark name={name} className={className} />;
  }

  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full border border-[var(--dash-divider)] object-cover ${imageClassName || className}`}
    />
  );
}
