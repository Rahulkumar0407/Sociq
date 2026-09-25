"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Crosshair, FileText, Radar, Sparkles } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface AnimatedListProps {
  activeSignal: string;
  className?: string;
}

interface ActivityItem {
  id: string;
  title: string;
  detail: string;
  state: string;
  icon: LucideIcon;
  color: string;
}

const items: ActivityItem[] = [
  { id: "signal", title: "New signal found", detail: "", state: "now", icon: Radar, color: "#F4664D" },
  { id: "angle", title: "Relevant angle selected", detail: "Developer workflow", state: "next", icon: Crosshair, color: "#FFC24B" },
  { id: "voice", title: "Voice matched", detail: "Clear · Curious · Direct", state: "matched", icon: Sparkles, color: "#8A2E5E" },
  { id: "ready", title: "Thought ready", detail: "Prepared for your channels", state: "ready", icon: FileText, color: "#10B981" },
];

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function AnimatedList({ activeSignal, className = "" }: AnimatedListProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const [activeIndex, setActiveIndex] = useState(0);
  const reduce = mounted && !!prefersReduced;

  useEffect(() => {
    if (reduce) return;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % items.length);
    }, 1900);
    return () => window.clearInterval(timer);
  }, [reduce]);

  return (
    <div className={`rounded-2xl border border-[#8A2E5E]/12 bg-[#FFFDF7]/55 p-3 dark:border-white/10 dark:bg-white/[0.035] ${className}`}>
      <div className="flex items-center justify-between gap-3 px-1 pb-3">
        <p className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--land-soft)]">SOCIQ is working</p>
        <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[#047857] dark:text-[#34D399]">Local demo</span>
      </div>
      <ul role="list" aria-live="polite" aria-label="SOCIQ activity" className="h-[204px] space-y-1 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((item, index) => {
            const Icon = item.icon;
            const active = index === activeIndex;
            const detail = item.id === "signal" ? activeSignal || "Spotted online" : item.detail;
            return (
              <motion.li
                key={item.id}
                layout
                initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                animate={{ opacity: active ? 1 : 0.48, y: 0 }}
                exit={{ opacity: 0, y: reduce ? 0 : -6 }}
                transition={{ duration: reduce ? 0 : 0.28, ease: [0.16, 1, 0.3, 1] }}
                className={`flex min-h-[40px] items-center gap-2.5 rounded-xl px-2 py-1.5 ${active ? "bg-[#FFC24B]/10" : ""}`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${item.color}18`, color: item.color }}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-body text-xs font-semibold text-[var(--land-ink)] dark:text-[#FFF6DE]">{item.title}</span>
                    <span className="shrink-0 font-mono-tech text-[9px] uppercase tracking-[0.12em] text-[var(--land-soft)]">{item.state}</span>
                  </span>
                  <span className="mt-0.5 block truncate font-body text-[11px] text-[var(--land-soft)] dark:text-[#F4DDBB]">{detail}</span>
                </span>
                {item.id === "ready" && <Check className="h-3.5 w-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </div>
  );
}
