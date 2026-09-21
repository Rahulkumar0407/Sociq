"use client";

import { motion } from "motion/react";
import { MOTION_TIERS, SociqFlowPath } from "@/app/components/ui/sociq-primitives";

export default function SceneCreation() {
  return (
    <section
      id="scene-creation"
      className="py-16 sm:py-24 lg:py-36 px-4 sm:px-6 lg:px-12 max-w-[1360px] mx-auto w-full relative overflow-visible"
    >
      <div className="flex flex-col items-center text-center max-w-3xl mx-auto mb-10 sm:mb-14">
        <motion.span
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.fast}
          className="flex items-center justify-center gap-3 text-[11px] font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-4"
        >
          <span className="h-[2px] w-7 bg-gradient-to-r from-[#FFC24B] to-[#F4664D]" aria-hidden="true" />
          03 — Creation
        </motion.span>

        <motion.h2
          initial={{ opacity: 0, y: 16, filter: "blur(10px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true }}
          transition={MOTION_TIERS.medium}
          className="font-display text-4xl sm:text-6xl lg:text-7xl font-bold tracking-[-0.04em] text-[#2B0F20] dark:text-white leading-[0.98]"
        >
          Watch an idea
          <span className="block bg-gradient-to-r from-[#8A2E5E] to-[#F4664D] dark:from-[#FFC24B] dark:to-[#F4664D] bg-clip-text text-transparent">
            become yours.
          </span>
        </motion.h2>
      </div>

      {/* ─── The metamorphosis: raw → lens → finished ─── */}
      <div className="max-w-4xl mx-auto flex flex-col items-center w-full text-center">
        {/* Stage 1: raw signal */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={MOTION_TIERS.medium}
        >
          <p className="text-[11px] font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E] dark:text-slate-400 mb-3">
            Raw signal · Spotted on Hacker News
          </p>
          <p className="font-display font-medium text-xl sm:text-2xl text-[#2B0F20]/80 dark:text-white/80 leading-snug tracking-tight">
            “AI agents are changing software development.”
          </p>
        </motion.div>

        <SociqFlowPath height={110} className="my-2" />

        {/* Stage 2: the lens */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={MOTION_TIERS.medium}
        >
          <p className="text-[11px] font-body font-bold tracking-[0.22em] uppercase text-[#8A2E5E] dark:text-slate-400 mb-3">
            Through your lens
          </p>
          <p className="font-display font-bold text-2xl sm:text-4xl tracking-tight text-[#2B0F20] dark:text-[#FFC24B]">
            Curious · Clear · Direct
          </p>
        </motion.div>

        <SociqFlowPath height={110} flip className="my-2" />

        {/* Stage 3: the finished thought — type as image, no box */}
        <motion.div
          initial={{ opacity: 0, y: 24, filter: "blur(12px)" }}
          whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          viewport={{ once: true, margin: "-60px" }}
          transition={MOTION_TIERS.slow}
          className="w-full text-center relative"
        >
          <p className="flex items-center justify-center gap-3 text-[11px] font-body font-bold tracking-[0.2em] uppercase text-[#8A2E5E] dark:text-[#FFC24B] mb-6">
            SOCIQ&apos;s voice · Finished thought
            <span className="w-1 h-1 rounded-full bg-[#F4664D]" aria-hidden="true" />
            <span className="text-emerald-700 dark:text-emerald-400">
              Publication ready · 425 / 3000
            </span>
          </p>

          <h3 className="font-display font-bold text-3xl sm:text-5xl lg:text-6xl text-[#2B0F20] dark:text-white leading-[1.06] tracking-[-0.03em] mb-7 max-w-4xl mx-auto">
            “AI isn&apos;t replacing creators. It&apos;s giving them more room
            to create.”
          </h3>

          {/* Supporting depth */}
          <p className="font-body text-base sm:text-lg text-[#522541] dark:text-slate-200 leading-relaxed font-normal max-w-2xl mx-auto">
            When routine syntax generation and repetitive scaffolding are delegated to autonomous agents,
            engineering returns to <strong className="font-bold text-[#2B0F20] dark:text-white">architectural judgment, taste, and conceptual clarity.</strong>
          </p>
        </motion.div>
      </div>

      {/* Flow thread into Scene 04 */}
      <div className="w-full mt-10 sm:mt-16 lg:mt-24">
        <SociqFlowPath height={140} />
      </div>
    </section>
  );
}
