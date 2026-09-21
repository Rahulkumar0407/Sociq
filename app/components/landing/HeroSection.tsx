"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowRight } from "lucide-react";
import Link from "next/link";
import { MOTION_TIERS, SociqFlowPath } from "@/app/components/ui/sociq-primitives";

/**
 * The living line: one idea transforming — noticing → judging → writing.
 * Real pipeline stages, sample wording. Cycles until the visitor scrolls on.
 */
const LIVING_LINE = [
  {
    phase: "Noticing",
    text: "Spotted on Hacker News — kernels are getting faster.",
  },
  {
    phase: "Judging · 82/100",
    text: "Accepted. It matches your taste.",
  },
  {
    phase: "Writing",
    text: "“Give your ideas room to create.”",
  },
];

export default function HeroSection() {
  const reduce = useReducedMotion();
  const [lineIndex, setLineIndex] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => {
      if (!document.hidden) setLineIndex((i) => (i + 1) % LIVING_LINE.length);
    }, 4200);
    return () => clearInterval(id);
  }, [reduce]);

  const line = LIVING_LINE[lineIndex];

  return (
    <section
      id="overview"
      className="relative min-h-[100svh] flex flex-col justify-center pt-32 sm:pt-40 pb-16 sm:pb-20 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full overflow-visible"
    >
      {/* Micro label — no pill */}
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ ...MOTION_TIERS.fast, delay: 0.05 }}
        className="text-[11px] font-body font-bold tracking-[0.28em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-6"
      >
        — SOCIQ · AI persona for creators
      </motion.p>

      {/* Statement headline */}
      <motion.h1
        initial={{ opacity: 0, y: 28, filter: "blur(12px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ ...MOTION_TIERS.medium, delay: 0.12 }}
        className="font-display font-bold tracking-[-0.045em] text-[#2B0F20] dark:text-white leading-[0.94] text-[clamp(3rem,9vw,7rem)] max-w-6xl"
      >
        Your ideas,
        <span className="block bg-gradient-to-r from-[#2B0F20] to-[#8A2E5E] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent">
          everywhere,
        </span>
        in your voice.
      </motion.h1>

      {/* Sub + living line: asymmetric pair */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center w-full z-10 mt-10 sm:mt-14">
        {/* Left: human sub + actions */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...MOTION_TIERS.medium, delay: 0.3 }}
          className="lg:col-span-5 flex flex-col items-start max-w-xl"
        >
          <p className="font-body text-base sm:text-lg lg:text-xl text-[#522541] dark:text-slate-300 font-normal leading-relaxed mb-8">
            SOCIQ is an AI persona that{" "}
            <strong className="font-bold text-[#2B0F20] dark:text-white">
              finds ideas worth talking about
            </strong>{" "}
            and turns them into posts for your channels.{" "}
            <span className="font-semibold text-[#8A2E5E] dark:text-[#FFC24B]">
              You approve everything.
            </span>
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 w-full sm:w-auto">
            <Link
              href="/auth/login"
              className="inline-flex items-center justify-center gap-3 px-8 py-4 rounded-full font-body text-sm font-bold tracking-wide text-[#2B0F20] bg-gradient-to-r from-[#FFC24B] to-[#F4664D] shadow-[inset_0_1px_1px_rgba(255,255,255,0.55),0_12px_28px_rgba(244,102,77,0.24)] transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
            >
              <span>Create your persona</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href="#scene-persona"
              className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-full font-body text-sm font-semibold text-[#522541] dark:text-slate-200 hover:text-[#2B0F20] dark:hover:text-white transition-colors cursor-pointer"
            >
              <span>See it work</span>
              <ArrowDown className="w-4 h-4 text-[#8A2E5E] dark:text-[#FFC24B]" />
            </a>
          </div>

          {/* Proof strip — real product facts, no vanity metrics */}
          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-body font-bold uppercase tracking-[0.14em] text-[#8A2E5E]/70 dark:text-slate-400">
            <span>4 live sources</span>
            <span className="w-1 h-1 rounded-full bg-[#F4664D]/60" aria-hidden="true" />
            <span>5-point editorial score</span>
            <span className="w-1 h-1 rounded-full bg-[#F4664D]/60" aria-hidden="true" />
            <span>3 one-click channels</span>
          </div>
        </motion.div>

        {/* Right: the living line — SOCIQ at work, as typography */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...MOTION_TIERS.slow, delay: 0.45 }}
          className="lg:col-span-7 lg:pl-8 lg:border-l lg:border-[#8A2E5E]/15 dark:lg:border-white/10"
          aria-live="polite"
        >
          <p className="text-[11px] font-body font-bold tracking-[0.24em] uppercase text-[#F4664D] dark:text-[#FFC24B] mb-3">
            <AnimatePresence mode="wait">
              <motion.span
                key={`phase-${lineIndex}`}
                initial={{ opacity: 0 }}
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
                initial={{ opacity: 0, y: 18, filter: "blur(8px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -14, filter: "blur(6px)" }}
                transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                className="font-display font-semibold tracking-tight text-[#2B0F20] dark:text-white leading-[1.08] text-3xl sm:text-5xl max-w-2xl"
              >
                {line.text}
              </motion.p>
            </AnimatePresence>
          </div>
          <p className="mt-4 text-[11px] font-body text-[#8A2E5E]/60 dark:text-slate-500">
            Live illustration with sample content
          </p>
        </motion.div>
      </div>

      {/* Flow thread into Scene 01 */}
      <div className="w-full mt-10 sm:mt-16">
        <SociqFlowPath height={140} />
      </div>
    </section>
  );
}
