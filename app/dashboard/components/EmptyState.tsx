"use client";

import React from "react";
import { ArrowRight } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
  secondaryAction?: string;
  onSecondaryAction?: () => void;
  icon?: React.ReactNode;
}

/**
 * The product's empty state.
 *
 * Four tabs fall back to this when they have nothing to show, so it has to
 * read as a considered state rather than a missing component: a soft icon
 * plate, a plain title, one sentence of guidance, and the next useful
 * action.
 *
 * The action is deliberately a *secondary* button — the dashboard shell
 * already owns the one primary action on the screen.
 */
export default function EmptyState({
  title,
  description,
  action,
  onAction,
  secondaryAction,
  onSecondaryAction,
  icon,
}: EmptyStateProps) {
  const hasAction = Boolean(action && onAction);
  const hasSecondary = Boolean(secondaryAction && onSecondaryAction);

  return (
    <div className="flex flex-col items-start rounded-[var(--dash-radius-lg)] border border-dashed border-[var(--dash-divider-strong)] bg-[var(--dash-surface-sunken)] px-6 py-10 sm:px-9 sm:py-12">
      {icon && (
        <div className="mb-5 flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--dash-radius-md)] border border-[var(--dash-divider)] bg-[var(--dash-surface-solid)] text-[var(--dash-accent)] shadow-[var(--dash-shadow-sm)]">
          {icon}
        </div>
      )}

      <h3 className="dash-display text-[clamp(1.25rem,2.2vw,1.5rem)] text-[var(--dash-text-primary)]">
        {title}
      </h3>

      <p className="mt-2.5 max-w-[48ch] text-[13.5px] leading-[1.6] text-[var(--dash-text-secondary)]">
        {description}
      </p>

      {(hasAction || hasSecondary) && (
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          {hasAction && (
            <button
              type="button"
              onClick={onAction}
              className="dash-btn dash-btn-secondary h-9 px-4"
            >
              <span>{action}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          {hasSecondary && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="dash-btn dash-btn-quiet"
            >
              {secondaryAction}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
