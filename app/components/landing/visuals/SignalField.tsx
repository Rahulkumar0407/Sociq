"use client";

import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import BlurFade from "@/app/components/ui/BlurFade";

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

/**
 * SignalField — an atmospheric field of ideas, not cards.
 *
 * Floating typographic signals drift on compositor-only CSS. Selecting one
 * raises it to the center (scale + blur resolve, transform/opacity only)
 * while the rest recede into a quiet list. The selected signal is the
 * input to creation — THIS IDEA becomes THIS POST.
 */
export default function SignalField({ topics, signals, selectedId, onSelect }: SignalFieldProps) {
  const reduce = useReducedMotion();
  const selected = signals.find((s) => s.id === selectedId) ?? signals[0];

  return (
    <div>
      {/* Drifting typographic field */}
      <div className="flex flex-wrap gap-x-2 gap-y-1 items-baseline" aria-hidden="true">
        {topics.map((topic, i) => {
          const strong = i % 3 === 0;
          return (
            <span
              key={topic}
              style={
                reduce
                  ? undefined
                  : {
                      animationDelay: `${(i % 5) * 0.7}s`,
                      animationDuration: `${5 + (i % 4) * 1.3}s`,
                    }
              }
              className={`sociq-idea-tag px-2 py-0.5 font-mono-tech transition-transform duration-200 hover:scale-110 cursor-default ${
                strong
                  ? "text-[13px] text-[var(--land-ink)] font-bold"
                  : "text-[11px] text-[var(--land-soft)] opacity-70"
              } ${i >= 6 ? "max-sm:hidden" : ""}`}
            >
              {topic}
            </span>
          );
        })}
      </div>

      {/* The selected signal, risen to the center */}
      <BlurFade yOffset={16} className="mt-8 sm:mt-10 max-w-4xl">
        <AnimatePresence mode="wait">
          <motion.div
            key={selected.id}
            initial={reduce ? false : { opacity: 0, y: 20, scale: 0.98, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={reduce ? undefined : { opacity: 0, y: -12, scale: 0.99, filter: "blur(4px)" }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[var(--land-soft)]">
              {selected.source} · {selected.topic}
            </p>
            <p className="sociq-thought mt-2 font-display font-bold text-2xl sm:text-4xl text-[var(--land-ink)] leading-snug">
              “{selected.headline}”
            </p>
            <p
              className={`mt-3 font-mono-tech text-xs tracking-wide font-semibold flex items-center gap-1.5 ${
                selected.isMatched ? "text-[#10B981]" : "text-[var(--land-soft)]"
              }`}
            >
              {selected.isMatched ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                  <span>Matches your persona</span>
                </>
              ) : (
                <span>Filtered as noise</span>
              )}
            </p>
          </motion.div>
        </AnimatePresence>
      </BlurFade>

      {/* The receded field — quiet rows; selecting raises one to the center */}
      <div className="mt-8 border-t border-[#8A2E5E]/15 dark:border-white/15">
        {signals.map((sig) => {
          const isSelected = sig.id === selected.id;
          return (
            <button
              key={sig.id}
              type="button"
              onClick={() => onSelect(sig.id)}
              aria-pressed={isSelected}
              className={`w-full flex items-baseline gap-3 py-3 border-b border-[#8A2E5E]/10 dark:border-white/10 text-left transition-opacity duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] rounded-sm ${
                isSelected ? "opacity-100" : "opacity-45 hover:opacity-90"
              }`}
            >
              <span
                aria-hidden="true"
                className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                  isSelected ? "bg-[#10B981]" : "bg-[var(--land-soft)]"
                }`}
              />
              <span
                className={`font-body leading-snug ${
                  isSelected
                    ? "font-bold text-[var(--land-ink)] text-sm sm:text-base"
                    : "text-[var(--land-soft)] text-xs sm:text-sm"
                }`}
              >
                {sig.headline}
              </span>
              <span className="ml-auto pl-4 flex-shrink-0 font-mono-tech text-[10px] uppercase tracking-widest text-[var(--land-soft)] hidden sm:inline">
                {sig.isMatched ? "Kept" : "Noise"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
