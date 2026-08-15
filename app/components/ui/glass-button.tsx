"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface GlassButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "glass";
  isLoading?: boolean;
  icon?: React.ReactNode;
}

export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  (
    {
      className,
      variant = "primary",
      isLoading = false,
      icon,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      "relative inline-flex items-center justify-center gap-2.5 rounded-2xl text-sm font-semibold tracking-wide transition-all duration-200 focus:outline-none focus:ring-4 focus:ring-[#5B5BF7]/20 disabled:cursor-not-allowed disabled:opacity-60 overflow-hidden select-none";

    const variantStyles = {
      primary:
        "bg-[#111318] dark:bg-white text-white dark:text-[#111318] hover:bg-[#5B5BF7] dark:hover:bg-[#6B6BFF] dark:hover:text-white shadow-xl shadow-slate-950/10 hover:shadow-[#5B5BF7]/20 hover:scale-[1.01] active:scale-[0.98]",
      secondary:
        "bg-white dark:bg-white/5 text-slate-900 dark:text-white border border-slate-300/80 dark:border-white/12 hover:bg-slate-50 dark:hover:bg-white/10 hover:border-slate-400 dark:hover:border-white/25 shadow-sm hover:shadow-md hover:scale-[1.01] active:scale-[0.98]",
      glass:
        "bg-white/60 dark:bg-white/5 text-slate-900 dark:text-white border border-slate-200/80 dark:border-white/10 backdrop-blur-xl hover:bg-white/90 dark:hover:bg-white/10 shadow-sm hover:scale-[1.01] active:scale-[0.98]",
    }[variant];

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(baseStyles, variantStyles, "px-6 py-3.5", className)}
        {...props}
      >
        {isLoading ? (
          <div className="flex items-center gap-2">
            <svg
              className="w-4 h-4 animate-spin text-current"
              viewBox="0 0 24 24"
              fill="none"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            <span>Entering SOCIQ...</span>
          </div>
        ) : (
          <>
            {icon && <span className="flex-shrink-0">{icon}</span>}
            <span>{children}</span>
          </>
        )}
      </button>
    );
  }
);

GlassButton.displayName = "GlassButton";

export default GlassButton;
