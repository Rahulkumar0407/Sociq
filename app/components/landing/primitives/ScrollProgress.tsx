"use client";

import { motion, useScroll, useSpring } from "motion/react";

export default function ScrollProgress({ className = "fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-[#F4664D] dark:bg-[#FFC24B]" }: { className?: string }) {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 28, restDelta: 0.001 });

  return (
    <motion.div
      aria-hidden="true"
      className={className}
      style={{ scaleX }}
    />
  );
}
