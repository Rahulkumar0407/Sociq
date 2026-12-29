"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const ReactionDrop = dynamic(
  () => import("@/app/components/sunset/social/ReactionDrop"),
  { ssr: false },
);

/**
 * Defers loading the one-shot ReactionDrop island until after the page has
 * loaded and the main thread is idle (or the visitor interacts first).
 * This keeps its chunk/effects off the critical hydration path.
 */
export default function DeferredReactionDrop() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let delayTimer: number | undefined;
    let idleHandle: number | undefined;

    const interactionEvents = [
      "pointerdown",
      "keydown",
      "touchstart",
      "wheel",
    ] as const;

    const removeInteractionListeners = () => {
      for (const ev of interactionEvents) {
        window.removeEventListener(ev, onInteraction);
      }
    };

    const removeLoadListener = () => {
      window.removeEventListener("load", onLoad);
    };

    const clearTimers = () => {
      if (delayTimer !== undefined) {
        window.clearTimeout(delayTimer);
        delayTimer = undefined;
      }
      const w = window as Window & {
        cancelIdleCallback?: (handle: number) => void;
      };
      if (idleHandle !== undefined && typeof w.cancelIdleCallback === "function") {
        w.cancelIdleCallback(idleHandle);
        idleHandle = undefined;
      }
    };

    const trigger = () => {
      if (cancelled) return;
      cancelled = true;
      clearTimers();
      removeLoadListener();
      removeInteractionListeners();
      setReady(true);
    };

    const scheduleIdle = () => {
      if (cancelled) return;
      const w = window as Window & {
        requestIdleCallback?: (
          cb: () => void,
          opts?: { timeout?: number },
        ) => number;
      };
      if (typeof w.requestIdleCallback === "function") {
        idleHandle = w.requestIdleCallback(trigger, { timeout: 1500 });
      } else {
        delayTimer = window.setTimeout(trigger, 600);
      }
    };

    function onLoad() {
      if (cancelled) return;
      removeLoadListener();
      delayTimer = window.setTimeout(scheduleIdle, 350);
    }

    function onInteraction() {
      trigger();
    }

    if (document.readyState === "complete") {
      onLoad();
    } else {
      window.addEventListener("load", onLoad, { once: true });
    }

    for (const ev of interactionEvents) {
      window.addEventListener(ev, onInteraction, { passive: true, once: true });
    }

    return () => {
      cancelled = true;
      clearTimers();
      removeLoadListener();
      removeInteractionListeners();
    };
  }, []);

  if (!ready) return null;
  return <ReactionDrop />;
}
