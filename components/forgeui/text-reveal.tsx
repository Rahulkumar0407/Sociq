"use client";

import { useEffect } from "react";
import { motion, stagger, useAnimate } from "motion/react";
import { useStableReducedMotion } from "@/app/components/landing/product";

interface TextRevealProps {
  text: string;
  staggerDelay?: number;
  className?: string;
  as?: "p" | "h1" | "h2" | "span" | "div";
  filter?: boolean;
  duration?: number;
}

/**
 * TextReveal — ForgeUI word reveal, SOCIQ motion discipline.
 * Words fade from blur(8px) on a stagger via useAnimate. Reduced motion
 * (or SSR first paint) renders the final state with no animation frame,
 * using the shared SSR-safe hook so server and client agree.
 */
export default function TextReveal({
  text,
  staggerDelay = 0.02,
  className = "",
  as = "p",
  filter = true,
  duration = 0.5,
}: TextRevealProps) {
  const reduced = useStableReducedMotion();
  const [scope, animate] = useAnimate();
  const words = text.split(/\s+/).filter(Boolean);

  useEffect(() => {
    if (reduced) return;
    animate(
      "span",
      { opacity: 1, filter: filter ? "blur(0px)" : "none" },
      { duration, delay: stagger(staggerDelay), ease: "easeOut" },
    );
  }, [animate, duration, filter, staggerDelay, reduced]);

  const Tag = as === "p" ? motion.p : as === "h1" ? motion.h1 : as === "h2" ? motion.h2 : motion.div;

  return (
    <Tag ref={scope} className={`leading-normal ${className}`} aria-label={text}>
      {words.map((word, idx) => (
        <motion.span
          key={`${word}-${idx}`}
          aria-hidden="true"
          className="inline-block"
          style={{
            filter: reduced ? "none" : filter ? "blur(8px)" : "none",
            marginRight: "0.25em",
            opacity: reduced ? 1 : 0,
          }}
        >
          {word}
        </motion.span>
      ))}
    </Tag>
  );
}
