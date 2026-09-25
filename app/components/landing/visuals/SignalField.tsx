"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

export interface DiscoverySignal {
  id: string;
  topic: string;
  source: string;
  headline: string;
  isMatched: boolean;
}

interface SignalFieldProps {
  topics: readonly string[];
  signals: readonly DiscoverySignal[];
  selectedId: string;
  onSelect: (id: string) => void;
}

const nodePositions = [
  { left: "12%", top: "22%" },
  { left: "78%", top: "16%" },
  { left: "83%", top: "76%" },
  { left: "16%", top: "80%" },
] as const;
const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function SignalField({ topics, signals, selectedId, onSelect }: SignalFieldProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const [offscreen, setOffscreen] = useState(false);
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const reduce = mounted && !!prefersReduced;
  const d = (n: number) => (reduce ? 0 : n);
  const selected = signals.find((signal) => signal.id === selectedId) ?? signals[0];

  useEffect(() => {
    const element = fieldRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setOffscreen(!entry.isIntersecting), { threshold: 0 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  if (!selected) return null;

  return (
    <div ref={fieldRef} data-gsap-scene="discovery" data-gsap-object className={offscreen ? "sociq-paused relative min-h-[360px] w-full" : "relative min-h-[360px] w-full"}>
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full text-[#8A2E5E]/30 dark:text-[#FFC24B]/25">
        <path data-flow-thread d="M50 50C36 43 25 33 12 22" fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="280" strokeDashoffset="280" />
        <path data-flow-thread d="M50 50C64 42 73 29 78 16" fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="280" strokeDashoffset="280" />
        <path data-flow-thread d="M50 50C65 58 75 68 83 76" fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="280" strokeDashoffset="280" />
        <path data-flow-thread d="M50 50C35 59 26 70 16 80" fill="none" stroke="currentColor" strokeWidth="0.7" strokeDasharray="280" strokeDashoffset="280" />
        <circle cx="50" cy="50" r="23" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="1 5" />
        <circle cx="50" cy="50" r="8" fill="none" stroke="currentColor" strokeWidth="0.7" />
      </svg>

      <div aria-hidden="true" className="pointer-events-none absolute inset-0 font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[var(--land-soft)]">
        {topics.slice(0, 4).map((topic, index) => (
          <span key={topic} className={`absolute ${index === 0 ? "left-[3%] top-[4%]" : index === 1 ? "right-[5%] top-[5%]" : index === 2 ? "bottom-[5%] left-[5%]" : "bottom-[4%] right-[4%]"}`}>
            {topic}
          </span>
        ))}
      </div>

      <div className="absolute left-1/2 top-1/2 z-10 w-[min(68%,390px)] -translate-x-1/2 -translate-y-1/2 text-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={selected.id}
            initial={{ opacity: 0, y: d(18), filter: "blur(5px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: d(-12), filter: "blur(4px)" }}
            transition={{ duration: d(0.4), ease: [0.16, 1, 0.3, 1] }}
          >
            <p className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--land-soft)]">
              {selected.source} · {selected.topic}
            </p>
            <p className="sociq-thought mt-3 font-display text-2xl font-medium leading-tight text-[var(--land-ink)] sm:text-3xl">
              “{selected.headline}”
            </p>
            <p className={`mt-3 font-mono-tech text-[11px] font-semibold ${selected.isMatched ? "text-[#047857] dark:text-[#34D399]" : "text-[var(--land-soft)]"}`}>
              {selected.isMatched ? "Matches your persona" : "Filtered as noise"}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="absolute inset-0" role="group" aria-label="Choose a discovery signal">
        {signals.map((signal, index) => {
          const position = nodePositions[index % nodePositions.length];
          const active = signal.id === selected.id;
          return (
            <motion.button
              key={signal.id}
              type="button"
              onClick={() => onSelect(signal.id)}
              aria-pressed={active}
              aria-label={`${signal.source}: ${signal.headline}`}
              whileTap={reduce ? undefined : { scale: 0.96 }}
              className={`absolute flex min-h-[44px] max-w-[145px] -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full px-2.5 py-2 text-left transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${active ? "opacity-100" : "opacity-55 hover:opacity-100"}`}
              style={position}
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-[#10B981]" : signal.isMatched ? "bg-[#F4664D]" : "bg-[var(--land-soft)]"}`} />
              <span className={`font-mono-tech text-[10px] uppercase leading-tight tracking-[0.1em] ${active ? "font-bold text-[var(--land-ink)]" : "text-[var(--land-soft)]"}`}>
                {signal.source}
              </span>
            </motion.button>
          );
        })}
      </div>

      <p className="absolute bottom-0 left-1/2 w-full -translate-x-1/2 text-center font-mono-tech text-[10px] uppercase tracking-[0.18em] text-[var(--land-soft)]">
        Tap a node to carry it forward
      </p>
    </div>
  );
}
