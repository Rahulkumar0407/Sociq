"use client";

import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

export interface GlassInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon?: React.ReactNode;
}

export const GlassInput = React.forwardRef<HTMLInputElement, GlassInputProps>(
  ({ className, type = "text", label, id, icon, ...props }, ref) => {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === "password";
    const inputType = isPassword ? (showPassword ? "text" : "password") : type;
    const inputId = id || `glass-input-${label.toLowerCase().replace(/\s+/g, "-")}`;

    return (
      <div className="relative w-full flex flex-col gap-1.5 group">
        <label
          htmlFor={inputId}
          className="text-xs font-mono font-medium text-slate-700 dark:text-slate-300 transition-colors group-focus-within:text-[#5B5BF7] dark:group-focus-within:text-[#818CF8]"
        >
          {label}
        </label>

        <div className="relative flex items-center">
          {icon && (
            <div className="absolute left-3.5 text-slate-400 group-focus-within:text-[#5B5BF7] dark:group-focus-within:text-[#818CF8] transition-colors pointer-events-none">
              {icon}
            </div>
          )}

          <input
            id={inputId}
            type={inputType}
            ref={ref}
            className={cn(
              "w-full rounded-2xl bg-white/70 dark:bg-white/5 border border-slate-300/80 dark:border-white/10 px-4 py-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 backdrop-blur-md transition-all duration-200",
              "focus:outline-none focus:border-[#5B5BF7] dark:focus:border-[#818CF8] focus:ring-4 focus:ring-[#5B5BF7]/10 dark:focus:ring-[#818CF8]/15 focus:bg-white dark:focus:bg-white/8",
              icon && "pl-10",
              isPassword && "pr-11",
              className
            )}
            {...props}
          />

          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white focus:outline-none transition-colors rounded-lg"
              aria-label={showPassword ? "Hide password" : "Show password"}
              tabIndex={-1}
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>
    );
  }
);

GlassInput.displayName = "GlassInput";

export default GlassInput;
