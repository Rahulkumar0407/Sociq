"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useSyncExternalStore } from "react";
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

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function MemoryFlow({ retired, fresh, onNext }: MemoryFlowProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const reduce = mounted && !!prefersReduced;
  const d = (n: number) => (reduce ? 0 : n);

  return (
    <div data-gsap-scene="memory" data-gsap-object className="relative mx-auto max-w-5xl">
      <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-[1fr_auto_1fr] md:gap-12">
        <AnimatePresence mode="wait">
          <motion.div
            key={`retired-${retired.text}`}
            initial={{ opacity: 0, y: d(16), filter: "blur(5px)" }}
            animate={{ opacity: 0.52, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: d(-16), filter: "blur(5px)" }}
            transition={{ duration: d(0.5), ease: [0.16, 1, 0.3, 1] }}
            className="md:pt-2"
          >
            <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[var(--land-soft)]">{retired.topic} · memory trace</p>
            <p className="mt-3 font-display text-xl font-medium leading-snug text-[var(--land-soft)] sm:text-2xl">“{retired.text}”</p>
            <p className="mt-3 font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--land-soft)] opacity-70">It stays connected, not published</p>
          </motion.div>
        </AnimatePresence>

        <div className="relative hidden min-h-[120px] w-20 items-center justify-center md:flex" aria-hidden="true">
          <svg viewBox="0 0 80 120" className="h-full w-full text-[#8A2E5E]/30 dark:text-[#FFC24B]/30" fill="none">
            <path data-flow-thread d="M12 10C12 42 68 42 68 74C68 94 46 98 30 110" stroke="currentColor" strokeWidth="1" strokeDasharray="280" strokeDashoffset="280" />
            <circle cx="12" cy="10" r="3" fill="currentColor" />
            <circle cx="30" cy="110" r="3" fill="#10B981" />
          </svg>
          <span className="absolute font-mono-tech text-sm text-[#8A2E5E] dark:text-[#FFC24B]">→</span>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={`fresh-${fresh.text}`}
            initial={{ opacity: 0, y: d(24), filter: "blur(5px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: d(-16), filter: "blur(5px)" }}
            transition={{ duration: d(0.5), ease: [0.16, 1, 0.3, 1] }}
            className="md:pt-2"
          >
            <p className="flex items-center gap-1.5 font-mono-tech text-[10px] font-semibold uppercase tracking-[0.2em] text-[#047857] dark:text-[#34D399]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              {fresh.topic} · next spark
            </p>
            <p className="sociq-thought mt-3 font-display text-2xl font-medium leading-snug text-[var(--land-ink)]">“{fresh.text}”</p>
            <button
              type="button"
              onClick={onNext}
              className="mt-5 inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#8A2E5E] px-5 py-2.5 font-body text-xs font-bold text-white shadow-md transition-all hover:scale-[1.02] hover:bg-[#72234c] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B] active:scale-[0.98] dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b]"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Find another idea</span>
            </button>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
