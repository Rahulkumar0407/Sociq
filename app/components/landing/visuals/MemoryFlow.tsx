"use client";

import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { RotateCw } from "lucide-react";

interface MemoryIdea {
  topic: string;
  text: string;
}

interface MemoryFlowProps {
  retired: MemoryIdea;
  fresh: MemoryIdea;
  onNext: () => void;
}

/**
 * MemoryFlow — memory made visual, no cards, no strikethrough, no prose.
 *
 * The published idea dims and dissolves back into the flow while a new
 * idea enters from another direction. A small thread marker nudges with
 * each cycle so the visitor sees the loop: publish → rest → new spark.
 */
export default function MemoryFlow({ retired, fresh, onNext }: MemoryFlowProps) {
  const reduce = useReducedMotion();

  return (
    <div>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-6 md:gap-8 items-start max-w-5xl">
        {/* Resting idea: dims and dissolves into the flow */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`retired-${retired.text}`}
            initial={reduce ? false : { opacity: 0, y: 16, filter: "blur(6px)" }}
            animate={{ opacity: 0.45, y: 0, filter: "blur(0px)" }}
            exit={reduce ? undefined : { opacity: 0, y: -16, filter: "blur(6px)" }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[var(--land-soft)] opacity-70">
              {retired.topic} · Published
            </p>
            <p className="mt-2 font-display font-medium text-lg sm:text-xl text-[var(--land-soft)] leading-snug">
              “{retired.text}”
            </p>
          </motion.div>
        </AnimatePresence>

        {/* Thread marker — nudges with each cycle */}
        <AnimatePresence mode="wait">
          <motion.span
            key={`thread-${fresh.text}`}
            aria-hidden="true"
            initial={reduce ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 0.6, x: 0 }}
            exit={reduce ? undefined : { opacity: 0, x: 8 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="hidden md:block pt-8 font-mono-tech text-lg text-[#F4664D]"
          >
            →
          </motion.span>
        </AnimatePresence>

        {/* Entering idea */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`fresh-${fresh.text}`}
            initial={reduce ? false : { opacity: 0, y: 24, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={reduce ? undefined : { opacity: 0, y: -16, filter: "blur(6px)" }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#10B981] font-semibold flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
              <span>{fresh.topic} · Next idea</span>
            </p>
            <p className="sociq-thought mt-2 font-display font-bold text-xl sm:text-2xl text-[var(--land-ink)] leading-snug">
              “{fresh.text}”
            </p>
            <button
              type="button"
              onClick={onNext}
              className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-body font-bold text-white bg-[#8A2E5E] hover:bg-[#72234c] dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b] shadow-md transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Find another idea</span>
            </button>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
