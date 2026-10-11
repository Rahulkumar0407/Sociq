"use client";

import { motion } from "motion/react";
import { useStableReducedMotion } from "@/app/components/landing/product";

/**
 * Squiggle — a hand-drawn amber underline that draws itself once in view
 * (Lookback/SavvyCal editorial accent, SOCIQ palette). Wraps an inline
 * word: parent must be `relative`, this renders absolute beneath it.
 * Reduced motion shows the full stroke statically.
 */
export default function Squiggle({ className = "" }: { className?: string }) {
  const reduced = useStableReducedMotion();
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 12"
      preserveAspectRatio="none"
      className={`pointer-events-none absolute -bottom-[0.12em] left-0 h-[0.22em] w-full ${className}`}
    >
      <motion.path
        d="M3 8 Q 20 2, 38 7 T 74 6 T 117 5"
        fill="none"
        stroke="#F4664D"
        strokeWidth={3}
        strokeLinecap="round"
        initial={reduced ? false : { pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true, margin: "-40px" }}
        transition={{ duration: reduced ? 0 : 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.3 }}
      />
    </svg>
  );
}
