"use client";

import { motion, useMotionValue, useSpring } from "motion/react";
import { useEffect, useState, type ReactNode, type MouseEvent } from "react";

/**
 * Magnetic — a cursor-pull wrapper for primary CTAs, adapted from the
 * react-bits MagneticButton pattern and restrained for SOCIQ: small pull
 * strength, spring return, fine-pointer only.
 *
 * SSR-safe: renders an untransformed wrapper until mounted on a fine-pointer
 * device without reduced-motion preference.
 */
export default function Magnetic({
  children,
  className = "",
  strength = 0.28,
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 180, damping: 14, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 180, damping: 14, mass: 0.4 });
  const [active, setActive] = useState(false);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (fine && !calm) setActive(true);
  }, []);

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - (rect.left + rect.width / 2)) * strength);
    y.set((e.clientY - (rect.top + rect.height / 2)) * strength);
  };

  const reset = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      className={`inline-block ${className}`}
      style={{ x: sx, y: sy }}
      onMouseMove={onMove}
      onMouseLeave={reset}
    >
      {children}
    </motion.div>
  );
}
