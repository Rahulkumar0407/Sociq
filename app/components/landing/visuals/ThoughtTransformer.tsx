"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, RotateCcw } from "lucide-react";
import AITextLoading from "../primitives/AITextLoading";
import GlareHover from "../primitives/GlareHover";

interface ThoughtTransformerProps {
  raw: string;
  filterLine: string;
  final: string;
  chainLabel?: string | null;
  processing?: boolean;
}

type Stage = 0 | 1 | 2;
const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function wordsOf(text: string): string[] {
  return text.split(" ").filter(Boolean);
}

function stem(word: string): string {
  return word.toLowerCase().replace(/[^a-z]/g, "");
}

export default function ThoughtTransformer({ raw, filterLine, final, chainLabel, processing = false }: ThoughtTransformerProps) {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const [stage, setStage] = useState<Stage>(2);
  const [replaying, setReplaying] = useState(false);
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const timers = useRef<number[]>([]);
  const playedOnce = useRef(false);
  const reduce = mounted && !!prefersReduced;
  const d = (n: number) => (reduce ? 0 : n);
  const rawWords = wordsOf(raw);
  const finalWords = wordsOf(final);
  const shared = new Set(rawWords.map(stem).filter((word) => finalWords.map(stem).includes(word)));
  const labels = ["Raw", "Voice", "Ready"] as const;

  const clearTimers = () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  };

  useEffect(() => {
    return clearTimers;
  }, []);

  useEffect(() => {
    const element = sectionRef.current;
    if (!element || typeof IntersectionObserver === "undefined" || reduce) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || playedOnce.current) return;
        playedOnce.current = true;
        clearTimers();
        setStage(0);
        timers.current.push(window.setTimeout(() => setStage(1), 1100));
        timers.current.push(window.setTimeout(() => setStage(2), 2200));
        observer.disconnect();
      },
      { threshold: 0.35 }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [reduce]);

  const replay = () => {
    clearTimers();
    if (reduce) {
      setStage(2);
      return;
    }
    setReplaying(true);
    setStage(0);
    timers.current.push(window.setTimeout(() => setStage(1), 1100));
    timers.current.push(
      window.setTimeout(() => {
        setStage(2);
        setReplaying(false);
      }, 2200)
    );
  };

  const pickStage = (nextStage: Stage) => {
    clearTimers();
    setReplaying(false);
    setStage(nextStage);
  };

  return (
    <div ref={sectionRef} data-gsap-scene="shape" data-gsap-object className="max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#8A2E5E]/15 pb-4 dark:border-white/15">
        {chainLabel ? (
          <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-[var(--land-soft)]">
            Carrying <strong className="text-[var(--land-ink)]">{chainLabel}</strong> forward
          </p>
        ) : (
          <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-[var(--land-soft)]">One thought / three states</p>
        )}
        <button
          type="button"
          onClick={replay}
          disabled={replaying}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded px-1 py-1 font-mono-tech text-xs text-[var(--land-soft)] transition-colors hover:text-[var(--land-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] disabled:cursor-default disabled:opacity-50"
        >
          <RotateCcw className={`h-3.5 w-3.5 ${replaying ? "motion-safe:animate-spin" : ""}`} />
          <span>{replaying ? "Transforming…" : "Replay"}</span>
        </button>
      </div>

      <div className="relative mt-7 min-h-[300px] border-y border-[#8A2E5E]/10 py-7 dark:border-white/10 sm:min-h-[340px] sm:py-9">
        <div aria-hidden="true" className="absolute bottom-7 left-1/2 top-7 w-px -translate-x-1/2 bg-gradient-to-b from-[#FFC24B]/60 via-[#F4664D]/35 to-[#8A2E5E]/10 dark:to-white/10 sm:bottom-9 sm:top-9" data-flow-thread />
        <div className="relative z-10 grid gap-8 sm:gap-10">
          <motion.div animate={{ opacity: stage === 0 ? 1 : 0.78, y: stage === 0 ? 0 : d(-4) }} transition={{ duration: d(0.45), ease: [0.16, 1, 0.3, 1] }} className="grid gap-2 sm:grid-cols-[110px_1fr] sm:items-start sm:gap-6">
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--land-ink)]">Raw signal</span>
            <p className="font-display text-2xl font-medium leading-snug text-[var(--land-ink)] sm:text-3xl">
              <WordFlow words={rawWords} shared={shared} reduce={reduce} stageKey="raw" />
            </p>
          </motion.div>

          <motion.div animate={{ opacity: stage === 1 ? 1 : 0.78, y: stage === 1 ? 0 : d(4) }} transition={{ duration: d(0.45), ease: [0.16, 1, 0.3, 1] }} className="grid gap-2 sm:grid-cols-[110px_1fr] sm:items-start sm:gap-6">
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.2em] text-[#8A2E5E] dark:text-[#FFC24B]">Voice filter</span>
            <p className="border-l-2 border-[#F4664D]/50 pl-3 font-mono-tech text-sm leading-relaxed text-[var(--land-ink)]">{filterLine}</p>
          </motion.div>

          <motion.div animate={{ opacity: stage === 2 ? 1 : 0.78, y: stage === 2 ? 0 : d(4) }} transition={{ duration: d(0.45), ease: [0.16, 1, 0.3, 1] }} className="grid gap-2 sm:grid-cols-[110px_1fr] sm:items-start sm:gap-6">
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-[0.2em] text-[#047857] dark:text-[#34D399]">Ready to carry</span>
            <GlareHover className="min-h-[92px] rounded-xl p-2 -m-2 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
              {processing ? (
                <div className="flex min-h-[92px] items-center">
                  <AITextLoading active />
                </div>
              ) : (
                <>
                  <p className="sociq-thought font-display text-3xl font-medium leading-tight text-[var(--land-ink)] sm:text-4xl">
                    <WordFlow words={finalWords} shared={shared} reduce={reduce} stageKey="final" emphasizeShared />
                  </p>
                  <AnimatePresence>
                    {stage === 2 && (
                      <motion.p initial={{ opacity: 0, y: d(6) }} animate={{ opacity: 1, y: 0 }} transition={{ duration: d(0.35), delay: d(0.3), ease: [0.16, 1, 0.3, 1] }} className="mt-3 inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-semibold text-[#047857] dark:text-[#34D399]">
                        <Check className="h-3.5 w-3.5" />
                        Written in your voice
                      </motion.p>
                    )}
                  </AnimatePresence>
                </>
              )}
            </GlareHover>
          </motion.div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-2" role="group" aria-label="Thought transformation states">
        {labels.map((label, index) => {
          const nextStage = index as Stage;
          const active = nextStage === stage;
          return (
            <button
              key={label}
              type="button"
              onClick={() => pickStage(nextStage)}
              aria-current={active ? "step" : undefined}
              className={`min-h-[36px] rounded-full px-3 py-1.5 font-mono-tech text-[10px] uppercase tracking-[0.18em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${active ? "text-[var(--land-ink)]" : "text-[var(--land-soft)] opacity-60 hover:opacity-100"}`}
            >
              {active ? "● " : ""}{label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WordFlow({
  words,
  shared,
  reduce,
  stageKey,
  emphasizeShared = false,
}: {
  words: string[];
  shared: Set<string>;
  reduce: boolean;
  stageKey: string;
  emphasizeShared?: boolean;
}) {
  const d = (n: number) => (reduce ? 0 : n);
  return (
    <>
      {words.map((word, index) => {
        const isShared = emphasizeShared && shared.has(stem(word));
        return (
          <Fragment key={`${stageKey}-${stem(word)}-${index}`}>
            <motion.span
              initial={{ opacity: 0, y: 14, scale: 0.96, filter: "blur(5px)" }}
              animate={{ opacity: 1, y: 0, scale: isShared ? 1.05 : 1, filter: "blur(0px)" }}
              transition={{ duration: d(0.45), delay: d(0.04 + index * 0.045), ease: [0.16, 1, 0.3, 1] }}
              className={`inline-block will-change-transform ${isShared ? "text-[var(--land-ink)]" : ""}`}
            >
              {word}
            </motion.span>
            {index < words.length - 1 ? " " : null}
          </Fragment>
        );
      })}
    </>
  );
}
