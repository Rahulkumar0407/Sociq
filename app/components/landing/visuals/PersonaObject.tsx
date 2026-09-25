"use client";

import { Fragment, useRef, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

export interface PersonaArchetype {
  id: string;
  role: string;
  voice: string;
  topics: readonly string[];
  proof: string;
}

interface PersonaObjectProps {
  archetype: PersonaArchetype;
  name: string;
  initials: string;
}

const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

export default function PersonaObject({ archetype, name, initials }: PersonaObjectProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef(0);

  const reduce = mounted && !!prefersReduced;
  const d = (n: number) => (reduce ? 0 : n);
  const words = archetype.proof.split(" ").filter(Boolean);

  const handleMove = (event: React.PointerEvent) => {
    if (typeof window === "undefined" || !window.matchMedia("(hover: hover) and (pointer: fine)").matches || reduce) return;
    const frame = frameRef.current;
    const inner = innerRef.current;
    if (!frame || !inner) return;
    const rect = frame.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      inner.style.transform = `translate3d(${(x * 8).toFixed(1)}px, ${(y * 6).toFixed(1)}px, 0)`;
    });
  };

  const handleLeave = () => {
    cancelAnimationFrame(rafRef.current);
    if (innerRef.current) innerRef.current.style.transform = "translate3d(0, 0, 0)";
  };

  return (
    <div ref={frameRef} onPointerMove={handleMove} onPointerLeave={handleLeave} className="relative flex flex-col items-center justify-center text-center w-full overflow-hidden px-2 py-6 sm:py-10">
      <div ref={innerRef} className="relative h-[270px] w-full max-w-[500px] will-change-transform sm:h-[310px]">
        <svg aria-hidden="true" viewBox="0 0 560 330" className="pointer-events-none absolute inset-0 h-full w-full text-[#8A2E5E]/35 dark:text-[#FFC24B]/30">
          <ellipse cx="280" cy="165" rx="185" ry="104" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2 9" />
          <ellipse cx="280" cy="165" rx="116" ry="68" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1 7" />
          <path d="M280 35V295M70 165H490" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1 10" opacity="0.55" />
          <path d="M105 90C190 90 216 126 280 165C344 126 370 90 455 90" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="260" strokeDashoffset="260" data-flow-thread />
          <path d="M105 240C190 240 216 204 280 165C344 204 370 240 455 240" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="260" strokeDashoffset="260" data-flow-thread />
        </svg>

        <AnimatePresence mode="wait">
          <motion.div
            key={archetype.id}
            initial={{ opacity: 0, y: d(8) }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: d(-8) }}
            transition={{ duration: d(0.35), ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute inset-0 font-mono-tech text-[10px] font-bold uppercase tracking-[0.18em] text-[#8A2E5E] dark:text-[#FFC24B]"
          >
            <span className="absolute left-0 top-[27%]">Voice</span>
            <span className="absolute right-0 top-[27%]">Focus</span>
            <span className="absolute bottom-[12%] left-1/2 -translate-x-1/2 text-[var(--land-soft)]">Point of view</span>
          </motion.div>
        </AnimatePresence>

        <motion.div
          animate={{ rotate: reduce ? 0 : 360 }}
          transition={{ duration: 24, repeat: reduce ? 0 : Infinity, ease: "linear" }}
          className="absolute left-1/2 top-1/2 h-28 w-28 -translate-x-1/2 -translate-y-1/2 sm:h-32 sm:w-32"
          aria-hidden="true"
        >
          <span className="absolute inset-0 rotate-45 border border-[#8A2E5E]/30 dark:border-[#FFC24B]/30" />
          <span className="absolute inset-3 rotate-45 border border-[#F4664D]/40" />
        </motion.div>

        <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-[#FFC24B] via-[#F4664D] to-[#8A2E5E] font-display text-lg font-bold text-white shadow-xl shadow-[#8A2E5E]/20 motion-safe:animate-[sociq-pulse_2.6s_ease-in-out_infinite] sm:h-20 sm:w-20 sm:text-2xl">
            {initials}
            <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-[#FFF6DE] bg-[#10B981] dark:border-[#0B0D12]" />
          </div>
          <p className="mt-3 whitespace-nowrap font-mono-tech text-xs font-bold text-[var(--land-ink)]">{name}</p>
          <p className="whitespace-nowrap font-mono-tech text-[10px] text-[var(--land-soft)]">{archetype.role}</p>
        </div>

        <div className="absolute bottom-[1%] left-1/2 w-full -translate-x-1/2 text-center font-mono-tech text-[10px] uppercase tracking-[0.16em] text-[var(--land-soft)] sm:text-[11px]">
          <span className="text-[#8A2E5E] dark:text-[#FFC24B]">{archetype.voice}</span>
          <span className="mx-2 opacity-40">/</span>
          {archetype.topics.slice(0, 2).join(" · ")}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.blockquote
          key={archetype.id}
          initial={{ opacity: 0, y: d(8) }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: d(-8) }}
          transition={{ duration: d(0.25), ease: [0.16, 1, 0.3, 1] }}
          className="sociq-thought mt-5 max-w-2xl text-center font-display text-2xl font-medium leading-[1.12] text-[var(--land-ink)] sm:text-3xl"
        >
          {words.map((word, index) => (
            <Fragment key={`${archetype.id}-${index}`}>
              <motion.span
                initial={{ opacity: 0, y: d(8), filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ duration: d(0.35), delay: d(0.04 + index * 0.03), ease: [0.16, 1, 0.3, 1] }}
                className="inline-block"
              >
                {word}
              </motion.span>
              {index < words.length - 1 ? " " : null}
            </Fragment>
          ))}
        </motion.blockquote>
      </AnimatePresence>
    </div>
  );
}
