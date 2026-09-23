"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import Link from "next/link";
import { ArrowRight, Pause, Play, RotateCcw } from "lucide-react";
import { landingHero, landingNav } from "@/content/landing";

type LifecycleStage = "persona" | "idea" | "voice" | "post" | "channels";

const ORDER: LifecycleStage[] = ["persona", "idea", "voice", "post", "channels"];

const STAGE_LABEL: Record<LifecycleStage, string> = {
  persona: "Persona",
  idea: "Idea",
  voice: "Voice",
  post: "Post",
  channels: "Channels",
};

const STAGE_EYEBROW: Record<LifecycleStage, string> = {
  persona: "Raw signal · meets your persona",
  idea: "Signal discovery",
  voice: "Your voice, applied",
  post: "Sample finished post",
  channels: "Native branches",
};

const EASE = [0.16, 1, 0.3, 1] as const;
const AUTOPLAY_MS = 4600;

/**
 * Hero — one integrated product object, operating immediately.
 *
 * Minimal headline + single CTA + the largest visual on the page. The same
 * idea persists across five stages (persona → idea → voice → post →
 * channels) with transform/opacity/blur transitions — no layout
 * animations. Autoplay is controllable (Play / Pause / Replay), pauses on
 * any interaction, when scrolled out of view, and when the tab hides.
 */
