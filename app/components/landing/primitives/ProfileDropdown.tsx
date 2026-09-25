"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Check, ChevronDown } from "lucide-react";

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function ProfileDropdown() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const reduce = mounted && !!prefersReduced;

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#8A2E5E]/15 bg-[#FFFDF7]/75 px-2.5 py-1.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] transition-colors hover:bg-[#FFC24B]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:border-white/12 dark:bg-white/[0.05] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8A2E5E] font-mono-tech text-[10px] font-bold text-white dark:bg-[#FFC24B] dark:text-[#2B0F20]">AR</span>
        <span className="hidden min-w-0 sm:block">
          <span className="block font-body text-xs font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">Alex</span>
          <span className="block font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[var(--land-soft)]">Demo workspace</span>
        </span>
        <ChevronDown className={`h-3.5 w-3.5 text-[var(--land-soft)] transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id="sociq-profile-preview-menu"
            role="menu"
            initial={{ opacity: 0, y: reduce ? 0 : 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -4 }}
            transition={{ duration: reduce ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="absolute right-0 top-[calc(100%+0.5rem)] z-30 w-56 overflow-hidden rounded-2xl border border-[#8A2E5E]/15 bg-[#FFFDF7]/95 p-1.5 shadow-[0_18px_50px_-18px_rgba(138,46,94,0.35)] backdrop-blur-xl dark:border-white/12 dark:bg-[#121620]/95"
          >
            <div className="flex items-center justify-between px-3 py-2.5">
              <span className="font-mono-tech text-[9px] uppercase tracking-[0.14em] text-[var(--land-soft)]">Workspace</span>
              <span className="inline-flex items-center gap-1 font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[#047857] dark:text-[#34D399]"><Check className="h-3 w-3" /> Active</span>
            </div>
            <div className="border-y border-[#8A2E5E]/10 px-3 py-3 dark:border-white/10">
              <p className="font-body text-sm font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">Demo workspace</p>
              <p className="mt-1 font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[var(--land-soft)]">Mode · Autopilot</p>
            </div>
            <Link href="/dashboard" role="menuitem" onClick={() => setOpen(false)} className="flex min-h-[42px] items-center justify-between gap-3 rounded-xl px-3 py-2 font-body text-sm font-semibold text-[var(--land-ink)] transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:text-[#FFF6DE] dark:hover:bg-white/[0.06]">
              <span>Open dashboard</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
