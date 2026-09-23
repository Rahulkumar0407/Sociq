"use client";

import { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Check, ArrowRight, RotateCcw } from "lucide-react";

/**
 * ApprovalState — a compact tactile state machine, not a section card.
 *
 * READY → APPROVE → PUBLISHED with a spring press and a subtle confirmation
 * burst. Demo state is clearly labeled "Sample" exactly once.
 */
export default function ApprovalState() {
  const reduce = useReducedMotion();
  const [published, setPublished] = useState(false);
  const [burst, setBurst] = useState(0);

  const approve = () => {
    setPublished(true);
    setBurst((b) => b + 1);
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
      <div className="flex items-center gap-3 sm:ml-auto">
        <span className="relative flex w-2 h-2">
          {!published && !reduce && (
            <span className="absolute inline-flex h-full w-full rounded-full bg-[#FFC24B] opacity-60 animate-ping" />
          )}
          <span
            aria-hidden="true"
            className={`relative inline-flex rounded-full h-2 w-2 ${published ? "bg-[#10B981]" : "bg-[#FFC24B]"}`}
          />
        </span>
        <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[var(--land-soft)]" aria-live="polite">
          {published ? "Published · Sample" : "Ready · Sample"}
        </span>

        <AnimatePresence mode="wait">
          {published ? (
            <motion.span
              key="done"
              initial={reduce ? false : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduce ? undefined : { opacity: 0, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
              className="relative inline-flex items-center gap-1.5 font-mono-tech text-xs text-[#10B981] font-semibold"
            >
              {!reduce && burst > 0 && (
                <motion.span
                  key={burst}
                  aria-hidden="true"
                  initial={{ opacity: 0.7, scale: 0.5 }}
                  animate={{ opacity: 0, scale: 2.2 }}
                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute -inset-1 rounded-full border-2 border-[#10B981]"
                />
              )}
              <Check className="w-4 h-4" aria-hidden="true" />
              Published
            </motion.span>
          ) : (
            <motion.button
              key="approve"
              type="button"
              onClick={approve}
              whileTap={reduce ? undefined : { scale: 0.96 }}
              transition={{ type: "spring", stiffness: 600, damping: 28 }}
              exit={reduce ? undefined : { opacity: 0, scale: 0.95 }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-body text-xs font-bold bg-[var(--land-ink)] text-white hover:bg-[#8A2E5E] dark:bg-white dark:text-[#2B0F20] dark:hover:bg-[#FFC24B] shadow-md transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]"
            >
              <span>Approve</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </motion.button>
          )}
        </AnimatePresence>

        {published && (
          <button
            type="button"
            onClick={() => setPublished(false)}
            className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] text-[var(--land-soft)] hover:text-[var(--land-ink)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] rounded-sm"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Replay demo</span>
          </button>
        )}
      </div>
    </div>
  );
}
