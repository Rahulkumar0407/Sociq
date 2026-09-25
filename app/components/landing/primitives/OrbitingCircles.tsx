"use client";

import { useRef, useSyncExternalStore } from "react";
import { useInView, useReducedMotion } from "motion/react";

interface OrbitingCirclesProps {
  centerLabel?: string;
  className?: string;
}

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function OrbitingCircles({ centerLabel = "IDEA", className = "" }: OrbitingCirclesProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const inView = useInView(ref, { once: false, margin: "-15%" });
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const reduce = mounted && !!prefersReduced;
  const animate = inView && !reduce;

  return (
    <div ref={ref} role="img" aria-label="SOCIQ sources orbiting a selected idea" className={`relative mx-auto flex h-[220px] w-[220px] scale-[0.88] items-center justify-center sm:scale-100 ${className}`}>
      <div className={`absolute inset-[4%] rounded-full border border-dashed border-[#8A2E5E]/20 dark:border-[#FFC24B]/20 ${animate ? "animate-[spin_28s_linear_infinite]" : ""}`}>
        <span className="absolute left-1/2 top-[-3px] h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#F4664D]" />
        <span className="absolute bottom-[8%] right-[2%] h-1.5 w-1.5 rounded-full bg-[#FFC24B]" />
      </div>
      <div className={`absolute inset-[22%] rounded-full border border-[#8A2E5E]/25 dark:border-[#FFC24B]/25 ${animate ? "animate-[spin_18s_linear_infinite_reverse]" : ""}`}>
        <span className="absolute left-[-3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[#8A2E5E] dark:bg-[#FFC24B]" />
        <span className="absolute right-[-3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[#10B981]" />
      </div>
      <span className="absolute left-1/2 top-0 -translate-x-1/2 font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--land-soft)]">Research</span>
      <span className="absolute right-0 top-1/2 -translate-y-1/2 font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--land-soft)]">GitHub</span>
      <span className="absolute bottom-0 left-1/2 -translate-x-1/2 font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--land-soft)]">RSS</span>
      <span className="absolute left-1/2 top-[24%] -translate-x-1/2 font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[var(--land-soft)]">Voice</span>
      <span className="absolute bottom-[24%] right-[17%] font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[var(--land-soft)]">Post</span>
      <div className="relative z-10 flex h-20 w-20 flex-col items-center justify-center rounded-full border border-[#8A2E5E]/20 bg-[#FFFDF7]/75 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] dark:border-white/15 dark:bg-[#121620]/75">
        <span className="font-mono-tech text-[9px] uppercase tracking-[0.16em] text-[var(--land-soft)]">Selected</span>
        <span className="mt-1 font-display text-sm font-medium text-[var(--land-ink)] dark:text-[#FFF6DE]">{centerLabel}</span>
      </div>
    </div>
  );
}
