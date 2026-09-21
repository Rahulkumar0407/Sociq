"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowRight } from "lucide-react";
import Link from "next/link";
import { MOTION_TIERS } from "@/app/components/ui/sociq-primitives";
import { landingHero, landingNav } from "@/content/landing";

export default function HeroSection() {
  const reduce = useReducedMotion();
  const [lineIndex, setLineIndex] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => {
      if (!document.hidden)
        setLineIndex((i) => (i + 1) % landingHero.livingSteps.length);
    }, 4200);
    return () => clearInterval(id);
  }, [reduce]);

  const line = landingHero.livingSteps[lineIndex];

  return (
    <section
      id="overview"
      className="relative min-h-[100svh] flex flex-col justify-center pt-32 sm:pt-40 pb-16 sm:pb-20 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full overflow-visible"
    >
      {/* Micro label */}
      <motion.p
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ ...MOTION_TIERS.fast, delay: 0.05 }}
        className="text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-6"
      >
        {landingHero.micro}
      </motion.p>

      {/* Statement headline — one accent word */}
      <motion.h1
        initial={reduce ? false : { opacity: 0, y: 28, filter: "blur(12px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ ...MOTION_TIERS.medium, delay: 0.12 }}
        className="font-display font-bold sociq-display-xl text-[clamp(3rem,9vw,7rem)] text-[var(--land-ink)] dark:text-[var(--land-ink)] max-w-6xl"
      >
        {landingHero.titleA}
        <span className="block">
          {landingHero.titleB1}
          <span className="bg-gradient-to-r from-[var(--land-ink)] to-[var(--land-accent)] dark:from-[var(--land-accent)] dark:to-[var(--land-ember)] bg-clip-text text-transparent">
            {landingHero.titleAccent}
          </span>
          {landingHero.titleB2}
        </span>
      </motion.h1>

      {/* Sub + definition + living line */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-end w-full z-10 mt-10 sm:mt-14">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.3 }}
          className="lg:col-span-5 flex flex-col items-start max-w-xl"
        >
          <p className="font-body text-lg sm:text-xl text-[var(--land-ink)] dark:text-[var(--land-soft)] font-normal leading-relaxed text-pretty mb-4">
            {landingHero.sub}
          </p>
          <p className="font-body text-base text-[var(--land-soft)] dark:text-[var(--land-soft)] font-normal leading-relaxed text-pretty mb-8">
            {landingHero.define}
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full sm:w-auto">
            <Link
              href={landingNav.loginHref}
              className="inline-flex items-center justify-center gap-3 px-8 py-4 rounded-full font-body text-sm font-bold tracking-wide text-[var(--land-onaccent)] bg-[var(--land-accent)] dark:bg-white dark:text-[var(--land-deep)] shadow-lg shadow-[#8A2E5E]/25 dark:shadow-black/30 transition-all duration-200 hover:bg-[var(--land-ink)] dark:hover:bg-[var(--land-accent)] hover:scale-[1.02] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--land-accent)] dark:focus-visible:ring-[var(--land-accent)]"
            >
              <span>{landingHero.primaryCta}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href="#scene-persona"
              className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-full font-body text-sm font-bold text-[var(--land-soft)] dark:text-[var(--land-soft)] hover:text-[var(--land-ink)] dark:hover:text-[var(--land-ink)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--land-accent)]/50"
            >
              <span>{landingHero.secondaryCta}</span>
              <ArrowDown className="w-4 h-4 text-[var(--land-soft)] dark:text-[var(--land-accent)]" />
            </a>
          </div>

          {/* Proof strip — verified facts only */}
          <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]">
            {landingHero.proof.map((item, i) => (
              <span key={item} className="flex items-center gap-3">
                {i > 0 && (
                  <span
                    className="w-1 h-1 rounded-full bg-[#F4664D]"
                    aria-hidden="true"
                  />
                )}
                {item}
              </span>
            ))}
          </div>
        </motion.div>

        {/* Right: the living line — SOCIQ at work, as typography */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...MOTION_TIERS.slow, delay: 0.45 }}
          className="lg:col-span-7 lg:pl-8 lg:border-l lg:border-[#8A2E5E]/15 dark:lg:border-white/10"
          aria-live="polite"
        >
          <p className="flex items-center gap-3 text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-3">
            <span className="rounded-full border border-current px-2 py-0.5 text-xs font-bold">
              {landingHero.livingTag}
            </span>
            <AnimatePresence mode="wait">
              <motion.span
                key={`phase-${lineIndex}`}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                {line.phase}
              </motion.span>
            </AnimatePresence>
          </p>
          <div className="min-h-[5.5rem] sm:min-h-[7rem]">
            <AnimatePresence mode="wait">
              <motion.p
                key={`line-${lineIndex}`}
                initial={reduce ? false : { opacity: 0, y: 18, filter: "blur(8px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -14, filter: "blur(6px)" }}
                transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                className="font-body font-bold text-2xl sm:text-4xl tracking-tight text-[var(--land-ink)] dark:text-[var(--land-ink)] max-w-2xl"
              >
                {line.text}
              </motion.p>
            </AnimatePresence>
          </div>
          <p className="mt-4 text-xs font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]">
            {landingHero.livingCaption}
          </p>
        </motion.div>
      </div>
    </section>
  );
}
