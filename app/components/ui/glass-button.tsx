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
      "relative inline-flex items-center justify-center gap-2.5 rounded-2xl text-sm font-semibold tracking-wide transition-all duration-200 focus:outline-none focus:ring-4 focus:ring-[#FFC24B]/30 dark:focus:ring-[#6B6BFF]/20 disabled:cursor-not-allowed disabled:opacity-60 overflow-hidden select-none";

    const variantStyles = {
      primary:
        "bg-gradient-to-r from-[#FFC24B] to-[#F4664D] dark:from-white dark:to-white text-[#2B0F20] dark:text-[#0B0D12] hover:opacity-95 hover:shadow-lg hover:shadow-[#FFC24B]/20 dark:hover:bg-[#6B6BFF] dark:hover:text-white hover:scale-[1.01] active:scale-[0.98] border border-[#FFC24B]/30",
      secondary:
        "bg-[#FFFDF7] dark:bg-white/5 text-[#2B0F20] dark:text-white border border-[#8A2E5E]/20 dark:border-white/12 hover:bg-[#F9EED4] dark:hover:bg-white/10 hover:border-[#8A2E5E]/35 dark:hover:border-white/25 shadow-sm hover:shadow-md hover:scale-[1.01] active:scale-[0.98]",
      glass:
        "bg-[#FFF6DE]/80 dark:bg-white/5 text-[#2B0F20] dark:text-white border border-[#8A2E5E]/15 dark:border-white/10 backdrop-blur-xl hover:bg-[#FFFDF7] dark:hover:bg-white/10 shadow-sm hover:scale-[1.01] active:scale-[0.98]",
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
