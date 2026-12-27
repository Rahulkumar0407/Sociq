"use client";

import { useEffect, useRef, useCallback } from "react";

/**
 * Phase 3: visibility-aware polling hook.
 *
 * - Pauses while document.visibilityState === "hidden".
 * - Pauses while offline (navigator.onLine === false).
 * - Resumes and refreshes once when returning to visible/online.
 * - Prevents overlapping requests via an in-flight guard.
 * - Cleans up on unmount.
 */
export function useVisibilityPolling(
  callback: () => void | Promise<void>,
  intervalMs: number,
  enabled: boolean = true,
) {
  const inFlight = useRef(false);
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  const run = useCallback(async () => {
    if (inFlight.current) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    inFlight.current = true;
    try {
      await callbackRef.current();
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (timer) clearInterval(timer);
      timer = setInterval(run, intervalMs);
    };

    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        run();
        start();
      } else {
        stop();
      }
    };

    const onOnline = () => {
      if (document.visibilityState === "visible") {
        run();
        start();
      }
    };

    run();
    start();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", stop);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", stop);
    };
  }, [enabled, intervalMs, run]);
}