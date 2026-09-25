"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { ArrowRight, Pause, Play, RotateCcw } from "lucide-react";
import { landingHero, landingNav } from "@/content/landing";
import { useLandingFlow } from "./LandingFlowContext";
import ActionSearchBar from "./primitives/ActionSearchBar";
import InteractiveHoverButton from "./primitives/InteractiveHoverButton";

type LifecycleStage = "idea" | "persona" | "voice" | "post" | "channels";

const ORDER: LifecycleStage[] = ["idea", "persona", "voice", "post", "channels"];
const STAGE_LABEL: Record<LifecycleStage, string> = {
  idea: "Idea",
  persona: "Persona",
  voice: "Voice",
  post: "Ready",
  channels: "Channels",
};
const STAGE_EYEBROW: Record<LifecycleStage, string> = {
  idea: "One idea",
  persona: "Your filter",
  voice: "Your voice",
  post: "Ready",
  channels: "Everywhere",
};
const EASE = [0.16, 1, 0.3, 1] as const;
const AUTOPLAY_MS = 4600;
const subscribeToNothing = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function stem(word: string): string {
  return word.toLowerCase().replace(/[^a-z]/g, "");
}

export default function HeroSection() {
  const prefersReduced = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToNothing, getMountedSnapshot, getServerMountedSnapshot);
  const [stage, setStage] = useState<LifecycleStage>("idea");
  const [isPaused, setIsPaused] = useState(false);
  const inViewRef = useRef(true);
  const sectionRef = useRef<HTMLElement | null>(null);
  const { persona, rawThought, refinedThought } = useLandingFlow();

  const reduce = mounted && !!prefersReduced;
  const d = (n: number) => (reduce ? 0 : n);

  useEffect(() => {
    const element = sectionRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        inViewRef.current = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reduce || isPaused) return;
    const timer = window.setInterval(() => {
      if (document.hidden || !inViewRef.current) return;
      setStage((current) => ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, reduce]);

  const pickStage = (nextStage: LifecycleStage) => {
    setStage(nextStage);
    setIsPaused(true);
  };

  const togglePlay = () => setIsPaused((paused) => !paused);
  const replay = () => {
    setStage("idea");
    setIsPaused(false);
  };

  const stageIdx = ORDER.indexOf(stage);
  const rawWords = rawThought.split(" ").filter(Boolean);
  const refinedWords = refinedThought.split(" ").filter(Boolean);
  const sharedStems = new Set(
    rawWords.map(stem).filter((word) => refinedWords.map(stem).includes(word))
  );
  const words = stageIdx <= 1 ? rawWords : refinedWords;
  const thoughtSize =
    stage === "idea"
      ? "text-3xl sm:text-4xl lg:text-[3.25rem]"
      : stage === "persona"
        ? "text-2xl sm:text-3xl lg:text-[2.75rem]"
        : stage === "voice" || stage === "post"
          ? "text-3xl sm:text-4xl lg:text-[3rem]"
          : "text-xl sm:text-2xl";

  return (
    <section
      id="product"
      ref={sectionRef}
      data-gsap-scene="hero"
      data-gsap-hero
      className="relative mx-auto w-full max-w-[1280px] scroll-mt-28 px-4 pb-12 pt-24 sm:px-6 sm:pb-16 sm:pt-28 lg:px-8"
    >
      <div className="flex flex-col items-center text-center">
        <p className="font-mono-tech text-[11px] font-semibold uppercase tracking-[0.24em] text-[var(--land-soft)]">
          <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-[#F4664D] align-middle motion-safe:animate-pulse" />
          {landingHero.eyebrow} / AUTONOMOUS PRESENCE ENGINE
        </p>

        <div className="mt-7 flex flex-col items-center">
          <AnimatePresence mode="wait">
            <motion.span
              key={stage}
              initial={{ opacity: 0, y: d(8) }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: d(-8) }}
              transition={{ duration: d(0.3), ease: EASE }}
              className="font-mono-tech text-[11px] font-bold uppercase tracking-[0.22em] text-[#8A2E5E] dark:text-[#FFC24B]"
            >
              {STAGE_EYEBROW[stage]}
            </motion.span>
          </AnimatePresence>
          <h1 className="sociq-display-xl sociq-editorial mt-3 max-w-[15ch] text-5xl leading-[0.98] text-[var(--land-ink)] sm:text-6xl lg:text-[5.5rem]">
            {landingHero.statement}
          </h1>
          <p className="mt-5 max-w-md font-body text-sm leading-relaxed text-[var(--land-soft)] sm:text-base">
            {landingHero.explanation}
          </p>
        </div>

        <div
          data-gsap-object
          onPointerDown={() => setIsPaused(true)}
          className="relative mt-7 flex min-h-[300px] w-full max-w-5xl items-center justify-center sm:min-h-[350px]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 900 430"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full text-[#8A2E5E]/30 dark:text-[#FFC24B]/25"
          >
            <circle cx="450" cy="215" r="158" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2 10" />
            <circle cx="450" cy="215" r="106" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1 8" />
            <path data-flow-thread d="M96 92C232 92 302 146 390 190" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="280" strokeDashoffset="280" />
            <path data-flow-thread d="M804 92C668 92 598 146 510 190" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="280" strokeDashoffset="280" />
            <path data-flow-thread d="M96 338C232 338 302 284 390 240" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="280" strokeDashoffset="280" />
            <path data-flow-thread d="M804 338C668 338 598 284 510 240" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="280" strokeDashoffset="280" />
          </svg>
          <span aria-hidden="true" className="absolute left-[9%] top-[18%] h-2 w-2 rounded-full bg-[#F4664D] motion-safe:animate-pulse" />
          <span aria-hidden="true" className="absolute right-[9%] top-[18%] h-1.5 w-1.5 rounded-full bg-[#FFC24B]" />
          <span aria-hidden="true" className="absolute bottom-[17%] left-[10%] hidden h-1.5 w-1.5 rounded-full bg-[#8A2E5E] dark:bg-[#FFC24B] sm:block" />
          <span aria-hidden="true" className="absolute bottom-[17%] right-[10%] hidden h-2 w-2 rounded-full bg-[#10B981] sm:block" />

          <div className="relative z-10 w-full max-w-3xl px-4 text-center sm:px-8">
            <div className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--land-soft)]">
              {STAGE_LABEL[stage]} / 0{stageIdx + 1}
            </div>
            <motion.blockquote
              layoutId="sociq-hero-thought"
              transition={{ layout: { duration: d(0.5), ease: EASE } }}
              className={`sociq-thought mt-4 font-display font-medium leading-[1.04] text-[var(--land-ink)] ${thoughtSize}`}
            >
              <span className="sr-only">Current thought: {words.join(" ")}</span>
              <AnimatePresence mode="popLayout">
                {words.map((word, index) => (
                  <motion.span
                    key={sharedStems.has(stem(word)) ? `shared-${stem(word)}` : `${stage}-${index}-${stem(word)}`}
                    layout
                    aria-hidden="true"
                    initial={{ opacity: 0, y: 14, scale: 0.97, filter: "blur(5px)" }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -10, scale: 0.98, filter: "blur(5px)" }}
                    transition={{
                      duration: d(0.35),
                      delay: d(0.02 + index * 0.025),
                      ease: EASE,
                      layout: { duration: d(0.45), ease: EASE },
                    }}
                    className="mr-[0.25em] inline-block will-change-transform last:mr-0"
                  >
                    {index === 0 ? "“" : ""}
                    {word}
                    {index === words.length - 1 ? "”" : ""}
                  </motion.span>
                ))}
              </AnimatePresence>
            </motion.blockquote>
            <div className="mx-auto mt-5 h-px w-28 overflow-hidden bg-[#8A2E5E]/15 dark:bg-white/15">
              <motion.div
                className="h-full w-full origin-left bg-gradient-to-r from-[#FFC24B] via-[#F4664D] to-[#8A2E5E]"
                initial={false}
                animate={{ scaleX: (stageIdx + 1) / ORDER.length }}
                transition={{ duration: d(0.5), ease: EASE }}
              />
            </div>
            <p className="mt-4 font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[var(--land-soft)]">
              {persona.name} · {persona.voice}
            </p>
            <AnimatePresence mode="wait">
              <motion.p
                key={stage}
                initial={{ opacity: 0, y: d(10) }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: d(-10) }}
                transition={{ duration: d(0.35), delay: d(0.08), ease: EASE }}
                aria-live="polite"
                className="mt-3 min-h-5 font-mono-tech text-xs font-semibold text-[#047857] dark:text-[#34D399]"
              >
                {stage === "idea" && "Spotted online · waiting for a point of view"}
                {stage === "persona" && `Filtered through ${persona.role.toLowerCase()} perspective`}
                {stage === "voice" && "Refined in your voice"}
                {stage === "post" && "A thought worth carrying forward"}
                {stage === "channels" && "One idea, ready for its native shape"}
              </motion.p>
            </AnimatePresence>
            {stage === "channels" && (
              <div role="list" aria-label="Connected channels" className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2 font-mono-tech text-[10px] uppercase tracking-[0.14em] text-[var(--land-soft)]">
                {landingHero.channels.map((channel) => (
                  <span key={channel.name} role="listitem" className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8A2E5E] dark:bg-[#FFC24B]" />
                    {channel.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <ActionSearchBar />

        <div className="mt-7 flex flex-col items-center gap-2">
          <Link
            href={landingNav.loginHref}
            className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#8A2E5E] px-7 py-3.5 font-body text-sm font-bold tracking-wide text-white shadow-xl shadow-[#8A2E5E]/20 transition-all duration-200 hover:scale-[1.02] hover:bg-[#72234c] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC24B] active:scale-[0.98] dark:bg-[#FFC24B] dark:text-[#2B0F20] dark:hover:bg-[#ffcd6b]"
          >
            <span>{landingHero.primaryCta}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <InteractiveHoverButton href={landingNav.watchHref} ariaLabel={landingHero.secondaryCta}>
            {landingHero.secondaryCta}
          </InteractiveHoverButton>
        </div>

        <div className="w-full max-w-4xl">
          <div
            className="h-0.5 w-full overflow-hidden rounded-full bg-[#8A2E5E]/10 dark:bg-white/10"
            role="progressbar"
            aria-label="Product flow progress"
            aria-valuenow={stageIdx + 1}
            aria-valuemin={1}
            aria-valuemax={5}
          >
            <motion.div
              className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#FFC24B] via-[#F4664D] to-[#8A2E5E]"
              initial={false}
              animate={{ scaleX: (stageIdx + 1) / ORDER.length }}
              transition={{ duration: d(0.5), ease: EASE }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-center gap-1 font-mono-tech text-[11px] tracking-wide sm:gap-1.5">
            {ORDER.map((nextStage, index) => {
              const active = nextStage === stage;
              const done = index < stageIdx;
              return (
                <button
                  key={nextStage}
                  type="button"
                  onClick={() => pickStage(nextStage)}
                  aria-current={active ? "step" : undefined}
                  aria-label={`${STAGE_LABEL[nextStage]} stage`}
                  className={`rounded px-1.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] ${
                    active
                      ? "font-bold text-[var(--land-ink)]"
                      : done
                        ? "text-[#047857] dark:text-[#34D399]"
                        : "text-[var(--land-soft)] opacity-60 hover:opacity-100"
                  }`}
                >
                  <span>{done ? "✓" : `0${index + 1}`}</span>
                  <span className="hidden sm:inline"> {STAGE_LABEL[nextStage]}</span>
                </button>
              );
            })}
            <span className="ml-2 text-[var(--land-soft)] sm:hidden">{STAGE_LABEL[stage]}</span>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPaused ? "Play transformation" : "Pause transformation"}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 font-mono-tech text-[11px] text-[var(--land-soft)] transition-colors hover:bg-black/[0.04] hover:text-[var(--land-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:hover:bg-white/10"
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{isPaused ? "Play" : "Pause"}</span>
          </button>
          <button
            type="button"
            onClick={replay}
            aria-label="Replay transformation from the start"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 font-mono-tech text-[11px] text-[var(--land-soft)] transition-colors hover:bg-black/[0.04] hover:text-[var(--land-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4664D] dark:hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Replay</span>
          </button>
          <span className="ml-2 font-mono-tech text-[11px] text-[var(--land-soft)]">0{stageIdx + 1} / 05</span>
        </div>
      </div>
    </section>
  );
}

