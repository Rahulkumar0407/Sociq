"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(onChange: () => void) {
  const query = window.matchMedia(REDUCE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * useInViewOnce — arm a one-shot reveal when an element first enters the
 * viewport. Reports `true` from the first client render under
 * `prefers-reduced-motion: reduce`, so the "on" state of any animation is the
 * resting state of the design without ever animating.
 */
export function useInViewOnce<T extends HTMLElement>(threshold = 0.35) {
  const ref = useRef<T | null>(null);
  const [seenInView, setSeenInView] = useState(false);
  const prefersReduced = useSyncExternalStore(
    subscribeToMotionPreference,
    () => window.matchMedia(REDUCE_QUERY).matches,
    () => false,
  );

  useEffect(() => {
    if (prefersReduced) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setSeenInView(true);
            io.disconnect();
          }
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold, prefersReduced]);

  return { ref, seen: prefersReduced || seenInView } as const;
}
