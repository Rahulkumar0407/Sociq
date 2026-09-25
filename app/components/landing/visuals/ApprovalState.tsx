"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useSyncExternalStore } from "react";
import { ArrowRight, Check, RotateCcw } from "lucide-react";

interface ApprovalStateProps {
  thought: string;
  published: boolean;
  onApprove: () => void;
  onReplay: () => void;
}

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function ApprovalState({ thought, published, onApprove, onReplay }: ApprovalStateProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const reduce = mounted && !!prefersReduced;
  const d = (n: number) => (reduce ? 0 : n);

  return (
    <div data-gsap-scene="approval" data-gsap-object className="flex flex-col gap-5 border-t border-[#8A2E5E]/15 pt-6 dark:border-white/15 sm:flex-row sm:items-center sm:gap-8">
      <div className="max-w-xl">
        <p className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">SOCIQ prepared this sample</p>
        <p className="sociq-thought mt-2 font-display text-xl font-medium leading-snug text-[var(--land-ink)] sm:text-2xl">“{thought}”</p>
      </div>
      <div className="flex items-center gap-3 sm:ml-auto sm:flex-wrap sm:justify-end">
        <span className="relative flex h-2 w-2" aria-hidden="true">
          {!published && <span className="absolute inline-flex h-full w-full rounded-full bg-[#FFC24B] opacity-60 motion-safe:animate-ping" />}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${published ? "bg-[#10B981]" : "bg-[#FFC24B]"}`} />
        </span>
        <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[var(--land-soft)]" aria-live="polite">
          {published ? "Published · Sample" : "Ready · Sample"}
        </span>
        <AnimatePresence mode="wait">
          {published ? (
            <motion.span key="published" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: d(0.25), ease: [0.16, 1, 0.3, 1] }} className="inline-flex items-center gap-1.5 font-mono-tech text-xs font-semibold text-[#047857] dark:text-[#34D399]">
              <Check className="h-4 w-4" />
              Published
            </motion.span>
          ) : (
            <motion.button
              key="approve"
              type="button"
              onClick={onApprove}
              whileTap={reduce ? undefined : { scale: 0.96 }}
              transition={{ type: "spring", stiffness: 600, damping: 28 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[var(--land-ink)] px-5 py-2.5 font-body text-xs font-bold text-white shadow-md transition-colors hover:bg-[#8A2E5E] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B] dark:bg-white dark:text-[#2B0F20] dark:hover:bg-[#FFC24B]"
            >
              <span>Approve</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </motion.button>
          )}
        </AnimatePresence>
        {published && (
          <button type="button" onClick={onReplay} className="inline-flex min-h-[36px] items-center gap-1.5 rounded px-1 py-1 font-mono-tech text-[11px] text-[var(--land-soft)] transition-colors hover:text-[var(--land-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]">
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Replay demo</span>
          </button>
        )}
      </div>
    </div>
  );
}
