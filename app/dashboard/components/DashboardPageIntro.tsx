"use client";

import React from "react";

interface DashboardPageIntroProps {
  eyebrow: string;
  title: string;
  description: string;
  children?: React.ReactNode;
}

/**
 * The shared header for every dashboard tab.
 *
 * It answers one question — where am I? — in three beats: a mono eyebrow
 * for the section, a serif title for the page, and a single sentence of
 * orientation. The type is deliberately held below the scale of the
 * content underneath it, so the posts and tables below remain the
 * loudest thing on the screen.
 *
 * `children` is the right-hand slot: an action, a count, a refresh
 * control. It is aligned to the top of the block so it reads as part of
 * the header rather than floating beside the description.
 */
export default function DashboardPageIntro({
  eyebrow,
  title,
  description,
  children,
}: DashboardPageIntroProps) {
  return (
    <header className="flex flex-col gap-5 border-b border-[var(--dash-divider)] pb-6 sm:flex-row sm:items-start sm:justify-between sm:gap-10">
      <div className="min-w-0 max-w-[62ch]">
        <p className="dash-eyebrow">{eyebrow}</p>

        <h1 className="dash-display mt-2.5 text-[clamp(1.7rem,3vw,2.3rem)] text-[var(--dash-text-primary)]">
          {title}
        </h1>

        <p className="mt-3 max-w-[58ch] text-[13.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
          {description}
        </p>
      </div>

      {children && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 sm:justify-end sm:pt-1">
          {children}
        </div>
      )}
    </header>
  );
}
