"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";

const stages = [
  "Finding signals",
  "Selecting an angle",
  "Writing in your voice",
  "Preparing the post",
] as const;

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

interface AILoadingStateProps {
  active: boolean;
}

export default function AILoadingState({ active }: AILoadingStateProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const [activeStep, setActiveStep] = useState(0);
  const reduce = mounted && !!prefersReduced;

  useEffect(() => {
    if (!active || reduce) return;
    const timer = window.setInterval(() => {
      setActiveStep((step) => (step + 1) % stages.length);
    }, 360);
    return () => window.clearInterval(timer);
  }, [active, reduce]);

  if (!active) return null;

  return (
    <div role="status" aria-live="polite" className="mt-5 border-l border-[#8A2E5E]/25 pl-4 dark:border-[#FFC24B]/25">
      <div className="flex items-center justify-between gap-4 font-mono-tech text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--land-soft)]">
        <span>Local product demo</span>
        <span>{String(activeStep + 1).padStart(2, "0")} / 04</span>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#8A2E5E]/10 dark:bg-white/10" aria-hidden="true">
        <motion.span
          className="block h-full origin-left rounded-full bg-[#8A2E5E] dark:bg-[#FFC24B]"
          animate={{ scaleX: (activeStep + 1) / stages.length }}
          transition={{ duration: reduce ? 0 : 0.3, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {stages.map((stage, index) => (
          <li key={stage} className={`font-mono-tech text-[10px] uppercase tracking-[0.1em] ${index === activeStep ? "font-bold text-[var(--land-ink)]" : "text-[var(--land-soft)] opacity-55"}`}>
            {stage}
          </li>
        ))}
      </ol>
    </div>
  );
}
