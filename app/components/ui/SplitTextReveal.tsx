"use client";

import { motion } from "motion/react";
import React from "react";

interface SplitTextRevealProps {
  lines: string[];
  className?: string;
  as?: "h1" | "h2" | "h3" | "h4" | "p" | "div";
  staggerDelay?: number;
  initialDelay?: number;
}

export default function SplitTextReveal({
  lines,
  className = "",
  as: Component = "h2",
  staggerDelay = 0.08,
  initialDelay = 0.05,
}: SplitTextRevealProps) {
  return (
    <Component className={className}>
      {lines.map((line, index) => (
        <span key={index} className="block overflow-hidden py-0.5">
          <motion.span
            className="block opacity-100"
            initial={{ y: "100%", opacity: 0.8 }}
            animate={{ y: "0%", opacity: 1 }}
            transition={{
              duration: 0.65,
              delay: initialDelay + index * staggerDelay,
              ease: [0.16, 1, 0.3, 1], // easeOutExpo
            }}
          >
            {line}
          </motion.span>
        </span>
      ))}
    </Component>
  );
}
