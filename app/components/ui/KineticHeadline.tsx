"use client";

import { motion } from "motion/react";
import { useStableReducedMotion } from "@/app/components/landing/product";
import RotatingWord from "@/app/components/ui/RotatingWord";

export type KineticWord =
  | { text: string; accent?: boolean }
  | { rotate: readonly [string, ...string[]]; accent?: boolean };

interface KineticHeadlineProps {
  words: readonly KineticWord[];
  className?: string;
  as?: "h1" | "h2";
  staggerDelay?: number;
  initialDelay?: number;
}

/**
 * Kinetic display type — word-by-word masked rise with a slight overshoot,
 * in the spirit of award-winning kinetic-type heroes but restrained to
 * SOCIQ's editorial voice. GPU-composited transforms only.
 *
 * Reduced motion: renders the final state with no animation frame, using the
 * shared SSR-safe hook so server and client agree on first paint.
 */
export default function KineticHeadline({
  words,
  className = "",
  as = "h1",
  staggerDelay = 0.09,
  initialDelay = 0.1,
}: KineticHeadlineProps) {
  const reduced = useStableReducedMotion();
  const Tag = as === "h1" ? motion.h1 : motion.h2;

  const label = words.map((w) => ("rotate" in w ? w.rotate[0] : w.text)).join(" ");

  return (
    <Tag className={className} aria-label={label}>
      {words.map((word, index) => (
        <span
          key={`${index}`}
          aria-hidden="true"
          className="inline-block overflow-hidden pb-[0.08em] -mb-[0.08em] align-bottom"
        >
          <motion.span
            className={`inline-block will-change-transform ${
              word.accent ? "sociq-calligraphy font-normal" : ""
            }`}
            initial={reduced ? false : { y: "110%", opacity: 0 }}
            animate={{ y: "0%", opacity: 1 }}
            transition={{
              duration: reduced ? 0 : 0.7,
              delay: reduced ? 0 : initialDelay + index * staggerDelay,
              ease: [0.34, 1.3, 0.64, 1],
            }}
          >
            {"rotate" in word ? (
              <RotatingWord words={word.rotate} />
            ) : (
              word.text
            )}
          </motion.span>
          {index < words.length - 1 ? <span className="inline-block">&nbsp;</span> : null}
        </span>
      ))}
    </Tag>
  );
}
