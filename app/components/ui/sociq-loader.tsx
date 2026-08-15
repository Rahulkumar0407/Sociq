"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface SociqLoaderProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  duration?: number;
  onComplete?: () => void;
}

export function SociqLoader({
  className,
  size = "md",
  duration = 1000,
  onComplete,
}: SociqLoaderProps) {
  const [phase, setPhase] = useState<"appear" | "pulsing" | "exiting">("appear");
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    // Phase 1 -> Phase 2 (Appear -> Continuous Brand Pulse)
    const appearTimer = setTimeout(() => {
      setPhase("pulsing");
    }, 400);

    // Phase 2 -> Phase 3 (Exit Animation)
    const exitTimer = setTimeout(() => {
      setPhase("exiting");
      setTimeout(() => {
        setIsVisible(false);
        onComplete?.();
      }, 450);
    }, Math.max(600, duration));

    return () => {
      clearTimeout(appearTimer);
      clearTimeout(exitTimer);
    };
  }, [duration, onComplete]);

  if (!isVisible) return null;

  // Size dimensions
  const dimensions = {
    sm: {
      container: "w-20 h-20",
      logo: "w-12 h-12",
      orbitRadius: 36,
    },
    md: {
      container: "w-28 h-28",
      logo: "w-16 h-16",
      orbitRadius: 48,
    },
    lg: {
      container: "w-36 h-36",
      logo: "w-20 h-20",
      orbitRadius: 62,
    },
  }[size];

  return (
    <div
      className={cn(
        "fixed inset-0 z-[9999] flex items-center justify-center pointer-events-none select-none bg-[#F7F7F5] dark:bg-[#0D0F12] transition-all duration-400 ease-[cubic-bezier(0.87,0,0.13,1)]",
        phase === "exiting" && "opacity-0 backdrop-blur-md",
        className
      )}
      style={{
        clipPath: phase === "exiting" ? "inset(0 0 100% 0)" : "inset(0 0 0% 0)",
      }}
      role="status"
      aria-label="Loading Sociq"
    >
      <div className={cn("relative flex items-center justify-center", dimensions.container)}>
        {/* Subtle Brand Ambient Glow */}
        <div className="absolute inset-0 rounded-full bg-[#5B5BF7]/12 dark:bg-[#5B5BF7]/24 blur-2xl pointer-events-none transform-gpu animate-pulse" />

        {/* Minimal Energy Trail (Smooth Flowing Orbit Stroke) */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none motion-reduce:hidden"
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="sociq-trail-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00C6FF" stopOpacity="0.8" />
              <stop offset="50%" stopColor="#5B5BF7" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#C084FC" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Continuous rotating energy ring */}
          <circle
            cx="60"
            cy="60"
            r={dimensions.orbitRadius}
            stroke="url(#sociq-trail-grad)"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="45 180"
            className={cn(
              "origin-center transition-all duration-300",
              phase === "exiting" ? "animate-[spin_0.4s_linear_infinite]" : "animate-[spin_1.8s_linear_infinite]"
            )}
          />
        </svg>

        {/* Central SOCIQ Brand Mark */}
        <div
          className={cn(
            "relative flex items-center justify-center transform-gpu transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)]",
            dimensions.logo,
            phase === "appear" && "scale-85 opacity-0 blur-[8px]",
            phase === "pulsing" && "scale-100 opacity-100 blur-0 animate-[sociq-pulse_1.2s_ease-in-out_infinite]",
            phase === "exiting" && "scale-108 opacity-0 blur-[6px]"
          )}
        >
          <svg
            viewBox="0 0 120 120"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full aspect-square flex-shrink-0 drop-shadow-[0_4px_12px_rgba(91,91,247,0.25)]"
          >
            <defs>
              {/* Top ribbon gradient: cyan to indigo/violet */}
              <linearGradient id="loader-top-grad" x1="10" y1="20" x2="105" y2="55" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#00C6FF" />
                <stop offset="45%" stopColor="#0072FF" />
                <stop offset="100%" stopColor="#A78BFA" />
              </linearGradient>

              {/* Middle loop gradient: intense cobalt & blue */}
              <linearGradient id="loader-mid-grad" x1="15" y1="45" x2="105" y2="80" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0072FF" />
                <stop offset="60%" stopColor="#3B82F6" />
                <stop offset="100%" stopColor="#6366F1" />
              </linearGradient>

              {/* Bottom ribbon gradient: purple to electric violet */}
              <linearGradient id="loader-bot-grad" x1="20" y1="65" x2="105" y2="105" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#4338CA" />
                <stop offset="50%" stopColor="#6366F1" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
            </defs>

            <g>
              {/* Bottom layer fold */}
              <path
                d="M32 94C24 88 22 76 30 68L64 42C72 35 84 37 90 45C96 53 94 65 86 72L52 98C44 104 36 100 32 94Z"
                fill="url(#loader-bot-grad)"
                opacity="0.95"
              />

              {/* Middle cross fold */}
              <path
                d="M26 62C18 53 20 40 30 33L66 12C76 5 89 8 96 18C102 27 100 40 90 47L54 68C44 75 32 71 26 62Z"
                fill="url(#loader-mid-grad)"
                opacity="0.85"
              />

              {/* Top front fold */}
              <path
                d="M24 38C16 30 18 18 28 12C38 6 51 9 58 18L92 50C100 58 98 70 88 76C78 82 65 79 58 70L24 38Z"
                fill="url(#loader-top-grad)"
              />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}

export default SociqLoader;
