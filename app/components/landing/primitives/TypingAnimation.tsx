"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { motion, useReducedMotion } from "motion/react";

interface TypingAnimationProps {
  text: string;
  active?: boolean;
  className?: string;
  onComplete?: () => void;
}

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function TypingAnimation({ text, active = true, className = "", onComplete }: TypingAnimationProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const [length, setLength] = useState(0);
  const reduce = mounted && !!prefersReduced;
  const displayLength = active && !reduce ? length : text.length;

  useEffect(() => {
    if (!active) return;
    if (reduce) {
      onComplete?.();
      return;
    }
    let index = 0;
    const timer = window.setInterval(() => {
      index += 1;
      setLength(index);
      if (index >= text.length) {
        window.clearInterval(timer);
        onComplete?.();
      }
    }, 42);
    return () => window.clearInterval(timer);
  }, [active, onComplete, reduce, text]);

  return (
    <span aria-hidden="true" className={`inline-flex min-w-0 items-center overflow-hidden whitespace-nowrap ${className}`}>
      {text.slice(0, displayLength)}
      <motion.span animate={{ opacity: [1, 0.25, 1] }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }} className="ml-0.5 text-[#F4664D] dark:text-[#FFC24B]">|</motion.span>
    </span>
  );
}
