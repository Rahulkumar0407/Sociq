"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { Check, RotateCcw } from "lucide-react";

interface ThoughtTransformerProps {
  raw: string;
  filterLine: string;
  final: string;
  /** Small mono label shown while working from the visitor's discovery pick. */
  chainLabel?: string | null;
}

/**
 * ThoughtTransformer — the sentence visibly transforms.
 *
 * Each stage renders its own word flow with per-word position / scale /
 * opacity / blur interpolation — never a block crossfade. RAW compresses
 * and dims under the VOICE filter, then reforms as the FINAL thought with
 * staggered word birth; words shared with the raw idea ("AI") resolve
 * with extra emphasis. Spine progress uses scaleY (transform-only).
 */
function wordsOf(text: string): string[] {
  return text.split(" ").filter(Boolean);
}

function stem(word: string): string {
  return word.toLowerCase().replace(/[^a-z]/g, "");
}

export default function ThoughtTransformer({ raw, filterLine, final, chainLabel }: ThoughtTransformerProps) {
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<0 | 1 | 2>(2);
  const [replaying, setReplaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const rawWords = wordsOf(raw);
  const finalWords = wordsOf(final);
  const shared = new Set(rawWords.map(stem).filter((s) => finalWords.map(stem).includes(s)));

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const replay = () => {
    if (timer.current) clearInterval(timer.current);
    if (reduce) {
      setStage(2);
      return;
    }
    setReplaying(true);
    setStage(0);
    let next = 0;
    timer.current = setInterval(() => {
      next += 1;
      if (next >= 2) {
        if (timer.current) clearInterval(timer.current);
        setStage(2);
        setReplaying(false);
        return;
      }
      setStage(next as 0 | 1 | 2);
    }, 1500);
  };

  const pickStage = (s: 0 | 1 | 2) => {
    if (timer.current) {
      clearInterval(timer.current);
      setReplaying(false);
    }
    setStage(s);
  };

  const labels = ["Raw", "Voice", "Ready"] as const;

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#8A2E5E]/15 dark:border-white/15">
        {chainLabel ? (
          <span className="text-xs font-mono-tech uppercase tracking-widest text-[var(--land-soft)]">
            Working from your discovery field · <strong className="text-[var(--land-ink)]">{chainLabel}</strong>
          </span>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={replay}
          disabled={replaying}
          className="flex items-center gap-1.5 text-xs font-mono-tech text-[var(--land-soft)] hover:text-[var(--land-ink)] cursor-pointer disabled:opacity-50 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] rounded-sm"
        >
          <RotateCcw className={`w-3.5 h-3.5 ${replaying ? "animate-spin motion-reduce:hidden" : ""}`} />
          <span>{replaying ? "Transforming…" : "Replay"}</span>
        </button>
      </div>

      <ol className="mt-8 relative pl-8 sm:pl-10">
        {/* Spine + progress fill: scaleY transform, origin-top — no layout */}
        <span aria-hidden="true" className="absolute left-[9px] sm:left-[11px] top-3 bottom-6 w-px bg-[#8A2E5E]/15 dark:bg-white/10" />
        <motion.span
          aria-hidden="true"
          className="absolute left-[9px] sm:left-[11px] top-3 bottom-6 w-px bg-[#10B981] origin-top"
          initial={false}
          animate={{ scaleY: stage / 2 }}
          transition={{ duration: reduce ? 0 : 0.6, ease: [0.16, 1, 0.3, 1] }}
        />

        {labels.map((label, idx) => {
          const s = idx as 0 | 1 | 2;
          const isDone = idx < stage;
          const isActive = idx === stage;
          const isUpcoming = idx > stage;
          return (
            <li key={label} className="relative pb-8 last:pb-0">
              <span
                aria-hidden="true"
                className={`absolute -left-8 sm:-left-10 top-1 flex w-5 h-5 items-center justify-center rounded-full border text-[10px] font-mono-tech font-bold transition-colors ${
                  isDone
                    ? "bg-[#10B981] border-[#10B981] text-white"
                    : isActive
                      ? "bg-[#8A2E5E] border-[#8A2E5E] text-white dark:bg-[#FFC24B] dark:border-[#FFC24B] dark:text-[#2B0F20]"
                      : "bg-transparent border-[#8A2E5E]/30 dark:border-white/20 text-[var(--land-soft)]"
                }`}
              >
                {isDone ? <Check className="w-3 h-3" /> : <span>{idx + 1}</span>}
              </span>

              <button
                type="button"
                onClick={() => pickStage(s)}
                aria-current={isActive ? "step" : undefined}
                className="text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] rounded-lg"
              >
                <span
                  className={`text-[11px] font-mono-tech uppercase tracking-[0.18em] ${
                    isUpcoming
                      ? "text-[var(--land-soft)] opacity-50"
                      : idx === 0
                        ? "text-[var(--land-soft)]"
                        : idx === 1
                          ? "text-[#F4664D]"
                          : "text-[#10B981]"
                  }`}
                >
                  {label}
                </span>
              </button>

              {/* Persistent word flow — words interpolate, blocks never crossfade */}
              {(isActive || isDone) && (
                <div className="pt-2 overflow-hidden">
                  {idx === 0 && (
                    <p
                      className={`font-display leading-snug ${
                        isActive
                          ? "font-medium text-2xl sm:text-4xl text-[var(--land-soft)]"
                          : "font-medium text-base sm:text-lg text-[var(--land-soft)] opacity-80"
                      }`}
                    >
                      <WordFlow
                        words={rawWords}
                        shared={shared}
                        dim={!isActive}
                        stageKey={`raw-${isActive ? "open" : "done"}`}
                      />
                    </p>
                  )}
                  {idx === 1 && (
                    <div className={isActive ? "pt-1 max-w-3xl" : "pt-1"}>
                      <AnimatePresence initial={false}>
                        {isActive && (
                          <motion.p
                            key="filter-line"
                            initial={reduce ? false : { opacity: 0, y: 10, filter: "blur(4px)" }}
                            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                            exit={reduce ? undefined : { opacity: 0, y: -8, filter: "blur(4px)" }}
                            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                            className="font-mono-tech text-[var(--land-ink)] border-l-2 border-[#F4664D]/50 pl-3 text-sm"
                          >
                            {filterLine}
                          </motion.p>
                        )}
                      </AnimatePresence>
                      {!isActive && (
                        <p className="font-mono-tech text-[var(--land-ink)] border-l-2 border-[#F4664D]/50 pl-3 text-xs opacity-80">
                          {filterLine}
                        </p>
                      )}
                    </div>
                  )}
                  {idx === 2 && (
                    <div className="max-w-4xl">
                      <p className="sociq-thought font-display font-bold text-3xl sm:text-5xl text-[var(--land-ink)] leading-tight">
                        <WordFlow
                          words={finalWords}
                          shared={shared}
                          dim={false}
                          stageKey={`final-${isActive ? "open" : "settled"}`}
                          emphasizeShared
                        />
                      </p>
                      {isActive && (
                        <motion.p
                          initial={reduce ? false : { opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.4, delay: 0.4 }}
                          className="mt-4 inline-flex items-center gap-1.5 text-xs font-mono-tech tracking-wide text-[#10B981] font-semibold"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Written in your voice
                        </motion.p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Word-level flow: each word births with y + scale + blur; shared words persist. */
function WordFlow({
  words,
  shared,
  dim,
  stageKey,
  emphasizeShared = false,
}: {
  words: string[];
  shared: Set<string>;
  dim: boolean;
  stageKey: string;
  emphasizeShared?: boolean;
}) {
  const reduce = useReducedMotion();
  // Identical DOM/text in both branches (explicit inter-word spaces, same
  // motion.span elements with initial={false} when reduced) so SSR
  // hydration never sees a text mismatch — only animation differs.
  return (
    <>
      {words.map((w, i) => {
        const isShared = emphasizeShared && shared.has(stem(w));
        return (
          <Fragment key={`${stageKey}-${stem(w)}-${i}`}>
            <motion.span
              initial={reduce ? false : { opacity: 0, y: 14, scale: 0.96, filter: "blur(5px)" }}
              animate={{
                opacity: dim ? 0.55 : 1,
                y: 0,
                scale: isShared ? 1.05 : 1,
                filter: "blur(0px)",
              }}
              transition={{
                duration: reduce ? 0 : 0.45,
                delay: 0.04 + i * 0.045,
                ease: [0.16, 1, 0.3, 1],
              }}
              className={`inline-block will-change-transform ${isShared ? "text-[var(--land-ink)]" : ""}`}
            >
              {w}
            </motion.span>
            {i < words.length - 1 ? " " : null}
          </Fragment>
        );
      })}
    </>
  );
}
