"use client";

import { motion, useReducedMotion } from "motion/react";
import { MOTION_TIERS, SociqFlowPath } from "@/app/components/ui/sociq-primitives";
import { landingCreation } from "@/content/landing";

export default function SceneCreation() {
  const reduce = useReducedMotion();
  return (
    <section
      id="scene-posts"
      className="py-16 sm:py-24 lg:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      <div className="flex flex-col items-center text-center max-w-3xl mx-auto mb-10 sm:mb-14">
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
          className="flex items-center justify-center gap-3 text-xs font-body font-bold tracking-[0.22em] uppercase text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-4"
        >
          <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
          {landingCreation.eyebrow}
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16, filter: "blur(10px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display font-bold sociq-display-lg text-4xl sm:text-6xl lg:text-7xl text-[var(--land-ink)] dark:text-[var(--land-ink)]"
        >
          {landingCreation.titleA}
          <span className="block">
            {landingCreation.titleBeforeAccent}
            <span className="bg-gradient-to-r from-[var(--land-ink)] to-[var(--land-accent)] dark:from-[var(--land-accent)] dark:to-[var(--land-ember)] bg-clip-text text-transparent">
              {landingCreation.titleAccent}
            </span>
          </span>
        </motion.h2>
      </div>

      {/* ─── The metamorphosis: raw → lens → finished ─── */}
      <div className="max-w-4xl mx-auto flex flex-col items-center w-full text-center">
        {/* Stage 1: raw idea */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={MOTION_TIERS.medium}
        >
          <p className="font-body font-normal text-xl sm:text-2xl text-[var(--land-ink)] dark:text-[var(--land-ink)] leading-snug text-pretty">
            {landingCreation.rawText}
          </p>
          <p className="mt-3 flex items-center justify-center gap-3 text-xs font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)]">
            <span className="rounded-full border border-current px-2 py-0.5 font-bold">
              {landingCreation.exampleTag}
            </span>
            <span>{landingCreation.rawLabel}</span>
          </p>
        </motion.div>

        <SociqFlowPath height={110} className="my-2" />

        {/* Stage 2: the lens */}
        <motion.div
          initial={reduce ? false : { opacity: 0, scale: 0.96 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={MOTION_TIERS.medium}
        >
          <p className="text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-soft)] mb-3">
            {landingCreation.lensLabel}
          </p>
          <p className="font-body font-bold tracking-tight text-2xl sm:text-4xl text-[var(--land-ink)] dark:text-[var(--land-accent)]">
            {landingCreation.lensVoice}
          </p>
        </motion.div>

        <SociqFlowPath height={110} flip className="my-2" />

        {/* Stage 3: the finished thought — type as image, no box */}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24, filter: "blur(12px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true, amount: 0.15 }}
          transition={MOTION_TIERS.slow}
          className="w-full text-center relative"
        >
          <p className="flex items-center justify-center gap-3 text-sm font-body font-normal text-[var(--land-soft)] dark:text-[var(--land-accent)] mb-6">
            {landingCreation.finishedLabel}
            <span className="w-1 h-1 rounded-full bg-[#F4664D]" aria-hidden="true" />
            <span className="text-[var(--land-ok)] dark:text-emerald-400">
              {landingCreation.finishedMeta}
            </span>
          </p>

          <h3 className="font-body font-bold tracking-tight text-3xl sm:text-5xl text-[var(--land-ink)] dark:text-[var(--land-ink)] mb-7 max-w-4xl mx-auto text-balance">
            {landingCreation.finishedText}
          </h3>
        </motion.div>
      </div>

      {/* Flow thread into Scene 04 */}
      <div className="w-full mt-10 sm:mt-16 lg:mt-24">
        <SociqFlowPath height={140} />
      </div>
    </section>
  );
}
