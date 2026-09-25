"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

export interface SociqLoaderProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  duration?: number;
  onComplete?: () => void;
}

const SESSION_KEY = "sociq-landing-loader-seen-v2";
const subscribeToNothing = () => () => {};
const getHasSeenSnapshot = () => typeof window !== "undefined" && window.sessionStorage.getItem(SESSION_KEY) === "1";
const getServerHasSeenSnapshot = () => false;
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export function SociqLoader({
  className,
  size = "md",
  duration = 1100,
  onComplete,
}: SociqLoaderProps) {
  const [phase, setPhase] = useState<"appear" | "pulsing" | "exiting">("appear");
  const [isVisible, setIsVisible] = useState(true);
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const hasSeenLoader = useSyncExternalStore(subscribeToNothing, getHasSeenSnapshot, getServerHasSeenSnapshot);

  useEffect(() => {
    let active = true;
    const hasSeenLoader = window.sessionStorage.getItem(SESSION_KEY) === "1";
    if (hasSeenLoader) {
      onComplete?.();
      return;
    }

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const totalDuration = prefersReducedMotion
      ? Math.min(duration, 320)
      : Math.max(720, Math.min(duration, 1600));
    const appearDelay = prefersReducedMotion ? 60 : 180;
    const exitDuration = prefersReducedMotion ? 180 : 420;

    const appearTimer = window.setTimeout(() => {
      if (active) setPhase("pulsing");
    }, appearDelay);

    const exitTimer = window.setTimeout(() => {
      if (!active) return;
      setPhase("exiting");
      window.sessionStorage.setItem(SESSION_KEY, "1");
      window.setTimeout(() => {
        if (!active) return;
        setIsVisible(false);
        onComplete?.();
      }, exitDuration);
    }, totalDuration);

    return () => {
      active = false;
      window.clearTimeout(appearTimer);
      window.clearTimeout(exitTimer);
    };
  }, [duration, onComplete]);

  if (!isVisible || (mounted && hasSeenLoader)) return null;

  const dimensions = {
    sm: { container: "w-20 h-20", logo: "w-12 h-12", orbitRadius: 36 },
    md: { container: "w-28 h-28", logo: "w-16 h-16", orbitRadius: 48 },
    lg: { container: "w-36 h-36", logo: "w-20 h-20", orbitRadius: 62 },
  }[size];

  return (
    <div
      className={cn(
        "fixed inset-0 z-[9999] flex items-center justify-center select-none bg-[#FFF6DE] dark:bg-[#0B0D12] transition-[opacity,clip-path] duration-[420ms] ease-[cubic-bezier(0.87,0,0.13,1)]",
        phase === "exiting" && "opacity-0",
        className
      )}
      style={{ clipPath: phase === "exiting" ? "inset(0 0 100% 0)" : "inset(0 0 0% 0)" }}
      role="status"
      aria-live="polite"
      aria-label="Loading Sociq"
    >
      <div className={cn("relative flex items-center justify-center", dimensions.container)}>
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[#FFC24B]/20 blur-2xl motion-reduce:hidden"
        />
        <svg
          aria-hidden="true"
          className="absolute inset-0 w-full h-full motion-reduce:hidden"
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="sociq-loader-trail" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFC24B" stopOpacity="0.9" />
              <stop offset="55%" stopColor="#F4664D" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#8A2E5E" stopOpacity="0" />
            </linearGradient>
          </defs>
          <circle
            cx="60"
            cy="60"
            r={dimensions.orbitRadius}
            stroke="url(#sociq-loader-trail)"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="42 170"
            className="origin-center animate-[spin_1.6s_linear_infinite]"
          />
        </svg>
        <div
          className={cn(
            "relative flex items-center justify-center transform-gpu transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
            dimensions.logo,
            phase === "appear" && "scale-90 opacity-0",
            phase === "pulsing" && "scale-100 opacity-100 motion-safe:animate-[sociq-pulse_1.2s_ease-in-out_infinite]",
            phase === "exiting" && "scale-105 opacity-0"
          )}
        >
          <svg
            viewBox="0 0 120 120"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="h-full w-full drop-shadow-[0_4px_12px_rgba(244,102,77,0.28)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="sociq-loader-top" x1="10" y1="20" x2="105" y2="55" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFC24B" />
                <stop offset="45%" stopColor="#F4664D" />
                <stop offset="100%" stopColor="#8A2E5E" />
              </linearGradient>
              <linearGradient id="sociq-loader-middle" x1="15" y1="45" x2="105" y2="80" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F4664D" />
                <stop offset="60%" stopColor="#C84B5B" />
                <stop offset="100%" stopColor="#8A2E5E" />
              </linearGradient>
              <linearGradient id="sociq-loader-bottom" x1="20" y1="65" x2="105" y2="105" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#8A2E5E" />
                <stop offset="50%" stopColor="#5E1B40" />
                <stop offset="100%" stopColor="#2B0F20" />
              </linearGradient>
            </defs>
            <path d="M32 94C24 88 22 76 30 68L64 42C72 35 84 37 90 45C96 53 94 65 86 72L52 98C44 104 36 100 32 94Z" fill="url(#sociq-loader-bottom)" />
            <path d="M26 62C18 53 20 40 30 33L66 12C76 5 89 8 96 18C102 27 100 40 90 47L54 68C44 75 32 71 26 62Z" fill="url(#sociq-loader-middle)" />
            <path d="M24 38C16 30 18 18 28 12C38 6 51 9 58 18L92 50C100 58 98 70 88 76C78 82 65 79 58 70L24 38Z" fill="url(#sociq-loader-top)" />
          </svg>
        </div>
      </div>
    </div>
  );
}

export default SociqLoader;
