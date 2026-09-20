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

export default function EmptyState({
  title,
  description,
  action,
  onAction,
  secondaryAction,
  onSecondaryAction,
  icon,
}: EmptyStateProps) {
  return (
    <div className="py-16 px-4 flex flex-col items-center text-center">
      {icon && (
        <div className="mb-3 p-3 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] text-[var(--dash-text-tertiary)] flex items-center justify-center">
          {icon}
        </div>
      )}
      <h4 className="text-[16px] sm:text-[17px] font-semibold text-[var(--dash-text-primary)] mb-1.5 tracking-[-0.01em]">
        {title}
      </h4>
      <p className="text-[13px] text-[var(--dash-text-secondary)] max-w-[380px] mb-6 leading-relaxed">
        {description}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {action && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="group inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--accent)] hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 rounded-md px-1 py-0.5"
          >
            <span>{action}</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </button>
        )}

        {secondaryAction && onSecondaryAction && (
          <button
            type="button"
            onClick={onSecondaryAction}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--dash-text-secondary)] hover:text-[var(--dash-text-primary)] transition-colors px-2 py-0.5"
          >
            <span>{secondaryAction}</span>
          </button>
        )}
      </div>
    </div>
  );
}
