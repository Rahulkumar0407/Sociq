"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore, useRef, useState, useEffect } from "react";

interface IconProps {
  className?: string;
}

function SunIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function HeartIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  );
}

function ThumbsUpIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </svg>
  );
}

function StarIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

const REACTION_ICONS = [HeartIcon, ThumbsUpIcon, StarIcon, HeartIcon, StarIcon];

interface ThemeToggleProps {
  className?: string;
}

const emptySubscribe = () => () => {};

export function SwitchButton({ className = "" }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [particles, setParticles] = useState<number[]>([]);

  useEffect(() => {
    if (particles.length === 0) return;
    const timer = window.setTimeout(() => setParticles([]), 650);
    return () => window.clearTimeout(timer);
  }, [particles]);

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!mounted) {
    return (
      <div
        className={`h-9 w-9 rounded-lg bg-[var(--dash-surface-muted)] animate-pulse ${className}`}
        aria-hidden="true"
      />
    );
  }

  const isDark = resolvedTheme === "dark";
  const targetTheme = isDark ? "light" : "dark";

  const handleToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Check for reduced motion preference
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!prefersReducedMotion) {
      setParticles([0, 1, 2, 3, 4]);
    }

    // Check for View Transitions API support
    if (
      prefersReducedMotion ||
      !document.startViewTransition ||
      window.innerWidth < 480
    ) {
      setTheme(targetTheme);
      return;
    }

    const rect = buttonRef.current?.getBoundingClientRect();
    const x = e.clientX || (rect ? rect.left + rect.width / 2 : window.innerWidth / 2);
    const y = e.clientY || (rect ? rect.top + rect.height / 2 : window.innerHeight / 2);

    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = document.startViewTransition(() => {
      setTheme(targetTheme);
    });

    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 500,
          easing: "cubic-bezier(0.87, 0, 0.13, 1)",
          pseudoElement: "::view-transition-new(root)",
        }
      );
    });
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleToggle}
      className={`group relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--dash-text-secondary)] transition-colors duration-200 hover:bg-black/[0.045] hover:text-[var(--dash-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dash-accent)]/50 dark:hover:bg-white/[0.06] ${className}`}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
    >
      <div className="relative w-4 h-4 flex items-center justify-center">
        <SunIcon
          className={`w-[17px] h-[17px] transition-all duration-300 absolute ${
            isDark
              ? "opacity-100 rotate-0 scale-100 text-[var(--dash-warning)]"
              : "opacity-0 -rotate-90 scale-50 pointer-events-none"
          }`}
        />
        <MoonIcon
          className={`w-[17px] h-[17px] transition-all duration-300 absolute ${
            isDark
              ? "opacity-0 rotate-90 scale-50 pointer-events-none"
              : "opacity-100 rotate-0 scale-100 text-[var(--dash-text-secondary)]"
          }`}
        />
      </div>
      {particles.length > 0 && (
        <span className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden="true">
          {particles.map((p, i) => {
            const Icon = REACTION_ICONS[i % 5];
            return (
              <Icon
                key={p}
                className={`theme-reaction theme-reaction-${i} absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2`}
              />
            );
          })}
        </span>
      )}
    </button>
  );
}

export { SwitchButton as ThemeToggle };
export default SwitchButton;
