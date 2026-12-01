"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore, useRef } from "react";
import { Sun, Moon } from "lucide-react";

interface ThemeToggleProps {
  className?: string;
}

const emptySubscribe = () => () => {};

export function SwitchButton({ className = "" }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const buttonRef = useRef<HTMLButtonElement | null>(null);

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
        <Sun
          className={`w-[17px] h-[17px] transition-all duration-300 absolute ${
            isDark
              ? "opacity-100 rotate-0 scale-100 text-[var(--dash-warning)]"
              : "opacity-0 -rotate-90 scale-50 pointer-events-none"
          }`}
        />
        <Moon
          className={`w-[17px] h-[17px] transition-all duration-300 absolute ${
            isDark
              ? "opacity-0 rotate-90 scale-50 pointer-events-none"
              : "opacity-100 rotate-0 scale-100 text-[var(--dash-text-secondary)]"
          }`}
        />
      </div>
    </button>
  );
}

export { SwitchButton as ThemeToggle };
export default SwitchButton;
