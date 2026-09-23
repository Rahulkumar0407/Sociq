"use client";

import { Fragment, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import BlurFade from "@/app/components/ui/BlurFade";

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

/**
 * PersonaObject — a living AI identity object (not a profile card).
 *
 * Central identity mark breathes via a slow CSS pulse; VOICE / FOCUS orbit
 * chips fade in and out around it; the representative sentence resolves
 * word-by-word (blur → sharp) and genuinely changes with the archetype.
 * Pointer parallax is transform-only via refs (no React state per frame)
 * and degrades gracefully on touch.
 */
export default function PersonaObject({ archetype, name, initials }: PersonaObjectProps) {
  const reduce = useReducedMotion();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef(0);

  const finePointer =
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const handleMove = (e: React.PointerEvent) => {
    if (!finePointer || reduce) return;
    const frame = frameRef.current;
    const inner = innerRef.current;
    if (!frame || !inner) return;
    const rect = frame.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      inner.style.transform = `translate3d(${(nx * 10).toFixed(1)}px, ${(ny * 8).toFixed(1)}px, 0)`;
    });
  };

  const handleLeave = () => {
    cancelAnimationFrame(rafRef.current);
    if (innerRef.current) innerRef.current.style.transform = "translate3d(0,0,0)";
  };

  const words = archetype.proof.split(" ");

  return (
    <div
      ref={frameRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className="relative flex flex-col items-center text-center px-2 py-8 sm:py-10"
    >
      {/* Identity stage — mark centered with whispers pinned to its corners.
          Fixed-size box so labels can never drift into the quote or viewport edge. */}
      <div ref={innerRef} className="relative w-[290px] h-[168px] sm:w-[360px] sm:h-[176px] will-change-transform">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden sm:block"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={archetype.id}
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: 0.5 }}
              className="absolute inset-0 font-mono-tech text-[11px] uppercase tracking-[0.22em] font-bold"
            >
              <span className="absolute left-0 top-1/2 -translate-y-1/2 text-[#F4664D]">Voice</span>
              <span className="absolute right-0 top-1/2 -translate-y-1/2 text-[#F4664D]">Focus</span>
              <span className="absolute left-1/2 bottom-0 -translate-x-1/2 text-[var(--land-soft)] font-medium">
                Style
              </span>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Central identity mark */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
          <div
            className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-tr from-[#FFC24B] via-[#F4664D] to-[#8A2E5E] flex items-center justify-center text-white font-display font-bold text-xl sm:text-2xl shadow-xl shadow-[#8A2E5E]/20 ${reduce ? "" : "animate-[sociq-pulse_2.6s_ease-in-out_infinite]"}`}
          >
            {initials}
            <span className="absolute -right-1 -top-1 flex w-4 h-4">
              <span className="absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-60 animate-ping motion-reduce:hidden" />
              <span className="relative inline-flex rounded-full h-4 w-4 bg-[#10B981] border-2 border-[#FFF6DE] dark:border-[#0B0D12]" />
            </span>
          </div>
          <p className="mt-3 font-mono-tech text-xs text-[var(--land-ink)] font-bold whitespace-nowrap">{name}</p>
          <p className="font-mono-tech text-[11px] text-[var(--land-soft)] whitespace-nowrap">{archetype.role}</p>
        </div>
      </div>

      {/* Orbit values — subtle, keyed to the archetype */}
      <AnimatePresence mode="wait">
        <motion.div
          key={archetype.id}
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -8 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[var(--land-soft)]"
        >
          <span>
            <span className="text-[#F4664D] font-bold">Voice — </span>
            {archetype.voice}
          </span>
          <span>
            <span className="text-[#F4664D] font-bold">Focus — </span>
            {archetype.topics.join(" · ")}
          </span>
        </motion.div>
      </AnimatePresence>

      {/* The writing itself — word by word, blur resolves to sharp */}
      <BlurFade yOffset={12} className="mt-6 max-w-2xl">
        <AnimatePresence mode="wait">
          <motion.blockquote
            key={archetype.id}
            initial={false}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="sociq-thought font-display font-bold text-2xl sm:text-4xl text-[var(--land-ink)] leading-[1.15]"
          >
            {/* Identical DOM/text with or without reduced motion (explicit
                spaces, same motion.span, initial={false} when reduced) —
                only the animation differs, so hydration always matches. */}
            {words.map((w, i) => (
              <Fragment key={`${archetype.id}-${i}`}>
                <motion.span
                  initial={reduce ? false : { opacity: 0, y: 8, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  transition={{
                    duration: reduce ? 0 : 0.35,
                    delay: 0.05 + i * 0.03,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="inline-block"
                >
                  {w}
                </motion.span>
                {i < words.length - 1 ? " " : null}
              </Fragment>
            ))}
          </motion.blockquote>
        </AnimatePresence>
      </BlurFade>
    </div>
  );
}
