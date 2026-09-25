"use client";

import { motion, useReducedMotion } from "motion/react";
import { useSyncExternalStore } from "react";

export interface ChannelBranchData {
  id: string;
  platform: "LinkedIn" | "X" | "Instagram";
  headline: string;
  body: string;
  slides?: readonly string[];
  meta: string;
  fillPct: number;
}

interface ChannelBranchProps {
  centralThought: string;
  branches: readonly ChannelBranchData[];
}

const DOT: Record<ChannelBranchData["platform"], string> = {
  LinkedIn: "bg-[#0A66C2]",
  Instagram: "bg-[#E1306C]",
  X: "bg-[#2B0F20] dark:bg-white",
};

const EASE = [0.16, 1, 0.3, 1] as const;
const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function shortText(branch: ChannelBranchData): string {
  if (branch.platform === "X") return branch.body;
  if (branch.platform === "Instagram") return branch.slides?.slice(0, 2).join(" · ") ?? branch.body;
  return branch.headline;
}

export default function ChannelBranch({ centralThought, branches }: ChannelBranchProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const reduce = mounted && !!prefersReduced;
  const d = (n: number) => (reduce ? 0 : n);

  return (
    <div data-gsap-scene="distribution" data-gsap-object className="relative">
      {/* Large desktop layout: Connected tree with guaranteed safe bounds */}
      <div className="relative mx-auto hidden min-h-[460px] max-w-5xl lg:block">
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full text-[#8A2E5E]/25 dark:text-[#FFC24B]/20">
          <path data-flow-thread d="M50 44C50 32 28 22 14 16" fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="280" strokeDashoffset="280" />
          <path data-flow-thread d="M50 44C50 32 72 22 86 16" fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="280" strokeDashoffset="280" />
          <path data-flow-thread d="M50 56C50 68 50 78 50 86" fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="280" strokeDashoffset="280" />
          <circle cx="50" cy="50" r="14" fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="1 4" />
        </svg>

        <div className="absolute left-1/2 top-[46%] w-[min(36%,320px)] -translate-x-1/2 -translate-y-1/2 text-center">
          <p className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--land-soft)]">One thought / three native forms</p>
          <p className="sociq-thought mt-2 font-display text-xl font-medium leading-snug text-[var(--land-ink)] sm:text-2xl">“{centralThought}”</p>
        </div>

        {branches.map((branch, index) => {
          const positions = [
            "left-2 top-2 max-w-[240px]",
            "right-2 top-2 max-w-[240px]",
            "bottom-2 left-1/2 -translate-x-1/2 max-w-[280px]",
          ];
          return (
            <motion.div
              key={branch.id}
              initial={reduce ? false : { opacity: 0, y: d(10) }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: d(0.4), delay: d(index * 0.1), ease: EASE }}
              className={`absolute rounded-xl border border-[#8A2E5E]/12 bg-[#FFFDF7]/70 p-3.5 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04] ${positions[index]}`}
            >
              <div className="flex items-center gap-2 font-mono-tech text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--land-ink)]">
                <span className={`h-2 w-2 rounded-full ${DOT[branch.platform]}`} />
                {branch.platform}
              </div>
              <p className="mt-2 font-display text-base font-medium leading-snug text-[var(--land-ink)]">{shortText(branch)}</p>
              <p className="mt-1.5 font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[var(--land-soft)]">{branch.meta}</p>
              {branch.platform === "X" && (
                <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[#8A2E5E]/10 dark:bg-white/10" role="img" aria-label={`${branch.meta} characters used`}>
                  <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: branch.fillPct / 100 }} transition={{ duration: d(0.6), ease: EASE }} className="block h-full w-full origin-left rounded-full bg-[#2B0F20] dark:bg-white" />
                </div>
              )}
              {branch.platform === "Instagram" && <p className="mt-2 font-body text-xs text-[var(--land-soft)]">Reorganized into a visual sequence.</p>}
              {branch.platform === "LinkedIn" && <p className="mt-2 font-body text-xs text-[var(--land-soft)]">Context stays attached to the point.</p>}
            </motion.div>
          );
        })}
      </div>

      {/* Responsive layout for tablet & mobile: Clean, uncluttered card grid */}
      <div className="lg:hidden">
        <div className="text-center">
          <p className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--land-soft)]">One thought / three native forms</p>
          <p className="sociq-thought mt-3 font-display text-2xl font-medium leading-tight text-[var(--land-ink)]">“{centralThought}”</p>
        </div>
        <div className="mx-auto my-6 h-8 w-px bg-[#8A2E5E]/20 dark:bg-white/15" aria-hidden="true" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {branches.map((branch, index) => (
            <motion.div
              key={branch.id}
              initial={reduce ? false : { opacity: 0, y: d(8) }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: d(0.35), delay: d(index * 0.08), ease: EASE }}
              className="rounded-xl border border-[#8A2E5E]/15 bg-[#FFFDF7]/65 p-4 dark:border-white/10 dark:bg-white/[0.04]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono-tech text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--land-ink)]">
                  <span className={`h-2 w-2 rounded-full ${DOT[branch.platform]}`} />
                  {branch.platform}
                </div>
                <span className="font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[var(--land-soft)]">{branch.meta}</span>
              </div>
              <p className="mt-2.5 font-display text-base font-medium leading-snug text-[var(--land-ink)]">{shortText(branch)}</p>
              {branch.platform === "X" && (
                <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#8A2E5E]/10 dark:bg-white/10" role="img" aria-label={`${branch.meta} characters used`}>
                  <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: branch.fillPct / 100 }} transition={{ duration: d(0.6), ease: EASE }} className="block h-full w-full origin-left rounded-full bg-[#2B0F20] dark:bg-white" />
                </div>
              )}
              {branch.platform === "Instagram" && <p className="mt-2 font-body text-xs text-[var(--land-soft)]">Visual sequence for swipeable carousel.</p>}
              {branch.platform === "LinkedIn" && <p className="mt-2 font-body text-xs text-[var(--land-soft)]">Context stays attached to the point.</p>}
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
