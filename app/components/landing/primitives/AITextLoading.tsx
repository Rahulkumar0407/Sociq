"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";

const phrases = [
  "Understanding your voice",
  "Finding a useful angle",
  "Shaping the thought",
  "Preparing each version",
] as const;

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

interface AITextLoadingProps {
  active: boolean;
}

export default function AITextLoading({ active }: AITextLoadingProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const [phraseIndex, setPhraseIndex] = useState(0);
  const reduce = mounted && !!prefersReduced;
  const duration = reduce ? 0 : 0.35;

  useEffect(() => {
    if (!active || reduce) return;
    const timer = window.setInterval(() => {
      setPhraseIndex((index) => (index + 1) % phrases.length);
    }, 620);
    return () => window.clearInterval(timer);
  }, [active, reduce]);

  if (!active) return null;

  return (
    <div role="status" aria-live="polite" className="flex items-center gap-2 font-mono-tech text-xs font-semibold text-[#8A2E5E] dark:text-[#FFC24B]">
      <span className="flex gap-1" aria-hidden="true">
        {phrases.map((phrase, index) => (
          <motion.span
            key={phrase}
            animate={{ opacity: index === phraseIndex ? 1 : 0.25, scale: index === phraseIndex ? 1 : 0.8 }}
            transition={{ duration, ease: [0.16, 1, 0.3, 1] }}
            className="h-1.5 w-1.5 rounded-full bg-current"
          />
        ))}
      </span>
      <AnimatePresence mode="wait">
        <motion.span
          key={phrases[phraseIndex]}
          initial={{ opacity: 0, y: reduce ? 0 : 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduce ? 0 : -5 }}
          transition={{ duration, ease: [0.16, 1, 0.3, 1] }}
        >
          {phrases[phraseIndex]}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
