"use client";

import { motion } from "motion/react";
import React from "react";

export type LineItem =
  | string
  | {
      text: string;
      className?: string;
      font?: "display" | "accent" | "body";
    };

interface SplitTextRevealProps {
  lines: LineItem[];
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
      {lines.map((item, index) => {
        const text = typeof item === "string" ? item : item.text;
        const lineClassName = typeof item === "string" ? "" : item.className || "";
        const fontClass =
          typeof item === "object" && item.font
            ? item.font === "accent"
              ? "font-accent"
              : item.font === "display"
              ? "font-display"
              : "font-body"
            : "";

        return (
          <span key={index} className="block overflow-hidden py-0.5">
            <motion.span
              className={`block opacity-100 ${fontClass} ${lineClassName}`.trim()}
              initial={{ y: "100%", opacity: 0.8 }}
              animate={{ y: "0%", opacity: 1 }}
              transition={{
                duration: 0.65,
                delay: initialDelay + index * staggerDelay,
                ease: [0.16, 1, 0.3, 1], // easeOutExpo
              }}
            >
              {text}
            </motion.span>
          </span>
        );
      })}
    </Component>
  );
}