export default function HeroSection() {
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<LifecycleStage>("persona");
  const [isPaused, setIsPaused] = useState(false);
  const inViewRef = useRef(true);
  const sectionRef = useRef<HTMLElement | null>(null);

  // Pause expensive cycling while the hero is offscreen (§28).
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        inViewRef.current = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (reduce || isPaused) return;
    const timer = setInterval(() => {
      if (document.hidden || !inViewRef.current) return;
      setStage((curr) => ORDER[(ORDER.indexOf(curr) + 1) % ORDER.length]);
    }, AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [reduce, isPaused]);

  const pickStage = (s: LifecycleStage) => {
    setStage(s);
    setIsPaused(true);
  };

  const togglePlay = () => setIsPaused((p) => !p);

  const replay = () => {
    setStage("persona");
    setIsPaused(false);
  };

  const stageIdx = ORDER.indexOf(stage);
  const thoughtText = stageIdx <= 1 ? landingHero.rawIdea : landingHero.refinedThought;

  const thoughtSize =
    stage === "voice" || stage === "post"
      ? "text-3xl sm:text-4xl lg:text-[2.75rem] font-bold"
      : stage === "channels"
        ? "text-lg sm:text-xl font-bold"
        : stage === "idea"
          ? "text-2xl sm:text-3xl lg:text-[2.5rem] font-bold"
          : "text-xl sm:text-2xl font-medium";

  return (
    <section
      id="overview"
      ref={sectionRef}
      className="relative mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-12 pt-24 sm:pt-28 pb-8 sm:pb-12 scroll-mt-28"
    >
      {/* Restrained preview indication — the only sample label on first view */}
      <div className="flex justify-center">
        <span className="inline-flex items-center gap-2 font-mono-tech text-[11px] uppercase tracking-[0.22em] text-[var(--land-soft)] border border-[#8A2E5E]/15 dark:border-white/15 rounded-full px-3.5 py-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[#F4664D]" aria-hidden="true" />
          Product preview
        </span>
      </div>

      {/* Integrated composition: headline, CTA, and living object as one */}
      <div className="mt-6 flex flex-col items-center text-center">
        <AnimatePresence mode="wait">
          <motion.span
            key={stage}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="text-[11px] font-mono-tech uppercase tracking-[0.22em] text-[#F4664D] font-bold"
          >
            {STAGE_EYEBROW[stage]}
          </motion.span>
        </AnimatePresence>

        <h1 className="sociq-display-xl mt-3 font-display font-bold text-4xl sm:text-5xl lg:text-6xl text-[var(--land-ink)] max-w-[16ch]">
          {landingHero.statement}
        </h1>

        <div className="mt-5">
          <Link
            href={landingNav.loginHref}
            className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full font-body text-sm font-bold tracking-wide text-white bg-[#8A2E5E] hover:bg-[#72234c] dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b] shadow-xl shadow-[#8A2E5E]/20 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B]"
          >
            <span>{landingHero.primaryCta}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* THE LIVING OBJECT — the idea persists across all five stages */}
        <div
          className="w-full max-w-4xl flex flex-col justify-center py-8 sm:py-10 min-h-[300px] sm:min-h-[360px]"
          onPointerDown={() => setIsPaused(true)}
        >
          <blockquote
            className={`sociq-thought font-display leading-snug text-[var(--land-ink)] ${thoughtSize} ${
              stageIdx <= 1 ? "text-[var(--land-soft)]" : ""
            }`}
          >
            <AnimatePresence mode="wait">
              <motion.span
                key={thoughtText + stage}
                initial={reduce ? false : { opacity: 0, y: 14, filter: "blur(5px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={reduce ? undefined : { opacity: 0, y: -14, filter: "blur(5px)" }}
                transition={{ duration: 0.4, ease: EASE }}
                className="block"
              >
                “{thoughtText}”
              </motion.span>
            </AnimatePresence>
          </blockquote>

          <span
            aria-hidden="true"
            className="mt-4 mx-auto block h-[3px] w-14 rounded-full bg-gradient-to-r from-[#FFC24B] via-[#F4664D] to-[#8A2E5E]"
          />

          {/* Persona lens — quiet identity annotation around the idea */}
          <AnimatePresence>
            {stage !== "channels" && (
              <motion.div
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.4 }}
                className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono-tech text-xs text-[var(--land-soft)]"
              >
                <span className="inline-flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-gradient-to-tr from-[#FFC24B] via-[#F4664D] to-[#8A2E5E] flex items-center justify-center text-white text-[10px] font-bold">
                    AR
                  </span>
                  <strong className="text-[var(--land-ink)]">Alex Rivera</strong>
                </span>
                <span aria-hidden="true" className="opacity-40">·</span>
                <span>{landingHero.personaVoice}</span>
                <span aria-hidden="true" className="opacity-40">·</span>
                <span>{landingHero.personaInterests}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Stage context — secondary, orbits the object */}
          <AnimatePresence mode="wait">
            <motion.div
              key={stage}
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -10 }}
              transition={{ duration: 0.35, delay: 0.08, ease: EASE }}
              className="mt-5"
            >
              {stage === "idea" && (
                <p className="font-mono-tech text-xs text-[#10B981] font-semibold flex items-center justify-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] animate-pulse motion-reduce:hidden" />
                  <span>Spotted online · Matched</span>
                </p>
              )}
              {stage === "voice" && (
                <p className="font-mono-tech text-xs text-[#8A2E5E] dark:text-[#FFC24B] font-semibold">
                  Refined in your voice
                </p>
              )}
              {stage === "post" && (
                <p className="font-mono-tech text-xs text-[#10B981] font-semibold flex items-center justify-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                  <span>Ready for publishing</span>
                </p>
              )}
              {stage === "channels" && (
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-3 text-left">
                  {landingHero.channels.map((chan, idx) => (
                    <motion.div
                      key={chan.name}
                      initial={reduce ? false : { opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, delay: 0.15 + idx * 0.1, ease: EASE }}
                      className="border-l-2 border-[#8A2E5E]/25 dark:border-[#FFC24B]/40 pl-3"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            chan.name === "LinkedIn"
                              ? "bg-[#0A66C2]"
                              : chan.name === "Instagram"
                                ? "bg-[#E1306C]"
                                : "bg-[#2B0F20] dark:bg-white"
                          }`}
                        />
                        <p className="font-mono-tech text-[11px] uppercase tracking-widest text-[var(--land-ink)] font-bold">
                          {chan.name}
                        </p>
                      </div>
                      <p className="mt-1 font-body text-xs text-[var(--land-soft)] leading-relaxed line-clamp-3 whitespace-pre-line">
                        {chan.text}
                      </p>
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Progress — scaleX transform, never width */}
        <div className="w-full max-w-4xl">
          <div
            className="h-0.5 w-full bg-[#8A2E5E]/10 dark:bg-white/10 rounded-full overflow-hidden"
            role="progressbar"
            aria-label="Product flow progress"
            aria-valuenow={stageIdx + 1}
            aria-valuemin={1}
            aria-valuemax={5}
          >
            <motion.div
              className="h-full w-full rounded-full bg-gradient-to-r from-[#FFC24B] via-[#F4664D] to-[#8A2E5E] dark:from-[#FFC24B] dark:to-[#F4664D] origin-left"
              initial={false}
              animate={{ scaleX: (stageIdx + 1) / ORDER.length }}
              transition={{ duration: reduce ? 0 : 0.5, ease: EASE }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-center gap-1 sm:gap-1.5 font-mono-tech text-[11px] tracking-wide">
            {ORDER.map((s, idx) => {
              const isActive = s === stage;
              const isDone = idx < stageIdx;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => pickStage(s)}
                  aria-current={isActive ? "step" : undefined}
                  className={`flex items-center gap-1 px-1.5 py-1 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${
                    isActive
                      ? "text-[var(--land-ink)] font-bold"
                      : isDone
                        ? "text-[#10B981]"
                        : "text-[var(--land-soft)] opacity-60 hover:opacity-100"
                  }`}
                >
                  <span>{isDone ? "✓" : `0${idx + 1}`}</span>
                  <span className="hidden sm:inline">{STAGE_LABEL[s]}</span>
                </button>
              );
            })}
            <span className="ml-2 text-[var(--land-soft)] sm:hidden">{STAGE_LABEL[stage]}</span>
          </div>
        </div>

        {/* Transport controls — explicit, touch-friendly */}
        <div className="mt-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPaused ? "Play transformation" : "Pause transformation"}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full font-mono-tech text-[11px] text-[var(--land-soft)] hover:text-[var(--land-ink)] hover:bg-black/[0.04] dark:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]"
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{isPaused ? "Play" : "Pause"}</span>
          </button>
          <button
            type="button"
            onClick={replay}
            aria-label="Replay transformation from the start"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full font-mono-tech text-[11px] text-[var(--land-soft)] hover:text-[var(--land-ink)] hover:bg-black/[0.04] dark:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Replay</span>
          </button>
          <span className="ml-2 text-[11px] font-mono-tech text-[var(--land-soft)]">
            0{stageIdx + 1} / 05
          </span>
        </div>
      </div>
    </section>
  );
}
