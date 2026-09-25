"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useSyncExternalStore } from "react";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

interface InteractiveHoverButtonProps {
  href: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}

export default function InteractiveHoverButton({ href, children, className = "", ariaLabel }: InteractiveHoverButtonProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const reduce = mounted && !!prefersReduced;

  return (
    <motion.div whileHover={reduce ? undefined : { y: -2 }} whileTap={reduce ? undefined : { scale: 0.98 }} transition={{ duration: reduce ? 0 : 0.18 }}>
      <Link href={href} aria-label={ariaLabel} className={`group inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 py-2 font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[var(--land-soft)] transition-colors hover:bg-black/[0.04] hover:text-[var(--land-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:hover:bg-white/10 dark:hover:text-[#FFF6DE] ${className}`}>
        <span>{children}</span>
        <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
      </Link>
    </motion.div>
  );
}
