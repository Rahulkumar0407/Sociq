"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { useStableReducedMotion } from "@/app/components/landing/product";

/**
 * RotatingWord — a single word slot cycling through grammatical siblings
 * with a blur-and-rise handoff (Magic UI Word Rotate pattern, SOCIQ-paced).
 * The slot is auto-width with a layout spring, so short and long words
 * never leave gaps or collide — at any viewport. Reduced motion renders
 * the first word statically.
 */
export default function RotatingWord({
  words,
  interval = 2600,
  className = "",
}: {
  words: readonly [string, ...string[]];
  interval?: number;
  className?: string;
}) {
  const reduced = useStableReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % words.length);
    }, interval);
    return () => window.clearInterval(id);
  }, [reduced, interval, words.length]);

  if (reduced) return <span className={className}>{words[0]}</span>;

  return (
    <motion.span
      layout
      transition={{ type: "spring", stiffness: 320, damping: 32 }}
      className={`inline-flex overflow-hidden align-bottom ${className}`}
      aria-hidden="true"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={words[index]}
          className="inline-block will-change-transform"
          initial={{ y: "60%", opacity: 0, filter: "blur(6px)" }}
          animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }}
          exit={{ y: "-60%", opacity: 0, filter: "blur(6px)" }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        >
          {words[index]}
        </motion.span>
      </AnimatePresence>
    </motion.span>
  );
}
